import test from 'node:test';
import assert from 'node:assert/strict';
import {generatePaletteRamp,RAMP_METHODS} from '../src/engine/color/palette-ramp.mjs';
import {rgbToLab,labToRGB,labToLinearRGB,linearRGBToRGB} from '../src/engine/color/color-space.mjs';

test('sRGB, linear-light RGB and CIELAB have mathematically distinct known neutral midpoint values and exact endpoints',()=>{
  for(const [method,expected] of [['srgb','#808080'],['linear-rgb','#BCBCBC'],['lab','#777777']]){
    const r=generatePaletteRamp({start:'#000000',end:'#ffffff',steps:3,method});
    assert.deepEqual(r.colors,['#000000',expected,'#FFFFFF']);
    assert.equal(r.requested,3);assert.equal(r.duplicateCount,0);assert.equal(r.clippedCount,0);
    assert.deepEqual(r.samples.map(x=>x.position),[0,.5,1]);
  }
  for(const method of Object.keys(RAMP_METHODS)){
    const r=generatePaletteRamp({start:'#123456',end:'#ABCDEF',steps:32,method});
    assert.equal(r.samples[0].hex,'#123456');assert.equal(r.samples.at(-1).hex,'#ABCDEF');
    assert.equal(r.samples.length,32);assert.equal(r.colors.length+ r.duplicateCount,32);
    assert.deepEqual(generatePaletteRamp({start:'#123456',end:'#ABCDEF',steps:32,method}),r);
  }
});
test('duplicate quantized swatches remain visible in preview and unique palette keeps first occurrence order',()=>{
  const r=generatePaletteRamp({start:'#000000',end:'#000001',steps:8,method:'srgb'});
  assert.deepEqual(r.colors,['#000000','#000001']);assert.equal(r.duplicateCount,6);
  assert.equal(r.samples.filter(s=>s.duplicate).length,6);
  assert.deepEqual(r.samples.map(s=>s.hex),['#000000','#000000','#000000','#000000','#000001','#000001','#000001','#000001']);
  const same=generatePaletteRamp({start:'#123456',end:'#123456',steps:32,method:'lab'});
  assert.deepEqual(same.colors,['#123456']);assert.equal(same.duplicateCount,31);
});
test('Lab preserves exact endpoints, marks out-of-gamut channels and uses existing clamped RGB conversion',()=>{
  const r=generatePaletteRamp({start:'#FF0000',end:'#0000FF',steps:9,method:'lab'});
  assert.equal(r.samples[0].clipped,false);assert.equal(r.samples.at(-1).clipped,false);
  assert.ok(r.clippedCount>0);assert.equal(r.samples.filter(s=>s.clipped).length,r.clippedCount);
  assert.ok(r.colors.every(hex=>/^#[0-9A-F]{6}$/.test(hex)));
  const a=rgbToLab([255,0,0]),b=rgbToLab([0,0,255]),mid=a.map((n,i)=>(n+b[i])/2);
  const linear=labToLinearRGB(mid);
  assert.ok(linear.some(n=>n<0||n>1));assert.deepEqual(linearRGBToRGB(linear),labToRGB(mid));
  assert.equal(r.samples[4].clipped,true);
  const linearMethod=generatePaletteRamp({start:'#FF0000',end:'#0000FF',steps:9,method:'linear-rgb'});
  assert.equal(linearMethod.clippedCount,0);
});
test('ramp bounds strictly reject malformed endpoint, unsupported method and invalid count',()=>{
  for(const start of ['#123','red','#12345678',null])assert.throws(()=>generatePaletteRamp({start,end:'#FFFFFF',steps:3}),/six-digit/);
  for(const steps of [0,1,33,2.5,'8',Infinity])assert.throws(()=>generatePaletteRamp({start:'#000000',end:'#FFFFFF',steps}),/2–32/);
  assert.throws(()=>generatePaletteRamp({start:'#000000',end:'#FFFFFF',steps:3,method:'__proto__'}),/Choose sRGB/);
});
