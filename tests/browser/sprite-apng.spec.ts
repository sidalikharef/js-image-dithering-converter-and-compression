import {expect,test,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
function unzipStored(bytes:Buffer){
  const entries:Record<string,Buffer>={};let offset=0;
  while(bytes.readUInt32LE(offset)===0x04034b50){
    const size=bytes.readUInt32LE(offset+18),n=bytes.readUInt16LE(offset+26),extra=bytes.readUInt16LE(offset+28),start=offset+30+n+extra;
    entries[bytes.subarray(offset+30,offset+30+n).toString()]=bytes.subarray(start,start+size);offset=start+size;
  }return entries;
}
async function prepare(page:Page){
  await page.goto('/editor.html');
  const source=await page.evaluate(()=>{
    // Four original 8px sprite frames: colored, partial alpha, blank, colored.
    // Frame 1 is intentionally excluded from the tested playback range.
    const canvas=document.createElement('canvas');canvas.width=32;canvas.height=8;
    const ctx=canvas.getContext('2d')!;
    ctx.fillStyle='#FF004D';ctx.fillRect(1,1,4,4);
    ctx.fillStyle='rgba(0,228,54,.5)';ctx.fillRect(10,2,4,3);
    ctx.fillStyle='#29ADFF';ctx.fillRect(24+1,1,5,4);
    ctx.fillStyle='#FFF1E8';ctx.fillRect(24+3,2,1,1);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await page.locator('#file').setInputFiles({name:'sprite.apng.qa.png',mimeType:'image/png',buffer:Buffer.from(source,'base64')});
  await expect(page.locator('#status')).toContainText('Preview ready');
  await page.locator('#width').fill('32');await page.locator('#width').press('Tab');
  await page.locator('#grain').evaluate((e:HTMLInputElement)=>{e.value='1';e.dispatchEvent(new Event('input',{bubbles:true}));});
  await page.locator('#mode').selectOption('color');await page.locator('#paletteId').selectOption('pico-8');
  await expect(page.locator('#spriteOpen')).toBeEnabled();await page.locator('#spriteOpen').click();
  await expect(page.locator('#spriteWidth')).toBeEnabled();
  await page.locator('#spriteWidth').fill('8');await page.locator('#spriteHeight').fill('8');
  await expect(page.locator('#spriteSummary')).toContainText('4 frames of 8 × 8 px');
}
async function download(page:Page,selector:string,name:string){
  const event=page.waitForEvent('download');await page.locator(selector).click();const file=await event;
  expect(file.suggestedFilename()).toBe(name);return readFileSync(await file.path());
}
function apngControls(bytes:Buffer){
  const frames=[];let actl=null,offset=8;
  expect([...bytes.subarray(0,8)]).toEqual([137,80,78,71,13,10,26,10]);
  while(offset<bytes.length){
    const length=bytes.readUInt32BE(offset),type=bytes.subarray(offset+4,offset+8).toString(),value=bytes.subarray(offset+8,offset+8+length);
    if(type==='acTL')actl={count:value.readUInt32BE(0),plays:value.readUInt32BE(4)};
    if(type==='fcTL')frames.push({width:value.readUInt32BE(4),height:value.readUInt32BE(8),numerator:value.readUInt16BE(20),denominator:value.readUInt16BE(22),dispose:value[24],blend:value[25]});
    offset+=12+length;
  }return {actl,frames};
}
test('actual APNG decodes every selected full-resolution sprite frame and exact alpha, FPS and play count; ZIP unchanged',async({page},testInfo)=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  let events=0;page.on('download',()=>events++);
  await page.setViewportSize({width:1440,height:900});
  await prepare(page);
  await expect(page.locator('#apngPlays')).toHaveValue('1');
  expect(events).toBe(0);
  const defaultZip=await download(page,'#spriteExport','sprite.apng.qa-sprites.zip'),full=unzipStored(defaultZip);
  await page.locator('#animationStart').fill('2');await page.locator('#animationEnd').fill('4');
  await page.locator('#animationFps').evaluate((e:HTMLInputElement)=>{e.value='6';e.dispatchEvent(new Event('input',{bubbles:true}));});
  await page.locator('#apngPlays').fill('3');
  await page.locator('#spriteTrim').check(); // Must not trim APNG frame dimensions.
  await expect(page.locator('#apngSummary')).toContainText('Frames 2–4 · 3 frames · 8 × 8 px · 6 fps · 3 plays');
  expect(events).toBe(1); // No auto-export on editing or selection.
  // Delay only the next real compressed response read; cancel through the UI
  // before releasing it. The underlying browser encoder remains real.
  await page.evaluate(()=>{
    const original=Response.prototype.arrayBuffer;let first=true;
    Response.prototype.arrayBuffer=function(){
      if(!first)return original.call(this);
      first=false;
      return new Promise((resolve,reject)=>{
        (window as any).releaseApngCompression=()=>{
          Response.prototype.arrayBuffer=original;
          original.call(this).then(resolve,reject);
        };
      });
    };
  });
  await page.locator('#apngExport').click();
  await expect.poll(()=>page.evaluate(()=>typeof (window as any).releaseApngCompression)).toBe('function');
  await expect(page.locator('#spriteCancel')).toBeVisible();
  await page.locator('#spriteCancel').click();await page.evaluate(()=>(window as any).releaseApngCompression());
  await expect(page.locator('#apngStatus')).toHaveText('Animated PNG export cancelled.');
  await expect(page.locator('#apngExport')).toBeEnabled();
  expect(events).toBe(1);
  const bytes=await download(page,'#apngExport','sprite.apng.qa-animation.png');
  expect(apngControls(bytes)).toEqual({
    actl:{count:3,plays:3},
    frames:Array.from({length:3},()=>({width:8,height:8,numerator:1,denominator:6,dispose:0,blend:0}))
  });
  const decoded=await page.evaluate(async({apng,pngs})=>{
    if(typeof ImageDecoder!=='function'||!await ImageDecoder.isTypeSupported('image/png'))throw new Error('Independent browser PNG ImageDecoder unavailable.');
    const decoder=new ImageDecoder({data:new Uint8Array(apng),type:'image/png'});await decoder.tracks.ready;
    const track=decoder.tracks.selectedTrack!;
    const result={count:track.frameCount,animated:track.animated,repetitions:track.repetitionCount,frames:[] as any[]};
    try{
      for(let i=0;i<track.frameCount;i++){
        const {image,complete}=await decoder.decode({frameIndex:i});
        const expected=await createImageBitmap(new Blob([new Uint8Array(pngs[i])],{type:'image/png'}));
        const a=document.createElement('canvas'),b=document.createElement('canvas');
        a.width=expected.width;a.height=expected.height;b.width=image.displayWidth;b.height=image.displayHeight;
        const ac=a.getContext('2d')!,bc=b.getContext('2d')!;ac.drawImage(expected,0,0);bc.drawImage(image,0,0);
        const ev=ac.getImageData(0,0,a.width,a.height).data,actual=bc.getImageData(0,0,b.width,b.height).data;
        result.frames.push({same:ev.length===actual.length&&ev.every((v,j)=>v===actual[j]),width:b.width,height:b.height,complete,duration:image.duration,
          transparent:actual.every((v,j)=>j%4!==3||v===0),partial:actual.some((v,j)=>j%4===3&&v>0&&v<255)});
        expected.close();image.close();
      }
    }finally{decoder.close();}
    return result;
  },{apng:Array.from(bytes),pngs:['frame-0002.png','frame-0003.png','frame-0004.png'].map(name=>Array.from(full[name]))});
  expect(decoded.count).toBe(3);expect(decoded.animated).toBe(true);expect(decoded.repetitions).toBe(2);
  expect(decoded.frames.map(({same,width,height,complete,transparent,partial})=>({same,width,height,complete,transparent,partial}))).toEqual([
    {same:true,width:8,height:8,complete:true,transparent:false,partial:true},
    {same:true,width:8,height:8,complete:true,transparent:true,partial:false},
    {same:true,width:8,height:8,complete:true,transparent:false,partial:false}
  ]);
  for(const frame of decoded.frames)expect(Math.abs(frame.duration-1_000_000/6)).toBeLessThan(2000);
  await expect(page.locator('#apngStatus')).toContainText('Last APNG export: 3 frames · 6 fps');
  await expect(page.locator('#animationPosition')).toContainText('Frame 2 / 4');
  await page.locator('#spriteDialog').evaluate(el=>{el.scrollTop=el.scrollHeight;});
  await page.screenshot({path:testInfo.outputPath('sprite-apng-desktop.png')});
  await page.locator('#spriteTrim').uncheck();expect((await download(page,'#spriteExport','sprite.apng.qa-sprites.zip')).equals(defaultZip)).toBe(true);
  await page.setViewportSize({width:320,height:740});await page.locator('#apngExport').scrollIntoViewIfNeeded();
  expect(await page.locator('#spriteDialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
  await page.screenshot({path:testInfo.outputPath('sprite-apng-mobile.png')});
  // Invalid selection and play values do not accidentally export anything.
  await page.locator('#animationEnd').fill('2');await expect(page.locator('#apngExport')).toBeDisabled();
  await expect(page.locator('#apngSummary')).toContainText('Select 2–256');
  await page.locator('#animationEnd').fill('4');
  await page.locator('#apngPlays').fill('');await expect(page.locator('#apngExport')).toBeDisabled();
  await page.locator('#apngPlays').fill('100');await expect(page.locator('#apngExport')).toBeDisabled();
  await page.locator('#apngPlays').fill('0');await expect(page.locator('#apngSummary')).toContainText('plays forever');
  const infinite=await download(page,'#apngExport','sprite.apng.qa-animation.png');
  expect(apngControls(infinite).actl).toEqual({count:3,plays:0});
  expect(errors).toEqual([]);
});

test('browser without deflate support disables APNG but preserves regular ZIP export',async({page})=>{
  await page.addInitScript(()=>Object.defineProperty(window,'CompressionStream',{configurable:true,value:undefined}));
  await prepare(page);
  await expect(page.locator('#apngExport')).toBeDisabled();
  await expect(page.locator('#apngSummary')).toContainText('unavailable in this browser');
  const full=unzipStored(await download(page,'#spriteExport','sprite.apng.qa-sprites.zip'));
  expect(JSON.parse(full['frames.json'].toString()).schemaVersion).toBe(1);
  expect(Object.keys(full)).toHaveLength(5);
});
