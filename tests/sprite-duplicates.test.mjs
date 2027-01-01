import test from 'node:test';
import assert from 'node:assert/strict';
import {planSpriteSheet} from '../src/editor/sprite-sheet.mjs';
import {reportSpriteDuplicates,validateSpriteDuplicatePlan} from '../src/editor/sprite-duplicates.mjs';
const bytes=(v,hidden=17)=>new Uint8ClampedArray([v,2,3,255,hidden,5,6,0,7,8,9,1,10,11,12,128]);
test('actual complete-frame row-major duplicate equality, partial alpha/hidden RGB distinguish, exact raw savings and geometry',async()=>{
  const p=planSpriteSheet(11,7,{frameWidth:2,frameHeight:2,offsetX:1,offsetY:1,spacingX:1,spacingY:1});
  const frames=[bytes(1),bytes(2),bytes(1),bytes(1,99),bytes(2),bytes(1)],original=frames.map(f=>f.slice());
  const result=await reportSpriteDuplicates(p,{readFrame:(_frame,i)=>({width:2,height:2,data:frames[i]}),yieldControl:async()=>{}});
  assert.equal(result.frameCount,6);assert.equal(result.uniqueCount,3);assert.equal(result.duplicateCount,3);assert.equal(result.completePixels,24);
  assert.equal(result.rawFrameBytes,96);assert.equal(result.uniqueRawBytes,48);assert.equal(result.estimatedAvoidableRawBytes,48);
  assert.deepEqual(result.groups.map(g=>[g.representativeIndex,g.members]),[[0,[0,2,5]],[1,[1,4]],[3,[3]]]);
  assert.ok(result.groups.every(g=>/^[0-9a-f]{64}$/.test(g.sha256)));assert.equal(new Set(result.groups.map(g=>g.sha256)).size,3);
  assert.deepEqual(result.frames.map(f=>[f.frameIndex,f.representativeIndex,f.duplicate]),[[0,0,false],[1,1,false],[2,0,true],[3,3,false],[4,1,true],[5,0,true]]);
  assert.deepEqual(result.frames[4].rect,{x:4,y:4,width:2,height:2});assert.deepEqual(frames,original);
});
test('forced SHA candidate collision still compares every RGBA byte and separates distinct frames',async()=>{
  const p=planSpriteSheet(3,1,{frameWidth:1,frameHeight:1}),f=[new Uint8ClampedArray([1,2,3,0]),new Uint8ClampedArray([9,8,7,0]),new Uint8ClampedArray([1,2,3,0])];
  const result=await reportSpriteDuplicates(p,{readFrame:(_,i)=>({width:1,height:1,data:f[i]}),digest:async()=>('0'.repeat(64)),yieldControl:async()=>{}});
  assert.equal(result.uniqueCount,2);assert.deepEqual(result.groups.map(g=>g.members),[[0,2],[1]]);assert.equal(result.estimatedAvoidableRawBytes,4);
});
test('bounded 512 exact complete frames, scan cap, malformed read/hash and cancellation',async()=>{
  const p=planSpriteSheet(512,1,{frameWidth:1,frameHeight:1}),progress=[],same=new Uint8ClampedArray([5,6,7,1]);
  const result=await reportSpriteDuplicates(p,{readFrame:()=>({width:1,height:1,data:same}),onProgress:p=>progress.push(p),yieldControl:async()=>{}});
  assert.equal(result.uniqueCount,1);assert.equal(result.duplicateCount,511);assert.deepEqual(progress.at(-1),{completed:512,total:512});
  assert.throws(()=>validateSpriteDuplicatePlan(planSpriteSheet(3000,2000,{frameWidth:1500,frameHeight:1000})),RangeError);
  await assert.rejects(reportSpriteDuplicates(p,{readFrame:()=>({width:1,height:1,data:new Uint8ClampedArray(3)})}),/Invalid complete-frame/);
  await assert.rejects(reportSpriteDuplicates(p,{readFrame:()=>({width:1,height:1,data:same}),digest:async()=>('bad')}),/Invalid SHA/);
  const signal=new AbortController();await assert.rejects(reportSpriteDuplicates(p,{readFrame:()=>({width:1,height:1,data:same}),signal:signal.signal,digest:async()=>{signal.abort();return '0'.repeat(64);}}),{name:'AbortError'});
});
