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
