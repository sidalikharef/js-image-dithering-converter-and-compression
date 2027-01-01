import test from 'node:test';
import assert from 'node:assert/strict';
import {textContrast,paletteTextContrast,TEXT_CONTRAST_THRESHOLDS} from '../src/engine/color/palette-contrast.mjs';

test('opaque text contrast known reference colors, symmetry and sRGB breakpoint',()=>{
  const blackWhite=textContrast('#000000','#FFFFFF');
  assert.equal(blackWhite.ratio,21);assert.equal(blackWhite.foregroundLuminance,0);assert.equal(blackWhite.backgroundLuminance,1);
  assert.deepEqual(blackWhite.passes,{aaNormal:true,aaLarge:true,aaaNormal:true,aaaLarge:true});
  assert.equal(textContrast('#ffffff','#ffffff').ratio,1);
  assert.equal(textContrast('#ffffff','#000000').ratio,21);
  assert.equal(textContrast('#FF0000','#000000').foregroundLuminance,.2126);
  assert.equal(textContrast('#00FF00','#000000').foregroundLuminance,.7152);
  assert.equal(textContrast('#0000FF','#000000').foregroundLuminance,.0722);
  assert.ok(Math.abs(textContrast('#0A0A0A','#FFFFFF').ratio-19.79814571052481)<1e-12);
  assert.ok(Math.abs(textContrast('#0B0B0B','#FFFFFF').ratio-19.682627652657427)<1e-12);
});
test('unrounded thresholds, including real near-4.5 failing color',()=>{
  assert.deepEqual(TEXT_CONTRAST_THRESHOLDS,{aaNormal:4.5,aaLarge:3,aaaNormal:7,aaaLarge:4.5});
  const near=textContrast('#006FFB','#FFFFFF');
  assert.ok(near.ratio<4.5&&near.ratio>4.499);
  assert.equal(near.ratio.toFixed(2),'4.50');
  assert.deepEqual(near.passes,{aaNormal:false,aaLarge:true,aaaNormal:false,aaaLarge:false});
  assert.deepEqual(textContrast('#767676','#FFFFFF').passes,{aaNormal:true,aaLarge:true,aaaNormal:false,aaaLarge:true});
  assert.deepEqual(textContrast('#595959','#FFFFFF').passes,{aaNormal:true,aaLarge:true,aaaNormal:true,aaaLarge:true});
});
test('candidate reports rank exact ratios deterministically, cap inputs and reject alpha and shorthand',()=>{
  const colors=['#ffffff','#777777','#000000','#FFFFFF','#FF0000'];
  const r=paletteTextContrast('#777777','#FFFFFF',colors);
  assert.equal(r.scope,'opaque-srgb-text-contrast-only');
  assert.deepEqual(r.candidates.map(c=>c.foreground),['#000000','#777777','#FF0000','#FFFFFF']);
  assert.deepEqual(r,paletteTextContrast('#777777','#FFFFFF',[...colors].reverse()));
  assert.equal(paletteTextContrast('#000000','#FFFFFF',Array.from({length:256},(_,i)=>'#'+i.toString(16).padStart(6,'0'))).candidates.length,256);
  assert.throws(()=>paletteTextContrast('#000000','#FFFFFF',Array(257).fill('#000000')),RangeError);
  for(const invalid of ['#000','#123456FF','#FFFFFFFF','transparent','rgb(0,0,0)','123456','','#GGGGGG'])assert.throws(()=>textContrast(invalid,'#FFFFFF'));
});
