import {test,expect,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {encodeRgbaPNG} from '../../tools/cli/png.mjs';
const pixels=new Uint8ClampedArray(48*16*4),colors=[[255,0,77,255],[0,228,54,255],[41,173,255,255]];
for(let y=0;y<16;y++)for(let x=0;x<48;x++){
  const local=x%16,n=Math.floor(x/16);if(local>=4&&local<12&&y>=3&&y<13)pixels.set(colors[n],(y*48+x)*4);
  if((local===6||local===9)&&y>=5&&y<7)pixels.set([255,241,232,255],(y*48+x)*4);
}
const png=encodeRgbaPNG({width:48,height:16,data:pixels});
async function prepare(page:Page,offline=false){
  if(!offline)await page.goto('/editor.html');
  await page.locator('#file').setInputFiles({name:'collision-sprites.png',mimeType:'image/png',buffer:png});await expect(page.locator('#status')).toContainText('Preview ready');
  await page.locator('#width').fill('48');await page.locator('#width').press('Tab');await page.locator('#grain').evaluate((e:HTMLInputElement)=>{e.value='1';e.dispatchEvent(new Event('input',{bubbles:true}));});
  await page.locator('#mode').selectOption('color');await page.locator('#paletteId').selectOption('pico-8');await expect(page.locator('#spriteOpen')).toBeEnabled();
  await page.locator('#toolLauncherOpen').click();await page.locator('#toolLauncherSearch').fill('sprite hitbox');await page.locator('[data-tool-id="spriteOpen"]').click();
  await expect(page.locator('#spriteWidth')).toBeEnabled();await page.locator('#spriteWidth').fill('16');await page.locator('#spriteHeight').fill('16');await expect(page.locator('#spriteSummary')).toContainText('3 frames of 16 × 16 px');
}
async function download(page:Page,id:string,name:string){const event=page.waitForEvent('download');await page.locator(id).click();const item=await event;expect(item.suggestedFilename()).toBe(name);return readFileSync(await item.path());}
async function coords(page:Page,values:number[]){for(const [i,id] of ['X','Y','Width','Height'].entries())await expect(page.locator('#spriteHitbox'+id)).toHaveValue(String(values[i]));}

test('manual complete-frame hitboxes exact drag/keyboard/numeric and null overrides, separate JSON, byte-identical existing ZIP/APNG and pivots',async({page},testInfo)=>{
  await page.setViewportSize({width:1440,height:900});const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await prepare(page);
  const beforeZip=await download(page,'#spriteExport','collision-sprites-sprites.zip'),beforeApng=await download(page,'#apngExport','collision-sprites-animation.png');
  await page.locator('#spritePivotPanel summary').click();await page.locator('#spritePivotX').fill('4');const beforePivots=await download(page,'#spritePivotExport','collision-sprites-sprite-pivots.json');await page.locator('#spritePivotPanel summary').click();
  await page.locator('#spriteHitboxPanel summary').click();await expect(page.locator('#spriteHitboxControls')).toBeEnabled();await expect(page.locator('#spriteHitboxOverlay')).toBeHidden();await expect(page.locator('#spriteHitboxPosition')).toContainText('no hitbox');
  await page.locator('#spriteHitboxPreset').selectOption('full-frame');await coords(page,[0,0,16,16]);await expect(page.locator('#spriteHitboxOverlay')).toBeVisible();
  await page.locator('#spriteHitboxFrameSelect').selectOption('1');await page.locator('#spriteHitboxNone').click();await expect(page.locator('#spriteHitboxPosition')).toContainText('no hitbox');await expect(page.locator('#spriteHitboxOverlay')).toBeHidden();
  await page.locator('#spriteHitboxNext').click();await expect(page.locator('#spriteHitboxPosition')).toContainText('Frame 3 / 3');const canvas=page.locator('#spriteHitboxCanvas');await canvas.scrollIntoViewIfNeeded();const rect=await canvas.boundingBox();
  const point=(x:number,y:number)=>({x:rect!.x+rect!.width*(x+.5)/16,y:rect!.y+rect!.height*(y+.5)/16});const a=point(3,4),b=point(9,11);
  // A cancelled pointer drag restores the previous shared full-frame box.
  await canvas.evaluate(e=>e.addEventListener('pointerdown',ev=>{(window as any).hitboxPointerId=(ev as PointerEvent).pointerId;},{once:true}));
  await page.mouse.move(a.x,a.y);await page.mouse.down();await page.mouse.move(b.x,b.y,{steps:3});await expect(page.locator('#spriteHitboxExport')).toBeDisabled();
  const pointerId=await page.evaluate(()=>(window as any).hitboxPointerId);await canvas.dispatchEvent('pointercancel',{pointerId,pointerType:'mouse'});await page.mouse.up();await coords(page,[0,0,16,16]);await expect(page.locator('#spriteHitboxStatus')).toContainText('drag cancelled');
  await page.mouse.move(a.x,a.y);await page.mouse.down();await page.mouse.move(b.x,b.y,{steps:4});await expect(page.locator('#spriteHitboxExport')).toBeDisabled();await page.mouse.up();await coords(page,[3,4,7,8]);await expect(page.locator('#spriteHitboxExport')).toBeEnabled();
  await canvas.press('ArrowRight');await canvas.press('ArrowDown');await coords(page,[4,5,7,8]);await canvas.press('Shift+ArrowRight');await canvas.press('Shift+ArrowUp');await coords(page,[4,5,8,7]);
  expect(await page.locator('#spriteHitboxOverlay').evaluate((e:HTMLElement)=>[parseFloat(e.style.left),parseFloat(e.style.top),parseFloat(e.style.width),parseFloat(e.style.height)])).toEqual([25,31.25,50,43.75]);
  await page.locator('#spriteHitboxWidth').fill('20');await expect(page.locator('#spriteHitboxExport')).toBeDisabled();await expect(page.locator('#spriteHitboxOverlay')).toBeHidden();await page.locator('#spriteHitboxWidth').fill('8');await coords(page,[4,5,8,7]);
  await page.locator('#spriteHitboxPreset').selectOption('none');await coords(page,[4,5,8,7]);await page.locator('#spriteHitboxFrameSelect').selectOption('0');await expect(page.locator('#spriteHitboxOverlay')).toBeHidden();await page.locator('#spriteHitboxNext').click();await expect(page.locator('#spriteHitboxOverlay')).toBeHidden();await page.locator('#spriteHitboxNext').click();
  await expect(page.locator('#spriteHitboxPosition')).toContainText('box (4, 5) 8 × 7 px');
  const report=JSON.parse((await download(page,'#spriteHitboxExport','collision-sprites-sprite-hitboxes.json')).toString());expect(report.schemaVersion).toBe(1);expect(report.scope).toBe('sprite-complete-frame-hitboxes');expect(report.sharedPreset).toBe('none');expect(report.sharedHitbox).toBeNull();expect(report.overrideCount).toBe(2);
  expect(report.frames).toEqual([
    {frameIndex:0,frameNumber:1,filename:'frame-0001.png',row:0,column:0,rect:{x:0,y:0,width:16,height:16},hitbox:null,sheetHitbox:null,overridden:false},
    {frameIndex:1,frameNumber:2,filename:'frame-0002.png',row:0,column:1,rect:{x:16,y:0,width:16,height:16},hitbox:null,sheetHitbox:null,overridden:true},
    {frameIndex:2,frameNumber:3,filename:'frame-0003.png',row:0,column:2,rect:{x:32,y:0,width:16,height:16},hitbox:{x:4,y:5,width:8,height:7},sheetHitbox:{x:36,y:5,width:8,height:7},overridden:true}]);
  await page.locator('#spriteHitboxPanel').scrollIntoViewIfNeeded();await page.screenshot({path:testInfo.outputPath('sprite-hitbox-desktop.png')});
  expect((await download(page,'#spriteExport','collision-sprites-sprites.zip')).equals(beforeZip)).toBe(true);expect((await download(page,'#apngExport','collision-sprites-animation.png')).equals(beforeApng)).toBe(true);
  await page.locator('#spritePivotPanel summary').click();expect((await download(page,'#spritePivotExport','collision-sprites-sprite-pivots.json')).equals(beforePivots)).toBe(true);
  await page.locator('#spriteHitboxShared').click();await expect(page.locator('#spriteHitboxOverlay')).toBeHidden();await expect(page.locator('#spriteHitboxSummary')).toContainText('1 explicit no-hitbox');
  await page.locator('#spriteWidth').fill('24');await expect(page.locator('#spriteHitboxSummary')).toContainText('0 explicit no-hitbox');await expect(page.locator('#spriteHitboxStatus')).toContainText('old individual hitbox overrides were cleared');
  await page.locator('#spriteWidth').fill('0');await expect(page.locator('#spriteHitboxExport')).toBeDisabled();await page.locator('#spriteWidth').fill('16');await expect(page.locator('#spriteHitboxExport')).toBeEnabled();
  await page.locator('#spriteClose').click();expect(errors).toEqual([]);
});

test.describe('mobile offline high DPI',()=>{
  test.use({viewport:{width:320,height:740},hasTouch:true,deviceScaleFactor:2});
  test('320px offline real tap gives exact 1×1 collision box, numeric expansion and no source edits',async({page,context},testInfo)=>{
    await page.goto('/dist/playground/');await expect(page.locator('#offlineStatus')).toContainText('Offline ready',{timeout:20000});await context.setOffline(true);await page.reload();await prepare(page,true);
    await page.locator('#spriteHitboxPanel summary').tap();await page.locator('#spriteHitboxFrameSelect').selectOption('1');const canvas=page.locator('#spriteHitboxCanvas'),rect=await canvas.boundingBox();
    await canvas.tap({position:{x:Math.round(rect!.width*4.5/16),y:Math.round(rect!.height*3.5/16)}});await coords(page,[4,3,1,1]);
    await page.locator('#spriteHitboxWidth').fill('8');await page.locator('#spriteHitboxHeight').fill('10');await coords(page,[4,3,8,10]);
    const report=JSON.parse((await download(page,'#spriteHitboxExport','collision-sprites-sprite-hitboxes.json')).toString());expect(report.frames[1].hitbox).toEqual({x:4,y:3,width:8,height:10});expect(report.frames[1].sheetHitbox).toEqual({x:20,y:3,width:8,height:10});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);expect(await page.locator('#spriteDialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
    await page.locator('#spriteDialog').evaluate(dialog=>{const item=dialog.querySelector('.sprite-hitbox-surface')!;dialog.scrollTop+=item.getBoundingClientRect().top-dialog.getBoundingClientRect().top-100;});await page.screenshot({path:testInfo.outputPath('sprite-hitbox-mobile.png')});
    await page.locator('#spriteHitboxReset').tap();await expect(page.locator('#spriteHitboxSummary')).toContainText('0 individual rectangles');await page.locator('#spriteClose').tap();await expect(page.locator('#spriteDialog')).toBeHidden();
  });
});
