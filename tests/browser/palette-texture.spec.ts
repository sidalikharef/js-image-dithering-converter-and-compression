import {test,expect,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {decodePNG} from '../../tools/cli/png.mjs';

const PICO=['#000000','#1D2B53','#7E2553','#008751','#AB5236','#5F574F','#C2C3C7','#FFF1E8','#FF004D','#FFA300','#FFEC27','#00E436','#29ADFF','#83769C','#FF77A8','#FFCCAA'];
const RGB332=Array.from({length:256},(_,i)=>'#'+[(i>>5&7)*255/7,(i>>2&7)*255/7,(i&3)*255/3].map(v=>Math.round(v).toString(16).padStart(2,'0')).join('').toUpperCase());
async function download(page:Page,selector:string,name:string){
  const event=page.waitForEvent('download');await page.locator(selector).click();const file=await event;
  expect(file.suggestedFilename()).toBe(name);return readFileSync(await file.path());
}
function verifyTexture(image:any,colors:string[],columns:number,cell:number){
  expect(image.width).toBe(columns*cell);expect(image.height).toBe(Math.ceil(colors.length/columns)*cell);
  const rgb=colors.map(h=>[parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16),255]);
  for(let y=0;y<image.height;y++)for(let x=0;x<image.width;x++){
    const index=Math.floor(y/cell)*columns+Math.floor(x/cell),expected=rgb[index]||[0,0,0,0],at=(y*image.width+x)*4;
    for(let c=0;c<4;c++)if(image.data[at+c]!==expected[c])throw Error(`Texture mismatch ${x},${y} channel ${c}: ${image.data[at+c]} != ${expected[c]}`);
  }
}
test('actual palette PNG exact ordered RGB cells, transparent unused grid, independent coordinates and no editor mutation',async({page},testInfo)=>{
  await page.setViewportSize({width:1440,height:900});
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/editor.html');await expect(page.locator('#placeholder')).toBeVisible();
  await page.locator('#mode').selectOption('color');await page.locator('#paletteId').selectOption('pico-8');
  const undo=await page.locator('#undo').isEnabled(),redo=await page.locator('#redo').isEnabled();
  await page.locator('#paletteTextureOpen').focus();await page.keyboard.press('Enter');await expect(page.locator('#paletteTextureDialog')).toBeVisible();
  await expect(page.locator('#paletteTextureName')).toHaveText('PICO-8');
  await page.locator('#paletteTextureCell').fill('8');await page.locator('#paletteTextureColumns').fill('5');
  await expect(page.locator('#paletteTextureDimensions')).toHaveText('40 × 32 px');
  await expect(page.locator('#paletteTextureGrid')).toHaveText('5 × 4 cells');
  await expect(page.locator('#paletteTexturePlan')).toContainText('4 transparent unused cells');
  const preview=await page.locator('#paletteTexturePreview').evaluate((c:HTMLCanvasElement)=>({width:c.width,height:c.height,data:[...c.getContext('2d')!.getImageData(0,0,c.width,c.height).data]}));
  verifyTexture(preview,PICO,5,8);
  await page.evaluate(()=>{
    const prev=HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob=function(cb,type,quality){
      if(this.width!==40||this.height!==32)return prev.call(this,cb,type,quality);
      const canvas=this;HTMLCanvasElement.prototype.toBlob=prev;(window as any).releaseTexture=()=>prev.call(canvas,cb,type,quality);
    };
  });
  let downloads=0;page.on('download',()=>downloads++);
  await page.locator('#paletteTexturePNG').click();await expect.poll(()=>page.evaluate(()=>typeof (window as any).releaseTexture)).toBe('function');
  await expect(page.locator('#paletteTextureCell')).toBeDisabled();
  await page.locator('#paletteTextureCancel').click();await page.evaluate(()=>(window as any).releaseTexture());
  await expect(page.locator('#paletteTextureStatus')).toHaveText('Palette texture cancelled.');expect(downloads).toBe(0);
  const png=decodePNG(await download(page,'#paletteTexturePNG','pico-8-texture-grid-8px.png'));
  verifyTexture(png,PICO,5,8);expect([...png.data]).toEqual(preview.data);
  const map=JSON.parse((await download(page,'#paletteTextureJSON','pico-8-texture-grid-8px.json')).toString('utf8'));
  expect(map.paletteName).toBe('PICO-8');expect(map.scope).toBe('opaque-srgb-palette-texture');expect(map.order).toBe('row-major-zero-based');
  expect([map.width,map.height,map.unusedCells]).toEqual([40,32,4]);
  expect(map.entries).toEqual(PICO.map((hex,index)=>({index,hex,x:index%5*8,y:Math.floor(index/5)*8,width:8,height:8})));
  await page.screenshot({path:testInfo.outputPath('texture-desktop.png')});
  await page.locator('#paletteTextureColumns').fill('0');await expect(page.locator('#paletteTexturePNG')).toBeDisabled();
  await page.locator('#paletteTextureLayout').selectOption('horizontal');await expect(page.locator('#paletteTextureColumnsControl')).toBeHidden();
  await page.locator('#paletteTextureCell').fill('1');await expect(page.locator('#paletteTextureDimensions')).toHaveText('16 × 1 px');
  verifyTexture(decodePNG(await download(page,'#paletteTexturePNG','pico-8-texture-horizontal-1px.png')),PICO,16,1);
  await page.locator('#paletteTextureLayout').selectOption('vertical');await page.locator('#paletteTextureCell').fill('2');
  verifyTexture(decodePNG(await download(page,'#paletteTexturePNG','pico-8-texture-vertical-2px.png')),PICO,1,2);
  await page.locator('#paletteTextureCell').fill('0');await expect(page.locator('#paletteTextureJSON')).toBeDisabled();
  await page.locator('#paletteTextureClose').click();await expect(page.locator('#paletteId')).toHaveValue('pico-8');await expect(page.locator('#mode')).toHaveValue('color');
  expect(await page.locator('#undo').isEnabled()).toBe(undo);expect(await page.locator('#redo').isEnabled()).toBe(redo);
  // Verify the longest permitted texture is actually exported, not just planned.
  await page.locator('#paletteId').selectOption('rgb332');await page.locator('#paletteTextureOpen').click();
  await page.locator('#paletteTextureLayout').selectOption('horizontal');await page.locator('#paletteTextureCell').fill('32');
  await expect(page.locator('#paletteTextureDimensions')).toHaveText('8192 × 32 px');
  verifyTexture(decodePNG(await download(page,'#paletteTexturePNG','rgb332-texture-horizontal-32px.png')),RGB332,256,32);
  await page.setViewportSize({width:320,height:740});
  expect(await page.locator('#paletteTextureDialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
  expect(await page.locator('#paletteTextureViewport').evaluate(e=>{e.scrollLeft=e.scrollWidth;return e.scrollWidth>e.clientWidth&&e.scrollLeft>0;})).toBe(true);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.locator('#paletteTextureClose').click();expect(errors).toEqual([]);
});
test.describe('mobile',()=>{
  test.use({viewport:{width:320,height:740},hasTouch:true});
  test('320px texture exact one-pixel strip and JSON, responsive scroll, no implicit palette edit',async({page},testInfo)=>{
    await page.goto('/editor.html');await expect(page.locator('#undo')).toBeDisabled();await page.locator('#paletteTextureOpen').tap();
    await expect(page.locator('#paletteTextureName')).toHaveText('Black and White');
    await page.locator('#paletteTextureLayout').selectOption('horizontal');await page.locator('#paletteTextureCell').fill('1');
    verifyTexture(decodePNG(await download(page,'#paletteTexturePNG','black-and-white-texture-horizontal-1px.png')),['#000000','#FFFFFF'],2,1);
    const json=JSON.parse((await download(page,'#paletteTextureJSON','black-and-white-texture-horizontal-1px.json')).toString('utf8'));
    expect(json.entries).toEqual([{index:0,hex:'#000000',x:0,y:0,width:1,height:1},{index:1,hex:'#FFFFFF',x:1,y:0,width:1,height:1}]);
    expect(await page.locator('#paletteTextureDialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
    await page.keyboard.press('Escape');await expect(page.locator('#paletteTextureDialog')).toBeHidden();
    await expect(page.locator('#mode')).toHaveValue('monochrome');await expect(page.locator('#undo')).toBeDisabled();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    // Capture a genuine colorful selected palette on the same mobile viewport.
    await page.locator('#mode').selectOption('color');await page.locator('#paletteId').selectOption('pico-8');
    const undo=await page.locator('#undo').isEnabled();
    await page.locator('#paletteTextureOpen').tap();await page.locator('#paletteTextureLayout').selectOption('grid');
    await page.locator('#paletteTextureColumns').fill('5');await page.locator('#paletteTextureCell').fill('8');
    const grid=decodePNG(await download(page,'#paletteTexturePNG','pico-8-texture-grid-8px.png'));verifyTexture(grid,PICO,5,8);
    await page.screenshot({path:testInfo.outputPath('texture-mobile.png')});
    await page.keyboard.press('Escape');await expect(page.locator('#paletteTextureDialog')).toBeHidden();
    await expect(page.locator('#paletteId')).toHaveValue('pico-8');expect(await page.locator('#undo').isEnabled()).toBe(undo);
  });
});
