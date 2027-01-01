import {test,expect,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {decodePNG,encodeRgbaPNG} from '../../tools/cli/png.mjs';

function fixture(width:number,height:number,kind:string){
  const data=new Uint8ClampedArray(width*height*4);
  if(kind==='transparent')for(let i=0;i<width*height;i++)data.set([17,29,43,0],i*4);
  else if(kind==='opaque')for(let i=0;i<width*height;i++)data.set([29,43,83,255],i*4);
  else if(kind==='art'){
    const colors=[[0,0,0,0],[29,43,83,255],[41,173,255,255],[255,241,232,255],[255,0,77,255]];
    const pattern=['0000000000000000','0000000000000000','0000000000000000','0000011111000000','0000122222100000','0001223232210000','0001222222210000','0001224442210000','0000122222100000','0000011111000000','0000000000000000','0000000000000000'];
    for(let y=0;y<height;y++)for(let x=0;x<width;x++)data.set(colors[Number(pattern[y]?.[x]??0)],(y*width+x)*4);
  }else{
    for(let y=2;y<height-3;y++)for(let x=5;x<width-8;x++){
      const colors=[[255,0,77,1],[41,173,255,2],[0,228,54,128],[255,241,232,255],[126,37,83,255]];
      data.set(colors[(x+y*2)%5],(y*width+x)*4);
    }
  }
  return Buffer.from(encodeRgbaPNG({width,height,data}));
}
async function prepare(page:Page,width:number,height:number,kind='pattern',path='/editor.html'){
  await page.goto(path);await expect(page.locator('#alphaTrimOpen')).toBeDisabled();
  await page.locator('#file').setInputFiles({name:'alpha.sprite.png',mimeType:'image/png',buffer:fixture(width,height,kind)});
  await expect(page.locator('#status')).toContainText('Preview ready');await page.locator('#resizePreset').selectOption('source');
  await page.locator('#grain').evaluate((e:HTMLInputElement)=>{e.value='1';e.dispatchEvent(new Event('input',{bubbles:true}));});
  await page.locator('#mode').selectOption('color');await page.locator('#paletteId').selectOption('pico-8');
  if(kind==='art')await page.locator('#strength').evaluate((e:HTMLInputElement)=>{e.value='0';e.dispatchEvent(new Event('input',{bubbles:true}));});
  await page.locator('#exportFormat').selectOption('png');await expect(page.locator('#status')).toContainText('Preview ready');await expect(page.locator('#exportDimensions')).toHaveText(width+' × '+height);
}
async function download(page:Page,selector:string,name:string){
  const event=page.waitForEvent('download');await page.locator(selector).click();const file=await event;expect(file.suggestedFilename()).toBe(name);return readFileSync(await file.path());
}
function bounds(base:any){
  const xx:number[]=[],yy:number[]=[];
  for(let y=0;y<base.height;y++)for(let x=0;x<base.width;x++)if(base.data[(y*base.width+x)*4+3]>0){xx.push(x);yy.push(y);}
  if(!xx.length)return null;const x=Math.min(...xx),y=Math.min(...yy);return {x,y,width:Math.max(...xx)-x+1,height:Math.max(...yy)-y+1};
}
function verify(base:any,out:any,manifest:any){
  const rect=bounds(base);expect(manifest).toMatchObject({schemaVersion:1,scope:'alpha-bounds-processed-rgba',source:{width:base.width,height:base.height},empty:rect===null,contentRect:rect,stored:{width:out.width,height:out.height},offset:rect?{x:rect.x,y:rect.y}:null});
  if(!rect){expect([out.width,out.height]).toEqual([1,1]);expect([...out.data]).toEqual([0,0,0,0]);return;}
  expect([out.width,out.height]).toEqual([rect.width,rect.height]);const reconstruction=new Uint8ClampedArray(base.data.length);
  for(let y=0;y<out.height;y++)for(let x=0;x<out.width;x++){
    const from=((y+rect.y)*base.width+x+rect.x)*4,to=(y*out.width+x)*4;
    for(let c=0;c<4;c++)if(out.data[to+c]!==base.data[from+c])throw Error('exact crop RGBA mismatch '+x+','+y+' channel '+c);
    reconstruction.set(out.data.slice(to,to+4),from);
  }
  for(let i=0;i<base.data.length;i+=4){
    if(reconstruction[i+3]!==base.data[i+3])throw Error('alpha reconstruction mismatch '+i);
    if(base.data[i+3])for(let c=0;c<4;c++)if(reconstruction[i+c]!==base.data[i+c])throw Error('visible reconstruction mismatch '+i);
  }
}
test('actual full-resolution alpha trim includes alpha 1, exact crop and reconstruction offsets, cancellation and normal export unchanged',async({page})=>{
  await page.setViewportSize({width:1440,height:900});const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await prepare(page,1030,12);
  await expect(page.locator('#dimensions')).toContainText('1024 × 12 preview');const original=await download(page,'#download','alpha.sprite-dithered.png'),base=decodePNG(original);
  for(const alpha of [0,1,2,128,255])expect(base.data.some((v,i)=>i%4===3&&v===alpha)).toBe(true);
  const preview=await page.locator('#outputCanvas').evaluate((c:HTMLCanvasElement)=>c.toDataURL()),undo=await page.locator('#undo').isEnabled();
  await page.locator('#alphaTrimOpen').click();await expect(page.locator('#alphaTrimBase')).toHaveText('1030 × 12 px');
  await page.evaluate(()=>{const original=Response.prototype.arrayBuffer;Response.prototype.arrayBuffer=function(){
    if(!document.getElementById('alphaTrimStatus')?.textContent?.includes('Encoding exact'))return original.call(this);
    const response=this;Response.prototype.arrayBuffer=original;
    return new Promise((resolve,reject)=>{(window as any).releaseAlphaTrim=()=>original.call(response).then(resolve,reject);});
  };});
  let count=0;page.on('download',()=>count++);
  await page.locator('#alphaTrimBuild').click();await expect.poll(()=>page.evaluate(()=>typeof (window as any).releaseAlphaTrim)).toBe('function');await page.locator('#alphaTrimCancel').click();await page.evaluate(()=>(window as any).releaseAlphaTrim());
  await expect(page.locator('#alphaTrimStatus')).toHaveText('Alpha trim cancelled.');await expect(page.locator('#alphaTrimExport')).toBeDisabled();expect(count).toBe(0);
  await page.locator('#alphaTrimBuild').click();await expect(page.locator('#alphaTrimExport')).toBeEnabled();expect(count).toBe(0);
  await expect(page.locator('#alphaTrimGuide')).toBeVisible();await page.locator('#alphaTrimGuideToggle').uncheck();await expect(page.locator('#alphaTrimGuide')).toBeHidden();
  const out=decodePNG(await download(page,'#alphaTrimExport','alpha.sprite-alpha-trim.png')),manifest=JSON.parse((await download(page,'#alphaTrimJSON','alpha.sprite-alpha-trim.json')).toString());verify(base,out,manifest);
  expect(manifest.contentRect).toEqual({x:5,y:2,width:1017,height:7});await expect(page.locator('#alphaTrimOrigin')).toHaveText('5, 2 px');
  await page.locator('#alphaTrimClose').click();expect(await page.locator('#outputCanvas').evaluate((c:HTMLCanvasElement)=>c.toDataURL())).toBe(preview);expect(await page.locator('#undo').isEnabled()).toBe(undo);
  expect(await download(page,'#download','alpha.sprite-dithered.png')).toEqual(original);expect(errors).toEqual([]);
});
test('all-transparent canonical empty placeholder and fully opaque identity exact; stale result closes on queued settings change',async({page})=>{
  for(const kind of ['transparent','opaque']){
    await prepare(page,7,5,kind);const base=decodePNG(await download(page,'#download','alpha.sprite-dithered.png'));await page.locator('#alphaTrimOpen').click();await page.locator('#alphaTrimBuild').click();await expect(page.locator('#alphaTrimExport')).toBeEnabled();
    const out=decodePNG(await download(page,'#alphaTrimExport','alpha.sprite-alpha-trim.png')),manifest=JSON.parse((await download(page,'#alphaTrimJSON','alpha.sprite-alpha-trim.json')).toString());verify(base,out,manifest);
    if(kind==='transparent'){expect(manifest.empty).toBe(true);await expect(page.locator('#alphaTrimGuide')).toBeHidden();await expect(page.locator('#alphaTrimResultInfo')).toContainText('Canonical transparent 1 × 1 PNG');}
    else{expect(manifest.empty).toBe(false);expect(manifest.contentRect).toEqual({x:0,y:0,width:7,height:5});}
    const state=await page.locator('#mode').evaluate((select:HTMLSelectElement)=>{
      select.value='monochrome';select.dispatchEvent(new Event('input',{bubbles:true}));
      return {status:document.getElementById('status')!.textContent,open:(document.getElementById('alphaTrimDialog') as HTMLDialogElement).open,disabled:(document.getElementById('alphaTrimExport') as HTMLButtonElement).disabled};
    });expect(state).toEqual({status:'Preview updating…',open:false,disabled:true});await expect(page.locator('#status')).toContainText('Preview ready');
  }
});
test('actual source/trim visual comparison with original pixel-art fixture and downloaded reconstruction offset',async({page},testInfo)=>{
  await page.setViewportSize({width:1440,height:900});await prepare(page,16,12,'art');const base=decodePNG(await download(page,'#download','alpha.sprite-dithered.png'));
  await page.locator('#alphaTrimOpen').click();await page.locator('#alphaTrimBuild').click();await expect(page.locator('#alphaTrimExport')).toBeEnabled();const out=decodePNG(await download(page,'#alphaTrimExport','alpha.sprite-alpha-trim.png')),manifest=JSON.parse((await download(page,'#alphaTrimJSON','alpha.sprite-alpha-trim.json')).toString());verify(base,out,manifest);
  await page.screenshot({path:testInfo.outputPath('alpha-trim-desktop.png')});
});
test.describe('high-DPI offline mobile trim',()=>{
  test.use({viewport:{width:320,height:740},hasTouch:true,deviceScaleFactor:2});
  test('offline local trim via launcher, actual exact PNG and JSON, no horizontal overflow',async({page,context},testInfo)=>{
    await prepare(page,16,12,'art','/dist/playground/');await expect(page.locator('#offlineStatus')).toContainText('Offline ready',{timeout:20000});await context.setOffline(true);
    const base=decodePNG(await download(page,'#download','alpha.sprite-dithered.png'));await page.locator('#toolLauncherOpen').tap();await page.locator('#toolLauncherSearch').fill('single image trim');await page.locator('[data-tool-id="alphaTrimOpen"]').tap();
    await page.locator('#alphaTrimBuild').tap();await expect(page.locator('#alphaTrimExport')).toBeEnabled();
    const out=decodePNG(await download(page,'#alphaTrimExport','alpha.sprite-alpha-trim.png')),manifest=JSON.parse((await download(page,'#alphaTrimJSON','alpha.sprite-alpha-trim.json')).toString());verify(base,out,manifest);
    expect(await page.locator('#alphaTrimDialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await page.locator('#alphaTrimOutputPreview').scrollIntoViewIfNeeded();await page.screenshot({path:testInfo.outputPath('alpha-trim-mobile.png')});
  });
});
test('unsupported deflate disables exact alpha trim but retains normal PNG export',async({page})=>{
  await page.addInitScript(()=>Object.defineProperty(window,'CompressionStream',{value:undefined,configurable:true}));await prepare(page,16,12,'art');
  await page.locator('#alphaTrimOpen').click();await expect(page.locator('#alphaTrimBuild')).toBeDisabled();await expect(page.locator('#alphaTrimPlan')).toContainText('Local deflate support is unavailable');await page.locator('#alphaTrimClose').click();
  expect(decodePNG(await download(page,'#download','alpha.sprite-dithered.png')).width).toBe(16);
});
