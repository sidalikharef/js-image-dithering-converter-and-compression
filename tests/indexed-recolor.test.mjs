import test from 'node:test';
import assert from 'node:assert/strict';
import {auditFullResolutionPalette} from '../src/editor/palette-audit.mjs';
import {validateIndexedRecolorAudit,planIndexedRecolor,recolorAuditedCanvas} from '../src/export/indexed-recolor.mjs';
import {encodeIndexedPNG} from '../src/export/indexed-png.mjs';
import {decodePNG} from '../tools/cli/png.mjs';

function canvas(width,height,pixels){
  const data=new Uint8ClampedArray(width*height*4);
  for(let i=0;i<width*height;i++)data.set(pixels[i%pixels.length],i*4);
  const rectangles=[];
  return {width,height,data,rectangles,getContext:()=>({getImageData:(x,y,w,h)=>{
    rectangles.push({x,y,w,h});return {width:w,height:h,data:data.slice(y*width*4,(y+h)*width*4)};
  }})};
}
const fixture=()=>canvas(1100,300,[[255,0,0,1],[255,0,0,128],[255,0,0,255],[255,0,0,0],[0,0,255,1],[12,34,56,255],[0,0,0,0]]);
const audit=source=>auditFullResolutionPalette(source,{yieldControl:async()=>{}});
test('exact raw RGB replacement respects every original alpha and hidden transparent RGB, across bounded stripes and existing indexed encoder',async()=>{
  const source=fixture(),report=await audit(source),original=source.data.slice();
  const expectedCount=report.colors.find(c=>c.hex==='#FF0000');
  const result=await recolorAuditedCanvas(source,report,'#FF0000','#123456',{yieldControl:async()=>{}});
  assert.equal(result.plan.count,expectedCount.count);assert.equal(result.plan.partial,expectedCount.partial);
  assert.deepEqual(source.data,original);
  let matches=0;
  for(let i=0;i<original.length;i+=4){
    const old=original.subarray(i,i+4),next=result.image.data.subarray(i,i+4);
    if(old[3]&&old[0]===255&&old[1]===0&&old[2]===0){
      assert.equal(next[0],18);assert.equal(next[1],52);assert.equal(next[2],86);assert.equal(next[3],old[3]);matches++;
    }else for(let c=0;c<4;c++)assert.equal(next[c],old[c]);
  }
  assert.equal(matches,result.plan.count);
  const encoded=await encodeIndexedPNG(result.image),decoded=decodePNG(new Uint8Array(await encoded.arrayBuffer()));
  assert.ok(Buffer.from(decoded.data).equals(Buffer.from(result.image.data)));
  assert.equal(decoded.width,1100);assert.equal(decoded.height,300);
  assert.ok(source.rectangles.length>=4);
});
test('recolor eligibility rejects stale preview, oversized or RGBA overflow originals, unknown or identical colors, and malformed reports before reads',async()=>{
  const report=await audit(fixture());
  assert.equal(validateIndexedRecolorAudit(report),report);
  for(const bad of [{...report,scope:'rendered-preview'},{...report,width:4001,height:1000,total:4001000},{...report,rgbaCount:null},{...report,rgbaCount:257},{...report,colors:[]},{...report,opaque:0}])
    assert.throws(()=>validateIndexedRecolorAudit(bad));
  assert.throws(()=>planIndexedRecolor(report,'#FAFAFA','#123456'),/Select an exact/);
  assert.throws(()=>planIndexedRecolor(report,'#ff0000','#FF0000'),/different/);
  assert.throws(()=>planIndexedRecolor(report,'#ff0000','red'),/six-digit/);
  const source=fixture();await assert.rejects(recolorAuditedCanvas(source,{...report,rgbaCount:257},'#FF0000','#123456'),/256/);assert.equal(source.rectangles.length,0);
});
test('cancel and stale full counts fail closed; do not loosen input RGBA limit even if replacement could merge colors',async()=>{
  const source=fixture(),report=await audit(source),controller=new AbortController();source.rectangles.length=0;
  await assert.rejects(recolorAuditedCanvas(source,report,'#FF0000','#123456',{signal:controller.signal,yieldControl:async()=>controller.abort()}),{name:'AbortError'});
  assert.equal(source.rectangles.length,1);
  const stale=fixture();stale.data[0]=1;
  await assert.rejects(recolorAuditedCanvas(stale,report,'#FF0000','#123456',{yieldControl:async()=>{}}),/no longer matches/);
  const actual=canvas(257,1,Array.from({length:257},(_,i)=>[i%256,Math.floor(i/256),0,255]));
  const fake={...report,width:257,height:1,total:257,rgbaCount:256,visibleColorCount:1,colors:[{hex:'#000000',count:257,partial:0}],opaque:257,partial:0,transparent:0};
  await assert.rejects(recolorAuditedCanvas(actual,fake,'#000000','#010000',{yieldControl:async()=>{}}),/now exceeds 256/);
});

import {recolorDecodedLocalPNG,validateRecolorPair} from '../src/export/indexed-recolor.mjs';
import {auditDecodedLocalPNG} from '../src/editor/palette-audit.mjs';
test('CLI raw decoded scope uses shared exact replacement without weakening processed-output audit authorization',async()=>{
  const original=fixture(),image={width:original.width,height:original.height,data:original.data},before=image.data.slice();
  const decodedAudit=auditDecodedLocalPNG(image);
  assert.equal(decodedAudit.scope,'decoded-local-png');
  assert.throws(()=>validateIndexedRecolorAudit(decodedAudit),/exact audit/);
  assert.deepEqual(validateRecolorPair('#ff0000','#123456'),{from:'#FF0000',to:'#123456'});
  const result=await recolorDecodedLocalPNG(image,'#ff0000','#123456');
  assert.deepEqual(image.data,before);
  const row=decodedAudit.colors.find(c=>c.hex==='#FF0000');assert.equal(result.plan.count,row.count);assert.equal(result.plan.partial,row.partial);
  const base=await auditFullResolutionPalette(original,{yieldControl:async()=>{}});
  const browser=await recolorAuditedCanvas(original,base,'#ff0000','#123456',{yieldControl:async()=>{}});
  assert.deepEqual(result.image,browser.image);
  await assert.rejects(recolorDecodedLocalPNG(image,'#FAFAFA','#123456'),/Select an exact RGB/);
  await assert.rejects(recolorDecodedLocalPNG(image,'#FF0000','#ff0000'),/different replacement/);
  const over={width:257,height:1,data:new Uint8ClampedArray(Array.from({length:257},(_,n)=>[n%256,Math.floor(n/256),0,255]).flat())};
  await assert.rejects(recolorDecodedLocalPNG(over,'#000000','#010000'),/at most 256/);
});
