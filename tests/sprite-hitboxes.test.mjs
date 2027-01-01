import test from 'node:test';
import assert from 'node:assert/strict';
import {planSpriteSheet} from '../src/editor/sprite-sheet.mjs';
import {validateSpriteHitbox,sharedSpriteHitbox,spriteHitboxFromCells,spriteHitboxNudge,spriteHitboxManifest} from '../src/editor/sprite-hitboxes.mjs';
const plan=planSpriteSheet(11,9,{frameWidth:3,frameHeight:2,offsetX:1,offsetY:2,spacingX:1,spacingY:2});
test('exact inclusive endpoint drag produces exclusive rectangle edges, 1×1 tap and constrained integer movement/resize',()=>{
  assert.deepEqual(spriteHitboxFromCells(8,6,{x:5,y:4},{x:2,y:1}),{x:2,y:1,width:4,height:4});
  assert.deepEqual(spriteHitboxFromCells(8,6,{x:7,y:5},{x:7,y:5}),{x:7,y:5,width:1,height:1});
  assert.deepEqual(spriteHitboxNudge(8,6,{x:4,y:2,width:4,height:4},1,1),{x:4,y:2,width:4,height:4});
  assert.deepEqual(spriteHitboxNudge(8,6,{x:4,y:2,width:4,height:4},-1,-1),{x:3,y:1,width:4,height:4});
  assert.deepEqual(spriteHitboxNudge(8,6,{x:4,y:2,width:4,height:4},1,1,'resize'),{x:4,y:2,width:4,height:4});
  assert.deepEqual(spriteHitboxNudge(8,6,{x:4,y:2,width:4,height:4},-1,-1,'resize'),{x:4,y:2,width:3,height:3});
  assert.deepEqual(spriteHitboxNudge(8,6,{x:7,y:5,width:1,height:1},-1,-1,'resize'),{x:7,y:5,width:1,height:1});
  assert.throws(()=>validateSpriteHitbox(8,6,{x:7,y:0,width:2,height:1}),/inside/);assert.throws(()=>validateSpriteHitbox(8,6,{x:0,y:0,width:0,height:1}),/positive/);
  assert.throws(()=>validateSpriteHitbox(8,6,{x:.5,y:0,width:1,height:1}),/integer/);assert.throws(()=>spriteHitboxNudge(8,6,null,1,0),/Choose a rectangle/);
});
test('shared None/full and exact explicit rectangular/null overrides preserve row-major original and sheet coordinates',()=>{
  assert.equal(sharedSpriteHitbox(3,2,'none'),null);assert.deepEqual(sharedSpriteHitbox(3,2,'full-frame'),{x:0,y:0,width:3,height:2});
  const report=spriteHitboxManifest(plan,{preset:'full-frame',overrides:[{frameIndex:1,hitbox:null},{frameIndex:2,hitbox:{x:1,y:1,width:2,height:1}}]});
  assert.equal(report.scope,'sprite-complete-frame-hitboxes');assert.equal(report.overrideCount,2);assert.equal(report.schemaVersion,1);
  assert.deepEqual(report.frames.map(f=>({frameIndex:f.frameIndex,frameNumber:f.frameNumber,rect:f.rect,hitbox:f.hitbox,sheetHitbox:f.sheetHitbox,overridden:f.overridden})),[
    {frameIndex:0,frameNumber:1,rect:{x:1,y:2,width:3,height:2},hitbox:{x:0,y:0,width:3,height:2},sheetHitbox:{x:1,y:2,width:3,height:2},overridden:false},
    {frameIndex:1,frameNumber:2,rect:{x:5,y:2,width:3,height:2},hitbox:null,sheetHitbox:null,overridden:true},
    {frameIndex:2,frameNumber:3,rect:{x:1,y:6,width:3,height:2},hitbox:{x:1,y:1,width:2,height:1},sheetHitbox:{x:2,y:7,width:2,height:1},overridden:true},
    {frameIndex:3,frameNumber:4,rect:{x:5,y:6,width:3,height:2},hitbox:{x:0,y:0,width:3,height:2},sheetHitbox:{x:5,y:6,width:3,height:2},overridden:false}]);
  assert.ok(spriteHitboxManifest(plan).frames.every(f=>f.hitbox===null&&!f.overridden));
  assert.throws(()=>spriteHitboxManifest(plan,{overrides:[{frameIndex:0,hitbox:null},{frameIndex:0,hitbox:null}]}),/duplicate/);assert.throws(()=>spriteHitboxManifest(plan,{overrides:[{frameIndex:4,hitbox:null}]}),/index/);
});
test('complete-frame bounds and up to 512 independent rectangles, no detection or pixel dependence',()=>{
  const max=planSpriteSheet(512,1,{frameWidth:1,frameHeight:1});const report=spriteHitboxManifest(max,{overrides:[{frameIndex:511,hitbox:{x:0,y:0,width:1,height:1}}]});assert.equal(report.frames.length,512);assert.deepEqual(report.frames[511].sheetHitbox,{x:511,y:0,width:1,height:1});
  assert.throws(()=>spriteHitboxManifest(plan,{preset:'auto'}),/shared/);assert.throws(()=>spriteHitboxManifest(plan,{overrides:[{frameIndex:0,hitbox:{x:0,y:0,width:4,height:2}}]}),/inside/);
});
