import {expect,test,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
function unzipStored(bytes:Buffer){
  const entries:Record<string,Buffer>={};let offset=0;
  while(bytes.readUInt32LE(offset)===0x04034b50){
    const size=bytes.readUInt32LE(offset+18),n=bytes.readUInt16LE(offset+26),extra=bytes.readUInt16LE(offset+28),start=offset+30+n+extra;
    entries[bytes.subarray(offset+30,offset+30+n).toString()]=bytes.subarray(start,start+size);offset=start+size;
  }return entries;
}
async function prepare(page:Page,path='/editor.html'){
  await page.goto(path);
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

async function independentlyCompareSequence(page:Page,bytes:Buffer,pngs:Buffer[],fps:number,plays:number){
  expect(apngControls(bytes)).toEqual({actl:{count:pngs.length,plays},frames:Array.from({length:pngs.length},()=>({width:8,height:8,numerator:1,denominator:fps,dispose:0,blend:0}))});
  const report=await page.evaluate(async({apng,pngs})=>{
    const decoder=new ImageDecoder({data:new Uint8Array(apng),type:'image/png'});await decoder.tracks.ready;
    const t=decoder.tracks.selectedTrack!,items=[];
    try{for(let i=0;i<t.frameCount;i++){
      const {image}=await decoder.decode({frameIndex:i}),expected=await createImageBitmap(new Blob([new Uint8Array(pngs[i])],{type:'image/png'}));
      const a=document.createElement('canvas'),b=document.createElement('canvas');a.width=b.width=8;a.height=b.height=8;
      const ac=a.getContext('2d')!,bc=b.getContext('2d')!;ac.drawImage(expected,0,0);bc.drawImage(image,0,0);
      const data=ac.getImageData(0,0,8,8).data,actual=bc.getImageData(0,0,8,8).data;
      items.push({same:data.every((v,j)=>v===actual[j]),duration:image.duration});image.close();expected.close();
    }}finally{decoder.close();}
    return items;
  },{apng:Array.from(bytes),pngs:pngs.map(p=>Array.from(p))});
  expect(report).toHaveLength(pngs.length);for(const f of report){expect(f.same).toBe(true);expect(Math.abs(f.duration-1_000_000/fps)).toBeLessThan(2000);}
}
test('explicit reverse and ping-pong playback/export exact independently decoded APNG order with duplicated interiors, forward bytes and ZIP unchanged',async({page},testInfo)=>{
  await page.setViewportSize({width:1440,height:900});const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await prepare(page);
  const zip=await download(page,'#spriteExport','sprite.apng.qa-sprites.zip'),full=unzipStored(zip);
  await expect(page.locator('#animationOrder')).toHaveValue('forward');
  const forward=await download(page,'#apngExport','sprite.apng.qa-animation.png');
  await page.locator('#spritePivotPanel summary').click();await page.locator('#spritePivotPreset').selectOption('bottom-center');
  await page.locator('#spritePivotFrameSelect').selectOption('1');await page.locator('#spritePivotX').fill('2');
  const pivots=await download(page,'#spritePivotExport','sprite.apng.qa-sprite-pivots.json');await page.locator('#spritePivotPanel summary').click();
  await page.locator('#spriteHitboxPanel summary').click();await page.locator('#spriteHitboxPreset').selectOption('full-frame');
  await page.locator('#spriteHitboxFrameSelect').selectOption('2');await page.locator('#spriteHitboxNone').click();
  const hitboxes=await download(page,'#spriteHitboxExport','sprite.apng.qa-sprite-hitboxes.json');await page.locator('#spriteHitboxPanel summary').click();
  await page.locator('#animationOrder').selectOption('reverse');await expect(page.locator('#animationPosition')).toContainText('Frame 4 / 4');await expect(page.locator('#animationPosition')).toContainText('sequence 1/4');
  await expect(page.locator('#animationSeekLabel')).toHaveText('Sequence position');await expect(page.locator('#animationPrevious')).toBeDisabled();
  await page.locator('#animationNext').click();await expect(page.locator('#animationPosition')).toContainText('Frame 3 / 4');
  const reversed=await download(page,'#apngExport','sprite.apng.qa-animation-reverse.png');
  const framePngs=(ns:number[])=>ns.map(n=>full['frame-'+String(n).padStart(4,'0')+'.png']);
  await independentlyCompareSequence(page,reversed,framePngs([4,3,2,1]),8,1);
  await page.locator('#animationOrder').selectOption('ping-pong');await expect(page.locator('#animationSeek')).toHaveAttribute('max','6');await expect(page.locator('#animationPosition')).toContainText('sequence 1/6');
  await page.locator('#animationSeek').focus();await page.keyboard.press('ArrowRight');await expect(page.locator('#animationPosition')).toContainText('Frame 2 / 4');await expect(page.locator('#animationPosition')).toContainText('sequence 2/6');
  await page.keyboard.press('End');await expect(page.locator('#animationPosition')).toContainText('Frame 2 / 4');await expect(page.locator('#animationPosition')).toContainText('sequence 6/6');await expect(page.locator('#animationNext')).toBeDisabled();
  await page.locator('#animationFps').evaluate((e:HTMLInputElement)=>{e.value='24';e.dispatchEvent(new Event('input',{bubbles:true}));});
  await expect(page.locator('#animationPosition')).toContainText('sequence 6/6');await page.locator('#animationLoop').uncheck();await page.locator('#animationPlay').click();
  await expect(page.locator('#animationStatus')).toHaveText('Playback finished.');await expect(page.locator('#animationPosition')).toContainText('sequence 6/6');
  await page.locator('#apngPlays').fill('3');await expect(page.locator('#apngSummary')).toContainText('ping-pong · 6 frames');
  const ping=await download(page,'#apngExport','sprite.apng.qa-animation-ping-pong.png');await independentlyCompareSequence(page,ping,framePngs([1,2,3,4,3,2]),24,3);
  await page.locator('#animationPrevious').click();await page.locator('#animationPrevious').click(); // sequence 4: distinct colored frame
  await page.locator('#spriteDialog').evaluate(d=>{const field=d.querySelector('#spriteAnimationControls')!,header=d.querySelector('header')!;d.scrollTop+=field.getBoundingClientRect().top-d.getBoundingClientRect().top-header.getBoundingClientRect().height-12;});await page.screenshot({path:testInfo.outputPath('sprite-order-desktop.png')});
  expect(await download(page,'#spriteExport','sprite.apng.qa-sprites.zip')).toEqual(zip);
  await page.locator('#spritePivotPanel summary').click();expect(await download(page,'#spritePivotExport','sprite.apng.qa-sprite-pivots.json')).toEqual(pivots);await page.locator('#spritePivotPanel summary').click();
  await page.locator('#spriteHitboxPanel summary').click();expect(await download(page,'#spriteHitboxExport','sprite.apng.qa-sprite-hitboxes.json')).toEqual(hitboxes);await page.locator('#spriteHitboxPanel summary').click();
  await page.locator('#spriteWidth').fill('1');await page.locator('#spriteHeight').fill('1');await expect(page.locator('#animationSeek')).toHaveAttribute('max','510');await expect(page.locator('#apngExport')).toBeDisabled();await expect(page.locator('#apngSummary')).toContainText('2–256');
  await page.locator('#spriteWidth').fill('8');await page.locator('#spriteHeight').fill('8');await page.locator('#animationOrder').selectOption('forward');
  await page.locator('#animationFps').evaluate((e:HTMLInputElement)=>{e.value='8';e.dispatchEvent(new Event('input',{bubbles:true}));});await page.locator('#apngPlays').fill('1');
  expect(await download(page,'#apngExport','sprite.apng.qa-animation.png')).toEqual(forward);expect(errors).toEqual([]);
});
test.describe('offline high DPI playback order',()=>{
  test.use({viewport:{width:320,height:740},hasTouch:true,deviceScaleFactor:2});
  test('mobile offline reverse/ping-pong sequence controls and actual independent decoded animation',async({page,context},testInfo)=>{
    await prepare(page,'/dist/playground/');await expect(page.locator('#offlineStatus')).toContainText('Offline ready',{timeout:20000});await context.setOffline(true);
    const zip=unzipStored(await download(page,'#spriteExport','sprite.apng.qa-sprites.zip'));await page.locator('#animationOrder').selectOption('ping-pong');
    await page.locator('#animationNext').tap();await expect(page.locator('#animationPosition')).toContainText('sequence 2/6');
    await page.locator('#animationNext').tap();await expect(page.locator('#animationPosition')).toContainText('sequence 3/6');
    await page.locator('#animationNext').tap();await expect(page.locator('#animationPosition')).toContainText('sequence 4/6');
    await page.locator('#animationNext').tap();await expect(page.locator('#animationPosition')).toContainText('sequence 5/6');
    await page.locator('#apngPlays').fill('0');const png=await download(page,'#apngExport','sprite.apng.qa-animation-ping-pong.png');
    await independentlyCompareSequence(page,png,[1,2,3,4,3,2].map(n=>zip['frame-'+String(n).padStart(4,'0')+'.png']),8,0);
    expect(await page.locator('#spriteDialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
    await page.locator('#animationPrevious').tap();await expect(page.locator('#animationPosition')).toContainText('sequence 4/6');
    await page.locator('#spriteDialog').evaluate(d=>{const field=d.querySelector('#spriteAnimationControls')!,header=d.querySelector('header')!;d.scrollTop+=field.getBoundingClientRect().top-d.getBoundingClientRect().top-header.getBoundingClientRect().height-12;});await page.screenshot({path:testInfo.outputPath('sprite-order-mobile.png')});
  });
});
