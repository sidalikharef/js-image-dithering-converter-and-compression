import test from 'node:test';
import assert from 'node:assert/strict';
import {cropBounds,cropFromPixels,centeredCrop,applyGeometryOperation,transformImage,transformedDimensions,validateGeometry,isIdentityGeometry} from '../src/editor/transforms.mjs';
import {createEditorState,normalizeSettings} from '../src/editor/state.mjs';
import {normalizeSession} from '../src/editor/session.mjs';
import {outputDimensions} from '../core.mjs';

test('source-normalized crop resolves exact pixels, persists across dimensions and rejects bounds',()=>{
  const crop=cropFromPixels({x:1,y:1,width:2,height:1},4,3);
  const geometry={rotation:0,mirrored:false,crop};
  assert.deepEqual(cropBounds(4,3,geometry),{x:1,y:1,width:2,height:1});
  assert.deepEqual(cropBounds(8,6,geometry),{x:2,y:2,width:4,height:2});
  assert.equal(isIdentityGeometry(geometry),false);
  assert.equal(cropFromPixels({x:0,y:0,width:4,height:3},4,3),undefined);
  assert.throws(()=>cropFromPixels({x:0,y:0,width:5,height:3},4,3),/fit/);
  assert.throws(()=>validateGeometry({crop:{x:0.5,y:0,width:0.7,height:1}}),/fit/);
  assert.throws(()=>validateGeometry({crop:{x:0,y:0,width:NaN,height:1}}),/fit/);
  assert.deepEqual(centeredCrop(1200,800,16/9),{x:0,y:62,width:1200,height:675});
});

test('crop is applied before mirror/rotation, keeps source and orientation reset',()=>{
  const data=new Uint8ClampedArray(4*3*4);
  for(let i=0;i<12;i++)data.set([i,0,0,255],i*4);
  const original=data.slice();
  const crop=cropFromPixels({x:1,y:0,width:2,height:3},4,3);
  let geometry={rotation:0,mirrored:false,crop};
  geometry=applyGeometryOperation(geometry,'rotate-cw');
  geometry=applyGeometryOperation(geometry,'flip-h');
  assert.deepEqual(transformedDimensions(4,3,geometry),{width:3,height:2});
  const result=transformImage({data,width:4,height:3},geometry);
  assert.deepEqual(Array.from(result.data).filter((_,i)=>i%4===0),[1,5,9,2,6,10]);
  assert.deepEqual(data,original);
  assert.deepEqual(applyGeometryOperation(geometry,'reset'),{rotation:0,mirrored:false,crop});
});

test('explicit output height is strict and session keeps original-source crop',()=>{
  assert.deepEqual(outputDimensions(1200,675,600),{width:600,height:338});
  assert.deepEqual(outputDimensions(1200,675,600,300),{width:600,height:300});
  assert.throws(()=>outputDimensions(1200,675,600,-1));
  assert.throws(()=>normalizeSettings({outputHeight:20001},{strict:true}));
  const geometry={rotation:90,mirrored:false,crop:{x:0,y:0.25,width:1,height:0.5}};
  const state=createEditorState({settings:{width:500,outputHeight:200},geometry});
  assert.deepEqual(normalizeSession(state),state);
});
