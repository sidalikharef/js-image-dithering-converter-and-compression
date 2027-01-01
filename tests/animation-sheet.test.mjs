import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {inspectAnimationBytes,animationSheetCapabilities,inspectAnimationFile,planAnimationSheet,chooseAnimationColumns,buildAnimationSheet,createAnimationSheetZip,MAX_ANIMATION_INPUT_BYTES} from '../src/editor/animation-sheet.mjs';
const apng=await readFile(new URL('./fixtures/animations/original-alpha.apng',import.meta.url));
const gif=await readFile(new URL('./fixtures/animations/original-robot.gif',import.meta.url));
const staticGif=await readFile(new URL('./fixtures/animations/original-static.gif',import.meta.url));
function onlyDefaultPNG(bytes){
  const parts=[bytes.subarray(0,8)];let offset=8;
  while(offset<bytes.length){const length=bytes.readUInt32BE(offset),type=bytes.subarray(offset+4,offset+8).toString();if(!['acTL','fcTL','fdAT'].includes(type))parts.push(bytes.subarray(offset,offset+length+12));offset+=length+12;}
  return Buffer.concat(parts);
}
test('actual independent APNG/GIF fixtures preflight exact animated counts and bounds before decoder allocation',()=>{
  assert.deepEqual(inspectAnimationBytes(apng),{format:'APNG',type:'image/png',width:8,height:6,frameCount:3});
  assert.deepEqual(inspectAnimationBytes(gif),{format:'GIF',type:'image/gif',width:8,height:6,frameCount:3});
  assert.throws(()=>inspectAnimationBytes(onlyDefaultPNG(apng)),/static PNG/);
  assert.throws(()=>inspectAnimationBytes(staticGif),/static GIF/);
  assert.throws(()=>inspectAnimationBytes(gif.subarray(0,gif.length-1)),/trailer/);
  assert.throws(()=>inspectAnimationBytes(apng.subarray(0,apng.length-2)),/chunks|Truncated/);
  const largeGif=Buffer.from(gif);largeGif.writeUInt16LE(1025,6);assert.throws(()=>inspectAnimationBytes(largeGif),/1,024 px/);
  const largeCount=Buffer.from(apng);const actl=largeCount.indexOf('acTL');largeCount.writeUInt32BE(129,actl+4);assert.throws(()=>inspectAnimationBytes(largeCount),/2–128/);
  const badRect=Buffer.from(apng);const fctl=badRect.indexOf('fcTL');badRect.writeUInt32BE(999,fctl+4+12);assert.throws(()=>inspectAnimationBytes(badRect),/exceeds its declared canvas/);
  assert.throws(()=>inspectAnimationBytes(new Uint8Array(MAX_ANIMATION_INPUT_BYTES+1)),/16 MiB/);
  const controller=new AbortController();controller.abort();assert.throws(()=>inspectAnimationBytes(gif,{signal:controller.signal}),e=>e.name==='AbortError');
});
test('row-major fixed complete-frame geometry, transparent unused cells, and safe auto columns',()=>{
  const meta=inspectAnimationBytes(apng);assert.equal(chooseAnimationColumns(meta),2);
  const plan=planAnimationSheet(meta,2);
  assert.deepEqual(plan.sheet,{filename:'animation-sheet.png',width:16,height:12});
  assert.deepEqual(plan.grid,{columns:2,rows:2,frameWidth:8,frameHeight:6,unusedCells:1});
  assert.deepEqual(plan.frames,[
    {index:1,row:0,column:0,x:0,y:0,width:8,height:6},
    {index:2,row:0,column:1,x:8,y:0,width:8,height:6},
    {index:3,row:1,column:0,x:0,y:6,width:8,height:6}
  ]);
  assert.throws(()=>planAnimationSheet(meta,4));assert.throws(()=>planAnimationSheet({...meta,frameCount:1},1));
  assert.throws(()=>planAnimationSheet({width:1024,height:1024,frameCount:16},4),/16 million/);
  assert.throws(()=>planAnimationSheet({width:1024,height:500,frameCount:5},5),/4,096 px/);
});
function decoderFixture({repetitionCount=Infinity,onFrame=()=>{}}={}){
  const audit={instances:0,decoderClosed:0,closedFrames:0,active:0,maxActive:0,indices:[]};
  class Decoder {
    static async isTypeSupported(){return true;}
    constructor(){audit.instances++;this.tracks={ready:Promise.resolve(),selectedTrack:{animated:true,frameCount:3,repetitionCount}};this.completed=Promise.resolve();}
    close(){audit.decoderClosed++;}
    async decode({frameIndex}){
      audit.indices.push(frameIndex);audit.active++;audit.maxActive=Math.max(audit.active,audit.maxActive);onFrame(frameIndex);
      return {complete:true,image:{displayWidth:8,displayHeight:6,duration:[125000,250000,500000][frameIndex],timestamp:[0,125000,375000][frameIndex],
        close(){audit.active--;audit.closedFrames++;}}};
    }
  }
  return {Decoder,audit};
}
test('decoder confirm + sequential build closes every frame/decoder, preserves reported timing/loop and ZIP manifest',async()=>{
  const {Decoder,audit}=decoderFixture();
  const input=await inspectAnimationFile(new File([apng],'original.apng'),{Decoder});
  assert.deepEqual(input.loop,{loopKnown:true,infinite:true,repetitionCount:null,plays:null});
  const draws=[],canvas={width:0,height:0,getContext:()=>({clearRect(){},drawImage(_image,x,y){draws.push([x,y]);}})};
  const result=await buildAnimationSheet(input,2,{Decoder,createCanvas:()=>canvas,encodePng:async()=>new Blob(['fixture'],{type:'image/png'})});
  assert.deepEqual(draws,[[0,0],[8,0],[0,6]]);
  assert.deepEqual(audit.indices,[0,0,1,2]);assert.equal(audit.maxActive,1);assert.equal(audit.active,0);assert.equal(audit.closedFrames,4);assert.equal(audit.decoderClosed,2);
  assert.deepEqual(result.manifest.timing,{source:'browser ImageDecoder',unit:'microseconds',loopKnown:true,infinite:true,repetitionCount:null,plays:null});
  assert.deepEqual(result.manifest.frames.map(f=>[f.durationMicroseconds,f.timestampMicroseconds]),[[125000,0],[250000,125000],[500000,375000]]);
  const zip=Buffer.from(await (await createAnimationSheetZip(result.blob,result.manifest)).arrayBuffer());let offset=0,manifest;
  while(zip.readUInt32LE(offset)===0x04034b50){const size=zip.readUInt32LE(offset+18),n=zip.readUInt16LE(offset+26),extra=zip.readUInt16LE(offset+28),start=offset+30+n+extra;if(zip.subarray(offset+30,offset+30+n).toString()==='animation.json')manifest=JSON.parse(zip.subarray(start,start+size).toString());offset=start+size;}
  assert.deepEqual(manifest,result.manifest);
});
test('unsupported browser and cancelled frame decode fail closed without encoding partial sheet',async()=>{
  class Unsupported {static async isTypeSupported(){return false;}}
  assert.deepEqual(await animationSheetCapabilities(Unsupported),{apng:false,gif:false});
  await assert.rejects(()=>inspectAnimationFile(new File([gif],'robot.gif'),{Decoder:Unsupported}),/cannot decode GIF/);
  const probe=decoderFixture(),input=await inspectAnimationFile(new File([apng],'robot.apng'),{Decoder:probe.Decoder});
  const controller=new AbortController(),{Decoder,audit}=decoderFixture({onFrame:()=>controller.abort()});
  const canvas={width:0,height:0,getContext:()=>({clearRect(){},drawImage(){throw Error('should not draw');}})};
  let encoded=0;
  await assert.rejects(()=>buildAnimationSheet(input,2,{signal:controller.signal,Decoder,createCanvas:()=>canvas,encodePng:async()=>{encoded++;}}),e=>e.name==='AbortError');
  assert.equal(audit.closedFrames,1);assert.equal(audit.decoderClosed,1);assert.equal(encoded,0);assert.equal(canvas.width,1);assert.equal(canvas.height,1);
});
