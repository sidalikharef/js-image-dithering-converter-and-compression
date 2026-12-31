import {expect,test} from '@playwright/test';
import {readFileSync,writeFileSync} from 'node:fs';
function unzipStored(bytes:Buffer) {
  const result:Record<string,Buffer>={};let offset=0;
  while(bytes.readUInt32LE(offset)===0x04034b50){
    expect(bytes.readUInt16LE(offset+8)).toBe(0);
    const size=bytes.readUInt32LE(offset+18),nameLength=bytes.readUInt16LE(offset+26),extra=bytes.readUInt16LE(offset+28);
    const filename=bytes.subarray(offset+30,offset+30+nameLength).toString('utf8');
    const start=offset+30+nameLength+extra;result[filename]=bytes.subarray(start,start+size);offset=start+size;
  }return result;
}
test('opt-in transparent trim reconstructs every exact full frame including partial alpha and empty cells; default v1 ZIP unchanged',async({page},testInfo)=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/editor.html');
  const png=await page.evaluate(()=>{
    const canvas=document.createElement('canvas');canvas.width=24;canvas.height=8;
    const ctx=canvas.getContext('2d')!;
    ctx.fillStyle='#FF004D';ctx.fillRect(2,1,2,3);
    // Second frame is intentionally entirely transparent.
    ctx.fillStyle='rgba(41,173,255,.5)';ctx.fillRect(17,2,3,2);
    ctx.fillStyle='#29ADFF';ctx.fillRect(23,7,1,1);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await page.locator('#file').setInputFiles({name:'trim.v2.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  await expect(page.locator('#status')).toContainText('Preview ready');
  await page.locator('#width').fill('24');await page.locator('#width').press('Tab');
  await page.locator('#grain').evaluate((el:HTMLInputElement)=>{el.value='1';el.dispatchEvent(new Event('input',{bubbles:true}));});
  await page.locator('#mode').selectOption('color');await page.locator('#paletteId').selectOption('pico-8');
  await expect(page.locator('#spriteOpen')).toBeEnabled();await page.locator('#spriteOpen').click();
  await expect(page.locator('#spriteWidth')).toBeEnabled();
  await page.locator('#spriteWidth').fill('8');await page.locator('#spriteHeight').fill('8');
  await expect(page.locator('#spriteSummary')).toContainText('3 frames of 8 × 8 px');
  await expect(page.locator('#spriteTrim')).not.toBeChecked();
  await page.locator('#spriteTrimInspect').click();
  await expect(page.locator('#spriteTrimInfo')).toContainText('8 × 8 → 2 × 3 px · offset (2, 1)');
  const download=async(name:string)=>{
    const event=page.waitForEvent('download');await page.locator('#spriteExport').click();const file=await event;
    expect(file.suggestedFilename()).toBe(name);return readFileSync(await file.path());
  };
  const defaultZip=await download('trim.v2-sprites.zip'),full=unzipStored(defaultZip);
  writeFileSync(testInfo.outputPath('default-v1.zip'),defaultZip);
  const fullManifest=JSON.parse(full['frames.json'].toString());
  expect(fullManifest.schemaVersion).toBe(1);expect(fullManifest.frames[0]).not.toHaveProperty('contentRect');
  await page.locator('#spriteTrim').check();
  await expect(page.locator('#spriteTrimHint')).toContainText('v2');
  await expect(page.locator('#spriteExport')).toContainText('Trim PNG frames');
  const trimmedZip=await download('trim.v2-sprites-trimmed.zip');
  writeFileSync(testInfo.outputPath('trimmed-v2.zip'),trimmedZip);
  const trimmed=unzipStored(trimmedZip);
  const manifest=JSON.parse(trimmed['frames.json'].toString());
  expect(manifest.schemaVersion).toBe(2);
  expect(manifest.trim.mode).toBe('alpha-zero-only');
  expect(manifest.frames).toEqual([
    {...fullManifest.frames[0],contentRect:{x:2,y:1,width:2,height:3},pngWidth:2,pngHeight:3,empty:false},
    {...fullManifest.frames[1],contentRect:null,pngWidth:1,pngHeight:1,empty:true},
    {...fullManifest.frames[2],contentRect:{x:1,y:2,width:7,height:6},pngWidth:7,pngHeight:6,empty:false}
  ]);
  const results=await page.evaluate(async({full,trimmed,frames})=>{
    async function decode(bytes:number[]){
      return createImageBitmap(new Blob([new Uint8Array(bytes)],{type:'image/png'}));
    }
    const results=[];
    for(const frame of frames){
      const a=await decode(full[frame.filename]),b=await decode(trimmed[frame.filename]);
      const aCanvas=document.createElement('canvas'),bCanvas=document.createElement('canvas');
      aCanvas.width=bCanvas.width=frame.width;aCanvas.height=bCanvas.height=frame.height;
      const ac=aCanvas.getContext('2d')!,bc=bCanvas.getContext('2d')!;
      ac.drawImage(a,0,0);if(frame.contentRect)bc.drawImage(b,frame.contentRect.x,frame.contentRect.y);
      const expected=ac.getImageData(0,0,frame.width,frame.height).data,actual=bc.getImageData(0,0,frame.width,frame.height).data;
      const emptyCanvas=document.createElement('canvas');emptyCanvas.width=b.width;emptyCanvas.height=b.height;const ec=emptyCanvas.getContext('2d')!;ec.drawImage(b,0,0);
      results.push({matches:actual.every((v,i)=>v===expected[i]),dimensions:[b.width,b.height],partial:expected.some((v,i)=>i%4===3&&v>0&&v<255),empty:ec.getImageData(0,0,b.width,b.height).data.every((v,i)=>i%4!==3||v===0)});
      a.close();b.close();
    }return results;
  },{full:Object.fromEntries(Object.entries(full).map(([name,data])=>[name,Array.from(data)])),trimmed:Object.fromEntries(Object.entries(trimmed).map(([name,data])=>[name,Array.from(data)])),frames:manifest.frames});
  expect(results).toEqual([{matches:true,dimensions:[2,3],partial:false,empty:false},{matches:true,dimensions:[1,1],partial:false,empty:true},{matches:true,dimensions:[7,6],partial:true,empty:false}]);
  // Animation uses the original grid, regardless of trim export.
  await page.locator('#animationNext').click();
  await expect(page.locator('#animationPosition')).toContainText('Frame 2 / 3');
  await expect(page.locator('#animationDimensions')).toContainText('8 × 8 px');
  await expect(page.locator('#spriteTrimInfo')).toHaveText('Select a frame to measure its retained content.');
  await page.locator('#spriteTrimInspect').click();
  await expect(page.locator('#spriteTrimInfo')).toContainText('fully transparent · 1 × 1 PNG placeholder');
  await page.locator('#animationNext').click();
  await page.locator('#spriteTrimInspect').click();
  await expect(page.locator('#spriteTrimInfo')).toContainText('8 × 8 → 7 × 6 px · offset (1, 2)');
  await page.locator('#spriteDialog').evaluate(e=>{e.scrollTop=e.scrollHeight;});
  await page.screenshot({path:testInfo.outputPath('sprite-trim-desktop.png')});
  await page.locator('#animationPrevious').click();await page.locator('#spriteTrimInspect').click();
  await page.setViewportSize({width:320,height:740});
  await page.locator('#spriteTrim').scrollIntoViewIfNeeded();
  expect(await page.locator('#spriteDialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
  await page.screenshot({path:testInfo.outputPath('sprite-trim-mobile.png')});
  await page.locator('#spriteTrim').uncheck();
  expect((await download('trim.v2-sprites.zip')).equals(defaultZip)).toBe(true);
  expect(errors).toEqual([]);
});
