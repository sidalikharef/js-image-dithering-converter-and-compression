import {test,expect,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {encodeRgbaPNG} from '../../tools/cli/png.mjs';
const frameColors=[[255,0,77,255],[0,228,54,255],[41,173,255,255]];
const pixels=new Uint8ClampedArray(48*16*4);
for(let y=0;y<16;y++)for(let x=0;x<48;x++){
  const local=x%16,n=Math.floor(x/16);if(local>=4&&local<12&&y>=3&&y<13)pixels.set(frameColors[n],(y*48+x)*4);
  if((local===6||local===9)&&y>=5&&y<7)pixels.set([255,241,232,255],(y*48+x)*4);
}
const png=encodeRgbaPNG({width:48,height:16,data:pixels});
async function prepare(page:Page,offline=false){
  if(!offline)await page.goto('/editor.html');
  await page.locator('#file').setInputFiles({name:'pivot-sprites.png',mimeType:'image/png',buffer:png});await expect(page.locator('#status')).toContainText('Preview ready');
  await page.locator('#width').fill('48');await page.locator('#width').press('Tab');await page.locator('#grain').evaluate((e:HTMLInputElement)=>{e.value='1';e.dispatchEvent(new Event('input',{bubbles:true}));});
  await page.locator('#mode').selectOption('color');await page.locator('#paletteId').selectOption('pico-8');await expect(page.locator('#spriteOpen')).toBeEnabled();
  await page.locator('#toolLauncherOpen').click();await page.locator('#toolLauncherSearch').fill('sprite pivot');await page.locator('[data-tool-id="spriteOpen"]').click();
  await expect(page.locator('#spriteWidth')).toBeEnabled();await page.locator('#spriteWidth').fill('16');await page.locator('#spriteHeight').fill('16');await expect(page.locator('#spriteSummary')).toContainText('3 frames of 16 × 16 px');
}
async function fileDownload(page:Page,id:string,name:string){const event=page.waitForEvent('download');await page.locator(id).click();const result=await event;expect(result.suggestedFilename()).toBe(name);return readFileSync(await result.path());}
async function pivotCoordinates(page:Page,x:number,y:number){await expect(page.locator('#spritePivotX')).toHaveValue(String(x));await expect(page.locator('#spritePivotY')).toHaveValue(String(y));}

test('actual sprite frame pivot coordinates, shared preset/override keyboard and pointer, separate JSON, unchanged complete ZIP and APNG, grid invalidation',async({page},testInfo)=>{
  await page.setViewportSize({width:1440,height:900});const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await prepare(page);const beforeZip=await fileDownload(page,'#spriteExport','pivot-sprites-sprites.zip'),beforeApng=await fileDownload(page,'#apngExport','pivot-sprites-animation.png');
  await page.locator('#spritePivotPanel summary').click();await expect(page.locator('#spritePivotControls')).toBeEnabled();await pivotCoordinates(page,7,7);
  await page.locator('#spritePivotPreset').selectOption('bottom-center');await pivotCoordinates(page,7,15);
  await page.locator('#spritePivotFrameSelect').selectOption('1');await expect(page.locator('#spritePivotPosition')).toContainText('Frame 2 / 3');
  const canvas=page.locator('#spritePivotCanvas');const preview=await canvas.evaluate((e:HTMLCanvasElement)=>[...e.getContext('2d')!.getImageData(5,4,1,1).data]);expect(preview).toEqual(frameColors[1]);
  const rect=await canvas.boundingBox();await canvas.click({position:{x:Math.round(rect!.width*2.5/16),y:Math.round(rect!.height*3.5/16)}});await pivotCoordinates(page,2,3);
  await canvas.press('ArrowRight');await canvas.press('ArrowDown');await pivotCoordinates(page,3,4);
  expect(await page.locator('#spritePivotMarker').evaluate((e:HTMLElement)=>[parseFloat(e.style.left),parseFloat(e.style.top)])).toEqual([21.875,28.125]);
  await page.locator('#spritePivotX').fill('16');await expect(page.locator('#spritePivotExport')).toBeDisabled();await expect(page.locator('#spritePivotMarker')).toBeHidden();await page.locator('#spritePivotX').fill('15');await page.locator('#spritePivotY').fill('0');await pivotCoordinates(page,15,0);
  await page.locator('#spritePivotNext').click();await pivotCoordinates(page,7,15);await page.locator('#spritePivotX').fill('0');await pivotCoordinates(page,0,15);
  await page.locator('#spritePivotPreset').selectOption('top-left');await pivotCoordinates(page,0,15);await page.locator('#spritePivotFrameSelect').selectOption('0');await pivotCoordinates(page,0,0);await page.locator('#spritePivotNext').click();await pivotCoordinates(page,15,0);
  const report=JSON.parse((await fileDownload(page,'#spritePivotExport','pivot-sprites-sprite-pivots.json')).toString());expect(report.schemaVersion).toBe(1);expect(report.scope).toBe('sprite-complete-frame-pivots');expect(report.sheet).toEqual({width:48,height:16});expect(report.sharedPreset).toBe('top-left');expect(report.sharedPivot).toEqual({x:0,y:0});expect(report.overrideCount).toBe(2);
  expect(report.frames).toEqual([
    {frameIndex:0,frameNumber:1,filename:'frame-0001.png',row:0,column:0,rect:{x:0,y:0,width:16,height:16},pivot:{x:0,y:0},sheetPivot:{x:0,y:0},overridden:false},
    {frameIndex:1,frameNumber:2,filename:'frame-0002.png',row:0,column:1,rect:{x:16,y:0,width:16,height:16},pivot:{x:15,y:0},sheetPivot:{x:31,y:0},overridden:true},
    {frameIndex:2,frameNumber:3,filename:'frame-0003.png',row:0,column:2,rect:{x:32,y:0,width:16,height:16},pivot:{x:0,y:15},sheetPivot:{x:32,y:15},overridden:true}]);
  // Select a more illustrative interior marker for the genuine capture; the manifest above validates the exact edge cases.
  await page.locator('#spritePivotPreset').selectOption('bottom-center');await page.locator('#spritePivotX').fill('8');await page.locator('#spritePivotY').fill('11');
  await page.locator('#spritePivotPanel').scrollIntoViewIfNeeded();await page.screenshot({path:testInfo.outputPath('sprite-pivot-desktop.png')});
  expect((await fileDownload(page,'#spriteExport','pivot-sprites-sprites.zip')).equals(beforeZip)).toBe(true);
  expect((await fileDownload(page,'#apngExport','pivot-sprites-animation.png')).equals(beforeApng)).toBe(true);
  await page.locator('#spritePivotShared').click();await pivotCoordinates(page,7,15);await expect(page.locator('#spritePivotSummary')).toContainText('1 individual override');
  await page.locator('#spriteWidth').fill('24');await expect(page.locator('#spriteSummary')).toContainText('2 frames');await expect(page.locator('#spritePivotSummary')).toContainText('0 individual overrides');await expect(page.locator('#spritePivotStatus')).toContainText('old individual pivot overrides were cleared');await pivotCoordinates(page,11,15);
  await page.locator('#spriteWidth').fill('0');await expect(page.locator('#spritePivotExport')).toBeDisabled();await page.locator('#spriteWidth').fill('16');await expect(page.locator('#spritePivotExport')).toBeEnabled();
  await page.locator('#spriteClose').click();await expect(page.locator('#spriteDialog')).toBeHidden();expect(errors).toEqual([]);
});

test.describe('mobile offline high DPI',()=>{
  test.use({viewport:{width:320,height:740},hasTouch:true,deviceScaleFactor:2});
  test('320px offline actual touch pixel center and original-frame JSON, no image edits',async({page,context},testInfo)=>{
    await page.goto('/dist/playground/');await expect(page.locator('#offlineStatus')).toContainText('Offline ready',{timeout:20000});await context.setOffline(true);await page.reload();await prepare(page,true);
    await page.locator('#spritePivotPanel summary').tap();await page.locator('#spritePivotFrameSelect').selectOption('2');const canvas=page.locator('#spritePivotCanvas'),rect=await canvas.boundingBox();
    await canvas.tap({position:{x:Math.round(rect!.width*5.5/16),y:Math.round(rect!.height*6.5/16)}});await pivotCoordinates(page,5,6);
    const report=JSON.parse((await fileDownload(page,'#spritePivotExport','pivot-sprites-sprite-pivots.json')).toString());expect(report.frames[2].pivot).toEqual({x:5,y:6});expect(report.frames[2].sheetPivot).toEqual({x:37,y:6});expect(report.overrideCount).toBe(1);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);expect(await page.locator('#spriteDialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
    await page.locator('#spriteDialog').evaluate(dialog=>{const item=dialog.querySelector('.sprite-pivot-surface')!;dialog.scrollTop+=item.getBoundingClientRect().top-dialog.getBoundingClientRect().top-100;});await page.screenshot({path:testInfo.outputPath('sprite-pivot-mobile.png')});
    await page.locator('#spritePivotReset').tap();await expect(page.locator('#spritePivotSummary')).toContainText('0 individual overrides');await page.locator('#spriteClose').tap();await expect(page.locator('#spriteDialog')).toBeHidden();
  });
});
