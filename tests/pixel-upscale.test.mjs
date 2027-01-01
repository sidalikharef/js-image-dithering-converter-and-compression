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

import {replicateRgbaPixels} from '../src/export/pixel-upscale.mjs';
test('pure RGBA integer upscale replicates raw low and zero alpha including hidden RGB, with strict allocation bounds',()=>{
  const image={width:2,height:2,data:new Uint8ClampedArray([12,34,56,0,255,0,0,1,1,2,3,128,240,220,200,255])};
  const before=image.data.slice();
  for(const factor of [2,3,8]){
    const scaled=replicateRgbaPixels(image,factor,{maxPixels:1000});
    assert.deepEqual([scaled.width,scaled.height],[2*factor,2*factor]);
    for(let y=0;y<scaled.height;y++)for(let x=0;x<scaled.width;x++){
      const from=(Math.floor(y/factor)*image.width+Math.floor(x/factor))*4,to=(y*scaled.width+x)*4;
      assert.deepEqual(scaled.data.slice(to,to+4),before.slice(from,from+4));
    }
  }
  assert.deepEqual(image.data,before);
  assert.throws(()=>replicateRgbaPixels({width:1001,height:1001,data:new Uint8ClampedArray()},2,{maxPixels:4_000_000}),/4,000,000-pixel limit/);
  assert.throws(()=>replicateRgbaPixels({width:4097,height:1,data:new Uint8ClampedArray()},2,{maxPixels:4_000_000}),/8,192 px/);
  assert.throws(()=>replicateRgbaPixels({width:1,height:1,data:new Uint8ClampedArray(3)},2),/Invalid decoded/);
  assert.throws(()=>replicateRgbaPixels(image,2,{maxPixels:0}),/Invalid pixel upscale allocation/);
});
