import test from 'node:test';
import assert from 'node:assert/strict';
import {planSpriteSheet,spriteManifest,createSpriteArchive,MAX_SPRITE_FRAMES} from '../src/editor/sprite-sheet.mjs';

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
