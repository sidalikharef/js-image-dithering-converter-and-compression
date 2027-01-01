import {test,expect,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {decodePNG,encodeRgbaPNG} from '../../tools/cli/png.mjs';

function createFixture(width:number,height:number,art=false){
  const data=new Uint8ClampedArray(width*height*4),swatches=[[29,43,83,0],[255,0,77,1],[41,173,255,2],[0,228,54,128],[255,241,232,255],[126,37,83,255]];
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    if(!art)data.set(swatches[(x+y*2)%6],(y*width+x)*4);
    else {
      const edge=Math.min(x,y,width-1-x,height-1-y),corner=(x<2||x>=width-2)&&(y<2||y>=height-2);
      const color=corner?[0,0,0,0]:edge===0?[29,43,83,255]:edge===1?[255,241,232,255]:edge===2?[0,228,54,255]:edge===3?[41,173,255,255]:[29,43,83,255];
      data.set(color,(y*width+x)*4);
    }
  }
  return Buffer.from(encodeRgbaPNG({width,height,data}));
}
async function prepare(page:Page,width:number,height:number,art=false,path='/editor.html'){
  await page.goto(path);
  await expect(page.locator('#nineSliceOpen')).toBeDisabled();
  await page.locator('#file').setInputFiles({name:'panel.ui.png',mimeType:'image/png',buffer:createFixture(width,height,art)});
  await expect(page.locator('#status')).toContainText('Preview ready');await page.locator('#resizePreset').selectOption('source');
  await page.locator('#grain').evaluate((e:HTMLInputElement)=>{e.value='1';e.dispatchEvent(new Event('input',{bubbles:true}));});
  await page.locator('#mode').selectOption('color');await page.locator('#paletteId').selectOption('pico-8');
  if(art)await page.locator('#strength').evaluate((e:HTMLInputElement)=>{e.value='0';e.dispatchEvent(new Event('input',{bubbles:true}));});
  await page.locator('#exportFormat').selectOption('png');
  await expect(page.locator('#status')).toContainText('Preview ready');await expect(page.locator('#exportDimensions')).toHaveText(width+' × '+height);
}
async function download(page:Page,selector:string,name:string){
  const event=page.waitForEvent('download');await page.locator(selector).click();const file=await event;expect(file.suggestedFilename()).toBe(name);return readFileSync(await file.path());
}
async function setGeometry(page:Page,left:number,right:number,top:number,bottom:number,width:number,height:number){
  for(const [id,value] of Object.entries({Left:left,Right:right,Top:top,Bottom:bottom,Width:width,Height:height}))await page.locator('#nineSlice'+id).fill(String(value));
}
function verify(base:any,out:any,left:number,right:number,top:number,bottom:number,width:number,height:number){
  expect([out.width,out.height]).toEqual([width,height]);
  // Independent coordinate construction from fixed ranges and central
  // destination cell centers; each actual independently decoded PNG byte checked.
  function coords(src:number,dst:number,l:number,r:number){
    const central=Array.from({length:dst-l-r},(_,i)=>l+Math.floor((i+.5)*(src-l-r)/(dst-l-r)));
    return [...Array.from({length:l},(_,i)=>i),...central,...Array.from({length:r},(_,i)=>src-r+i)];
  }
  const xx=coords(base.width,width,left,right),yy=coords(base.height,height,top,bottom);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const a=(yy[y]*base.width+xx[x])*4,b=(y*width+x)*4;
    for(let c=0;c<4;c++)if(out.data[b+c]!==base.data[a+c])throw Error('Nine-slice exact RGBA mismatch '+x+','+y+' channel '+c+': '+out.data[b+c]+' != '+base.data[a+c]);
  }
}
test('actual full processed source nine-slice exact RGBA, asymmetric stretch/shrink, fixed corners, metadata, invalid and cancelled actions preserve normal export',async({page})=>{
  await page.setViewportSize({width:1440,height:900});const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await prepare(page,1030,9);await expect(page.locator('#dimensions')).toContainText('1024 × 9 preview');
  const original=await download(page,'#download','panel.ui-dithered.png'),base=decodePNG(original);
  for(const alpha of [0,1,2,128,255])expect(base.data.some((v,i)=>i%4===3&&v===alpha)).toBe(true);
  const preview=await page.locator('#outputCanvas').evaluate((c:HTMLCanvasElement)=>c.toDataURL()),undo=await page.locator('#undo').isEnabled();
  await page.locator('#nineSliceOpen').click();await expect(page.locator('#nineSliceBase')).toHaveText('1030 × 9 px');
  await setGeometry(page,2,3,1,2,5,7);await expect(page.locator('#nineSliceBuild')).toBeDisabled();await expect(page.locator('#nineSlicePlan')).toContainText('Target must leave');
  await page.locator('#nineSliceWidth').fill('');await expect(page.locator('#nineSliceBuild')).toBeDisabled();
  await setGeometry(page,2,3,1,2,1044,7);
  await page.evaluate(()=>{
    const read=Response.prototype.arrayBuffer;
    Response.prototype.arrayBuffer=function(){
      if(!document.querySelector('#nineSliceStatus')?.textContent?.includes('Encoding exact lossless'))return read.call(this);
      Response.prototype.arrayBuffer=read;const response=this;
      return new Promise((resolve,reject)=>{(window as any).releaseNineSlice=()=>read.call(response).then(resolve,reject);});
    };
  });
  let count=0;page.on('download',()=>count++);
  await page.locator('#nineSliceBuild').click();await expect.poll(()=>page.evaluate(()=>typeof (window as any).releaseNineSlice)).toBe('function');
  await expect(page.locator('#nineSliceLeft')).toBeDisabled();await page.locator('#nineSliceCancel').click();await page.evaluate(()=>(window as any).releaseNineSlice());
  await expect(page.locator('#nineSliceStatus')).toHaveText('Nine-slice cancelled.');await expect(page.locator('#nineSliceExport')).toBeDisabled();expect(count).toBe(0);
  for(const g of [[2,3,1,2,1044,7],[0,0,0,0,33,5],[2,3,1,2,1030,9]]){
    const [l,r,t,b,w,h]=g;await setGeometry(page,l,r,t,b,w,h);
    await expect(page.locator('#nineSliceJSON')).toBeDisabled();
    const before=count;await page.locator('#nineSliceBuild').click();await expect(page.locator('#nineSliceExport')).toBeEnabled();expect(count).toBe(before);
    await expect(page.locator('#nineSlicePreviews')).toBeVisible();await page.locator('#nineSliceGuides').uncheck();await expect(page.locator('.nine-slice-guide').first()).toBeHidden();
    const output=decodePNG(await download(page,'#nineSliceExport','panel.ui-nine-slice-'+w+'x'+h+'.png'));verify(base,output,l,r,t,b,w,h);
    const manifest=JSON.parse((await download(page,'#nineSliceJSON','panel.ui-nine-slice-'+w+'x'+h+'.json')).toString());
    expect(manifest).toMatchObject({schemaVersion:1,scope:'nine-slice-processed-rgba',source:{width:1030,height:9},target:{width:w,height:h},margins:{left:l,right:r,top:t,bottom:b}});
    expect(manifest.targetRectangles[8]).toEqual({region:'bottom-right',x:w-r,y:h-b,width:r,height:b});
    expect(manifest.targetRectangles[4]).toEqual({region:'middle-center',x:l,y:t,width:w-l-r,height:h-t-b});
    expect(manifest.sourceRectangles[4]).toEqual({region:'middle-center',x:l,y:t,width:1030-l-r,height:9-t-b});
    await page.locator('#nineSliceGuides').check();
  }
  await page.locator('#nineSliceClose').click();expect(await page.locator('#outputCanvas').evaluate((c:HTMLCanvasElement)=>c.toDataURL())).toBe(preview);
  expect(await page.locator('#undo').isEnabled()).toBe(undo);expect(await download(page,'#download','panel.ui-dithered.png')).toEqual(original);
  // A source/settings update while the result is open must invalidate its
  // exact snapshot and close the tool, not leave an export from an old revision.
  await page.locator('#nineSliceOpen').click();await setGeometry(page,2,3,1,2,1044,7);
  await page.locator('#nineSliceBuild').click();await expect(page.locator('#nineSliceExport')).toBeEnabled();
  const invalidated=await page.locator('#mode').evaluate((select:HTMLSelectElement)=>{
    select.value='monochrome';select.dispatchEvent(new Event('input',{bubbles:true}));
    return {status:document.getElementById('status')!.textContent,open:(document.getElementById('nineSliceDialog') as HTMLDialogElement).open,disabled:(document.getElementById('nineSliceExport') as HTMLButtonElement).disabled};
  });
  expect(invalidated).toEqual({status:'Preview updating…',open:false,disabled:true});
  await expect(page.locator('#status')).toContainText('Preview ready');await page.locator('#nineSliceOpen').click();await expect(page.locator('#nineSliceExport')).toBeDisabled();await page.locator('#nineSliceClose').click();
  expect(errors).toEqual([]);
});
test('desktop actual pixel UI border comparison, guides and independent downloaded PNG',async({page},testInfo)=>{
  await page.setViewportSize({width:1440,height:900});await prepare(page,16,16,true);
  const base=decodePNG(await download(page,'#download','panel.ui-dithered.png'));await page.locator('#nineSliceOpen').click();
  await setGeometry(page,4,4,4,4,48,24);await page.locator('#nineSliceBuild').click();await expect(page.locator('#nineSliceExport')).toBeEnabled();
  verify(base,decodePNG(await download(page,'#nineSliceExport','panel.ui-nine-slice-48x24.png')),4,4,4,4,48,24);
  await expect(page.locator('.nine-slice-guide').first()).toBeVisible();await page.screenshot({path:testInfo.outputPath('nine-slice-desktop.png')});
});
test.describe('320px high-DPI offline',()=>{
  test.use({viewport:{width:320,height:740},hasTouch:true,deviceScaleFactor:2});
  test('actual offline nine-slice via keyboard-searchable launcher, exact PNG and JSON, 320px geometry',async({page,context},testInfo)=>{
    await prepare(page,16,16,true,'/dist/playground/');
    await expect(page.locator('#offlineStatus')).toContainText('Offline ready',{timeout:20000});await context.setOffline(true);
    const base=decodePNG(await download(page,'#download','panel.ui-dithered.png'));
    await page.locator('#toolLauncherOpen').tap();await page.locator('#toolLauncherSearch').fill('nine slice button');await page.locator('[data-tool-id="nineSliceOpen"]').tap();
    await expect(page.locator('#nineSliceDialog')).toBeVisible();await setGeometry(page,4,4,4,4,48,24);
    await page.locator('#nineSliceBuild').tap();await expect(page.locator('#nineSliceExport')).toBeEnabled();
    expect(await page.locator('#nineSliceDialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    verify(base,decodePNG(await download(page,'#nineSliceExport','panel.ui-nine-slice-48x24.png')),4,4,4,4,48,24);
    const map=JSON.parse((await download(page,'#nineSliceJSON','panel.ui-nine-slice-48x24.json')).toString());expect(map.targetRectangles[4]).toEqual({region:'middle-center',x:4,y:4,width:40,height:16});
    await page.locator('#nineSliceOutputPreview').scrollIntoViewIfNeeded();await page.screenshot({path:testInfo.outputPath('nine-slice-mobile.png')});
  });
});
test('unsupported local deflate disables exact nine-slice result without affecting normal export',async({page})=>{
  await page.addInitScript(()=>{Object.defineProperty(window,'CompressionStream',{value:undefined,configurable:true});});
  await prepare(page,16,16,true);await page.locator('#nineSliceOpen').click();await expect(page.locator('#nineSliceBuild')).toBeDisabled();await expect(page.locator('#nineSlicePlan')).toContainText('deflate support is unavailable');
  await page.locator('#nineSliceClose').click();expect(decodePNG(await download(page,'#download','panel.ui-dithered.png')).width).toBe(16);
});

test('tiny source and extreme legal aspect ratio use zero margins and bounded display without changing exact output',async({page})=>{
  await page.setViewportSize({width:320,height:740});await prepare(page,1,3);
  const base=decodePNG(await download(page,'#download','panel.ui-dithered.png'));await page.locator('#nineSliceOpen').click();
  await expect(page.locator('#nineSliceLeft')).toHaveValue('0');await setGeometry(page,0,0,0,0,1,8192);
  await page.locator('#nineSliceBuild').click();await expect(page.locator('#nineSliceExport')).toBeEnabled();
  const frame=await page.locator('#nineSliceOutputPreview').boundingBox();expect(frame!.height).toBeLessThanOrEqual(421);expect(await page.locator('#nineSliceDialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
  verify(base,decodePNG(await download(page,'#nineSliceExport','panel.ui-nine-slice-1x8192.png')),0,0,0,0,1,8192);
});
