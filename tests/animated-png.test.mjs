import test from 'node:test';
import assert from 'node:assert/strict';
import {crc32,inflateSync} from 'node:zlib';
import {encodeAnimatedPNG,validateAnimatedPNG,MAX_APNG_FRAME_PIXELS,MAX_APNG_FRAMES,supportsAnimatedPNG} from '../src/export/animated-png.mjs';

function parsePng(bytes){
  assert.deepEqual([...bytes.subarray(0,8)],[137,80,78,71,13,10,26,10]);
  const chunks=[];let pos=8;
  while(pos<bytes.length){
    const length=bytes.readUInt32BE(pos),type=bytes.toString('ascii',pos+4,pos+8),end=pos+8+length;
    assert.ok(end+4<=bytes.length);
    assert.equal(bytes.readUInt32BE(end),crc32(bytes.subarray(pos+4,end)),type+' CRC');
    chunks.push({type,data:bytes.subarray(pos+8,end)});pos=end+4;
  }
  assert.equal(pos,bytes.length);return chunks;
}
const frames=[
  new Uint8ClampedArray([255,0,0,255,0,0,0,0,0,255,0,128,0,0,255,1]),
  new Uint8ClampedArray([0,0,0,0,20,30,40,255,0,0,255,128,255,0,0,255]),
  new Uint8ClampedArray([0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0])
];
const input={width:2,height:2,frameCount:3,fps:12,plays:2};
const readFrame=index=>({width:2,height:2,data:frames[index]});
test('actual APNG chunk sequence, independent CRC, delay, play count and lossless RGBA data',async()=>{
  assert.equal(supportsAnimatedPNG(),true);
  const progress=[];
  const blob=await encodeAnimatedPNG(input,{readFrame,onProgress:event=>progress.push(event)});
  assert.equal(blob.type,'image/png');
  const chunks=parsePng(Buffer.from(await blob.arrayBuffer()));
  assert.deepEqual(chunks.map(c=>c.type),['IHDR','acTL','fcTL','IDAT','fcTL','fdAT','fcTL','fdAT','IEND']);
  const ihdr=chunks[0].data;assert.deepEqual([ihdr.readUInt32BE(0),ihdr.readUInt32BE(4),...ihdr.subarray(8)],[2,2,8,6,0,0,0]);
  const actl=chunks[1].data;assert.deepEqual([actl.readUInt32BE(0),actl.readUInt32BE(4)],[3,2]);
  let sequence=0,index=0;
  for(const c of chunks.slice(2)){
    if(c.type==='fcTL'){
      const d=c.data;assert.equal(d.length,26);
      assert.deepEqual([d.readUInt32BE(0),d.readUInt32BE(4),d.readUInt32BE(8),d.readUInt32BE(12),d.readUInt32BE(16),d.readUInt16BE(20),d.readUInt16BE(22),d[24],d[25]],[sequence++,2,2,0,0,1,12,0,0]);
    }else if(c.type==='IDAT'||c.type==='fdAT'){
      if(c.type==='fdAT')assert.equal(c.data.readUInt32BE(0),sequence++);
      const raw=inflateSync(c.data.subarray(c.type==='fdAT'?4:0));
      const expected=Buffer.from([0,...frames[index].subarray(0,8),0,...frames[index].subarray(8)]);
      assert.deepEqual(raw,expected);index++;
    }
  }
  assert.equal(index,3);assert.deepEqual(progress,[{completed:1,total:3},{completed:2,total:3},{completed:3,total:3}]);
});
test('range, frame and byte bounds fail before partial outputs; abort is checked between frames',async()=>{
  assert.equal(validateAnimatedPNG({...input,frameCount:MAX_APNG_FRAMES,plays:0}).frameCount,256);
  assert.equal(validateAnimatedPNG({...input,width:1024,height:1024,frameCount:2}).width*1024,MAX_APNG_FRAME_PIXELS);
  for(const opts of [{width:4097},{width:1025,height:1024},{width:1024,height:1024,frameCount:20},{frameCount:1},{frameCount:257},{fps:25},{fps:0},{plays:100},{plays:-1},{plays:'1'}])
    assert.throws(()=>validateAnimatedPNG({...input,...opts}));
  let reads=0;await assert.rejects(()=>encodeAnimatedPNG({...input,frameCount:257},{readFrame:()=>{reads++;return readFrame(0);}}),/Select 2–256/);
  assert.equal(reads,0);
  await assert.rejects(()=>encodeAnimatedPNG(input,{readFrame:()=>({width:1,height:2,data:frames[0]})}),/dimensions or RGBA/);
  await assert.rejects(()=>encodeAnimatedPNG(input,{readFrame,maxBytes:50}),/output limit/);
  const controller=new AbortController();reads=0;
  await assert.rejects(()=>encodeAnimatedPNG(input,{signal:controller.signal,readFrame:index=>{reads++;return readFrame(index);},onProgress:()=>controller.abort()}),e=>e.name==='AbortError');
  assert.equal(reads,1);
});
test('explicit nonlooping and infinite play counts produce correct acTL data',async()=>{
  for(const plays of [0,1,99]){
    const blob=await encodeAnimatedPNG({...input,plays},{readFrame});
    const ac=parsePng(Buffer.from(await blob.arrayBuffer())).find(c=>c.type==='acTL').data;
    assert.equal(ac.readUInt32BE(4),plays);
  }
});
test('missing CompressionStream fails before trying to read sprite pixels',async()=>{
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'CompressionStream');
  let reads=0;
  try{
    Object.defineProperty(globalThis,'CompressionStream',{configurable:true,writable:true,value:undefined});
    assert.equal(supportsAnimatedPNG(),false);
    await assert.rejects(()=>encodeAnimatedPNG(input,{readFrame:()=>{reads++;return readFrame(0);}}),/requires browser deflate support/);
    assert.equal(reads,0);
  }finally{if(descriptor)Object.defineProperty(globalThis,'CompressionStream',descriptor);else delete globalThis.CompressionStream;}
});
