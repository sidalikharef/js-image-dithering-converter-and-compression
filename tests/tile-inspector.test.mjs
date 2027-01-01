import assert from 'node:assert/strict';
import {test} from 'node:test';
import {compareEdges,tileLayout,inspectTileSeams,seamMarks,inspectDecodedTileSeams,RAW_SEAM_REPORT_LIMIT} from '../src/editor/tile-inspector.mjs';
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

test('seam report gives exact zero-based coordinates, both pixels, alpha policy and preserved aggregate counts',()=>{
  const pixels=[
    [255,0,0,255],[0,255,0,255],[0,0,255,255],
    [15,16,17,0],[99,98,97,255],[1,2,3,0],
    [10,20,30,128],[0,255,0,255],[10,20,30,64]
  ];
  const image={width:3,height:3,data:new Uint8ClampedArray(pixels.flat())};
  const report=inspectTileSeams(image);
  assert.equal(report.scope,'rendered-preview');assert.equal(report.schemaVersion,1);
  assert.deepEqual(report.horizontal.mismatches,[
    {coordinate:0,first:[255,0,0,255],second:[0,0,255,255],difference:'rgb'},
    {coordinate:2,first:[10,20,30,128],second:[10,20,30,64],difference:'alpha'}
  ]);
  assert.deepEqual(report.vertical.mismatches,[
    {coordinate:0,first:[255,0,0,255],second:[10,20,30,128],difference:'rgb-and-alpha'},
    {coordinate:2,first:[0,0,255,255],second:[10,20,30,64],difference:'rgb-and-alpha'}
  ]);
  assert.deepEqual(compareEdges(image),{horizontal:{matching:1,total:3},vertical:{matching:1,total:3}});
  const alphaOnly=inspectTileSeams({width:2,height:1,data:new Uint8ClampedArray([9,8,7,0,50,60,70,255])});
  assert.deepEqual(alphaOnly.horizontal.mismatches,[{coordinate:0,first:[9,8,7,0],second:[50,60,70,255],difference:'alpha'}]);
  assert.equal(alphaOnly.vertical.matching,2);
});
test('overlay maps only internal repeat seams and retains selected coordinates at reduced scale',()=>{
  const image={width:4,height:2,data:new Uint8ClampedArray([
    0,0,0,255, 0,0,0,255, 0,0,0,255, 0,0,0,255,
    255,0,0,255, 0,0,0,255, 0,0,0,255, 0,0,0,255
  ])};
  const report=inspectTileSeams(image),plan=tileLayout(4,2,3);
  const marks=seamMarks(report,plan,{axis:'horizontal',coordinate:1});
  assert.equal(marks.length,12); // one mismatch each axis × 3 repeats × 2 seams
  assert.deepEqual(marks.filter(m=>m.selected),[
    {axis:'horizontal',x:4,y:1,length:1,selected:true},{axis:'horizontal',x:8,y:1,length:1,selected:true},
    {axis:'horizontal',x:4,y:3,length:1,selected:true},{axis:'horizontal',x:8,y:3,length:1,selected:true},
    {axis:'horizontal',x:4,y:5,length:1,selected:true},{axis:'horizontal',x:8,y:5,length:1,selected:true}
  ]);
  const scaled=seamMarks(report,{tileWidth:2,tileHeight:1,repeats:4});
  assert.equal(scaled.length,24);assert.ok(scaled.every(m=>m.x>=0&&m.y>=0&&m.x<=8&&m.y<=4&&m.length>=1));
});
test('bounded preview report contains at most width+height entries and maps all mismatches safely',()=>{
  const width=1024,height=1024,data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)data[(y*width+width-1)*4+3]=255;
  for(let x=0;x<width;x++)data[((height-1)*width+x)*4+3]=255;
  const report=inspectTileSeams({width,height,data});
  assert.ok(report.horizontal.mismatches.length+report.vertical.mismatches.length<=2048);
  assert.ok(seamMarks(report,tileLayout(width,height,4)).length<=24576);
  const clear=inspectTileSeams({width:1,height:1,data:new Uint8ClampedArray([255,0,0,0])});
  assert.deepEqual(clear.horizontal.mismatches,[]);assert.deepEqual(clear.vertical.mismatches,[]);
});

test('raw tile report preserves independent preview semantics but has separate bounded exact counts',()=>{
  const image={width:2,height:1500,data:new Uint8ClampedArray(2*1500*4)};
  for(let y=0;y<1500;y++){image.data[(y*2+1)*4]=255;image.data[(y*2+1)*4+3]=1;}
  const before=image.data.slice(),report=inspectDecodedTileSeams(image);
  assert.equal(report.scope,'decoded-local-png');assert.equal(report.reportLimitPerAxis,RAW_SEAM_REPORT_LIMIT);
  assert.equal(report.horizontal.total,1500);assert.equal(report.horizontal.matching,0);assert.equal(report.horizontal.mismatchCount,1500);
  assert.equal(report.horizontal.reportedMismatchCount,1024);assert.equal(report.horizontal.omittedMismatchCount,476);
  assert.deepEqual(report.horizontal.mismatches.at(-1),{coordinate:1023,first:[0,0,0,0],second:[255,0,0,1],difference:'alpha'});
  assert.equal(report.vertical.mismatchCount,0);assert.deepEqual(image.data,before);
  assert.throws(()=>inspectTileSeams(image),RangeError);assert.throws(()=>inspectDecodedTileSeams({width:8193,height:1,data:new Uint8ClampedArray(4)}),RangeError);
  assert.throws(()=>inspectDecodedTileSeams({width:2001,height:2000,data:new Uint8ClampedArray(4)}),RangeError);
  assert.throws(()=>inspectDecodedTileSeams({width:1,height:1,data:new Uint8ClampedArray(3)}),TypeError);
});
