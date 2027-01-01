import test from 'node:test';
import assert from 'node:assert/strict';
import {auditPreviewPalette} from '../src/editor/palette-audit.mjs';
const image=(pixels)=>({width:pixels.length,height:1,data:new Uint8ClampedArray(pixels.flat())});
test('exact visible RGB counts, alpha summaries, deterministic ties and coverage',()=>{
  const audit=auditPreviewPalette(image([[255,0,0,255],[255,0,0,128],[0,0,255,255],[0,0,0,0],[99,88,77,0],[0,255,0,1]]));
  assert.equal(audit.scope,'rendered-preview');
  assert.deepEqual([audit.total,audit.opaque,audit.partial,audit.transparent,audit.rgbaCount,audit.visibleColorCount],[6,2,2,2,6,3]);
  assert.deepEqual(audit.colors,[{hex:'#FF0000',count:2,partial:1,share:2/6},{hex:'#0000FF',count:1,partial:0,share:1/6},{hex:'#00FF00',count:1,partial:1,share:1/6}]);
});
test('rgba overflow independent of visible color ranking (alpha variants and hidden RGB)',()=>{
  const pixels=Array.from({length:256},(_,a)=>[0,0,0,a]);
  pixels.push([1,0,0,0]);
  const audit=auditPreviewPalette(image(pixels));
  assert.equal(audit.rgbaCount,null);assert.equal(audit.visibleColorCount,1);assert.equal(audit.colors[0].count,255);
  assert.equal(audit.transparent,2);assert.equal(audit.partial,254);
});
test('exact 256 visible colors; overflow omits all rankings but still counts alpha',()=>{
  const pixels=Array.from({length:256},(_,n)=>[n,0,0,255]);
  let a=auditPreviewPalette(image(pixels));assert.equal(a.visibleColorCount,256);assert.equal(a.rgbaCount,256);assert.equal(a.colors.length,256);
  a=auditPreviewPalette(image([...pixels,[0,1,0,127],[0,0,0,0],[1,0,0,255]]));
  assert.equal(a.visibleColorCount,null);assert.equal(a.rgbaCount,null);assert.equal(a.colors,null);assert.equal(a.opaque,257);assert.equal(a.partial,1);assert.equal(a.transparent,1);
});
test('transparent-only output and malformed/oversized buffers',()=>{
  const audit=auditPreviewPalette(image([[0,0,0,0]]));assert.deepEqual(audit.colors,[]);assert.equal(audit.rgbaCount,1);assert.equal(audit.visibleColorCount,0);
  assert.throws(()=>auditPreviewPalette({width:2,height:1,data:new Uint8ClampedArray(4)}),RangeError);
  assert.throws(()=>auditPreviewPalette({width:1025,height:1,data:new Uint8ClampedArray(4100)}),RangeError);
  assert.throws(()=>auditPreviewPalette({width:0,height:1,data:new Uint8ClampedArray()}),RangeError);
});

import {auditFullResolutionPalette,validateFullAuditDimensions,MAX_AUDIT_STRIPE_PIXELS} from '../src/editor/palette-audit.mjs';
function fullCanvas(width,height,pixel){
  const reads=[];
  return {width,height,reads,getContext:()=>({getImageData:(x,y,w,h)=>{
    reads.push({x,y,w,h});const data=new Uint8ClampedArray(w*h*4);
    for(let row=0;row<h;row++)for(let column=0;column<w;column++)data.set(pixel(x+column,y+row),(row*w+column)*4);
    return {width:w,height:h,data};
  }})};
}
test('full-resolution stripes exceed preview dimensions, tally exact coverage and stable color ordering',async()=>{
  const canvas=fullCanvas(1100,300,(x,y)=>x%4===0?[255,0,0,255]:x%4===1?[255,0,0,128]:x%4===2?[0,0,255,255]:[0,0,0,0]);
  const progress=[];
  const audit=await auditFullResolutionPalette(canvas,{yieldControl:async()=>{},onProgress:p=>progress.push(p)});
  assert.equal(audit.scope,'processed-full-resolution');assert.equal(audit.width,1100);assert.equal(audit.height,300);assert.equal(audit.total,330000);
  assert.deepEqual([audit.opaque,audit.partial,audit.transparent,audit.visibleColorCount,audit.rgbaCount],[165000,82500,82500,2,4]);
  assert.deepEqual(audit.colors,[{hex:'#FF0000',count:165000,partial:82500,share:.5},{hex:'#0000FF',count:82500,partial:0,share:.25}]);
  assert.ok(canvas.reads.length>1);
  let row=0;for(const stripe of canvas.reads){assert.equal(stripe.y,row);assert.equal(stripe.x,0);assert.equal(stripe.w,1100);assert.ok(stripe.w*stripe.h<=MAX_AUDIT_STRIPE_PIXELS);row+=stripe.h;}
  assert.equal(row,300);assert.deepEqual(progress.at(-1),{completed:300,total:300});
});
test('full-resolution RGB and RGBA overflow remain independent; exact alpha totals survive across stripes',async()=>{
  const rgba=fullCanvas(1100,300,(x,y)=>y===299&&x===0?[1,0,0,0]:[0,0,0,x%256]);
  const a=await auditFullResolutionPalette(rgba,{yieldControl:async()=>{}});
  assert.equal(a.rgbaCount,null);assert.equal(a.visibleColorCount,1);assert.equal(a.transparent,1500);assert.equal(a.opaque,1200);assert.equal(a.partial,327300);
  const rgb=fullCanvas(1100,300,(x,y)=>[x%256,Math.floor(x/256),0,y%2?255:128]);
  const b=await auditFullResolutionPalette(rgb,{yieldControl:async()=>{}});
  assert.equal(b.visibleColorCount,null);assert.equal(b.colors,null);assert.equal(b.rgbaCount,null);
  assert.equal(b.opaque,165000);assert.equal(b.partial,165000);assert.equal(b.transparent,0);
});
test('full audit limits, invalid readbacks and cancellation never return a partial report',async()=>{
  assert.deepEqual(validateFullAuditDimensions(32767,1),{width:32767,height:1});
  for(const [width,height] of [[32768,1],[5000,5000],[0,2],[NaN,2]])assert.throws(()=>validateFullAuditDimensions(width,height),RangeError);
  let attempts=0;await assert.rejects(auditFullResolutionPalette({width:5000,height:5000,getContext(){attempts++;}}),RangeError);assert.equal(attempts,0);
  const controller=new AbortController(),canvas=fullCanvas(1100,300,()=>[0,0,0,0]);
  await assert.rejects(auditFullResolutionPalette(canvas,{signal:controller.signal,yieldControl:async()=>controller.abort()}),{name:'AbortError'});
  assert.equal(canvas.reads.length,1);
  const malformed={width:1,height:1,getContext:()=>({getImageData:()=>({width:1,height:1,data:new Uint8ClampedArray(3)})})};
  await assert.rejects(auditFullResolutionPalette(malformed),/Invalid full-resolution/);
});
