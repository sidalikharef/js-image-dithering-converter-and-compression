import {test,expect,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {decodePNG,encodeRgbaPNG} from '../../tools/cli/png.mjs';

function makeFixture(width=1030,height=32){
  const data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const k=(x+y*2)%5;
    const color=k===0?[255,0,77,255]:k===1?[41,173,255,128]:k===2?[0,228,54,64]:k===3?[0,0,0,0]:[255,241,232,255];
    data.set(color,(y*width+x)*4);
  }
  return Buffer.from(encodeRgbaPNG({width,height,data}));
}
async function prepare(page:Page){
  await page.goto('/editor.html');
  await expect(page.locator('#upscaleOpen')).toBeDisabled();
  await page.locator('#file').setInputFiles({name:'local.sprite.v2.png',mimeType:'image/png',buffer:makeFixture()});
  await expect(page.locator('#status')).toContainText('Preview ready');
  await page.locator('#resizePreset').selectOption('source');
  await page.locator('#grain').evaluate((e:HTMLInputElement)=>{e.value='1';e.dispatchEvent(new Event('input',{bubbles:true}));});
  await page.locator('#mode').selectOption('color');await page.locator('#paletteId').selectOption('pico-8');
  await page.locator('#exportFormat').selectOption('png');
  await expect(page.locator('#status')).toContainText('Preview ready');
  await expect(page.locator('#exportDimensions')).toHaveText('1030 × 32');
  await expect(page.locator('#dimensions')).toContainText('1024 × 32 preview');
}
async function download(page:Page,selector:string,name:string){
  const event=page.waitForEvent('download');await page.locator(selector).click();const file=await event;
  expect(file.suggestedFilename()).toBe(name);
  return readFileSync(await file.path());
}
function exactBlocks(base:any,scaled:any,factor:number){
  expect(scaled.width).toBe(base.width*factor);expect(scaled.height).toBe(base.height*factor);
  for(let y=0;y<scaled.height;y++)for(let x=0;x<scaled.width;x++){
    const a=(y*scaled.width+x)*4,b=(Math.floor(y/factor)*base.width+Math.floor(x/factor))*4;
    for(let c=0;c<4;c++)if(scaled.data[a+c]!==base.data[b+c])
      throw new Error('RGBA replication mismatch at '+x+','+y+', channel '+c+': '+scaled.data[a+c]+' !== '+base.data[b+c]);
  }
}
test('actual full-resolution lossless PNG upscale matches every base RGBA block, including alpha; normal export unchanged',async({page},testInfo)=>{
  await page.setViewportSize({width:1440,height:900});
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  await prepare(page);
  const normal=await download(page,'#download','local.sprite.v2-dithered.png');
  const base=decodePNG(normal);expect(base.width).toBe(1030);expect(base.height).toBe(32);
  expect(base.data.some((v,i)=>i%4===3&&v===0)).toBe(true);
  expect(base.data.some((v,i)=>i%4===3&&v===255)).toBe(true);
  expect(base.data.some((v,i)=>i%4===3&&v>0&&v<255)).toBe(true);
  const preview=await page.locator('#outputCanvas').evaluate((e:HTMLCanvasElement)=>e.toDataURL());
  const undoBefore=await page.locator('#undo').isEnabled();
  let events=0;page.on('download',()=>events++);
  await page.locator('#upscaleOpen').click();await expect(page.locator('#upscaleBase')).toHaveText('1030 × 32 px');
  await expect(page.locator('#upscaleDimensions')).toHaveText('4120 × 128 px');expect(events).toBe(0);
  await page.locator('#upscaleFactor').selectOption('8');
  await expect(page.locator('#upscaleDimensions')).toHaveText('Outside limits');await expect(page.locator('#upscaleExport')).toBeDisabled();
  await expect(page.locator('#upscalePlan')).toContainText('8,192 px');
  await page.locator('#upscaleFactor').selectOption('3');
  await expect(page.locator('#upscaleDimensions')).toHaveText('3090 × 96 px');
  // Delay the real next scaled PNG encoder (not base processing) so the
  // actual UI cancel path must discard its eventual output and allow retry.
  await page.evaluate(()=>{
    const original=HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob=function(callback,type,quality){
      if(this.width!==3090||this.height!==96){return original.call(this,callback,type,quality);}
      const canvas=this;HTMLCanvasElement.prototype.toBlob=original;
      (window as any).releaseUpscale=()=>original.call(canvas,callback,type,quality);
    };
  });
  await page.locator('#upscaleExport').click();
  await expect.poll(()=>page.evaluate(()=>typeof (window as any).releaseUpscale)).toBe('function');
  await expect(page.locator('#upscaleCancel')).toBeVisible();await expect(page.locator('#upscaleFactor')).toBeDisabled();
  await page.locator('#upscaleCancel').click();await page.evaluate(()=>(window as any).releaseUpscale());
  await expect(page.locator('#upscaleStatus')).toHaveText('Upscale cancelled.');expect(events).toBe(0);
  for(const factor of [2,3,7]){
    await page.locator('#upscaleFactor').selectOption(String(factor));
    const upscaled=decodePNG(await download(page,'#upscaleExport','local.sprite.v2-upscaled-'+factor+'x.png'));
    exactBlocks(base,upscaled,factor);
    await expect(page.locator('#upscaleStatus')).toContainText('Exported '+1030*factor+' × '+32*factor+' PNG');
  }
  expect(events).toBe(3);
  await page.screenshot({path:testInfo.outputPath('upscale-desktop.png')});
  await page.locator('#upscaleClose').click();
  await expect(page.locator('#exportDimensions')).toHaveText('1030 × 32');await expect(page.locator('#sourceName')).toContainText('local.sprite.v2.png');
  expect(await page.locator('#outputCanvas').evaluate((e:HTMLCanvasElement)=>e.toDataURL())).toBe(preview);
  expect(await page.locator('#undo').isEnabled()).toBe(undoBefore);
  expect(await download(page,'#download','local.sprite.v2-dithered.png')).toEqual(normal);
  expect(errors).toEqual([]);
});

test.describe('mobile',()=>{
  test.use({viewport:{width:320,height:740},hasTouch:true});
  test('320px upscale bounds, accessible controls, exact PNG download and Escape without source mutation',async({page},testInfo)=>{
    await prepare(page);
    await page.locator('#upscaleOpen').tap();
    await page.locator('#upscaleFactor').selectOption('8');await expect(page.locator('#upscaleExport')).toBeDisabled();
    expect(await page.locator('#upscaleDialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
    await page.locator('#upscaleFactor').selectOption('2');await expect(page.locator('#upscaleExport')).toBeEnabled();
    const result=decodePNG(await download(page,'#upscaleExport','local.sprite.v2-upscaled-2x.png'));
    expect([result.width,result.height]).toEqual([2060,64]);
    await expect(page.locator('#upscaleStatus')).toContainText('Exported 2060 × 64 PNG');
    await page.locator('#upscaleDialog').evaluate(e=>{e.scrollTop=e.scrollHeight;});
    await page.screenshot({path:testInfo.outputPath('upscale-mobile.png')});
    await page.keyboard.press('Escape');await expect(page.locator('#upscaleDialog')).toBeHidden();
    await expect(page.locator('#sourceName')).toContainText('local.sprite.v2.png');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });
});
