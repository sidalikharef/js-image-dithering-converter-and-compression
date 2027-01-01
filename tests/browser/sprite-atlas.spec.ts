import {expect,test,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {encodeAnimatedPNG} from '../../src/export/animated-png.mjs';
async function fixtureFiles(page:Page){
  const pngs=await page.evaluate(()=>{
    const make=(width:number,height:number,draw:(ctx:CanvasRenderingContext2D)=>void)=>{
      const c=document.createElement('canvas');c.width=width;c.height=height;draw(c.getContext('2d')!);return c.toDataURL('image/png').split(',')[1];
    };
    return [
      make(5,3,ctx=>{ctx.fillStyle='#FF004D';ctx.fillRect(1,0,3,2);ctx.fillStyle='rgba(255,0,77,.5)';ctx.fillRect(2,2,1,1);}),
      make(3,5,ctx=>{ctx.fillStyle='#00E436';ctx.fillRect(0,1,3,3);ctx.fillStyle='rgba(0,228,54,.5)';ctx.fillRect(1,4,1,1);}),
      make(2,2,ctx=>{ctx.fillStyle='#29ADFF';ctx.fillRect(0,0,2,1);ctx.fillRect(1,1,1,1);})
    ];
  });
  return pngs.map((png,index)=>({name:['leaf.png','leaf.PNG','spark.png'][index],mimeType:'image/png',buffer:Buffer.from(png,'base64')}));
}
function unzipStored(bytes:Buffer){
  const entries:Record<string,Buffer>={};let offset=0;
  while(bytes.readUInt32LE(offset)===0x04034b50){
    const size=bytes.readUInt32LE(offset+18),n=bytes.readUInt16LE(offset+26),extra=bytes.readUInt16LE(offset+28),start=offset+30+n+extra;
    entries[bytes.subarray(offset+30,offset+30+n).toString()]=bytes.subarray(start,start+size);offset=start+size;
  }return entries;
}
async function download(page:Page,selector:string,name:string){
  const event=page.waitForEvent('download');await page.locator(selector).click();const file=await event;
  expect(file.suggestedFilename()).toBe(name);return readFileSync(await file.path());
}
test('local fixed-cell atlas reconstructs every exact decoded PNG region, deterministic names/order, transparent gaps, cancel/retry and no source replacement',async({page},testInfo)=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  let downloaded=0;page.on('download',()=>downloaded++);
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/editor.html');
  await page.locator('#file').setInputFiles('assets/sample-art.png');await expect(page.locator('#status')).toContainText('Preview ready');
  const original=await page.locator('#outputCanvas').evaluate((c:HTMLCanvasElement)=>c.toDataURL());
  const files=await fixtureFiles(page);
  await page.evaluate(()=>{
    const create=window.createImageBitmap;let count=0;(window as any).atlasDecoded=()=>count;
    window.createImageBitmap=function(...args:any[]){count++;return create.apply(window,args as any);};
  });
  await page.locator('#atlasOpen').click();
  await page.locator('#atlasAdd').focus();await expect(page.locator('#atlasAdd')).toBeFocused();
  await page.locator('#atlasFiles').setInputFiles(files);
  await expect(page.locator('#atlasStatus')).toContainText('Added 3 static PNG');
  await expect(page.locator('.atlas-list-row')).toHaveCount(3);
  expect(await page.evaluate(()=>(window as any).atlasDecoded())).toBe(0);
  await expect(page.locator('.atlas-list-row').nth(1)).toContainText('leaf (2).png');
  await page.locator('#atlasFiles').setInputFiles([files[0],{name:'broken.png',mimeType:'image/png',buffer:Buffer.alloc(40)}]);
  await expect(page.locator('#atlasStatus')).toContainText('Files not added: broken.png');
  await expect(page.locator('.atlas-list-row')).toHaveCount(3);
  expect(await page.evaluate(()=>(window as any).atlasDecoded())).toBe(0);
  await page.getByRole('button',{name:'Move sprite 3 up'}).focus();await page.keyboard.press('Enter');
  await expect(page.locator('.atlas-list-row').nth(1)).toContainText('spark.png');
  await expect(page.getByRole('button',{name:'Move sprite 2 up'})).toBeFocused();
  for(const [id,value] of [['atlasCellWidth','8'],['atlasCellHeight','8'],['atlasColumns','2'],['atlasGap','2'],['atlasPadding','1']])await page.locator('#'+id).fill(value);
  await expect(page.locator('#atlasLayout')).toContainText('20 × 20 px sheet');
  await page.locator('#atlasCellWidth').fill('4');
  await expect(page.locator('#atlasLayout')).toContainText('does not fit');
  await expect(page.locator('#atlasBuild')).toBeDisabled();
  await page.locator('#atlasCellWidth').fill('8');await expect(page.locator('#atlasBuild')).toBeEnabled();
  // Delay one actual bitmap decode, then release it after clicking Cancel.
  await page.evaluate(()=>{
    const native=window.createImageBitmap;
    window.createImageBitmap=function(...args:any[]){
      window.createImageBitmap=native;
      return new Promise((resolve,reject)=>{(window as any).releaseAtlasBitmap=()=>native.apply(window,args as any).then(resolve,reject);});
    } as typeof createImageBitmap;
  });
  await page.locator('#atlasBuild').click();
  await expect.poll(()=>page.evaluate(()=>typeof (window as any).releaseAtlasBitmap)).toBe('function');
  await page.locator('#atlasCancel').click();await page.evaluate(()=>(window as any).releaseAtlasBitmap());
  await expect(page.locator('#atlasStatus')).toHaveText('Atlas build cancelled.');
  await expect(page.locator('#atlasDownload')).toBeDisabled();expect(downloaded).toBe(0);
  await page.locator('#atlasBuild').click();await expect(page.locator('#atlasStatus')).toContainText('Atlas ready');
  await expect(page.locator('#atlasCanvas')).toBeVisible();
  await expect(page.locator('#atlasGuides')).toBeVisible();
  const actualPreview=await page.locator('#atlasCanvas').evaluate((c:HTMLCanvasElement)=>c.toDataURL());
  await page.locator('#atlasGuideToggle').uncheck();await expect(page.locator('#atlasGuides')).toBeHidden();
  await page.locator('#atlasGuideToggle').check();await expect(page.locator('#atlasGuides')).toBeVisible();
  expect(await page.locator('#atlasCanvas').evaluate((c:HTMLCanvasElement)=>c.toDataURL())).toBe(actualPreview);
  expect(await page.evaluate(()=>(window as any).atlasDecoded())).toBe(4); // one cancelled actual decode + three successful
  expect(downloaded).toBe(0);
  const png=await download(page,'#atlasDownload','atlas.png'),zip=unzipStored(await download(page,'#atlasZip','ditherrune-atlas.zip'));
  expect(zip['atlas.png'].equals(png)).toBe(true);
  const manifest=JSON.parse(zip['atlas.json'].toString());
  expect(manifest).toMatchObject({
    schemaVersion:1,type:'ditherrune-fixed-cell-atlas',atlas:{filename:'atlas.png',width:20,height:20},
    grid:{columns:2,rows:2,cellWidth:8,cellHeight:8,gap:2,padding:1,alignment:'center',unusedCells:1},
    sprites:[
      {id:'sprite-0001',name:'leaf.png',sourceName:'leaf.png',rect:{x:2,y:3,width:5,height:3}},
      {id:'sprite-0002',name:'spark.png',sourceName:'spark.png',rect:{x:14,y:4,width:2,height:2}},
      {id:'sprite-0003',name:'leaf (2).png',sourceName:'leaf.png',rect:{x:3,y:12,width:3,height:5}}
    ]
  });
  const results=await page.evaluate(async({png,files,sprites})=>{
    async function decode(bytes:number[]){
      const image=await createImageBitmap(new Blob([new Uint8Array(bytes)],{type:'image/png'}));
      const c=document.createElement('canvas');c.width=image.width;c.height=image.height;
      const context=c.getContext('2d')!;context.drawImage(image,0,0);image.close();return context;
    }
    const atlas=await decode(png),pixels=atlas.getImageData(0,0,20,20).data,regions=[];
    for(let i=0;i<sprites.length;i++){
      const source=await decode(files[i]),r=sprites[i].rect,expected=source.getImageData(0,0,r.width,r.height).data,actual=atlas.getImageData(r.x,r.y,r.width,r.height).data;
      regions.push({same:expected.length===actual.length&&expected.every((v,j)=>v===actual[j]),partial:actual.some((v,j)=>j%4===3&&v>0&&v<255)});
    }
    let transparentPadding=true;
    for(let y=0;y<20;y++)for(let x=0;x<20;x++)if(!sprites.some(({rect:r}:any)=>x>=r.x&&x<r.x+r.width&&y>=r.y&&y<r.y+r.height)&&pixels[(y*20+x)*4+3]!==0)transparentPadding=false;
    return {regions,transparentPadding};
  },{png:Array.from(png),files:[files[0],files[2],files[1]].map(f=>Array.from(f.buffer)),sprites:manifest.sprites});
  expect(results).toEqual({regions:[{same:true,partial:true},{same:true,partial:false},{same:true,partial:true}],transparentPadding:true});
  await page.locator('#atlasDialog').evaluate(el=>{el.scrollTop=0;});
  await page.screenshot({path:testInfo.outputPath('sprite-atlas-desktop.png')});
  await page.setViewportSize({width:320,height:740});
  expect(await page.locator('#atlasDialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
  expect(await page.locator('#atlasCanvas').evaluate(canvas=>{
    const c=canvas.getBoundingClientRect(),p=canvas.closest('.atlas-preview')!.getBoundingClientRect(),g=document.getElementById('atlasGuides')!.getBoundingClientRect();
    return c.left>=p.left&&c.right<=p.right&&c.top>=p.top&&c.bottom<=p.bottom&&Math.abs(c.width-c.height)<1&&Math.abs(c.width-g.width)<1&&Math.abs(c.height-g.height)<1;
  })).toBe(true);
  await page.locator('#atlasCanvas').scrollIntoViewIfNeeded();
  await page.screenshot({path:testInfo.outputPath('sprite-atlas-mobile.png')});
  await page.locator('#atlasClose').click();
  expect(await page.locator('#outputCanvas').evaluate((c:HTMLCanvasElement)=>c.toDataURL())).toBe(original);
  await page.locator('#atlasOpen').click();await expect(page.locator('#atlasDownload')).toBeEnabled();
  await page.locator('#atlasClear').click();await expect(page.locator('.atlas-list-row')).toHaveCount(0);
  await expect(page.locator('#atlasDownload')).toBeDisabled();
  await page.keyboard.press('Escape');await expect(page.locator('#atlasDialog')).toBeHidden();
  expect(errors).toEqual([]);
});

test('atlas is available without source, rejects animated PNG before decode, top-left placement and exact PNG remain usable',async({page})=>{
  await page.goto('/editor.html');
  await expect(page.locator('#status')).toContainText('Select an image to begin.');
  const files=await fixtureFiles(page);
  const apng=await encodeAnimatedPNG({width:2,height:2,frameCount:2,fps:8,plays:0},{readFrame:()=>({width:2,height:2,data:new Uint8ClampedArray(16)})});
  await page.locator('#atlasOpen').click();
  await page.locator('#atlasFiles').setInputFiles([{name:'animated.png',mimeType:'image/png',buffer:Buffer.from(await apng.arrayBuffer())}]);
  await expect(page.locator('#atlasStatus')).toContainText('Animated PNG is not a static sprite');
  await expect(page.locator('.atlas-list-row')).toHaveCount(0);
  await page.locator('#atlasFiles').setInputFiles([files[2]]);
  await expect(page.locator('#atlasStatus')).toContainText('Added 1 static PNG');
  await page.locator('#atlasCellWidth').fill('8');await page.locator('#atlasCellHeight').fill('8');await page.locator('#atlasPadding').fill('1');
  await page.locator('#atlasAlignment').selectOption('top-left');
  await page.locator('#atlasBuild').click();await expect(page.locator('#atlasStatus')).toContainText('Atlas ready');
  const entries=unzipStored(await download(page,'#atlasZip','ditherrune-atlas.zip'));
  const manifest=JSON.parse(entries['atlas.json'].toString());
  expect(manifest.atlas).toEqual({filename:'atlas.png',width:10,height:10});
  expect(manifest.sprites[0].rect).toEqual({x:1,y:1,width:2,height:2});
  await page.locator('#atlasClose').click();
  await expect(page.locator('#status')).toContainText('Select an image to begin.');
});
