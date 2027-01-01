import test from 'node:test';
import assert from 'node:assert/strict';
import {generatePaletteHarmony,rgbHexToHSL,HARMONY_SCHEMES} from '../src/engine/color/palette-harmony.mjs';

test('harmony fixed angles yield familiar exact primary and secondary sRGB colors',()=>{
  const expected={
    analogous:['#FF0000','#FF0080','#FF8000'],
    complementary:['#FF0000','#00FFFF'],
    split:['#FF0000','#00FF80','#0080FF'],
    triadic:['#FF0000','#00FF00','#0000FF'],
    tetradic:['#FF0000','#FFFF00','#00FFFF','#0000FF'],
    square:['#FF0000','#80FF00','#00FFFF','#8000FF']
  };
  for(const [scheme,colors] of Object.entries(expected)){
    const r=generatePaletteHarmony({base:'#ff0000',scheme});
    assert.deepEqual(r.colors,colors);
    assert.deepEqual(r.samples.map(s=>s.offset),HARMONY_SCHEMES[scheme].offsets);
    assert.equal(r.duplicateCount,0);assert.deepEqual(r.hsl,{hue:0,saturation:1,lightness:.5});
  }
});
test('exact supplied base and constant HSL with wrapped hues across nontrivial RGB',()=>{
  const r=generatePaletteHarmony({base:'#123456',scheme:'triadic'});
  assert.equal(r.colors[0],'#123456');assert.equal(r.hsl.hue,210);
  assert.deepEqual(r.colors,['#123456','#561234','#345612']);
  assert.deepEqual(r.samples.map(s=>s.hue),[210,330,90]);
  for(const color of r.colors){const hsl=rgbHexToHSL(color);assert.equal(hsl.saturation,r.hsl.saturation);assert.equal(hsl.lightness,r.hsl.lightness);}
  const near=generatePaletteHarmony({base:'#010000',scheme:'analogous'});
  assert.equal(near.colors[0],'#010000');
  assert.ok(near.samples.every(s=>s.hue>=0&&s.hue<360));
  // RGB rounding may change saturation/lightness; the unquantized rotation
  // still uses fixed HSL. No fabricated distinct colors are added.
  assert.equal(near.colors.length,new Set(near.samples.map(s=>s.hex)).size);
  const rounded=generatePaletteHarmony({base:'#000101',scheme:'analogous'});
  assert.equal(rounded.achromatic,false);assert.deepEqual(rounded.colors,['#000101']);assert.equal(rounded.duplicateCount,2);
});
test('achromatic hue is undefined and duplicate rotations remain visible but unique palette is honest',()=>{
  for(const color of ['#000000','#FFFFFF','#777777','#010101'])for(const scheme of Object.keys(HARMONY_SCHEMES)){
    const r=generatePaletteHarmony({base:color,scheme});
    assert.equal(r.achromatic,true);assert.equal(r.hsl.hue,null);assert.equal(r.hsl.saturation,0);
    assert.deepEqual(r.colors,[color]);assert.equal(r.duplicateCount,r.requested-1);
    assert.ok(r.samples.every(s=>s.hue===null&&s.hex===color));
    assert.ok(r.samples.slice(1).every(s=>s.duplicate));
  }
});
test('strict RGB and known scheme validation; deterministic sample ordering',()=>{
  for(const base of ['#FFF','#1234567','#FFFFFF00','transparent','bad','123456'])assert.throws(()=>generatePaletteHarmony({base}));
  assert.throws(()=>generatePaletteHarmony({base:'#C7F31B',scheme:'other'}));
  assert.deepEqual(generatePaletteHarmony({base:' #c7f31b ',scheme:'square'}),generatePaletteHarmony({base:'#C7F31B',scheme:'square'}));
  assert.deepEqual(rgbHexToHSL('#0000FF'),{hue:240,saturation:1,lightness:.5});
});
