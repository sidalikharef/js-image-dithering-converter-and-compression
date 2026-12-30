import assert from 'node:assert/strict';
import {test} from 'node:test';
import {compareEdges,tileLayout} from '../src/editor/tile-inspector.mjs';
test('repeat layouts are bounded and preserve an equal tile grid',()=>{
  assert.deepEqual(tileLayout(32,16,3),{tileWidth:32,tileHeight:16,width:96,height:48,repeats:3,scaled:false});
  assert.deepEqual(tileLayout(1024,512,4),{tileWidth:384,tileHeight:192,width:1536,height:768,repeats:4,scaled:true});
  assert.throws(()=>tileLayout(1025,16,3));
  assert.throws(()=>tileLayout(32,16,100));
});
test('edge comparisons ignore hidden RGB behind full transparency but preserve alpha differences',()=>{
  const data=new Uint8ClampedArray([255,0,0,255,255,0,0,255,30,90,100,0,4,5,6,0]);
  assert.deepEqual(compareEdges({width:2,height:2,data}),{horizontal:{matching:2,total:2},vertical:{matching:0,total:2}});
  data[15]=1;
  assert.deepEqual(compareEdges({width:2,height:2,data}),{horizontal:{matching:1,total:2},vertical:{matching:0,total:2}});
  assert.throws(()=>compareEdges({width:2,height:2,data:new Uint8ClampedArray(4)}));
});
