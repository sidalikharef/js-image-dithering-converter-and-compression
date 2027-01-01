import {test,expect,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {decodePNG,encodeRgbaPNG} from '../../tools/cli/png.mjs';
function fixture(width=1030,height=32,art=false){
  const data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    if(art){
      const colors=[[29,43,83,255],[255,0,77,255],[0,228,54,255],[41,173,255,255]];
      const side=(x>=width/2?1:0)+(y>=height/2?2:0);
      const col=x===y||x+y===width-1?[255,241,232,255]:colors[side];
      data.set(col,(y*width+x)*4);
    }else{
      const k=(x+y*2)%6;
      const colors=[[17,29,43,0],[255,0,77,1],[41,173,255,2],[0,228,54,128],[255,241,232,255],[126,37,83,255]];
      data.set(colors[k],(y*width+x)*4);
    }
  }
  return Buffer.from(encodeRgbaPNG({width,height,data}));
}
async function prepare(page:Page,width=1030,height=32,art=false){
  await page.goto('/editor.html');await expect(page.locator('#texturePaddingOpen')).toBeDisabled();
  await page.locator('#file').setInputFiles({name:'wrapped.tile.png',mimeType:'image/png',buffer:fixture(width,height,art)});
  await expect(page.locator('#status')).toContainText('Preview ready');await page.locator('#resizePreset').selectOption('source');
  await page.locator('#grain').evaluate((e:HTMLInputElement)=>{e.value='1';e.dispatchEvent(new Event('input',{bubbles:true}));});
  await page.locator('#mode').selectOption('color');await page.locator('#paletteId').selectOption('pico-8');
  await page.locator('#exportFormat').selectOption('png');await expect(page.locator('#status')).toContainText('Preview ready');
  await expect(page.locator('#exportDimensions')).toHaveText(width+' × '+height);
}
async function download(page:Page,selector:string,name:string){
  const event=page.waitForEvent('download');await page.locator(selector).click();const file=await event;
  expect(file.suggestedFilename()).toBe(name);return readFileSync(await file.path());
}
function verifyPadding(base:any,result:any,padding:number,mode:string){
  expect([result.width,result.height]).toEqual([base.width+padding*2,base.height+padding*2]);
  const at=(n:number,extent:number)=>mode==='clamp'?Math.max(0,Math.min(extent-1,n-padding)):((n-padding)%extent+extent)%extent;
  for(let y=0;y<result.height;y++)for(let x=0;x<result.width;x++){
    const a=(at(y,base.height)*base.width+at(x,base.width))*4,b=(y*result.width+x)*4;
    for(let c=0;c<4;c++)if(result.data[b+c]!==base.data[a+c])throw Error(`Padding mismatch ${mode} at ${x},${y}, channel ${c}: ${result.data[b+c]} != ${base.data[a+c]}`);
  }
}
test('actual full-resolution clamp/wrap padding preserves exact original PNG RGBA including low alpha and cancel/guide do not affect normal export',async({page})=>{
  await page.setViewportSize({width:1440,height:900});const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await prepare(page);await expect(page.locator('#dimensions')).toContainText('1024 × 32 preview');
  const normal=await download(page,'#download','wrapped.tile-dithered.png'),base=decodePNG(normal);
  for(const alpha of [0,1,2,128,255])expect(base.data.some((v,i)=>i%4===3&&v===alpha)).toBe(true);
  const preview=await page.locator('#outputCanvas').evaluate((c:HTMLCanvasElement)=>c.toDataURL()),undo=await page.locator('#undo').isEnabled();
  await page.locator('#texturePaddingOpen').click();await expect(page.locator('#texturePaddingBase')).toHaveText('1030 × 32 px');
  await expect(page.locator('#texturePaddingDimensions')).toHaveText('1034 × 36 px');
  await page.evaluate(()=>{
    const prev=HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob=function(cb,type,quality){
      if(this.width!==1034||this.height!==36)return prev.call(this,cb,type,quality);
      const canvas=this;HTMLCanvasElement.prototype.toBlob=prev;(window as any).releasePadded=()=>prev.call(canvas,cb,type,quality);
    };
  });
  let downloads=0;page.on('download',()=>downloads++);
  await page.locator('#texturePaddingBuild').click();await expect.poll(()=>page.evaluate(()=>typeof (window as any).releasePadded)).toBe('function');
  await expect(page.locator('#texturePaddingSize')).toBeDisabled();
  await page.locator('#texturePaddingCancel').click();await page.evaluate(()=>(window as any).releasePadded());
  await expect(page.locator('#texturePaddingStatus')).toHaveText('Texture padding cancelled.');
  await expect(page.locator('#texturePaddingExport')).toBeDisabled();expect(downloads).toBe(0);
  for(const [padding,mode] of [[2,'clamp'],[4,'wrap']] as const){
    await page.locator('#texturePaddingSize').selectOption(String(padding));await page.locator('#texturePaddingMode').selectOption(mode);
    await expect(page.locator('#texturePaddingExport')).toBeDisabled();
    const before=downloads;await page.locator('#texturePaddingBuild').click();await expect(page.locator('#texturePaddingExport')).toBeEnabled();
    expect(downloads).toBe(before);
    await expect(page.locator('#texturePaddingGuide')).toBeVisible();
    await page.locator('#texturePaddingGuideToggle').uncheck();await expect(page.locator('#texturePaddingGuide')).toBeHidden();
    await expect(page.locator('#texturePaddingExport')).toBeEnabled();
    const padded=decodePNG(await download(page,'#texturePaddingExport',`wrapped.tile-pad-${padding}px-${mode}.png`));
    verifyPadding(base,padded,padding,mode);
    const count=padded.width*padded.height-base.width*base.height;
    await expect(page.locator('#texturePaddingResultInfo')).toContainText(count.toLocaleString('en-US')+' copied border pixels');
    await page.locator('#texturePaddingGuideToggle').check();
  }
  await page.locator('#texturePaddingClose').click();
  expect(await page.locator('#outputCanvas').evaluate((c:HTMLCanvasElement)=>c.toDataURL())).toBe(preview);
  expect(await page.locator('#undo').isEnabled()).toBe(undo);
  expect(await download(page,'#download','wrapped.tile-dithered.png')).toEqual(normal);expect(errors).toEqual([]);
});
test('padding greater than tiny source extent wraps periodically instead of scaling',async({page})=>{
  await prepare(page,1,3);const base=decodePNG(await download(page,'#download','wrapped.tile-dithered.png'));
  await page.locator('#texturePaddingOpen').click();await page.locator('#texturePaddingSize').selectOption('8');
  for(const mode of ['clamp','wrap']){
    await page.locator('#texturePaddingMode').selectOption(mode);await page.locator('#texturePaddingBuild').click();
    await expect(page.locator('#texturePaddingExport')).toBeEnabled();
    const result=decodePNG(await download(page,'#texturePaddingExport',`wrapped.tile-pad-8px-${mode}.png`));
    verifyPadding(base,result,8,mode);
  }
});
test('actual small texture wrap preview, original-boundary guide and mobile download',async({page},testInfo)=>{
  await page.setViewportSize({width:1440,height:900});await prepare(page,16,16,true);
  const base=decodePNG(await download(page,'#download','wrapped.tile-dithered.png'));
  await page.locator('#texturePaddingOpen').click();await page.locator('#texturePaddingMode').selectOption('wrap');await page.locator('#texturePaddingSize').selectOption('3');
  await page.locator('#texturePaddingBuild').click();await expect(page.locator('#texturePaddingExport')).toBeEnabled();
  await page.screenshot({path:testInfo.outputPath('padding-desktop.png')});
  await page.setViewportSize({width:320,height:740});
  expect(await page.locator('#texturePaddingDialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
  verifyPadding(base,decodePNG(await download(page,'#texturePaddingExport','wrapped.tile-pad-3px-wrap.png')),3,'wrap');
  await page.screenshot({path:testInfo.outputPath('padding-mobile.png')});
  await page.keyboard.press('Escape');await expect(page.locator('#texturePaddingDialog')).toBeHidden();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
