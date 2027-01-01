import {test,expect,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {crc32} from 'node:zlib';
import {decodePNG,encodeRgbaPNG} from '../../tools/cli/png.mjs';
const opaque=[10,20,30,255,40,50,60,255,70,80,90,255,100,110,120,255,130,140,150,255,160,170,180,255];
const transparent=[250,240,230,0,210,200,190,1,180,170,160,128,150,140,130,254,120,110,100,255,90,80,70,15];
const make=(data:number[])=>encodeRgbaPNG({width:3,height:2,data:new Uint8ClampedArray(data)});
const file=(name:string,buffer:Buffer)=>({name,mimeType:'image/png',buffer});
const expected=(data:number[],channel:number,invert=false)=>data.filter((_,i)=>i%4===channel).flatMap(v=>{const b=invert?255-v:v;return [b,b,b,255];});
async function download(page:Page,id:string,name:string){const event=page.waitForEvent('download');await page.locator(id).click();const result=await event;expect(result.suggestedFilename()).toBe(name);return readFileSync(await result.path());}
function unzip(bytes:Buffer){const entries:Record<string,Buffer>={};let offset=0;while(bytes.readUInt32LE(offset)===0x04034b50){const method=bytes.readUInt16LE(offset+8),sum=bytes.readUInt32LE(offset+14),size=bytes.readUInt32LE(offset+18),n=bytes.readUInt16LE(offset+26),extra=bytes.readUInt16LE(offset+28),start=offset+30+n+extra;expect(method).toBe(0);const name=bytes.subarray(offset+30,offset+30+n).toString(),data=bytes.subarray(start,start+size);expect(crc32(data)).toBe(sum);entries[name]=data;offset=start+size;}return entries;}

test('exact one-decode grayscale extraction, real individual PNGs/ZIP/manifest, preflight opacity/cancel and preserved source',async({page},testInfo)=>{
  await page.setViewportSize({width:1440,height:900});const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));let downloads=0;page.on('download',()=>downloads++);
  await page.goto('/editor.html?sample=1');await expect(page.locator('#status')).toContainText('Preview ready');const source=await page.locator('#outputCanvas').evaluate((c:HTMLCanvasElement)=>c.toDataURL());
  await page.locator('#toolLauncherOpen').click();await page.locator('#toolLauncherSearch').fill('extract PNG mask channels');await page.locator('[data-tool-id="maskExtractOpen"]').click();await expect(page.locator('#maskExtractDialog')).toBeVisible();await expect(page.locator('#maskExtractBuild')).toBeDisabled();
  const chooser=page.waitForEvent('filechooser');await page.locator('#maskExtractChoose').click();await (await chooser).setFiles(file('packed.png',make(opaque)));
  await page.locator('#maskExtractA').check();await page.locator('#maskExtractBInvert').check();
  await page.evaluate(()=>{const original=createImageBitmap;let once=true;(window as any).createImageBitmap=(...args:any[])=>{if(!once)return (original as any)(...args);once=false;return new Promise(resolve=>{(window as any).releaseExtractDecode=()=>{(window as any).createImageBitmap=original;resolve((original as any)(...args));};});};});
  await page.locator('#maskExtractBuild').click();await expect.poll(()=>page.evaluate(()=>typeof (window as any).releaseExtractDecode)).toBe('function');await page.locator('#maskExtractCancel').click();await page.evaluate(()=>(window as any).releaseExtractDecode());await expect(page.locator('#maskExtractStatus')).toHaveText('Channel extraction cancelled.');await expect(page.locator('#maskExtractZip')).toBeDisabled();expect(downloads).toBe(0);
  await page.evaluate(()=>{const original=createImageBitmap;(window as any).maskExtractDecodes=0;(window as any).createImageBitmap=(...args:any[])=>{(window as any).maskExtractDecodes++;return (original as any)(...args);};});
  await page.locator('#maskExtractBuild').click();await expect(page.locator('#maskExtractStatus')).toContainText('Built 4 exact opaque grayscale masks');expect(await page.evaluate(()=>(window as any).maskExtractDecodes)).toBe(1);expect(downloads).toBe(0);
  // Delay one real PNG Blob read while preparing the archive, then cancel.
  await page.evaluate(()=>{const original=Blob.prototype.arrayBuffer;let once=true;Blob.prototype.arrayBuffer=function(){if(!once||this.type!=='image/png')return original.call(this);once=false;const blob=this;return new Promise(resolve=>{(window as any).releaseExtractZip=()=>{Blob.prototype.arrayBuffer=original;resolve(original.call(blob));};});};});
  await page.locator('#maskExtractZip').click();await expect.poll(()=>page.evaluate(()=>typeof (window as any).releaseExtractZip)).toBe('function');await page.locator('#maskExtractCancel').click();await page.evaluate(()=>(window as any).releaseExtractZip());
  await expect(page.locator('#maskExtractStatus')).toHaveText('ZIP cancelled. Individual masks remain ready.');await expect(page.locator('[data-channel-download="red"]')).toBeEnabled();expect(downloads).toBe(0);
  const names=['packed-red.png','packed-green.png','packed-blue-inverted.png','packed-alpha.png'];const channels=['red','green','blue','alpha'];
  for(let i=0;i<4;i++){
    const bytes=await download(page,`[data-channel-download="${channels[i]}"]`,names[i]);const decoded=decodePNG(bytes);expect([decoded.width,decoded.height]).toEqual([3,2]);expect([...decoded.data]).toEqual(expected(opaque,i,i===2));
    const preview=await page.locator(`[data-channel="${channels[i]}"] canvas`).evaluate((c:HTMLCanvasElement)=>[...c.getContext('2d')!.getImageData(0,0,c.width,c.height).data]);expect(preview).toEqual(expected(opaque,i,i===2));
  }
  const manifest=JSON.parse((await download(page,'#maskExtractMap','ditherrune-extracted-channels.json')).toString());expect(manifest).toEqual({schemaVersion:1,scope:'browser-decoded-rgba-mask-extract',sourceName:'packed.png',width:3,height:2,outputAlpha:255,channels:channels.map((sourceChannel,i)=>({sourceChannel,invert:i===2,filename:names[i]}))});
  const zip=unzip(await download(page,'#maskExtractZip','ditherrune-extracted-channels.zip'));expect(Object.keys(zip)).toEqual([...names,'channels.json']);expect(JSON.parse(zip['channels.json'].toString())).toEqual(manifest);
  for(let i=0;i<4;i++)expect([...decodePNG(zip[names[i]]).data]).toEqual(expected(opaque,i,i===2));
  await page.locator('#maskExtractDialog').evaluate(e=>e.scrollTop=0);await page.screenshot({path:testInfo.outputPath('mask-extract-desktop.png')});
  // Any selected RGB lane blocks all outputs before encoding; alpha alone is valid.
  await page.locator('#maskExtractFile').setInputFiles(file('transparent.png',make(transparent)));await expect(page.locator('#maskExtractZip')).toBeDisabled();
  await page.evaluate(()=>{const original=HTMLCanvasElement.prototype.toBlob;(window as any).rejectedMaskEncodes=0;HTMLCanvasElement.prototype.toBlob=function(...args:any[]){if(this.width===3&&this.height===2)(window as any).rejectedMaskEncodes++;return (original as any).apply(this,args);};});
  await page.locator('#maskExtractBuild').click();await expect(page.locator('#maskExtractStatus')).toContainText('RGB extraction requires a fully opaque PNG');await expect(page.locator('.mask-extract-preview')).toHaveCount(0);await expect(page.locator('#maskExtractMap')).toBeDisabled();expect(await page.evaluate(()=>(window as any).rejectedMaskEncodes)).toBe(0);
  for(const lane of ['R','G','B'])await page.locator('#maskExtract'+lane).uncheck();await page.locator('#maskExtractAInvert').check();await page.locator('#maskExtractBuild').click();await expect(page.locator('#maskExtractStatus')).toContainText('Built 1 exact opaque grayscale mask');
  expect([...decodePNG(await download(page,'[data-channel-download="alpha"]','transparent-alpha-inverted.png')).data]).toEqual(expected(transparent,3,true));
  await page.locator('#maskExtractFile').setInputFiles('tests/fixtures/animations/original-alpha.apng');await page.locator('#maskExtractBuild').click();await expect(page.locator('#maskExtractStatus')).toContainText('Animated PNG');await expect(page.locator('#maskExtractZip')).toBeDisabled();
  await page.locator('#maskExtractClose').click();expect(await page.locator('#outputCanvas').evaluate((c:HTMLCanvasElement)=>c.toDataURL())).toBe(source);await expect(page.locator('#undo')).toBeDisabled();expect(errors).toEqual([]);
});

test.describe('mobile offline',()=>{
  test.use({viewport:{width:320,height:740},hasTouch:true});
  test('320px local offline alpha and RGB mask extraction, actual PNG ZIP, no source mutation',async({page,context},testInfo)=>{
    await page.goto('/dist/playground/');await expect(page.locator('#offlineStatus')).toContainText('Offline ready',{timeout:20000});await context.setOffline(true);await page.reload();
    await page.locator('#toolLauncherOpen').tap();await page.locator('#toolLauncherSearch').fill('extract PNG mask');await page.locator('[data-tool-id="maskExtractOpen"]').tap();
    await page.locator('#maskExtractFile').setInputFiles(file('mobile.png',make(opaque)));await page.locator('#maskExtractA').check();await page.locator('#maskExtractGInvert').check();await page.locator('#maskExtractBuild').tap();await expect(page.locator('#maskExtractZip')).toBeEnabled();
    const zip=unzip(await download(page,'#maskExtractZip','ditherrune-extracted-channels.zip'));expect([...decodePNG(zip['mobile-green-inverted.png']).data]).toEqual(expected(opaque,1,true));expect([...decodePNG(zip['mobile-alpha.png']).data]).toEqual(expected(opaque,3));
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);expect(await page.locator('#maskExtractDialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
    await page.locator('#maskExtractDialog').evaluate(dialog=>{const preview=dialog.querySelector('#maskExtractPreviews')!;dialog.scrollTop+=preview.getBoundingClientRect().top-dialog.getBoundingClientRect().top-140;});await page.screenshot({path:testInfo.outputPath('mask-extract-mobile.png')});
    await page.locator('#maskExtractClose').tap();await expect(page.locator('#placeholder')).toBeVisible();await expect(page.locator('#undo')).toBeDisabled();
  });
});
