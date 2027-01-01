import {expect,test,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {decodePNG,encodeRgbaPNG} from '../../tools/cli/png.mjs';

function fixture(width:number,height:number,overflow=false){
  const data=new Uint8ClampedArray(width*height*4),colors=[[255,0,77],[0,228,54],[41,173,255],[255,241,232]];
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const rgb=colors[(x+y)%4],alpha=overflow?(x*13+y)%256:[255,128,0,64][(Math.floor(x/4)+y)%4];
    data.set([...rgb,alpha],(y*width+x)*4);
  }
  return Buffer.from(encodeRgbaPNG({width,height,data}));
}
async function prepare(page:Page,height:number,overflow=false){
  await page.goto('/editor.html');
  await page.locator('#file').setInputFiles({name:'palette.full.qa.png',mimeType:'image/png',buffer:fixture(1100,height,overflow)});
  await expect(page.locator('#status')).toContainText('Preview ready');
  await page.locator('#resizePreset').selectOption('source');
  await page.locator('#grain').evaluate((el:HTMLInputElement)=>{el.value='1';el.dispatchEvent(new Event('input',{bubbles:true}));});
  await page.locator('#mode').selectOption('color');await page.locator('#paletteId').selectOption('pico-8');
  await page.locator('#exportFormat').selectOption('png');
  await expect(page.locator('#status')).toContainText('Preview ready');
  await expect(page.locator('#exportDimensions')).toHaveText('1100 × '+height);
  await expect(page.locator('#dimensions')).toContainText('1024 ×');
}
async function download(page:Page,selector:string,name:string){
  const event=page.waitForEvent('download');await page.locator(selector).click();const file=await event;
  expect(file.suggestedFilename()).toBe(name);return readFileSync(await file.path());
}
function independentCounts({width,height,data}:any){
  const rgb=new Map<string,{count:number,partial:number}>(),rgba=new Set<string>();
  let transparent=0,partial=0,opaque=0;
  for(let i=0;i<data.length;i+=4){
    const [r,g,b,a]=data.subarray(i,i+4);rgba.add([r,g,b,a].join(','));
    if(!a){transparent++;continue;}if(a===255)opaque++;else partial++;
    const hex='#'+[r,g,b].map(n=>n.toString(16).padStart(2,'0')).join('').toUpperCase();
    const old=rgb.get(hex)||{count:0,partial:0};old.count++;if(a!==255)old.partial++;rgb.set(hex,old);
  }
  const total=width*height;
  return {schemaVersion:1,scope:'processed-full-resolution',width,height,total,transparent,partial,opaque,
    rgbaCount:rgba.size>256?null:rgba.size,visibleColorCount:rgb.size>256?null:rgb.size,colorCountLimit:256,
    colors:rgb.size>256?null:[...rgb].sort((a,b)=>b[1].count-a[1].count||a[0].localeCompare(b[0])).map(([hex,entry])=>({hex,...entry,share:entry.count/total}))};
}
test('full audit reads exact normal lossless PNG colors beyond preview, cancels real stripe scan and preserves existing settings/export',async({page},testInfo)=>{
  await page.setViewportSize({width:1440,height:900});
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await prepare(page,300);
  const basePNG=await download(page,'#download','palette.full.qa-dithered.png'),base=decodePNG(basePNG),expected=independentCounts(base);
  expect(expected.width).toBe(1100);expect(expected.height).toBe(300);expect(expected.rgbaCount).not.toBeNull();
  expect(expected.transparent).toBeGreaterThan(0);expect(expected.partial).toBeGreaterThan(0);expect(expected.opaque).toBeGreaterThan(0);
  const preview=await page.locator('#outputCanvas').evaluate((el:HTMLCanvasElement)=>el.toDataURL());
  const undoBefore=await page.locator('#undo').isEnabled();
  await page.locator('#paletteAuditOpen').click();await expect(page.locator('#paletteAuditScope')).toContainText('1024 ×');
  const previewReport=JSON.parse((await download(page,'#auditDownload','palette.full.qa-preview-palette.json')).toString());
  expect(previewReport.scope).toBe('rendered-preview');expect(previewReport.total).not.toBe(expected.total);
  // Pause only the first actual bounded getImageData stripe's yield, not
  // the renderer, so cancellation must discard its incomplete report.
  await page.evaluate(()=>{
    const original=CanvasRenderingContext2D.prototype.getImageData;
    CanvasRenderingContext2D.prototype.getImageData=function(x,y,w,h,...rest:any[]){
      const result=original.call(this,x,y,w,h,...rest);
      if(this.canvas.width===1100&&this.canvas.height===300&&w===1100&&h<300&&y===0){
        CanvasRenderingContext2D.prototype.getImageData=original;
        const delay=window.setTimeout;
        window.setTimeout=function(handler:any,ms?:number,...args:any[]){
          window.setTimeout=delay;
          (window as any).releasePaletteScan=()=>delay(handler,ms,...args);
          return 0;
        } as any;
      }
      return result;
    };
  });
  await page.locator('#auditFullMode').click();
  await expect.poll(()=>page.evaluate(()=>typeof (window as any).releasePaletteScan)).toBe('function');
  await expect(page.locator('#auditCancel')).toBeVisible();await expect(page.locator('#auditDownload')).toBeDisabled();await expect(page.locator('#auditUseColors')).toBeDisabled();
  await page.locator('#auditCancel').click();await page.evaluate(()=>(window as any).releasePaletteScan());
  await expect(page.locator('#auditStatus')).toContainText('cancelled. Preview report restored');
  expect(JSON.parse((await download(page,'#auditDownload','palette.full.qa-preview-palette.json')).toString())).toEqual(previewReport);
  await page.locator('#auditFullMode').click();await expect(page.locator('#paletteAuditScope')).toContainText('1100 × 300 full-resolution processed output');
  await expect(page.locator('#auditDownload')).toBeEnabled();await expect(page.locator('#auditIndexed')).toContainText('full output fits');
  expect(JSON.parse((await download(page,'#auditDownload','palette.full.qa-full-output-palette.json')).toString())).toEqual(expected);
  await expect(page.locator('#auditRGB')).toHaveText(String(expected.visibleColorCount));
  await expect(page.locator('#auditRGBA')).toHaveText(String(expected.rgbaCount));
  await page.locator('#paletteAudit').evaluate(e=>{e.scrollTop=0;});
  await page.screenshot({path:testInfo.outputPath('full-audit-desktop.png')});
  await page.locator('#auditPreviewMode').click();await expect(page.locator('#paletteAuditScope')).toContainText('rendered preview');
  expect(JSON.parse((await download(page,'#auditDownload','palette.full.qa-preview-palette.json')).toString())).toEqual(previewReport);
  await page.locator('#paletteAuditClose').click();
  expect(await page.locator('#outputCanvas').evaluate((el:HTMLCanvasElement)=>el.toDataURL())).toBe(preview);expect(await page.locator('#undo').isEnabled()).toBe(undoBefore);
  expect(await download(page,'#download','palette.full.qa-dithered.png')).toEqual(basePNG);
  await page.locator('#exportFormat').selectOption('indexed-png');await expect(page.locator('#status')).toContainText('Preview ready');
  const indexedBytes=await download(page,'#download','palette.full.qa-dithered.png');
  expect(indexedBytes[25]).toBe(3);
  const indexed=decodePNG(indexedBytes);expect(indexed.width).toBe(base.width);expect(indexed.height).toBe(base.height);expect(Buffer.from(indexed.data).equals(Buffer.from(base.data))).toBe(true);
  await page.locator('#paletteAuditOpen').click();await page.locator('#auditFullMode').click();
  await expect(page.locator('#paletteAuditScope')).toContainText('1100 × 300 full-resolution processed output');
  await page.locator('#auditUseColors').click();await expect(page.locator('#paletteAudit')).toBeHidden();
  await expect(page.locator('#status')).toContainText('Preview ready');
  await expect(page.locator('#paletteId option:checked')).toContainText('Full output colors');
  await expect(page.locator('#paletteCount')).toHaveText(expected.visibleColorCount+' colors');
  await page.locator('#undo').click();await expect(page.locator('#paletteId')).toHaveValue('pico-8');
  expect(errors).toEqual([]);
});

test.describe('mobile',()=>{
  test.use({viewport:{width:320,height:740},hasTouch:true});
  test('full audit reports actual RGBA overflow accurately, mobile scope and no implicit edit',async({page},testInfo)=>{
    await prepare(page,16,true);
    const base=decodePNG(await download(page,'#download','palette.full.qa-dithered.png')),expected=independentCounts(base);
    expect(expected.rgbaCount).toBeNull();
    const undo=await page.locator('#undo').isEnabled();
    await page.locator('#paletteAuditOpen').tap();await page.locator('#auditFullMode').tap();
    await expect(page.locator('#paletteAuditScope')).toContainText('1100 × 16 full-resolution');await expect(page.locator('#auditRGBA')).toHaveText('>256');
    await expect(page.locator('#auditIndexed')).toContainText('cannot be exported losslessly as indexed PNG');
    expect(JSON.parse((await download(page,'#auditDownload','palette.full.qa-full-output-palette.json')).toString())).toEqual(expected);
    expect(await page.locator('#paletteAudit').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
    await page.locator('#paletteAudit').evaluate(e=>{e.scrollTop=0;});
    await page.screenshot({path:testInfo.outputPath('full-audit-mobile.png')});
    await page.keyboard.press('Escape');await expect(page.locator('#paletteAudit')).toBeHidden();
    expect(await page.locator('#undo').isEnabled()).toBe(undo);await expect(page.locator('#sourceName')).toContainText('palette.full.qa.png');
    await page.locator('#paletteAuditOpen').tap();await expect(page.locator('#paletteAuditScope')).toContainText('rendered preview');
  });
});
