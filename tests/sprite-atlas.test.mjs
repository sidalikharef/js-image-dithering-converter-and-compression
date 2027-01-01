import test from 'node:test';
import assert from 'node:assert/strict';
import {encodeRgbaPNG,decodePNG} from '../tools/cli/png.mjs';
import {encodeAnimatedPNG} from '../src/export/animated-png.mjs';
import {inspectAtlasPng,inspectAtlasFiles,planSpriteAtlas,atlasFitSettings,buildSpriteAtlas,createSpriteAtlasZip,MAX_ATLAS_FILE_BYTES,MAX_ATLAS_FILES} from '../src/editor/sprite-atlas.mjs';

const file=(name,width,height)=>new File([encodeRgbaPNG({width,height,data:new Uint8ClampedArray(width*height*4)})],name,{type:'image/png'});
const files=[file('leaf.png',5,3),file('leaf.PNG',3,5),file('spark.png',2,2)];
const settings={columns:2,cellWidth:8,cellHeight:8,gap:2,padding:1,alignment:'center'};
test('static PNG metadata is validated before decode; APNG, invalid signatures, unsafe dimensions and aggregate bounds rejected',async()=>{
  const entries=await inspectAtlasFiles(files);
  assert.deepEqual(entries.map(({name,width,height})=>({name,width,height})),[{name:'leaf.png',width:5,height:3},{name:'leaf.png',width:3,height:5},{name:'spark.png',width:2,height:2}]);
  const bad=new File([new Uint8Array(40)],'bad.png',{type:'image/png'});
  await assert.rejects(()=>inspectAtlasFiles([files[0],bad],{existing:entries}),/bad.png: Expected a static PNG/);
  assert.equal(entries.length,3);
  await assert.rejects(()=>inspectAtlasFiles(Array.from({length:MAX_ATLAS_FILES+1},()=>files[0])),/up to 64/);
  await assert.rejects(()=>inspectAtlasPng(new Blob([new Uint8Array(MAX_ATLAS_FILE_BYTES+1)])),/8 MiB/);
  const changed=Buffer.from(await files[0].arrayBuffer());changed.writeUInt32BE(2049,16);
  await assert.rejects(()=>inspectAtlasPng(new File([changed],'large.png')),/PNG width/);
  const trailing=new File([await files[0].arrayBuffer(),Uint8Array.of(0)],'trailing.png');
  await assert.rejects(()=>inspectAtlasPng(trailing),/trailing data/);
  const apng=await encodeAnimatedPNG({width:2,height:2,frameCount:2,fps:8,plays:1},{readFrame:()=>({width:2,height:2,data:new Uint8ClampedArray(16)})});
  await assert.rejects(()=>inspectAtlasPng(new File([apng],'animated.png')),/Animated PNG is not a static sprite/);
  const controller=new AbortController();controller.abort();
  await assert.rejects(()=>inspectAtlasFiles(files,{signal:controller.signal}),e=>e.name==='AbortError');
});
test('fixed geometry, integer centered offsets, duplicate names, padding/gap, unused cells and top-left placement',async()=>{
  const entries=await inspectAtlasFiles(files);
  assert.deepEqual(atlasFitSettings(entries),{cellWidth:5,cellHeight:5,columns:2});
  const manifest=planSpriteAtlas(entries,settings);
  assert.deepEqual(manifest.atlas,{filename:'atlas.png',width:20,height:20});
  assert.deepEqual(manifest.grid,{columns:2,rows:2,cellWidth:8,cellHeight:8,gap:2,padding:1,alignment:'center',unusedCells:1});
  assert.deepEqual(manifest.sprites.map(s=>({id:s.id,name:s.name,cell:s.cell,rect:s.rect})),[
    {id:'sprite-0001',name:'leaf.png',cell:{x:1,y:1,width:8,height:8},rect:{x:2,y:3,width:5,height:3}},
    {id:'sprite-0002',name:'leaf (2).png',cell:{x:11,y:1,width:8,height:8},rect:{x:13,y:2,width:3,height:5}},
    {id:'sprite-0003',name:'spark.png',cell:{x:1,y:11,width:8,height:8},rect:{x:4,y:14,width:2,height:2}}
  ]);
  const top=planSpriteAtlas(entries,{...settings,alignment:'top-left'});
  assert.deepEqual(top.sprites[0].rect,{x:1,y:1,width:5,height:3});
  for(const options of [{columns:4},{cellWidth:4},{gap:-1},{padding:129},{cellWidth:2048,cellHeight:2048,columns:2},{alignment:'random'}])
    assert.throws(()=>planSpriteAtlas(entries,{...settings,...options}));
});
test('atlas builder revalidates static data, decodes sequentially, draws exact positions and closes before next frame',async()=>{
  const entries=await inspectAtlasFiles(files),draws=[],closed=[],progress=[];
  let active=0,maxActive=0;
  const ctx={clearRect(){},drawImage(image,x,y){draws.push([image.width,image.height,x,y]);}};
  const canvas={width:1,height:1,getContext:()=>ctx};
  const result=await buildSpriteAtlas(entries,settings,{createCanvas:()=>canvas,decodeImage:async f=>{
    active++;maxActive=Math.max(maxActive,active);const image=decodePNG(new Uint8Array(await f.arrayBuffer()));
    return {...image,close(){active--;closed.push(f.name);}};
  },encodePng:async c=>new Blob([encodeRgbaPNG({width:c.width,height:c.height,data:new Uint8ClampedArray(c.width*c.height*4)})],{type:'image/png'}),onProgress:p=>progress.push(p)});
  assert.equal(maxActive,1);assert.equal(active,0);assert.deepEqual(closed,files.map(f=>f.name));
  assert.deepEqual(draws,[[5,3,2,3],[3,5,13,2],[2,2,4,14]]);
  assert.deepEqual([canvas.width,canvas.height],[20,20]);assert.equal(result.manifest.type,'ditherrune-fixed-cell-atlas');
  assert.ok(progress.some(p=>p.stage==='encoding'));
  const zip=Buffer.from(await (await createSpriteAtlasZip(result.blob,result.manifest)).arrayBuffer());
  let offset=0;const extracted={};
  while(zip.readUInt32LE(offset)===0x04034b50){
    const size=zip.readUInt32LE(offset+18),n=zip.readUInt16LE(offset+26),extra=zip.readUInt16LE(offset+28),start=offset+30+n+extra;
    extracted[zip.subarray(offset+30,offset+30+n).toString()]=zip.subarray(start,start+size);offset=start+size;
  }
  assert.deepEqual(JSON.parse(extracted['atlas.json'].toString()),result.manifest);
  assert.deepEqual([decodePNG(extracted['atlas.png']).width,decodePNG(extracted['atlas.png']).height],[20,20]);
  const forged={...entries[0],width:6};let reads=0;
  await assert.rejects(()=>buildSpriteAtlas([forged],{...settings,columns:1},{createCanvas:()=>canvas,decodeImage:()=>{reads++;}}),/header changed/);
  assert.equal(reads,0);assert.equal(canvas.width,1);
});
test('cancellation closes decoded bitmap and releases partial atlas canvas without encoding',async()=>{
  const entries=await inspectAtlasFiles(files),controller=new AbortController();
  let closed=0,encoded=0;
  const canvas={width:0,height:0,getContext:()=>({clearRect(){},drawImage(){}})};
  await assert.rejects(()=>buildSpriteAtlas(entries,settings,{signal:controller.signal,createCanvas:()=>canvas,
    decodeImage:async()=>{controller.abort();return {width:5,height:3,close(){closed++;}};},encodePng:async()=>{encoded++;}}),e=>e.name==='AbortError');
  assert.equal(closed,1);assert.equal(encoded,0);assert.equal(canvas.width,1);assert.equal(canvas.height,1);
});

import {fitRawAtlasGrid,buildRawSpriteAtlas} from '../src/editor/sprite-atlas.mjs';
test('raw atlas uses shared fixed planner and copies hidden RGBA exactly, with transparent padding and unused cells',()=>{
  const a={name:'sprite.png',width:2,height:1,data:new Uint8ClampedArray([23,45,67,0,255,0,0,1])};
  const b={name:'sprite.png',width:1,height:2,data:new Uint8ClampedArray([1,2,3,128,42,43,44,255])};
  const original=[a.data.slice(),b.data.slice()],settings={columns:2,cellWidth:3,cellHeight:3,gap:1,padding:1,alignment:'center'};
  const {image,manifest}=buildRawSpriteAtlas([a,b],settings,{maxPixels:100});
  assert.deepEqual(manifest,planSpriteAtlas([a,b],settings));
  const expected=new Uint8ClampedArray(image.data.length);
  for(let i=0;i<2;i++){
    const entry=[a,b][i],rect=manifest.sprites[i].rect;
    for(let y=0;y<entry.height;y++)expected.set(entry.data.subarray(y*entry.width*4,(y+1)*entry.width*4),((rect.y+y)*image.width+rect.x)*4);
  }
  assert.deepEqual(image.data,expected);assert.deepEqual([a.data,b.data],original);
  assert.equal(manifest.sprites[1].name,'sprite (2).png');
  const fit=fitRawAtlasGrid([a,b],{}, {maxPixels:100});
  assert.deepEqual([fit.cellWidth,fit.cellHeight],[2,2]);assert.deepEqual(fit,fitRawAtlasGrid([a,b],{}, {maxPixels:100}));
  assert.throws(()=>fitRawAtlasGrid([a,b],{columns:2,cellWidth:3,cellHeight:3},{maxPixels:5}),/pixel output limit/);
  assert.throws(()=>fitRawAtlasGrid([a,b],{cellWidth:3,cellHeight:3},{maxPixels:5}),/No complete atlas grid/);
  assert.throws(()=>buildRawSpriteAtlas([a,{...b,data:new Uint8ClampedArray(1)}],settings,{maxPixels:100}),/Invalid decoded raw sprite/);
  const controller=new AbortController();controller.abort();
  assert.throws(()=>buildRawSpriteAtlas([a,b],settings,{signal:controller.signal}),{name:'AbortError'});
});
