import test from 'node:test';
import assert from 'node:assert/strict';
import {planPixelUpscale,exportPixelUpscale} from '../src/export/pixel-upscale.mjs';

test('integer output plans are bounded before canvas allocation',()=>{
  for(let factor=2;factor<=8;factor++)assert.deepEqual(planPixelUpscale(23,11,factor),{width:23,height:11,factor,outputWidth:23*factor,outputHeight:11*factor,pixels:253*factor*factor});
  assert.equal(planPixelUpscale(4096,1,2).outputWidth,8192);
  for(const bad of [1,9,2.5,NaN,'4'])assert.throws(()=>planPixelUpscale(10,10,bad),/integer enlargement/);
  for(const [w,h,f] of [[4097,1,2],[2237,2237,2],[99999999999999,2,2]])assert.throws(()=>planPixelUpscale(w,h,f),/exceeds/);
  for(const bad of [0,-1,1.2,Infinity])assert.throws(()=>planPixelUpscale(bad,12,2),/valid full-resolution/);
});
function fixture(){
  const calls=[],context={imageSmoothingEnabled:true,drawImage:(...args)=>calls.push(args)},destination={width:0,height:0,getContext:()=>context};
  return {calls,context,destination};
}
test('exact integer non-overlapping stripes cover every base row and reclaim destination after PNG',async()=>{
  const {calls,context,destination}=fixture(),source={width:500,height:300};
  const stages=[];
  const result=await exportPixelUpscale(source,4,{createCanvas:()=>destination,encode:canvas=>{
    assert.equal(canvas.width,2000);assert.equal(canvas.height,1200);
    return new Blob(['fake png test marker'],{type:'image/png'});
  },yieldControl:async()=>{},onProgress:progress=>stages.push(progress)});
  assert.equal(result.plan.pixels,2_400_000);assert.equal(context.imageSmoothingEnabled,false);
  let row=0;
  for(const [base,x,y,w,h,dx,dy,dw,dh] of calls){
    assert.equal(base,source);assert.equal(x,0);assert.equal(y,row);assert.equal(w,500);
    assert.equal(dx,0);assert.equal(dy,row*4);assert.equal(dw,2000);assert.equal(dh,h*4);assert.ok(dw*dh<=262144);row+=h;
  }
  assert.equal(row,300);assert.equal(stages.at(-1).stage,'encode');assert.equal(stages.at(-1).completed,1);
  assert.deepEqual([destination.width,destination.height],[1,1]);assert.deepEqual(source,{width:500,height:300});
});
test('limit, cancellation, allocation and encoder failures do not return an export or retain canvas',async()=>{
  let allocated=0;
  await assert.rejects(exportPixelUpscale({width:5000,height:1},2,{createCanvas:()=>{allocated++;}}),/exceeds/);
  assert.equal(allocated,0);
  const first=fixture(),controller=new AbortController();let encodes=0;
  await assert.rejects(exportPixelUpscale({width:250,height:250},8,{signal:controller.signal,createCanvas:()=>first.destination,yieldControl:async()=>controller.abort(),encode:()=>{encodes++;}}),{name:'AbortError'});
  assert.equal(encodes,0);assert.equal(first.calls.length,1);assert.deepEqual([first.destination.width,first.destination.height],[1,1]);
  const second=fixture(),encodeController=new AbortController();
  await assert.rejects(exportPixelUpscale({width:4,height:4},2,{signal:encodeController.signal,createCanvas:()=>second.destination,yieldControl:async()=>{},encode:async()=>{encodeController.abort();return new Blob(['png'],{type:'image/png'});}}),{name:'AbortError'});
  assert.deepEqual([second.destination.width,second.destination.height],[1,1]);
  for(const blob of [null,new Blob(['wrong'],{type:'image/webp'}),new Blob([],{type:'image/png'})]){
    const third=fixture();await assert.rejects(exportPixelUpscale({width:4,height:4},2,{createCanvas:()=>third.destination,yieldControl:async()=>{},encode:()=>blob}),/could not be encoded/);
    assert.deepEqual([third.destination.width,third.destination.height],[1,1]);
  }
  const unavailable={width:0,height:0,getContext:()=>null};
  await assert.rejects(exportPixelUpscale({width:4,height:4},2,{createCanvas:()=>unavailable}),/allocate/);
  assert.deepEqual([unavailable.width,unavailable.height],[1,1]);
});
