import test from 'node:test';
import assert from 'node:assert/strict';
import {planSpriteSheet,spriteManifest,createSpriteArchive,MAX_SPRITE_FRAMES,spriteContentBounds,MAX_TRIM_STRIPE_PIXELS} from '../src/editor/sprite-sheet.mjs';

test('sprite grid uses full-resolution pixel offsets, gaps and complete row-major frames',()=>{
  const p=planSpriteSheet(1200,800,{frameWidth:500,frameHeight:300,offsetX:10,offsetY:25,spacingX:20,spacingY:50});
  assert.equal(p.count,4);
  assert.equal(p.remainderRight,170);assert.equal(p.remainderBottom,125);
  assert.deepEqual(p.frames.map(({filename,x,y,row,column})=>({filename,x,y,row,column})),[
    {filename:'frame-0001.png',x:10,y:25,row:0,column:0},
    {filename:'frame-0002.png',x:530,y:25,row:0,column:1},
    {filename:'frame-0003.png',x:10,y:375,row:1,column:0},
    {filename:'frame-0004.png',x:530,y:375,row:1,column:1}
  ]);
  assert.deepEqual(spriteManifest(p).frames,p.frames);
});

test('sprite planner admits exactly 512 complete frames and rejects unsafe input',()=>{
  assert.equal(planSpriteSheet(512,1,{frameWidth:1,frameHeight:1}).count,MAX_SPRITE_FRAMES);
  for(const args of [
    [513,1,{frameWidth:1,frameHeight:1}],
    [10000,3000,{frameWidth:1000,frameHeight:1000}],
    [128,64,{frameWidth:129,frameHeight:64}],
    [128,64,{frameWidth:64,frameHeight:64,offsetX:65}],
    [128,64,{frameWidth:64,frameHeight:64,spacingX:-1}],
    [128,64,{frameWidth:1.5,frameHeight:64}],
    [128,64,{frameWidth:'32',frameHeight:64}],
    [0,64,{frameWidth:1,frameHeight:1}]
  ])assert.throws(()=>planSpriteSheet(...args),RangeError);
});

async function readZip(blob) {
  const bytes=new Uint8Array(await blob.arrayBuffer()),view=new DataView(bytes.buffer);
  const entries=new Map();let offset=0;
  while(view.getUint32(offset,true)===0x04034B50) {
    const size=view.getUint32(offset+18,true),nameLength=view.getUint16(offset+26,true),extra=view.getUint16(offset+28,true);
    const name=new TextDecoder().decode(bytes.subarray(offset+30,offset+30+nameLength));
    const start=offset+30+nameLength+extra;
    entries.set(name,bytes.slice(start,start+size));offset=start+size;
  }
  return entries;
}

test('archive extracts exact rectangles in order and adds deterministic metadata',async()=>{
  const sheet={width:10,height:10},plan=planSpriteSheet(10,10,{frameWidth:3,frameHeight:3,offsetX:1,offsetY:1,spacingX:1,spacingY:1});
  const draws=[],clears=[],progress=[];
  const context={clearRect:(...args)=>clears.push(args),drawImage:(...args)=>draws.push(args)};
  const canvas={width:0,height:0,getContext:()=>context};
  let encodes=0;
  const options={createCanvas:()=>canvas,encodePng:async()=>new Blob([String(++encodes)],{type:'image/png'}),onProgress:entry=>progress.push(entry)};
  const zip=await createSpriteArchive(sheet,plan,options);
  assert.equal(zip.type,'application/zip');
  assert.equal(draws.length,4);assert.equal(clears.length,4);
  assert.deepEqual(draws[1],[sheet,5,1,3,3,0,0,3,3]);
  assert.equal(canvas.width,1);assert.equal(canvas.height,1);
  assert.equal(context.imageSmoothingEnabled,false);
  assert.equal(sheet.width,10);assert.equal(sheet.height,10);
  const files=await readZip(zip);
  assert.deepEqual([...files.keys()],['frame-0001.png','frame-0002.png','frame-0003.png','frame-0004.png','frames.json']);
  assert.equal(new TextDecoder().decode(files.get('frame-0002.png')),'2');
  assert.deepEqual(JSON.parse(new TextDecoder().decode(files.get('frames.json'))),spriteManifest(plan));
  assert.ok(progress.some(p=>p.stage==='archiving'&&p.completed===p.total));
});

test('archive cancellation and mismatched source dimensions fail without partial ZIP',async()=>{
  const sheet={width:10,height:10},plan=planSpriteSheet(10,10,{frameWidth:5,frameHeight:5});
  const controller=new AbortController();
  const canvas={width:0,height:0,getContext:()=>({clearRect(){},drawImage(){}})};
  await assert.rejects(()=>createSpriteArchive(sheet,plan,{createCanvas:()=>canvas,signal:controller.signal,encodePng:async()=>{
    controller.abort();return new Blob(['frame'],{type:'image/png'});
  }}),error=>error.name==='AbortError');
  assert.equal(canvas.width,1);
  await assert.rejects(()=>createSpriteArchive({width:9,height:10},plan),/dimensions changed/);
  await assert.rejects(()=>createSpriteArchive(sheet,plan,{createCanvas:()=>canvas,encodePng:async()=>new Blob(['bad'],{type:'image/jpeg'})}),/PNG encoding failed/);
});

test('transparent bounds scan exact nonzero alpha, retains partial alpha, reads bounded stripes and ignores hidden RGB',()=>{
  const frame={x:7,y:9,width:1024,height:600},requests=[];
  const context={getImageData(x,y,width,height){
    requests.push({x,y,width,height});
    const data=new Uint8ClampedArray(width*height*4);
    data[0]=255; // hidden RGB must not make a frame nonempty
    for(const [px,py,alpha] of [[100,3,255],[800,599,1]])if(py>=y-frame.y&&py<y-frame.y+height)
      data[((py-(y-frame.y))*width+px)*4+3]=alpha;
    return {data};
  }};
  assert.deepEqual(spriteContentBounds(context,frame),{x:100,y:3,width:701,height:597});
  assert.equal(requests.length,3);
  assert.ok(requests.every(r=>r.width*r.height<=MAX_TRIM_STRIPE_PIXELS));
  assert.equal(requests[0].x,7);assert.equal(requests[0].y,9);
  assert.equal(spriteContentBounds({getImageData:()=>({data:new Uint8ClampedArray([1,2,3,0])})},{x:0,y:0,width:1,height:1}),null);
  assert.throws(()=>spriteContentBounds(context,{x:0,y:0,width:40000,height:1}));
  const controller=new AbortController();controller.abort();
  assert.throws(()=>spriteContentBounds(context,frame,{signal:controller.signal}),error=>error.name==='AbortError');
});

test('opt-in trim archive preserves original frame geometry with v2 offsets and transparent placeholder',async()=>{
  const plan=planSpriteSheet(8,4,{frameWidth:4,frameHeight:4});
  const sheet={width:8,height:4,getContext:()=>({getImageData(x,y,width,height){
    const data=new Uint8ClampedArray(width*height*4);
    if(x===0){data[(1*width+2)*4+3]=1;data[(2*width+3)*4+3]=255;}
    return {data};
  }})};
  const draws=[],clears=[],sizes=[];
  const canvas={width:0,height:0,getContext:()=>({clearRect:(...args)=>clears.push(args),drawImage:(...args)=>draws.push(args)})};
  const zip=await createSpriteArchive(sheet,plan,{trimTransparent:true,createCanvas:()=>canvas,encodePng:async()=>{sizes.push([canvas.width,canvas.height]);return new Blob(['test'],{type:'image/png'});}});
  assert.deepEqual(sizes,[[2,2],[1,1]]);assert.deepEqual(draws,[[sheet,2,1,2,2,0,0,2,2]]);
  assert.deepEqual(clears,[[0,0,2,2],[0,0,1,1]]);
  assert.equal(canvas.width,1);assert.equal(canvas.height,1);
  const files=await readZip(zip),manifest=JSON.parse(new TextDecoder().decode(files.get('frames.json')));
  assert.equal(manifest.schemaVersion,2);assert.equal(manifest.trim.mode,'alpha-zero-only');
  assert.deepEqual(manifest.frames,[
    {...plan.frames[0],contentRect:{x:2,y:1,width:2,height:2},pngWidth:2,pngHeight:2,empty:false},
    {...plan.frames[1],contentRect:null,pngWidth:1,pngHeight:1,empty:true}
  ]);
  assert.deepEqual(Object.keys(spriteManifest(plan)),['schemaVersion','coordinateSystem','order','sheet','grid','frames']);
  assert.equal(spriteManifest(plan).schemaVersion,1);
  await assert.rejects(()=>createSpriteArchive(sheet,plan,{trimTransparent:'true'}),TypeError);
});

import {rawSpriteFrame,createRawSpriteArchive} from '../src/editor/sprite-sheet.mjs';
import {encodeRgbaPNG,decodePNG} from '../tools/cli/png.mjs';
test('raw sprite extraction keeps exact transparent hidden RGB and nonzero alpha, shares unchanged v1 manifest',async()=>{
  const image={width:5,height:3,data:new Uint8ClampedArray(Array.from({length:15},(_,n)=>[n,2*n,3*n,n%3===0?0:n%3===1?1:255]).flat())};
  const original=image.data.slice(),plan=planSpriteSheet(5,3,{frameWidth:2,frameHeight:2,offsetX:1,spacingX:0});
  const extracted=rawSpriteFrame(image,plan.frames[0]);
  assert.deepEqual(extracted.data,new Uint8ClampedArray([...image.data.slice(4,12),...image.data.slice(24,32)]));
  const archive=await createRawSpriteArchive(image,plan,{encodePng:encodeRgbaPNG}),entries=await readZip(archive);
  assert.deepEqual(JSON.parse(new TextDecoder().decode(entries.get('frames.json'))),spriteManifest(plan));
  assert.deepEqual(decodePNG(entries.get('frame-0001.png')),extracted);
  assert.deepEqual(image.data,original);
  assert.throws(()=>rawSpriteFrame(image,{x:4,y:0,width:2,height:1}),RangeError);
  assert.throws(()=>rawSpriteFrame({...image,data:new Uint8Array(3)},plan.frames[0]),/Invalid raw RGBA/);
});
test('raw ZIP enforces archive bound including manifest, rejects malformed frame encoder and cancellation',async()=>{
  const image={width:2,height:2,data:new Uint8ClampedArray(16)},plan=planSpriteSheet(2,2,{frameWidth:1,frameHeight:1});
  let encodes=0;
  await assert.rejects(createRawSpriteArchive(image,plan,{maxBytes:1,encodePng:()=>{encodes++;}}),/safe size limit/);assert.equal(encodes,0);
  await assert.rejects(createRawSpriteArchive(image,plan,{encodePng:()=>new Uint8Array(16)}),/encoding failed/);
  await assert.rejects(createRawSpriteArchive({...image,width:3},plan,{encodePng:encodeRgbaPNG}),/dimensions do not match/);
  const controller=new AbortController();
  await assert.rejects(createRawSpriteArchive(image,plan,{signal:controller.signal,encodePng:frame=>{const png=encodeRgbaPNG(frame);controller.abort();return png;}}),{name:'AbortError'});
});
