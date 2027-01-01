import test from 'node:test';
import assert from 'node:assert/strict';
import {orderPalette,paletteOrderManifest,PALETTE_ORDER_METHODS} from '../src/engine/color/palette-order.mjs';
const known=Object.freeze(['#FFFFFF','#00FF00','#0000FF','#FF0000','#000000','#777777','#FFFF00','#FF00FF','#00FFFF']);
const expected={
 'luminance-asc':['#000000','#0000FF','#777777','#FF0000','#FF00FF','#00FF00','#00FFFF','#FFFF00','#FFFFFF'],
 'luminance-desc':['#FFFFFF','#FFFF00','#00FFFF','#00FF00','#FF00FF','#FF0000','#777777','#0000FF','#000000'],
 hue:['#000000','#777777','#FFFFFF','#FF0000','#FFFF00','#00FF00','#00FFFF','#0000FF','#FF00FF'],
 rgb:['#000000','#0000FF','#00FF00','#00FFFF','#777777','#FF0000','#FF00FF','#FFFF00','#FFFFFF'],
 reverse:[...known].reverse()
};
test('each stable ordering preserves every exact original RGB and zero-based reversible index mapping',()=>{
  for(const method of Object.keys(PALETTE_ORDER_METHODS)){
    const result=orderPalette(known,method);assert.deepEqual(result.colors,expected[method]);assert.deepEqual(result.original,known);
    assert.equal(result.mapping.length,known.length);assert.equal(new Set(result.mapping.map(e=>e.newIndex)).size,known.length);
    for(const entry of result.mapping){assert.equal(entry.hex,known[entry.oldIndex]);assert.equal(result.colors[entry.newIndex],entry.hex);}
    assert.equal(result.moved,result.mapping.filter(e=>e.oldIndex!==e.newIndex).length);
    assert.deepEqual(orderPalette(result.colors,method==='reverse'?'reverse':method).colors,method==='reverse'?known:result.colors);
  }
});
test('HSL neutrals, same-hue saturation/luminance ordering and exact six-digit bytes',()=>{
  const source=['#FF0000','#800000','#FF8080','#808080','#000000','#123456','#FFFFFF'];
  assert.deepEqual(orderPalette(source,'hue').colors,['#000000','#808080','#FFFFFF','#800000','#FF0000','#FF8080','#123456']);
  const identity=orderPalette(['#000000','#FFFFFF']);assert.equal(identity.moved,0);assert.deepEqual(identity.mapping,[{oldIndex:0,newIndex:0,hex:'#000000'},{oldIndex:1,newIndex:1,hex:'#FFFFFF'}]);
});
test('bounded 256 palette, duplicate/invalid/single/method rejection and reversible independent manifest',()=>{
  const colors=Array.from({length:256},(_,i)=>'#'+i.toString(16).padStart(2,'0')+'0102');
  const report=paletteOrderManifest('Original','Sorted',colors,'reverse');
  assert.equal(report.schemaVersion,1);assert.equal(report.scope,'palette-color-order-only');assert.equal(report.indexBase,0);assert.equal(report.moved,256);
  assert.deepEqual(report.orderedColors,colors.map(c=>c.toUpperCase()).reverse());for(let i=0;i<256;i++)assert.equal(report.mapping[i].newIndex,255-i);
  assert.throws(()=>orderPalette([...colors,'#FFFFFF']),/2–256/);assert.throws(()=>orderPalette(['#000000']),/2–256/);
  assert.throws(()=>orderPalette(['#000000','#000000']),/duplicates/);assert.throws(()=>orderPalette(['#000000','#NOPE']),/hex/i);
  assert.throws(()=>orderPalette(known,'invented'),/defined/);assert.throws(()=>paletteOrderManifest('','Output',known,'reverse'),/name/);
});
