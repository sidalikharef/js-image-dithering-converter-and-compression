import {test,expect,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {decodePNG,encodeRgbaPNG} from '../../tools/cli/png.mjs';

function fixture(height=300,overflow=false){
  const width=1100,data=new Uint8ClampedArray(width*height*4),palette=[[255,0,77],[41,173,255],[0,228,54],[255,241,232]];
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const rgb=palette[(x+y)%4],alpha=overflow?(x*13+y)%256:[255,128,0,1,2,64][(Math.floor(x/4)+y)%6];
    data.set([...rgb,alpha],(y*width+x)*4);
  }
  return Buffer.from(encodeRgbaPNG({width,height,data}));
}
async function prepare(page:Page,height=300,overflow=false){
  await page.goto('/editor.html');
  await page.locator('#file').setInputFiles({name:'recolor.original.v2.png',mimeType:'image/png',buffer:fixture(height,overflow)});
  await expect(page.locator('#status')).toContainText('Preview ready');
  await page.locator('#resizePreset').selectOption('source');
  await page.locator('#grain').evaluate((e:HTMLInputElement)=>{e.value='1';e.dispatchEvent(new Event('input',{bubbles:true}));});
  await page.locator('#mode').selectOption('color');await page.locator('#paletteId').selectOption('pico-8');await page.locator('#exportFormat').selectOption('png');
  await expect(page.locator('#status')).toContainText('Preview ready');await expect(page.locator('#exportDimensions')).toHaveText('1100 × '+height);
}
async function download(page:Page,selector:string,name:string){
  const event=page.waitForEvent('download');await page.locator(selector).click();const file=await event;
  expect(file.suggestedFilename()).toBe(name);return readFileSync(await file.path());
}
function rgbHex(data:Uint8Array|Uint8ClampedArray,i:number){return '#'+Array.from(data.subarray(i,i+3)).map(n=>n.toString(16).padStart(2,'0')).join('').toUpperCase();}
function selectedLowAlpha(data:Uint8Array|Uint8ClampedArray){
  for(let i=0;i<data.length;i+=4)if(data[i+3]>0&&data[i+3]<=2)return rgbHex(data,i);
  throw new Error('Fixture lacks genuinely low-alpha pixels.');
}
async function openFull(page:Page,height:number){
  await page.locator('#paletteAuditOpen').click();await expect(page.locator('#auditRecolorPanel')).toBeHidden();
  await page.locator('#auditFullMode').click();
  await expect(page.locator('#paletteAuditScope')).toContainText('1100 × '+height+' full-resolution processed output');
  await expect(page.locator('#auditRecolorPanel')).toBeVisible();
  await page.locator('#auditRecolorPanel summary').click();
}
test('real separate indexed recolor preserves every exact unmatched RGBA and low-alpha replacement bytes, cancellation and stale audit',async({page},testInfo)=>{
  await page.setViewportSize({width:1440,height:900});
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  await prepare(page);
  const ordinary=await download(page,'#download','recolor.original.v2-dithered.png'),base=decodePNG(ordinary);
  const selected=selectedLowAlpha(base.data),target='#123456',preview=await page.locator('#outputCanvas').evaluate((e:HTMLCanvasElement)=>e.toDataURL());
  const undo=await page.locator('#undo').isEnabled();
  let expected=0,expectedPartial=0,expectedLow=0;
  for(let i=0;i<base.data.length;i+=4){if(base.data[i+3]&&rgbHex(base.data,i)===selected){expected++;if(base.data[i+3]!==255)expectedPartial++;if(base.data[i+3]<=2)expectedLow++;}}
  expect(expectedLow).toBeGreaterThan(0);
  let events=0;page.on('download',()=>events++);
  await openFull(page,300);
  await expect(page.locator('#recolorEligibility')).toContainText('Verified full output');
  await expect(page.locator('#recolorExport')).toBeDisabled();
  await page.locator('#recolorFrom').selectOption(selected);
  await page.locator('#recolorTo').fill(selected);await expect(page.locator('#recolorExport')).toBeDisabled();
  await page.locator('#recolorTo').fill('nope');await expect(page.locator('#recolorExport')).toBeDisabled();
  await page.locator('#recolorTo').fill(target);await expect(page.locator('#recolorExport')).toBeEnabled();
  await expect(page.locator('#recolorCount')).toContainText(expected.toLocaleString('en-US')+' exact matching pixels');
  await expect(page.locator('#recolorCount')).toContainText(expectedPartial.toLocaleString('en-US')+' partial-alpha pixels');
  await expect(page.locator('#recolorToSwatch')).toHaveCSS('background-color','rgb(18, 52, 86)');
  expect(events).toBe(0);
  // Pause at a real full-resolution read stripe's yield (not a synthetic data mutation).
  await page.evaluate(()=>{
    const original=CanvasRenderingContext2D.prototype.getImageData;
    CanvasRenderingContext2D.prototype.getImageData=function(x,y,w,h,...rest:any[]){
      const result=original.call(this,x,y,w,h,...rest);
      if(this.canvas.width===1100&&this.canvas.height===300&&w===1100&&h<300&&y===0){
        CanvasRenderingContext2D.prototype.getImageData=original;
        const delay=window.setTimeout;
        window.setTimeout=function(handler:any,ms?:number,...args:any[]){
          window.setTimeout=delay;(window as any).releaseRecolor=()=>delay(handler,ms,...args);return 0;
        } as any;
      }
      return result;
    };
  });
  await page.locator('#recolorExport').click();await expect.poll(()=>page.evaluate(()=>typeof (window as any).releaseRecolor)).toBe('function');
  await expect(page.locator('#recolorFrom')).toBeDisabled();await expect(page.locator('#auditUseColors')).toBeDisabled();
  await page.locator('#recolorCancel').click();await page.evaluate(()=>(window as any).releaseRecolor());
  await expect(page.locator('#recolorStatus')).toHaveText('Color replacement cancelled.');expect(events).toBe(0);
  const output=await download(page,'#recolorExport','recolor.original.v2-rgb-'+selected.slice(1)+'-to-123456.png');
  expect(output[25]).toBe(3);const after=decodePNG(output);expect([after.width,after.height]).toEqual([base.width,base.height]);
  let matched=0,low=0;
  for(let i=0;i<base.data.length;i+=4){
    const changed=base.data[i+3]>0&&rgbHex(base.data,i)===selected;
    if(after.data[i+3]!==base.data[i+3])throw new Error('Alpha changed at '+i);
    if(changed){
      matched++;if(base.data[i+3]<=2)low++;
      if(rgbHex(after.data,i)!==target)throw new Error('Exact replacement RGB lost at alpha '+base.data[i+3]);
    }else if(rgbHex(after.data,i)!==rgbHex(base.data,i))throw new Error('Unmatched RGB changed at '+i);
  }
  expect(matched).toBe(expected);expect(low).toBe(expectedLow);
  await expect(page.locator('#recolorStatus')).toContainText('Exported indexed PNG · '+expected.toLocaleString('en-US')+' exact matches');
  await page.locator('#recolorExport').scrollIntoViewIfNeeded();
  await page.screenshot({path:testInfo.outputPath('recolor-desktop.png')});
  await page.locator('#paletteAuditClose').click();
  expect(await page.locator('#outputCanvas').evaluate((e:HTMLCanvasElement)=>e.toDataURL())).toBe(preview);
  expect(await page.locator('#undo').isEnabled()).toBe(undo);
  expect(await download(page,'#download','recolor.original.v2-dithered.png')).toEqual(ordinary);
  await openFull(page,300);await page.locator('#recolorFrom').selectOption(selected);await page.locator('#recolorTo').fill(target);
  await page.locator('#grain').evaluate((e:HTMLInputElement)=>{e.value='2';e.dispatchEvent(new Event('input',{bubbles:true}));});
  await expect(page.locator('#paletteAudit')).toBeHidden();await expect(page.locator('#status')).toContainText('Preview ready');
  await page.locator('#paletteAuditOpen').click();await expect(page.locator('#auditRecolorPanel')).toBeHidden();
  expect(errors).toEqual([]);
});

test.describe('mobile',()=>{
  test.use({viewport:{width:320,height:740},hasTouch:true});
  test('mobile exact recolor exports local PNG, then rejects original RGBA overflow without loosening preflight',async({page},testInfo)=>{
    await prepare(page,16);
    await openFull(page,16);
    const first=await page.locator('#recolorFrom option').nth(1).getAttribute('value');
    await page.locator('#recolorFrom').selectOption(first!);await page.locator('#recolorTo').fill('#123456');
    await expect(page.locator('#recolorExport')).toBeEnabled();
    const result=decodePNG(await download(page,'#recolorExport','recolor.original.v2-rgb-'+first!.slice(1)+'-to-123456.png'));
    expect([result.width,result.height]).toEqual([1100,16]);
    expect(await page.locator('#paletteAudit').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
    await page.locator('#recolorExport').scrollIntoViewIfNeeded();
    await page.screenshot({path:testInfo.outputPath('recolor-mobile.png')});
    await page.keyboard.press('Escape');await expect(page.locator('#paletteAudit')).toBeHidden();
    await prepare(page,16,true);await openFull(page,16);
    await expect(page.locator('#auditRGBA')).toHaveText('>256');
    await expect(page.locator('#recolorEligibility')).toContainText('at most 256 distinct RGBA entries');
    await expect(page.locator('#recolorExport')).toBeDisabled();await expect(page.locator('#recolorFrom')).toBeDisabled();
    expect(await page.locator('#paletteAudit').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
  });
});
