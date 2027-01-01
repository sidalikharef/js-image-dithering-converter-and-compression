import {test,expect,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {decodePNG,encodeRgbaPNG} from '../../tools/cli/png.mjs';
const width=48,height=8,data=new Uint8ClampedArray(width*height*4),pattern=[0,1,0,2,1,2];
for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const local=x%8,n=pattern[Math.floor(x/8)];
  if(local>=1&&local<=5&&y>=1&&y<=5)data.set(n===0?[255,0,77,255]:n===1?[0,228,54,255]:[41,173,255,128],(y*width+x)*4);
  if(local===2&&y===2)data.set([255,241,232,255],(y*width+x)*4);
}
const png=encodeRgbaPNG({width,height,data});
async function prepare(page:Page,offline=false){
  if(!offline)await page.goto('/editor.html');
  await page.locator('#file').setInputFiles({name:'duplicate-sprites.png',mimeType:'image/png',buffer:png});await expect(page.locator('#status')).toContainText('Preview ready');
  await page.locator('#width').fill(String(width));await page.locator('#width').press('Tab');await page.locator('#grain').evaluate((e:HTMLInputElement)=>{e.value='1';e.dispatchEvent(new Event('input',{bubbles:true}));});
  await page.locator('#mode').selectOption('color');await page.locator('#paletteId').selectOption('pico-8');await expect(page.locator('#spriteOpen')).toBeEnabled();
  await page.locator('#toolLauncherOpen').click();await page.locator('#toolLauncherSearch').fill('sprite duplicate');await page.locator('[data-tool-id="spriteOpen"]').click();
  await expect(page.locator('#spriteWidth')).toBeEnabled();await page.locator('#spriteWidth').fill('8');await page.locator('#spriteHeight').fill('8');await expect(page.locator('#spriteSummary')).toContainText('6 frames of 8 × 8 px');
  await page.locator('#spriteDuplicatePanel summary').click();await expect(page.locator('#spriteDuplicateScan')).toBeEnabled();
}
async function download(page:Page,id:string,name:string){const event=page.waitForEvent('download');await page.locator(id).click();const item=await event;expect(item.suggestedFilename()).toBe(name);return readFileSync(await item.path());}
function unzipStored(bytes:Buffer){const entries:Record<string,Buffer>={};let offset=0;while(bytes.readUInt32LE(offset)===0x04034b50){const size=bytes.readUInt32LE(offset+18),n=bytes.readUInt16LE(offset+26),extra=bytes.readUInt16LE(offset+28),start=offset+30+n+extra;entries[bytes.subarray(offset+30,offset+30+n).toString()]=bytes.subarray(start,start+size);offset=start+size;}return entries;}
async function scan(page:Page){await page.locator('#spriteDuplicateScan').click();await expect(page.locator('#spriteDuplicateStatus')).toContainText('Scanned 6 complete frames');await expect(page.locator('#spriteDuplicateExport')).toBeEnabled();}
test('exact complete-frame duplicate groups and raw bytes against separately decoded frame ZIP, cancel and stale clear, archive unchanged',async({page},testInfo)=>{
  await page.setViewportSize({width:1440,height:900});const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await prepare(page);
  const before=await download(page,'#spriteExport','duplicate-sprites-sprites.zip'),entries=unzipStored(before);
  await page.evaluate(()=>{const original=SubtleCrypto.prototype.digest;let first=true;SubtleCrypto.prototype.digest=function(...args){if(!first)return original.apply(this,args);first=false;return new Promise((resolve,reject)=>{(window as any).releaseDuplicateDigest=()=>{SubtleCrypto.prototype.digest=original;original.apply(this,args).then(resolve,reject);};});};});
  await page.locator('#spriteDuplicateScan').click();await expect.poll(()=>page.evaluate(()=>typeof (window as any).releaseDuplicateDigest)).toBe('function');await expect(page.locator('#spriteDuplicateCancel')).toBeVisible();await expect(page.locator('#spriteWidth')).toBeDisabled();await expect(page.locator('#spriteExport')).toBeDisabled();
  await page.locator('#spriteDuplicateCancel').click();await page.evaluate(()=>(window as any).releaseDuplicateDigest());await expect(page.locator('#spriteDuplicateStatus')).toHaveText('Duplicate frame scan cancelled.');await expect(page.locator('#spriteDuplicateExport')).toBeDisabled();await expect(page.locator('#spriteDuplicateScan')).toBeEnabled();
  await scan(page);const report=JSON.parse((await download(page,'#spriteDuplicateExport','duplicate-sprites-sprite-duplicates.json')).toString());
  const decoded=Array.from({length:6},(_,i)=>Buffer.from(decodePNG(entries[`frame-${String(i+1).padStart(4,'0')}.png`]).data));const groups:number[][]=[];
  for(const [i,bytes] of decoded.entries()){const group=groups.find(g=>decoded[g[0]].equals(bytes));if(group)group.push(i);else groups.push([i]);}
  expect(groups).toEqual([[0,2],[1,4],[3,5]]);expect(report.groups.map((g:any)=>g.members)).toEqual(groups);expect(report.groups.map((g:any)=>g.sha256)).toEqual(groups.map(g=>createHash('sha256').update(decoded[g[0]]).digest('hex')));
  expect(report.schemaVersion).toBe(1);expect(report.scope).toBe('sprite-complete-frame-duplicates');expect(report.sourceScope).toBe('browser-processed-rgba');expect(report.uniqueCount).toBe(3);expect(report.duplicateCount).toBe(3);expect(report.rawFrameBytes).toBe(1536);expect(report.uniqueRawBytes).toBe(768);expect(report.estimatedAvoidableRawBytes).toBe(768);expect(report.estimateScope).toContain('not a PNG or ZIP');
  expect(report.frames.map((f:any)=>[f.frameIndex,f.rect.x,f.representativeIndex,f.duplicate])).toEqual([[0,0,0,false],[1,8,1,false],[2,16,0,true],[3,24,3,false],[4,32,1,true],[5,40,3,true]]);
  await expect(page.locator('#spriteDuplicateGroups li')).toHaveCount(3);await expect(page.locator('#spriteDuplicateGroups canvas')).toHaveCount(3);expect(await page.locator('#spriteDuplicateGroups canvas').evaluateAll(items=>items.every(e=>{const c=e as HTMLCanvasElement;return c.width<=48&&c.height<=48&&c.getContext('2d')!.getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===3&&v>0);}))).toBe(true);await expect(page.locator('#spriteDuplicateUnique')).toHaveText('3');await expect(page.locator('#spriteDuplicateCount')).toHaveText('3');
  await page.locator('#spriteDuplicatePanel').scrollIntoViewIfNeeded();await page.screenshot({path:testInfo.outputPath('sprite-duplicates-desktop.png')});expect((await download(page,'#spriteExport','duplicate-sprites-sprites.zip')).equals(before)).toBe(true);
  await page.locator('#spriteWidth').fill('16');await expect(page.locator('#spriteDuplicateResults')).toBeHidden();await expect(page.locator('#spriteDuplicateExport')).toBeDisabled();await expect(page.locator('#spriteDuplicateStatus')).toContainText('old report cleared');
  await page.locator('#spriteClose').click();expect(errors).toEqual([]);
});
test.describe('offline mobile duplicate report',()=>{test.use({viewport:{width:320,height:740},hasTouch:true,deviceScaleFactor:2});test('actual offline scan and separate report on touch, no horizontal overflow',async({page,context},testInfo)=>{
  await page.goto('/dist/playground/');await expect(page.locator('#offlineStatus')).toContainText('Offline ready',{timeout:20000});await context.setOffline(true);await page.reload();await prepare(page,true);await page.locator('#spriteDuplicateScan').tap();await expect(page.locator('#spriteDuplicateStatus')).toContainText('Scanned 6 complete frames');
  const report=JSON.parse((await download(page,'#spriteDuplicateExport','duplicate-sprites-sprite-duplicates.json')).toString());expect(report.groups.map((g:any)=>g.members)).toEqual([[0,2],[1,4],[3,5]]);expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);expect(await page.locator('#spriteDialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
  await page.locator('#spriteDuplicateResults').scrollIntoViewIfNeeded();await page.screenshot({path:testInfo.outputPath('sprite-duplicates-mobile.png')});await page.locator('#spriteClose').tap();await expect(page.locator('#spriteDialog')).toBeHidden();
});});
