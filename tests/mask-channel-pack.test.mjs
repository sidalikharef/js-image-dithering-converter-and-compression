import test from 'node:test';
import assert from 'node:assert/strict';
import {planMaskPack,allocateMaskPack,writeMaskPackLane,maskPackPreview,buildMaskChannelPack} from '../src/editor/mask-channel-pack.mjs';
import {encodeRgbaPNG} from '../tools/cli/png.mjs';
const imageLane=(sourceChannel,props={})=>({mode:'image',sourceChannel,invert:false,name:'mask.png',width:2,height:2,size:40,...props});
const constant=(value,invert=false)=>({mode:'constant',value,invert});
const immediate=async()=>{};

test('exact opaque channel packing copies only requested decoded byte, constants and inversion; previews are exact',async()=>{
  const sourceR=new Uint8ClampedArray([2,11,12,255,3,21,22,255,4,31,32,255,5,41,42,255]);
  const sourceA=new Uint8ClampedArray([99,98,97,0,88,87,86,1,77,76,75,128,66,65,64,255]);
  const plan=planMaskPack([imageLane('red'),imageLane('alpha',{invert:true}),constant(171,true)]),out=allocateMaskPack(plan);
  await writeMaskPackLane(out,plan,0,sourceR,{yieldControl:immediate});await writeMaskPackLane(out,plan,1,sourceA,{yieldControl:immediate});await writeMaskPackLane(out,plan,2,null,{yieldControl:immediate});
  assert.deepEqual([...out.data],[2,255,84,255,3,254,84,255,4,127,84,255,5,0,84,255]);
  assert.deepEqual([...maskPackPreview(out,'green').data],[255,255,255,255,254,254,254,255,127,127,127,255,0,0,0,255]);
  assert.deepEqual([...maskPackPreview(out,'rgb',1).data],[2,255,84,255]);
  assert.deepEqual(plan,{schemaVersion:1,scope:'browser-decoded-rgb-mask-pack',width:2,height:2,alpha:255,lanes:[{output:'red',mode:'image',sourceName:'mask.png',sourceChannel:'red',invert:false},{output:'green',mode:'image',sourceName:'mask.png',sourceChannel:'alpha',invert:true},{output:'blue',mode:'constant',value:171,invert:true,finalValue:84}]});
});
test('strict dimension/byte/same-size/file lanes and opacity guard; cancellation aborts',async()=>{
  assert.throws(()=>planMaskPack([constant(1),constant(2),constant(3)]),/at least one/);
  assert.throws(()=>planMaskPack([imageLane('red'),imageLane('green',{width:3}),constant(1)]),/identical dimensions/);
  assert.throws(()=>planMaskPack([imageLane('red',{width:2048,height:2048}),constant(0),constant(0)]),/4 million/);
  assert.throws(()=>planMaskPack([imageLane('red',{size:9*1024*1024}),constant(0),constant(0)]),/8 MiB/);
  assert.throws(()=>planMaskPack([imageLane('not-a-channel'),constant(0),constant(0)]),/red, green/);
  assert.throws(()=>planMaskPack([imageLane('red'),constant(256),constant(0)]),/0 to 255/);
  const plan=planMaskPack([imageLane('blue'),constant(0),constant(0)]),out=allocateMaskPack(plan),rgba=new Uint8ClampedArray(16).fill(255);rgba[3]=254;
  await assert.rejects(writeMaskPackLane(out,plan,0,rgba,{yieldControl:immediate}),/fully opaque PNG/);
  const controller=new AbortController();controller.abort();await assert.rejects(writeMaskPackLane(out,plan,1,null,{signal:controller.signal}),{name:'AbortError'});
});
test('all static PNG preflight precedes decode: mismatched sizes and malformed input never allocate a bitmap',async()=>{
  const png=(width,height)=>new File([encodeRgbaPNG({width,height,data:new Uint8ClampedArray(width*height*4).fill(255)})],'mask.png',{type:'image/png'});
  let decodes=0;const decodeImage=async()=>{decodes++;throw Error('must not decode');};
  const fileLane=file=>({mode:'image',sourceChannel:'red',invert:false,file});
  await assert.rejects(buildMaskChannelPack([fileLane(png(2,2)),fileLane(png(3,2)),constant(0)],{decodeImage}),/identical dimensions/);
  await assert.rejects(buildMaskChannelPack([fileLane(png(2,2)),fileLane(new File(['bad png'],'bad.png')),constant(0)],{decodeImage}),/green lane/);
  assert.equal(decodes,0);
});
