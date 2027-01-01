import {test,expect,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {decodePNG} from '../../tools/cli/png.mjs';

const M2=[[0,2],[3,1]];
const M4=[[0,8,2,10],[12,4,14,6],[3,11,1,9],[15,7,13,5]];
const M8=[[0,48,12,60,3,51,15,63],[32,16,44,28,35,19,47,31],[8,56,4,52,11,59,7,55],[40,24,36,20,43,27,39,23],[2,50,14,62,1,49,13,61],[34,18,46,30,33,17,45,29],[10,58,6,54,9,57,5,53],[42,26,38,22,41,25,37,21]];
async function download(page:Page,selector:string,name:string){
  const event=page.waitForEvent('download');await page.locator(selector).click();const file=await event;
  expect(file.suggestedFilename()).toBe(name);return readFileSync(await file.path());
}
function verifyTile(image:any,matrix:number[][],count:number,px:number,py:number,scale:number,fg:number[],bg:number[]){
  const n=matrix.length;expect([image.width,image.height]).toEqual([n*scale,n*scale]);
  let chosen=0;
  for(let y=0;y<image.height;y++)for(let x=0;x<image.width;x++){
    const active=matrix[(Math.floor(y/scale)+py)%n][(Math.floor(x/scale)+px)%n]<count;if(active)chosen++;
    const expected=active?fg:bg,at=(y*image.width+x)*4;
    for(let c=0;c<4;c++)if(image.data[at+c]!==expected[c])throw Error(`Tile mismatch ${x},${y} channel ${c}: ${image.data[at+c]} != ${expected[c]}`);
  }
  expect(chosen).toBe(count*scale*scale);
}
async function canvasData(page:Page,selector:string){return page.locator(selector).evaluate((c:HTMLCanvasElement)=>({width:c.width,height:c.height,data:[...c.getContext('2d')!.getImageData(0,0,c.width,c.height).data]}));}
test('source-independent exact Bayer rank/phase/coverage, transparent RGBA tile, periodic repeat, separate JSON and real cancellation',async({page},testInfo)=>{
  await page.setViewportSize({width:1440,height:900});const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/editor.html');await expect(page.locator('#placeholder')).toBeVisible();await expect(page.locator('#undo')).toBeDisabled();
  await page.locator('#bayerPatternOpen').focus();await page.keyboard.press('Enter');await expect(page.locator('#bayerPatternDialog')).toBeVisible();
  await page.locator('#bayerPatternCoverage').fill('6');await page.locator('#bayerPatternPhaseX').selectOption('1');await page.locator('#bayerPatternPhaseY').selectOption('2');
  await page.locator('#bayerPatternScale').fill('3');await page.locator('#bayerPatternBackgroundMode').selectOption('transparent');
  await expect(page.locator('#bayerPatternBackgroundControl')).toBeHidden();
  await expect(page.locator('#bayerPatternDimensions')).toHaveText('12 × 12 px');await expect(page.locator('#bayerPatternPercent')).toHaveText('37.50%');
  await expect(page.locator('#bayerPatternPlan')).toContainText('6 foreground cells · 10 background cells · 3px per cell · phase 1, 2');
  const tile=await canvasData(page,'#bayerPatternTile'),fg=[199,243,27,255],bg=[0,0,0,0];
  verifyTile(tile,M4,6,1,2,3,fg,bg);
  const repeat=await canvasData(page,'#bayerPatternRepeat');expect([repeat.width,repeat.height]).toEqual([48,48]);
  for(let y=0;y<repeat.height;y++)for(let x=0;x<repeat.width;x++){
    const at=(y*repeat.width+x)*4,from=((y%tile.height)*tile.width+x%tile.width)*4;
    expect(repeat.data.slice(at,at+4)).toEqual(tile.data.slice(from,from+4));
  }
  await page.evaluate(()=>{
    const prev=HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob=function(cb,type,quality){
      if(this.width!==12||this.height!==12)return prev.call(this,cb,type,quality);
      const canvas=this;HTMLCanvasElement.prototype.toBlob=prev;(window as any).releaseBayer=()=>prev.call(canvas,cb,type,quality);
    };
  });
  let downloads=0;page.on('download',()=>downloads++);
  await page.locator('#bayerPatternPNG').click();await expect.poll(()=>page.evaluate(()=>typeof (window as any).releaseBayer)).toBe('function');
  await expect(page.locator('#bayerPatternCoverage')).toBeDisabled();
  await page.locator('#bayerPatternCancel').click();await page.evaluate(()=>(window as any).releaseBayer());
  await expect(page.locator('#bayerPatternStatus')).toHaveText('Ordered tile cancelled.');expect(downloads).toBe(0);
  const png=decodePNG(await download(page,'#bayerPatternPNG','ditherrune-bayer-4x4-6of16-p1-2-s3.png'));verifyTile(png,M4,6,1,2,3,fg,bg);expect([...png.data]).toEqual(tile.data);
  const manifest=JSON.parse((await download(page,'#bayerPatternJSON','ditherrune-bayer-4x4-6of16-p1-2-s3.json')).toString('utf8'));
  expect(manifest).toMatchObject({schemaVersion:1,scope:'ordered-bayer-pattern-tile',matrixSize:4,foregroundCells:6,totalCells:16,coverage:.375,phaseX:1,phaseY:2,pixelCellSize:3,foreground:'#C7F31B',backgroundMode:'transparent',background:null,width:12,height:12,matrix:M4});
  await page.screenshot({path:testInfo.outputPath('bayer-desktop.png')});
  await page.locator('#bayerPatternMatrix').selectOption('8');await expect(page.locator('#bayerPatternCoverage')).toHaveValue('24');
  await page.locator('#bayerPatternCoverage').fill('17');await page.locator('#bayerPatternPhaseX').selectOption('7');await page.locator('#bayerPatternPhaseY').selectOption('5');
  await page.locator('#bayerPatternScale').fill('16');await page.locator('#bayerPatternBackgroundMode').selectOption('opaque');
  await page.locator('#bayerPatternForeground').fill('#FF0000');await page.locator('#bayerPatternBackground').fill('#123456');
  await expect(page.locator('#bayerPatternDimensions')).toHaveText('128 × 128 px');await expect(page.locator('#bayerPatternPercent')).toHaveText('26.56%');
  verifyTile(decodePNG(await download(page,'#bayerPatternPNG','ditherrune-bayer-8x8-17of64-p7-5-s16.png')),M8,17,7,5,16,[255,0,0,255],[18,52,86,255]);
  await page.locator('#bayerPatternBackground').fill('#FF0000');await expect(page.locator('#bayerPatternStatus')).toContainText('uniformly colored');
  await page.locator('#bayerPatternCoverage').fill('65');await expect(page.locator('#bayerPatternPNG')).toBeDisabled();
  await page.locator('#bayerPatternCoverage').fill('');await expect(page.locator('#bayerPatternJSON')).toBeDisabled();
  await page.locator('#bayerPatternClose').click();await expect(page.locator('#mode')).toHaveValue('monochrome');await expect(page.locator('#undo')).toBeDisabled();
  await expect(page.locator('#placeholder')).toBeVisible();expect(errors).toEqual([]);
});
test.describe('mobile',()=>{
  test.use({viewport:{width:320,height:740},hasTouch:true});
  test('320px ordered tile picker/slider/phase, actual PNG and no implicit palette or source edit',async({page},testInfo)=>{
    await page.goto('/editor.html');await page.locator('#bayerPatternOpen').tap();
    await page.locator('#bayerPatternMatrix').selectOption('2');
    await page.locator('#bayerPatternCoverageSlider').evaluate((e:HTMLInputElement)=>{e.value='2';e.dispatchEvent(new Event('input',{bubbles:true}));});
    await expect(page.locator('#bayerPatternCoverage')).toHaveValue('2');
    await page.locator('#bayerPatternForegroundPalette').selectOption('#FFFFFF');
    await expect(page.locator('#bayerPatternForeground')).toHaveValue('#FFFFFF');
    await page.locator('#bayerPatternForegroundPicker').evaluate((e:HTMLInputElement)=>{e.value='#ff004d';e.dispatchEvent(new Event('input',{bubbles:true}));});
    await page.locator('#bayerPatternBackground').fill('#1D2B53');await page.locator('#bayerPatternPhaseX').selectOption('1');await page.locator('#bayerPatternScale').fill('2');
    const png=decodePNG(await download(page,'#bayerPatternPNG','ditherrune-bayer-2x2-2of4-p1-0-s2.png'));
    verifyTile(png,M2,2,1,0,2,[255,0,77,255],[29,43,83,255]);
    expect(await page.locator('#bayerPatternDialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
    await page.locator('.bayer-pattern-previews').evaluate(e=>{const dialog=document.getElementById('bayerPatternDialog')!;dialog.scrollTop+=e.getBoundingClientRect().top-dialog.getBoundingClientRect().top-80;});
    await page.screenshot({path:testInfo.outputPath('bayer-mobile.png')});
    await page.keyboard.press('Escape');await expect(page.locator('#bayerPatternDialog')).toBeHidden();
    await expect(page.locator('#mode')).toHaveValue('monochrome');await expect(page.locator('#undo')).toBeDisabled();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });
});
