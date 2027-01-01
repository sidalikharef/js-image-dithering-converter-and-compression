import test from 'node:test';
import assert from 'node:assert/strict';
import {validateAnimationRange,advanceAnimationFrame,animationPreviewSize,spritePlaybackSequence,advancePlaybackPosition} from '../src/editor/sprite-animation.mjs';
test('row-major range validation rejects invalid, excessive or incomplete values',()=>{
  assert.deepEqual(validateAnimationRange(6),{start:1,end:6,fps:8,loop:true});
  assert.deepEqual(validateAnimationRange(512,{start:512,end:512,fps:24,loop:false}),{start:512,end:512,fps:24,loop:false});
  for(const range of [{start:0},{end:7},{start:3,end:2},{start:1.5},{start:'1'},{fps:0},{fps:25},{fps:NaN},{loop:'yes'}])
    assert.throws(()=>validateAnimationRange(6,range));
  assert.throws(()=>validateAnimationRange(513));assert.throws(()=>validateAnimationRange(0));
});
test('animation wraps within selected range and catches up boundedly',()=>{
  const range=validateAnimationRange(10,{start:3,end:6,fps:12,loop:true});
  assert.deepEqual(advanceAnimationFrame(6,range),{frame:3,finished:false});
  assert.deepEqual(advanceAnimationFrame(5,range,5),{frame:6,finished:false});
  assert.deepEqual(advanceAnimationFrame(3,range,Number.MAX_SAFE_INTEGER),{frame:6,finished:false});
  assert.throws(()=>advanceAnimationFrame(2,range));assert.throws(()=>advanceAnimationFrame(3,range,-1));
});
test('nonlooping playback finishes on the exact last frame; one-frame ranges remain valid',()=>{
  const range=validateAnimationRange(5,{start:2,end:4,loop:false});
  assert.deepEqual(advanceAnimationFrame(2,range),{frame:3,finished:false});
  assert.deepEqual(advanceAnimationFrame(3,range),{frame:4,finished:true});
  assert.deepEqual(advanceAnimationFrame(2,range,100),{frame:4,finished:true});
  assert.deepEqual(advanceAnimationFrame(3,validateAnimationRange(5,{start:3,end:3,loop:false})),{frame:3,finished:true});
});
test('animation preview preserves source aspect and never scales backing canvas above 256px',()=>{
  assert.deepEqual(animationPreviewSize(8,12),{width:8,height:12,reduced:false});
  assert.deepEqual(animationPreviewSize(1024,512),{width:256,height:128,reduced:true});
  assert.deepEqual(animationPreviewSize(1,32767),{width:1,height:256,reduced:true});
  assert.throws(()=>animationPreviewSize(0,1));assert.throws(()=>animationPreviewSize(1,1,Infinity));
});

test('explicit forward, reverse and endpoint-once ping-pong sequences use original frame numbers',()=>{
  assert.deepEqual(spritePlaybackSequence(7,{start:2,end:5}),[2,3,4,5]);
  assert.deepEqual(spritePlaybackSequence(7,{start:2,end:5,order:'reverse'}),[5,4,3,2]);
  assert.deepEqual(spritePlaybackSequence(7,{start:2,end:5,order:'ping-pong'}),[2,3,4,5,4,3]);
  assert.deepEqual(spritePlaybackSequence(2,{order:'ping-pong'}),[1,2]);assert.deepEqual(spritePlaybackSequence(1,{order:'ping-pong'}),[1]);
  assert.equal(spritePlaybackSequence(512,{order:'ping-pong'}).length,1022);
  assert.throws(()=>spritePlaybackSequence(7,{start:4,end:3,order:'reverse'}),RangeError);
  assert.throws(()=>spritePlaybackSequence(7,{order:'random'}),RangeError);
});
test('sequence position disambiguates repeated interior frames; bounded loop advance and finite completion',()=>{
  const s=spritePlaybackSequence(4,{order:'ping-pong'});
  assert.equal(s[1],s[5]);assert.deepEqual(advancePlaybackPosition(1,s.length,true,4),{position:5,finished:false});
  assert.deepEqual(advancePlaybackPosition(5,s.length,true,1),{position:0,finished:false});
  assert.deepEqual(advancePlaybackPosition(3,s.length,false,100),{position:5,finished:true});
  assert.deepEqual(advancePlaybackPosition(2,s.length,true,Number.MAX_SAFE_INTEGER),{position:(2+Number.MAX_SAFE_INTEGER%6)%6,finished:false});
  assert.throws(()=>advancePlaybackPosition(0,1023,true),RangeError);
});
