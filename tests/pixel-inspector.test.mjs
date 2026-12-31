import test from 'node:test';
import assert from 'node:assert/strict';
import {previewPixelAt,describePreviewPixel} from '../src/editor/pixel-inspector.mjs';

test('display point maps to exact backing pixel at fractional zoom and scroll offsets',()=>{
  const rect={left:120.5,top:-32.25,width:64.5,height:32.25};
  assert.deepEqual(previewPixelAt(120.5,-32.25,rect,129,65),{x:0,y:0});
  assert.deepEqual(previewPixelAt(153.0,-16.125,rect,129,65),{x:65,y:32});
  assert.deepEqual(previewPixelAt(184.99,-0.01,rect,129,65),{x:128,y:64});
  for(const [x,y] of [[185,-1],[120,-1],[150,0],[151,-33],[NaN,0]])assert.equal(previewPixelAt(x,y,rect,129,65),null);
  assert.equal(previewPixelAt(0,0,{left:0,top:0,width:0,height:1},1,1),null);
  assert.equal(previewPixelAt(0,0,{left:0,top:0,width:1,height:1},0,1),null);
});
test('sample formatting is exact and preserves alpha in eight-digit hex',()=>{
  assert.deepEqual(describePreviewPixel(new Uint8ClampedArray([0,127,255,255])),{hex:'#007FFF',alpha:100,rgba:'rgba(0, 127, 255, 1)'});
  const partial=describePreviewPixel([12,34,85,128]);assert.equal(partial.hex,'#0C225580');assert.equal(partial.alpha,50);
  assert.equal(describePreviewPixel([0,0,0,0]).hex,'#00000000');
  assert.throws(()=>describePreviewPixel([1,2,3,256]),TypeError);
  assert.throws(()=>describePreviewPixel([0,2,3]),TypeError);
});
