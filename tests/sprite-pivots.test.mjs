import test from 'node:test';
import assert from 'node:assert/strict';
import {planSpriteSheet} from '../src/editor/sprite-sheet.mjs';
import {spritePivotPreset,validateSpritePivot,spritePivotFromPointer,spritePivotNudge,spritePivotGridKey,spritePivotManifest,SPRITE_PIVOT_PRESETS} from '../src/editor/sprite-pivots.mjs';
const plan=planSpriteSheet(11,9,{frameWidth:3,frameHeight:2,offsetX:1,offsetY:2,spacingX:1,spacingY:2});
test('all nine shared anchors use exact integer pixel centers; even centers choose lower index',()=>{
  const expected={'top-left':[0,0],'top-center':[1,0],'top-right':[3,0],'center-left':[0,2],center:[1,2],'center-right':[3,2],'bottom-left':[0,5],'bottom-center':[1,5],'bottom-right':[3,5]};
  assert.deepEqual(Object.keys(SPRITE_PIVOT_PRESETS),Object.keys(expected));
  for(const [name,point] of Object.entries(expected)){const value=spritePivotPreset(4,6,name);assert.deepEqual([value.x,value.y],point);assert.deepEqual(spritePivotPreset(1,1,name),{x:0,y:0});}
  assert.throws(()=>spritePivotPreset(4,6,'invalid'),/valid frame/);assert.throws(()=>validateSpritePivot(3,2,{x:3,y:1}),/inside/);assert.throws(()=>validateSpritePivot(3,2,{x:1.5,y:0}),/integer/);
});
test('pixel pointer mapping uses actual CSS rectangle at arbitrary scales and edges; one-pixel keyboard nudge clamps',()=>{
  const rect={left:10.5,top:20.25,width:123.3,height:41.7};
  assert.deepEqual(spritePivotFromPointer(7,3,10.5,20.25,rect),{x:0,y:0});assert.deepEqual(spritePivotFromPointer(7,3,133.8,61.95,rect),{x:6,y:2});
  assert.deepEqual(spritePivotFromPointer(7,3,10.5+123.3*3.5/7,20.25+41.7*1.5/3,rect),{x:3,y:1});
  assert.deepEqual(spritePivotNudge(7,3,{x:6,y:2},1,1),{x:6,y:2});assert.deepEqual(spritePivotNudge(7,3,{x:3,y:1},-1,0),{x:2,y:1});
  assert.throws(()=>spritePivotFromPointer(7,3,0,0,{...rect,width:0}),/Invalid/);assert.throws(()=>spritePivotNudge(7,3,{x:3,y:1},2,0),/one pixel/);
});
test('exact complete-frame pivot manifest retains row-major geometry, original and sheet coordinates, override count and grid invalidation key',()=>{
  const report=spritePivotManifest(plan,{preset:'bottom-center',overrides:[{frameIndex:2,x:2,y:0}]});assert.equal(report.schemaVersion,1);assert.equal(report.scope,'sprite-complete-frame-pivots');assert.equal(report.overrideCount,1);
  assert.deepEqual(report.sharedPivot,{x:1,y:1});assert.deepEqual(report.sheet,{width:11,height:9});assert.deepEqual(report.grid,{frameWidth:3,frameHeight:2,offsetX:1,offsetY:2,spacingX:1,spacingY:2,columns:2,rows:2,remainderRight:3,remainderBottom:1});
  assert.deepEqual(report.frames.map(f=>({frameIndex:f.frameIndex,frameNumber:f.frameNumber,rect:f.rect,pivot:f.pivot,sheetPivot:f.sheetPivot,overridden:f.overridden})),[
    {frameIndex:0,frameNumber:1,rect:{x:1,y:2,width:3,height:2},pivot:{x:1,y:1},sheetPivot:{x:2,y:3},overridden:false},
    {frameIndex:1,frameNumber:2,rect:{x:5,y:2,width:3,height:2},pivot:{x:1,y:1},sheetPivot:{x:6,y:3},overridden:false},
    {frameIndex:2,frameNumber:3,rect:{x:1,y:6,width:3,height:2},pivot:{x:2,y:0},sheetPivot:{x:3,y:6},overridden:true},
    {frameIndex:3,frameNumber:4,rect:{x:5,y:6,width:3,height:2},pivot:{x:1,y:1},sheetPivot:{x:6,y:7},overridden:false}]);
  assert.equal(spritePivotGridKey(plan),spritePivotGridKey({...plan}));assert.notEqual(spritePivotGridKey(plan),spritePivotGridKey({...plan,offsetX:0}));
  assert.throws(()=>spritePivotManifest(plan,{overrides:[{frameIndex:4,x:0,y:0}]}),/override index/);assert.throws(()=>spritePivotManifest(plan,{overrides:[{frameIndex:1,x:0,y:0},{frameIndex:1,x:2,y:1}]}),/duplicate/);
  const max=planSpriteSheet(512,1,{frameWidth:1,frameHeight:1});assert.equal(spritePivotManifest(max).frames.length,512);assert.throws(()=>planSpriteSheet(513,1,{frameWidth:1,frameHeight:1}),/maximum/);
});
