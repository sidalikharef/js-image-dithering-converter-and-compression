import {test,expect,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {encodeRgbaPNG,decodePNG} from '../../tools/cli/png.mjs';

function fixture(width=32,height=24){
  const data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const color=x<8&&y<8?[240,240,240,255]:((x+y)%5===0?[0,0,0,0]:(x>=12&&x<=20&&y>=5&&y<=18)?[199,243,27,255]:[44,54,66,255]);
    data.set(color,(y*width+x)*4);
  }
  return encodeRgbaPNG({width,height,data});
}
async function load(page:Page,w=32,h=24){
  await page.goto('/editor.html');
  await expect(page.locator('#pixelGridToggle')).toBeDisabled();
  await page.locator('#file').setInputFiles({name:'grid-original.png',mimeType:'image/png',buffer:Buffer.from(fixture(w,h))});
  await expect(page.locator('#status')).toContainText('Preview ready');
  await page.locator('#resizePreset').selectOption('source');
  await expect(page.locator('#status')).toContainText(`Preview ready · ${w} × ${h}`);
}
async function imageBytes(page:Page){
  return page.evaluate(()=>['originalCanvas','outputCanvas'].map(id=>(document.getElementById(id) as HTMLCanvasElement).toDataURL()));
}
async function download(page:Page){
  const event=page.waitForEvent('download');await page.locator('#download').click();
  return readFileSync(await (await event).path());
}
async function aligned(page:Page,id:string,canvasId:string){
  const geometry=await page.evaluate(({id,canvasId})=>{
    const overlay=document.getElementById(id)!,canvas=document.getElementById(canvasId) as HTMLCanvasElement;
    const a=overlay.getBoundingClientRect(),b=canvas.getBoundingClientRect(),style=getComputedStyle(overlay);
    return {aligned:['x','y','width','height'].every(k=>Math.abs(a[k as keyof DOMRect] as number-(b[k as keyof DOMRect] as number))<.01),
      stepX:parseFloat(style.getPropertyValue('--pixel-step-x')),stepY:parseFloat(style.getPropertyValue('--pixel-step-y')),
      actualX:b.width/canvas.width,actualY:b.height/canvas.height,pointer:style.pointerEvents};
  },{id,canvasId});
  expect(geometry.aligned).toBe(true);expect(geometry.stepX).toBeCloseTo(geometry.actualX,5);expect(geometry.stepY).toBeCloseTo(geometry.actualY,5);expect(geometry.pointer).toBe('none');
}
test('exact preview grid in all view modes, real screenshots and immutable pixel/export bytes',async({page},testInfo)=>{
  await page.setViewportSize({width:1440,height:900});
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await load(page);
  await page.locator('#exportFormat').selectOption('png');
  await expect(page.locator('#status')).toContainText('Preview ready');
  const bytes=await imageBytes(page),before=await download(page);
  expect(decodePNG(before)).toMatchObject({width:32,height:24});
  await page.locator('#pixelGridToggle').click();await expect(page.locator('#pixelGridStatus')).toContainText('400% or higher');
  await expect(page.locator('#pixelGridOutput')).toBeHidden();
  await page.locator('#zoomPreset').selectOption('2');await expect(page.locator('#zoomValue')).toHaveText('200%');await expect(page.locator('#pixelGridOutput')).toBeHidden();
  await page.locator('#zoomPreset').selectOption('4');await expect(page.locator('#zoomValue')).toHaveText('400%');
  await expect(page.locator('#pixelGridOutput')).toBeVisible();await aligned(page,'pixelGridOutput','outputCanvas');
  await page.locator('#zoomIn').click();await expect(page.locator('#zoomValue')).toHaveText('500%');await expect(page.locator('#zoomPreset')).toHaveValue('custom');
  await aligned(page,'pixelGridOutput','outputCanvas');
  await page.locator('#zoomIn').click();await aligned(page,'pixelGridOutput','outputCanvas');
  await page.locator('[data-view="original"]').click();await page.locator('#zoomPreset').selectOption('8');
  await expect(page.locator('#pixelGridOriginal')).toBeVisible();await expect(page.locator('#pixelGridOutput')).toBeHidden();await aligned(page,'pixelGridOriginal','originalCanvas');
  const gridShot=decodePNG(await page.locator('#canvasStage').screenshot());
  await page.locator('#pixelGridToggle').click();
  const noGridShot=decodePNG(await page.locator('#canvasStage').screenshot());
  const pixel=(img:any,x:number,y:number)=>Array.from(img.data.slice((y*img.width+x)*4,(y*img.width+x)*4+3));
  // Uniform light block: overlay changes real screenshot boundary columns/rows
  // at 8-pixel spacing, not the exact cell centers or underlying canvas bytes.
  for(const x of [8,16,24,32]){expect(pixel(gridShot,x,4)).not.toEqual(pixel(noGridShot,x,4));expect(pixel(gridShot,x+4,4)).toEqual(pixel(noGridShot,x+4,4));}
  for(const y of [8,16,24,32]){expect(pixel(gridShot,4,y)).not.toEqual(pixel(noGridShot,4,y));expect(pixel(gridShot,4,y+4)).toEqual(pixel(noGridShot,4,y+4));}
  await page.locator('#pixelGridToggle').click();
  await page.locator('[data-view="compare"]').click();await expect(page.locator('#pixelGridOutput')).toBeVisible();await expect(page.locator('#pixelGridOriginal')).toBeHidden();
  await aligned(page,'pixelGridOutput','outputCanvas');
  await page.locator('#compare').fill('30');await aligned(page,'pixelGridOutput','outputCanvas');
  await page.locator('#holdOriginal').focus();await page.keyboard.down('Space');
  await expect(page.locator('#pixelGridOriginal')).toBeVisible();await expect(page.locator('#pixelGridOutput')).toBeHidden();
  await page.keyboard.up('Space');await expect(page.locator('#pixelGridOutput')).toBeVisible();
  await page.locator('[data-view="side-by-side"]').click();await expect(page.locator('#pixelGridOriginal')).toBeVisible();await expect(page.locator('#pixelGridOutput')).toBeVisible();
  await aligned(page,'pixelGridOriginal','originalCanvas');await aligned(page,'pixelGridOutput','outputCanvas');
  await page.locator('#pixelInspect').click();
  await page.locator('#outputCanvas').click({position:{x:13*8+4,y:11*8+4}});
  await expect(page.locator('#pixelPosition')).toContainText('X 13 · Y 11');
  const marker=await page.locator('#pixelMarkerOutput').boundingBox(),canvas=await page.locator('#outputCanvas').boundingBox();
  expect(marker!.width).toBe(8);expect(marker!.height).toBe(8);
  expect(marker!.x).toBeCloseTo(canvas!.x+13*8,4);expect(marker!.y).toBeCloseTo(canvas!.y+11*8,4);
  await page.keyboard.press('ArrowRight');await expect(page.locator('#pixelPosition')).toContainText('X 14 · Y 11');
  await page.screenshot({path:testInfo.outputPath('grid-desktop.png')});
  expect(await imageBytes(page)).toEqual(bytes);expect(await download(page)).toEqual(before);
  await page.locator('#canvasStage').focus();await page.keyboard.press('2');await expect(page.locator('#zoomPreset')).toHaveValue('2');await expect(page.locator('#pixelGridOutput')).toBeHidden();
  await page.keyboard.press('4');await expect(page.locator('#pixelGridOutput')).toBeVisible();await page.keyboard.press('g');await expect(page.locator('#pixelGridOutput')).toBeHidden();
  await page.keyboard.press('8');await expect(page.locator('#zoomPreset')).toHaveValue('8');await page.keyboard.press('0');await expect(page.locator('#zoomPreset')).toHaveValue('fit');
  expect(errors).toEqual([]);
});

test.describe('mobile high DPI grid and pan',()=>{
  test.use({viewport:{width:320,height:740},deviceScaleFactor:2,hasTouch:true});
  test('grid stays aligned inside a panned 800% preview and touch inspector selects exact cells',async({page},testInfo)=>{
    await load(page,24,24);
    await page.locator('[data-view="original"]').tap();
    await page.locator('#zoomPreset').selectOption('8');
    await page.locator('#pixelGridToggle').tap();
    const active=decodePNG(await page.locator('#canvasStage').screenshot());
    await page.locator('#pixelGridToggle').tap();
    const inactive=decodePNG(await page.locator('#canvasStage').screenshot());
    expect(active.width).toBe(384);
    const at=(image:any,x:number,y:number)=>Array.from(image.data.slice((y*image.width+x)*4,(y*image.width+x)*4+3));
    for(const x of [16,32,48,64]){
      expect(at(active,x,8)).not.toEqual(at(inactive,x,8));
      expect(at(active,x+8,8)).toEqual(at(inactive,x+8,8));
    }
    await load(page,40,32);
    await page.locator('[data-view="processed"]').tap();
    await page.locator('#pixelGridToggle').tap();await page.locator('#zoomPreset').selectOption('8');
    await expect(page.locator('#pixelGridOutput')).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    expect(await page.evaluate(()=>window.devicePixelRatio)).toBe(2);
    await page.locator('#canvasWrap').evaluate(e=>{e.scrollLeft=60;e.scrollTop=34;});
    await aligned(page,'pixelGridOutput','outputCanvas');
    await page.locator('#pixelInspect').tap();
    const result=await page.evaluate(()=>{
      const canvas=document.getElementById('outputCanvas')!,wrap=document.getElementById('canvasWrap')!;
      const a=canvas.getBoundingClientRect(),b=wrap.getBoundingClientRect();
      const x=Math.max(0,Math.ceil((b.left-a.left)/8)+2),y=Math.max(0,Math.ceil((b.top-a.top)/8)+2);
      return {x,y,cx:a.left+x*8+4,cy:a.top+y*8+4};
    });
    await page.touchscreen.tap(result.cx,result.cy);await expect(page.locator('#pixelPosition')).toContainText('X '+result.x+' · Y '+result.y);
    await aligned(page,'pixelGridOutput','outputCanvas');
    await page.screenshot({path:testInfo.outputPath('grid-mobile.png')});
    await page.locator('#zoomPreset').selectOption('1');await expect(page.locator('#pixelGridOutput')).toBeHidden();
    await page.locator('#zoomPreset').selectOption('8');await expect(page.locator('#pixelGridOutput')).toBeVisible();
    await page.locator('#pixelGridToggle').tap();await expect(page.locator('#pixelGridOutput')).toBeHidden();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });
});
