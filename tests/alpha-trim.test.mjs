import test from 'node:test';
import assert from 'node:assert/strict';
import {trimAlphaBounds,alphaTrimManifest,validateAlphaTrimDimensions} from '../src/export/alpha-trim.mjs';
const pixels=(width,height)=>({width,height,data:new Uint8ClampedArray(width*height*4)});
const set=(im,x,y,rgba)=>im.data.set(rgba,(y*im.width+x)*4);
test('transparent alpha trim retains low-alpha boundaries and exact interior hidden RGBA with independent reconstruction',async()=>{
  const input=pixels(7,6);
  for(let i=0;i<42;i++)input.data.set([i,100+i,200-i,0],i*4);
  set(input,2,1,[5,6,7,1]);set(input,4,4,[50,60,70,255]);set(input,3,3,[20,30,40,128]);
  const before=input.data.slice(),result=await trimAlphaBounds(input);
  assert.deepEqual(result.contentRect,{x:2,y:1,width:3,height:4});assert.deepEqual([result.image.width,result.image.height],[3,4]);assert.equal(result.empty,false);
  const expected=[];for(let y=1;y<=4;y++)for(let x=2;x<=4;x++)expected.push(...before.slice((y*7+x)*4,(y*7+x)*4+4));
  assert.deepEqual([...result.image.data],expected);assert.deepEqual(input.data,before);
  const m=alphaTrimManifest(result);assert.deepEqual(m.source,{width:7,height:6});assert.deepEqual(m.offset,{x:2,y:1});assert.deepEqual(m.stored,{width:3,height:4});
  const restored=pixels(7,6);for(let y=0;y<4;y++)restored.data.set(result.image.data.slice(y*12,(y+1)*12),((y+1)*7+2)*4);
  for(let i=0;i<42;i++){assert.equal(restored.data[i*4+3],before[i*4+3]);if(before[i*4+3])assert.deepEqual(restored.data.slice(i*4,i*4+4),before.slice(i*4,i*4+4));}
});
test('all-transparent canonical 1×1, exact opaque identity and one partially transparent dot',async()=>{
  const empty=pixels(4,3);for(let i=0;i<12;i++)empty.data.set([i,5,10,0],i*4);
  const result=await trimAlphaBounds(empty);assert.equal(result.empty,true);assert.equal(result.contentRect,null);assert.deepEqual([...result.image.data],[0,0,0,0]);assert.deepEqual(alphaTrimManifest(result).stored,{width:1,height:1});assert.equal(alphaTrimManifest(result).offset,null);
  const opaque=pixels(3,2);for(let i=0;i<6;i++)opaque.data.set([i*13,17,89,255],i*4);
  const full=await trimAlphaBounds(opaque);assert.deepEqual(full.contentRect,{x:0,y:0,width:3,height:2});assert.deepEqual(full.image.data,opaque.data);
  set(empty,3,2,[8,9,10,1]);const dot=await trimAlphaBounds(empty);assert.deepEqual(dot.contentRect,{x:3,y:2,width:1,height:1});assert.deepEqual([...dot.image.data],[8,9,10,1]);
});
test('invalid dimensions/data and cancellation during scan or copy, with bounded explicit progress',async()=>{
  for(const [w,h] of [[0,1],[8193,1],[2001,2000],[1.5,2]])assert.throws(()=>validateAlphaTrimDimensions(w,h),RangeError);
  await assert.rejects(trimAlphaBounds({width:1,height:1,data:new Uint8ClampedArray(3)}),RangeError);
  for(const stage of ['scan','copy']){
    const input=pixels(2,130);input.data.fill(255);const controller=new AbortController(),progress=[];
    await assert.rejects(trimAlphaBounds(input,{signal:controller.signal,onProgress:p=>{progress.push(p);if(p.stage===stage)controller.abort();},yieldControl:async()=>{}}),{name:'AbortError'});
    assert.ok(progress.some(p=>p.stage===stage));assert.equal(progress.at(-1).completed,64);
  }
  assert.throws(()=>alphaTrimManifest({source:{width:1,height:1},empty:true,contentRect:{x:0,y:0,width:1,height:1},image:{width:1,height:1}}),RangeError);
});
