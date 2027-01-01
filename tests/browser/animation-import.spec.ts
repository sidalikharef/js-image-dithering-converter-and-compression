import {expect,test,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
const fixtures='tests/fixtures/animations/';
function unzipStored(bytes:Buffer){
  const entries:Record<string,Buffer>={};let offset=0;
  while(bytes.readUInt32LE(offset)===0x04034b50){
    const length=bytes.readUInt32LE(offset+18),n=bytes.readUInt16LE(offset+26),extra=bytes.readUInt16LE(offset+28),start=offset+30+n+extra;
    entries[bytes.subarray(offset+30,offset+30+n).toString()]=bytes.subarray(start,start+length);offset=start+length;
  }return entries;
}
async function download(page:Page,id:string,name:string){
  const event=page.waitForEvent('download');await page.locator(id).click();const file=await event;
  expect(file.suggestedFilename()).toBe(name);return readFileSync(await file.path());
}
async function compareDecodedFrames(page:Page,input:Buffer,mime:string,sheet:Buffer,manifest:any){
  return page.evaluate(async({bytes,type,png,manifest})=>{
    const decoder=new ImageDecoder({data:new Uint8Array(bytes),type,preferAnimation:true});
    await Promise.all([decoder.tracks.ready,decoder.completed]);
    const track=decoder.tracks.selectedTrack!,atlas=await createImageBitmap(new Blob([new Uint8Array(png)],{type:'image/png'}));
    const canvas=document.createElement('canvas');canvas.width=atlas.width;canvas.height=atlas.height;
    const context=canvas.getContext('2d')!;context.drawImage(atlas,0,0);atlas.close();
    const regions=[];
    try{
      for(let index=0;index<track.frameCount;index++){
        const {image,complete}=await decoder.decode({frameIndex:index,completeFramesOnly:true});
        const rect=manifest.frames[index],source=document.createElement('canvas');source.width=image.displayWidth;source.height=image.displayHeight;
        const sc=source.getContext('2d')!;sc.drawImage(image,0,0);
        const expected=sc.getImageData(0,0,source.width,source.height).data,actual=context.getImageData(rect.x,rect.y,rect.width,rect.height).data;
        regions.push({same:expected.length===actual.length&&expected.every((n,i)=>n===actual[i]),complete,width:source.width,height:source.height,duration:image.duration,timestamp:image.timestamp,
          partial:actual.some((v,i)=>i%4===3&&v>0&&v<255),empty:actual.every((v,i)=>i%4!==3||v===0)});
        image.close();
      }
      const pixels=context.getImageData(0,0,canvas.width,canvas.height).data;
      let transparentUnused=true;
      for(let y=0;y<canvas.height;y++)for(let x=0;x<canvas.width;x++)
        if(!manifest.frames.some((f:any)=>x>=f.x&&x<f.x+f.width&&y>=f.y&&y<f.y+f.height)&&pixels[(y*canvas.width+x)*4+3]!==0)transparentUnused=false;
      return {animated:track.animated,frameCount:track.frameCount,repetitions:track.repetitionCount,regions,transparentUnused};
    }finally{decoder.close();}
  },{bytes:Array.from(input),type:mime,png:Array.from(sheet),manifest});
}
test('actual original APNG/GIF convert independently decoded full frames and browser timing to exact transparent sheets, cancel/retry and preserve editor source',async({page},testInfo)=>{
  await page.setViewportSize({width:1440,height:900});
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));let downloads=0;page.on('download',()=>downloads++);
  await page.goto('/editor.html');
  await page.locator('#file').setInputFiles('assets/sample-art.png');await expect(page.locator('#status')).toContainText('Preview ready');
  const original=await page.locator('#outputCanvas').evaluate((c:HTMLCanvasElement)=>c.toDataURL());
  await page.locator('#animationImportOpen').click();
  await expect(page.locator('#animationImportCapability')).toContainText('PNG/APNG and GIF');
  const staticPng=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=8;c.height=6;return c.toDataURL('image/png').split(',')[1];});
  await page.locator('#animationImportFile').setInputFiles({name:'static.png',mimeType:'image/png',buffer:Buffer.from(staticPng,'base64')});
  await expect(page.locator('#animationImportStatus')).toContainText('static PNG');
  await expect(page.locator('#animationImportBuild')).toBeDisabled();
  await page.locator('#animationImportFile').setInputFiles(fixtures+'original-static.gif');
  await expect(page.locator('#animationImportStatus')).toContainText('static GIF');
  await page.locator('#animationImportFile').setInputFiles(fixtures+'original-alpha.apng');
  await expect(page.locator('#animationImportStatus')).toContainText('APNG animation confirmed');
  await expect(page.locator('#animationImportSource')).toContainText('8 × 6 px · 3 frames · 3 total plays');
  await expect(page.locator('#animationImportLayout')).toContainText('16 × 12 px sheet · 2 × 2 cells · 3 frames · 1 unused cell');
  expect(downloads).toBe(0);
  // Delay the first actual build decode; cancellation closes it before release.
  await page.evaluate(()=>{
    const original=ImageDecoder.prototype.decode;let first=true;
    ImageDecoder.prototype.decode=function(options){
      if(!first)return original.call(this,options);
      first=false;const decoder=this;
      return new Promise((resolve,reject)=>{(window as any).releaseAnimationDecode=()=>{
        ImageDecoder.prototype.decode=original;
        Promise.resolve().then(()=>original.call(decoder,options)).then(resolve,reject);
      };});
    };
  });
  await page.locator('#animationImportBuild').click();
  await expect.poll(()=>page.evaluate(()=>typeof (window as any).releaseAnimationDecode)).toBe('function');
  await page.locator('#animationImportCancel').click();await page.evaluate(()=>(window as any).releaseAnimationDecode());
  await expect(page.locator('#animationImportStatus')).toHaveText('Animation sheet cancelled.');
  await expect(page.locator('#animationImportDownload')).toBeDisabled();expect(downloads).toBe(0);
  for(const [name,type,format,durations,partial,empty] of [
    ['original-alpha.apng','image/png','APNG',[125000,250000,500000],[true,false,false],[false,true,false]],
    ['original-robot.gif','image/gif','GIF',[80000,120000,240000],[false,false,false],[false,false,false]]
  ] as const){
    if(format==='GIF'){
      await page.locator('#animationImportFile').setInputFiles(fixtures+name);
      await expect(page.locator('#animationImportStatus')).toContainText('GIF animation confirmed');
    }
    await page.locator('#animationImportBuild').click();
    await expect(page.locator('#animationImportStatus')).toContainText('Sheet ready');
    const sheet=await download(page,'#animationImportDownload','animation-sheet.png'),entries=unzipStored(await download(page,'#animationImportZip','ditherrune-animation-sheet.zip'));
    expect(entries['animation-sheet.png'].equals(sheet)).toBe(true);
    const manifest=JSON.parse(entries['animation.json'].toString());
    expect(manifest).toMatchObject({
      schemaVersion:1,type:'ditherrune-animation-sheet',source:{filename:name,format,type,width:8,height:6,frameCount:3},
      timing:{source:'browser ImageDecoder',unit:'microseconds',loopKnown:true,infinite:false,repetitionCount:2,plays:3},
      sheet:{filename:'animation-sheet.png',width:16,height:12},grid:{columns:2,rows:2,frameWidth:8,frameHeight:6,unusedCells:1}
    });
    expect(manifest.frames.map(({x,y,width,height,durationMicroseconds}:any)=>({x,y,width,height,durationMicroseconds}))).toEqual([
      {x:0,y:0,width:8,height:6,durationMicroseconds:durations[0]},
      {x:8,y:0,width:8,height:6,durationMicroseconds:durations[1]},
      {x:0,y:6,width:8,height:6,durationMicroseconds:durations[2]}
    ]);
    const actual=await compareDecodedFrames(page,readFileSync(fixtures+name),type,sheet,manifest);
    expect(actual.animated).toBe(true);expect(actual.frameCount).toBe(3);expect(actual.repetitions).toBe(2);expect(actual.transparentUnused).toBe(true);
    for(let i=0;i<3;i++){
      expect(actual.regions[i]).toEqual({same:true,complete:true,width:8,height:6,duration:durations[i],timestamp:durations.slice(0,i).reduce((a,b)=>a+b,0),partial:partial[i],empty:empty[i]});
      expect(manifest.frames[i].timestampMicroseconds).toBe(actual.regions[i].timestamp);
    }
    if(format==='APNG'){
      await expect(page.locator('#animationImportTiming')).toContainText('125 ms–500 ms per frame · 875 ms total');
      await page.locator('#animationImportDialog').evaluate(e=>{e.scrollTop=0;});
      await page.screenshot({path:testInfo.outputPath('animation-import-desktop.png')});
    }
  }
  await page.setViewportSize({width:320,height:740});
  await page.locator('#animationImportCanvas').scrollIntoViewIfNeeded();
  expect(await page.locator('#animationImportDialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
  expect(await page.locator('#animationImportCanvas').evaluate(canvas=>{const c=canvas.getBoundingClientRect(),p=canvas.closest('.atlas-preview')!.getBoundingClientRect();return c.left>=p.left&&c.right<=p.right&&c.top>=p.top&&c.bottom<=p.bottom&&Math.abs(c.width/c.height-16/12)<.02;})).toBe(true);
  await page.screenshot({path:testInfo.outputPath('animation-import-mobile.png')});
  await page.locator('#animationImportColumns').fill('4');await expect(page.locator('#animationImportBuild')).toBeDisabled();
  await expect(page.locator('#animationImportDownload')).toBeDisabled();
  await page.locator('#animationImportFit').click();await expect(page.locator('#animationImportBuild')).toBeEnabled();
  await page.locator('#animationImportClose').click();
  expect(await page.locator('#outputCanvas').evaluate((c:HTMLCanvasElement)=>c.toDataURL())).toBe(original);
  expect(errors).toEqual([]);
});
test('missing browser ImageDecoder disables animation conversion without affecting ordinary PNG import',async({page})=>{
  await page.addInitScript(()=>Object.defineProperty(window,'ImageDecoder',{configurable:true,value:undefined}));
  await page.goto('/editor.html');
  await page.locator('#animationImportOpen').click();
  await expect(page.locator('#animationImportCapability')).toContainText('does not support APNG/GIF');
  await expect(page.locator('#animationImportAdd')).toBeDisabled();
  await page.locator('#animationImportClose').click();
  await page.locator('#file').setInputFiles('assets/sample-art.png');
  await expect(page.locator('#status')).toContainText('Preview ready');
  await expect(page.locator('#download')).toBeEnabled();
});
