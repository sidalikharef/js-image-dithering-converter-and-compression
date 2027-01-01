import {test,expect,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {decodePNG,encodeRgbaPNG} from '../../tools/cli/png.mjs';

function fixture(width=32,height=32,variant=0){
  const data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const left=x<width/2,top=y<height/2;
    if(variant===0&&left&&top)data.set([255,0,77,255],(y*width+x)*4);
    else if(variant===0&&!left&&!top)data.set([0,228,54,255],(y*width+x)*4);
    else if(variant===1&&left!==top)data.set([41,173,255,255],(y*width+x)*4);
    else if(variant===2)data.set([255,204,170,255],(y*width+x)*4);
  }
  return Buffer.from(encodeRgbaPNG({width,height,data}));
}
const files=[{name:'ruby-emerald.png',mimeType:'image/png',buffer:fixture()},{name:'blue-pattern.png',mimeType:'image/png',buffer:fixture(32,32,1)}];
async function prepare(page:Page){
  await page.goto('/editor.html');await page.locator('#width').fill('32');await page.locator('#width').blur();
  await page.locator('#grain').evaluate((e:HTMLInputElement)=>{e.value='1';e.dispatchEvent(new Event('input',{bubbles:true}));});
  await page.locator('#openBatch').click();await page.locator('#batchFormat').selectOption('png');
  await expect(page.locator('#batchContactOpen')).toBeDisabled();
}
async function download(page:Page,selector:string,name:string){
  const event=page.waitForEvent('download');await page.locator(selector).click();const file=await event;
  expect(file.suggestedFilename()).toBe(name);return readFileSync(await file.path());
}
function storedEntries(zip:Buffer){
  const entries=new Map<string,Buffer>();let offset=0;
  while(zip.readUInt32LE(offset)===0x04034b50){
    const size=zip.readUInt32LE(offset+18),n=zip.readUInt16LE(offset+26),extra=zip.readUInt16LE(offset+28),start=offset+30+n+extra;
    entries.set(zip.subarray(offset+30,offset+30+n).toString('utf8'),zip.subarray(start,start+size));offset=start+size;
  }
  expect(zip.readUInt32LE(offset)).toBe(0x02014b50);return entries;
}
// Independent expected geometry from the documented card design, not the module's planner.
function checkPanel(sheet:any,expected:any,index:number,side:'original'|'processed',columns=2){
  const panelX=12+(index%columns)*238+(side==='original'?12:120),panelY=64+Math.floor(index/columns)*148+30;
  const offsetX=Math.floor((96-expected.width)/2),offsetY=Math.floor((72-expected.height)/2);
  for(let y=0;y<72;y++)for(let x=0;x<96;x++){
    const inside=x>=offsetX&&x<offsetX+expected.width&&y>=offsetY&&y<offsetY+expected.height;
    let wanted=(Math.floor(x/8)+Math.floor(y/8))%2===0?[242,240,233,255]:[189,189,181,255];
    if(inside){
      const i=((y-offsetY)*expected.width+x-offsetX)*4;
      if(expected.data[i+3]===255)wanted=Array.from(expected.data.subarray(i,i+4));
      else expect(expected.data[i+3]).toBe(0);
    }
    const at=((panelY+y)*sheet.width+panelX+x)*4;
    for(let c=0;c<4;c++)if(sheet.data[at+c]!==wanted[c])throw Error(`Panel ${index} ${side} mismatch at ${x},${y} c${c}: ${sheet.data[at+c]} != ${wanted[c]}`);
  }
}
test('actual contact sheet uses only completed thumbnail pairs; exact original and processed panels, cancel and ZIP unchanged',async({page},testInfo)=>{
  await page.setViewportSize({width:1440,height:900});const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await prepare(page);
  await page.evaluate(()=>{
    const prev=HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob=function(cb,type,quality){
      if(this.width===17&&this.height===13){HTMLCanvasElement.prototype.toBlob=prev;return cb(null);}
      return prev.call(this,cb,type,quality);
    };
    const decode=window.createImageBitmap;(window as any).contactDecodes=[];
    window.createImageBitmap=function(...args:any[]){(window as any).contactDecodes.push({name:args[0].name??null,size:args[0].size});return decode.apply(window,args as any);};
  });
  await page.locator('#batchFiles').setInputFiles([...files,{name:'missing-thumb.png',mimeType:'image/png',buffer:fixture(17,13,2)},{name:'bad.png',mimeType:'image/png',buffer:Buffer.from('bad')}]);
  await page.locator('#batchStart').click();await expect(page.locator('#batchStatus')).toContainText('3 completed · 1 failed');
  expect((await page.evaluate(()=>(window as any).contactDecodes)).length).toBe(4);
  const before=await download(page,'#batchDownloadZip','ditherrune-batch.zip'),entries=storedEntries(before);
  expect([...entries.keys()]).toEqual(['ruby-emerald.png','blue-pattern.png','missing-thumb.png']);
  await page.locator('#batchContactOpen').click();await expect(page.locator('#batchSheetEligibility')).toContainText('3 completed results at opening · 2 with both previews · 1 skipped');
  await expect(page.locator('#batchSheetItems input')).toHaveCount(2);await expect(page.locator('#batchSheetSelectionCount')).toContainText('2 of 2');
  await expect(page.locator('#batchSheetDimensions')).toContainText('490 × 214');await expect(page.locator('#batchSheetDownload')).toBeDisabled();
  await page.locator('#batchSheetSelectNone').click();await expect(page.locator('#batchSheetBuild')).toBeDisabled();
  await page.locator('#batchSheetSelectAll').click();
  await page.evaluate(()=>{
    const prev=HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob=function(cb,type,quality){
      if(this.width!==490||this.height!==214)return prev.call(this,cb,type,quality);
      const canvas=this;HTMLCanvasElement.prototype.toBlob=prev;
      (window as any).releaseContactSheet=()=>prev.call(canvas,cb,type,quality);
    };
  });
  let downloads=0;page.on('download',()=>downloads++);
  await page.locator('#batchSheetBuild').click();await expect.poll(()=>page.evaluate(()=>typeof (window as any).releaseContactSheet)).toBe('function');
  await expect(page.locator('#batchSheetItems input').first()).toBeDisabled();
  await page.locator('#batchSheetCancel').click();await page.evaluate(()=>(window as any).releaseContactSheet());
  await expect(page.locator('#batchSheetStatus')).toHaveText('Contact sheet cancelled.');expect(downloads).toBe(0);
  await expect(page.locator('#batchSheetDownload')).toBeDisabled();
  await page.locator('#batchSheetBuild').click();await expect(page.locator('#batchSheetDownload')).toBeEnabled();expect(downloads).toBe(0);
  const sheet=decodePNG(await download(page,'#batchSheetDownload','ditherrune-batch-contact-sheet.png'));
  expect([sheet.width,sheet.height]).toEqual([490,214]);
  for(let i=0;i<files.length;i++){
    checkPanel(sheet,decodePNG(files[i].buffer),i,'original');
    checkPanel(sheet,decodePNG(entries.get(files[i].name)!),i,'processed');
  }
  const decodes=await page.evaluate(()=>(window as any).contactDecodes);
  expect(decodes.slice(4).every(d=>d.name===null&&d.size<=65536)).toBe(true);expect(decodes.slice(4)).toHaveLength(8);
  await page.screenshot({path:testInfo.outputPath('sheet-desktop.png')});
  await page.locator('#batchSheetItems input').first().uncheck();await expect(page.locator('#batchSheetDownload')).toBeDisabled();
  await expect(page.locator('#batchSheetDimensions')).toContainText('252 × 214');
  await page.locator('#batchSheetBuild').click();await expect(page.locator('#batchSheetDownload')).toBeEnabled();
  const one=decodePNG(await download(page,'#batchSheetDownload','ditherrune-batch-contact-sheet.png'));
  expect([one.width,one.height]).toEqual([252,214]);checkPanel(one,decodePNG(files[1].buffer),0,'original',1);
  checkPanel(one,decodePNG(entries.get(files[1].name)!),0,'processed',1);
  await page.locator('#batchSheetClose').click();
  const after=await download(page,'#batchDownloadZip','ditherrune-batch.zip');expect(after).toEqual(before);
  await page.locator('#batchClearFinished').click();await expect(page.locator('#batchContactOpen')).toBeDisabled();
  expect(errors).toEqual([]);
});

test('mobile sheet snapshot excludes newly completed pairs until reopened, keyboard, exact PNG download',async({page},testInfo)=>{
  await page.setViewportSize({width:320,height:740});
  await prepare(page);await page.locator('#batchFiles').setInputFiles(files[0]);await page.locator('#batchStart').click();
  await expect(page.locator('#batchStatus')).toContainText('1 completed');
  await page.locator('#batchContactOpen').focus();await page.keyboard.press('Enter');await expect(page.locator('#batchSheetDialog')).toBeVisible();
  await page.locator('#batchFiles').setInputFiles(files[1]);await expect(page.locator('#batchSummary')).toContainText('2 completed');
  await expect(page.locator('#batchSheetEligibility')).toContainText('1 completed result at opening');
  await expect(page.locator('#batchSheetItems input')).toHaveCount(1);
  expect(await page.locator('#batchSheetDialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
  await page.locator('#batchSheetBuild').click();await expect(page.locator('#batchSheetDownload')).toBeEnabled();
  const sheet=decodePNG(await download(page,'#batchSheetDownload','ditherrune-batch-contact-sheet.png'));
  expect([sheet.width,sheet.height]).toEqual([252,214]);checkPanel(sheet,decodePNG(files[0].buffer),0,'original',1);
  await page.screenshot({path:testInfo.outputPath('sheet-mobile.png')});
  await page.keyboard.press('Escape');await expect(page.locator('#batchSheetDialog')).toBeHidden();await expect(page.locator('#batchDialog')).toBeVisible();
  await page.locator('#batchContactOpen').click();await expect(page.locator('#batchSheetItems input')).toHaveCount(2);
  await page.locator('#batchSheetClose').click();await page.locator('#batchClose').click();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
