import test from 'node:test';
import assert from 'node:assert/strict';
import {applyPaletteSwap,paletteSwapManifest,validatePaletteSwapRules,validatePaletteSwapDimensions,parsePaletteSwapPreset,serializePaletteSwapPreset} from '../src/export/palette-swap.mjs';
test('exact simultaneous unique RGB swaps, chain does not cascade, target collision, transparent and low alpha bytes preserved',async()=>{
  const input={width:6,height:1,data:new Uint8ClampedArray([1,2,3,255,4,5,6,1,1,2,3,0,7,8,9,128,99,88,77,255,4,5,6,255])};
  const original=input.data.slice(),rules=[{from:'#010203',to:'#040506'},{from:'#040506',to:'#070809'},{from:'#070809',to:'#040506'},{from:'#111111',to:'#222222'}];
  const result=await applyPaletteSwap(input,rules);
  assert.deepEqual([...result.image.data],[4,5,6,255,7,8,9,1,1,2,3,0,4,5,6,128,99,88,77,255,7,8,9,255]);assert.deepEqual(input.data,original);
  assert.equal(result.matched,4);assert.equal(result.partial,2);
  assert.deepEqual(paletteSwapManifest(result),{schemaVersion:1,scope:'palette-swap-processed-rgba',dimensions:{width:6,height:1},mapping:'simultaneous exact original visible RGB; no cascading; alpha-zero pixels untouched',
    rules:[{...rules[0],count:1,partial:0},{...rules[1],count:2,partial:1},{...rules[2],count:1,partial:1},{...rules[3],count:0,partial:0}],matched:4,partial:2,unchanged:2,unmatchedRules:1});
});
test('no-match rules return exact untouched bytes and truthful zero count even when only hidden RGB matches',async()=>{
  const image={width:2,height:1,data:new Uint8ClampedArray([1,2,3,0,4,5,6,255])};
  const result=await applyPaletteSwap(image,[{from:'#010203',to:'#FFFFFF'}]);assert.equal(result.matched,0);assert.equal(result.partial,0);assert.deepEqual(result.image.data,image.data);
  assert.equal(paletteSwapManifest(result).unmatchedRules,1);assert.equal(paletteSwapManifest(result).unchanged,2);
});
test('strict rule and dimension validation, duplicate/identity/invalid colors, bounded cancellation',async()=>{
  for(const rules of [null,[],[null],[{from:'#123456',to:'#123456'}],[{from:'#ABCDEF',to:'#abcDEF'}],[{from:'#12345',to:'#ABCDEF'}],[{from:'#123456',to:'#ABCDEF',extra:1}],
    [{from:'#123456',to:'#000000'},{from:'#123456',to:'#FFFFFF'}],Array.from({length:17},(_,i)=>({from:'#'+i.toString(16).padStart(6,'0'),to:'#FFFFFF'}))])assert.throws(()=>validatePaletteSwapRules(rules),RangeError);
  assert.deepEqual(validatePaletteSwapRules([{from:' #abcdef ',to:'#123456'}]),[{from:'#ABCDEF',to:'#123456'}]);
  for(const [w,h] of [[0,1],[8193,1],[2001,2000]])assert.throws(()=>validatePaletteSwapDimensions(w,h),RangeError);
  await assert.rejects(applyPaletteSwap({width:1,height:1,data:new Uint8ClampedArray(3)},[{from:'#000000',to:'#FFFFFF'}]),RangeError);
  const controller=new AbortController(),image={width:4,height:130,data:new Uint8ClampedArray(4*130*4).fill(255)};
  const progress=[];await assert.rejects(applyPaletteSwap(image,[{from:'#FFFFFF',to:'#000000'}],{signal:controller.signal,onProgress:p=>progress.push(p),yieldControl:async()=>controller.abort()}),{name:'AbortError'});
  assert.deepEqual(progress,[{completed:64,total:130}]);
});

test('portable rules-only swap preset canonical round-trip, strict schema and same unique exact rule validation',()=>{
  const rules=[{from:'#29adff',to:'#ff004d'},{from:'#FF004D',to:'#00E436'}],canonical=[{from:'#29ADFF',to:'#FF004D'},{from:'#FF004D',to:'#00E436'}];
  const serialized=serializePaletteSwapPreset(rules);assert.deepEqual(JSON.parse(serialized),{schemaVersion:1,rules:canonical});assert.deepEqual(parsePaletteSwapPreset(serialized),canonical);assert.equal(serializePaletteSwapPreset(parsePaletteSwapPreset(serialized)),serialized);
  const r={from:'#123456',to:'#FFFFFF'};for(const input of [null,'bad JSON','null','[]',JSON.stringify({schemaVersion:2,rules:[r]}),JSON.stringify({schemaVersion:1,rules:[r],matched:2}),JSON.stringify({schemaVersion:1,rules:[{...r,count:1}]}),JSON.stringify({schemaVersion:1,rules:[r,{...r,to:'#000000'}]}),' '.repeat(64*1024+1)])assert.throws(()=>parsePaletteSwapPreset(input));
  assert.throws(()=>serializePaletteSwapPreset([]),RangeError);
});
