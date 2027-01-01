import test from 'node:test';
import assert from 'node:assert/strict';
import {buildNineSlicePixels,planNineSlice,nineSliceManifest} from '../src/export/nine-slice.mjs';
function fixture(width,height){
  const data=new Uint8ClampedArray(width*height*4);for(let i=0;i<width*height;i++)data.set([i*7%256,i*13%256,i*19%256,[0,1,15,128,254,255][i%6]],i*4);
  return {width,height,data};
}
const read=(image,x,y)=>[...image.data.slice((y*image.width+x)*4,(y*image.width+x)*4+4)];
test('exact independent source coordinates, fixed corners, asymmetric shrink/stretch and all RGBA bytes',async()=>{
  const source=fixture(7,6),before=source.data.slice();
  const options={left:2,right:1,top:1,bottom:2,targetWidth:10,targetHeight:5};
  const {image}=await buildNineSlicePixels(source,options);
  // Independently enumerated x/y mapping for center pixel nearest sampling.
  const xs=[0,1,2,2,3,4,4,5,5,6],ys=[0,1,3,4,5];
  for(let y=0;y<5;y++)for(let x=0;x<10;x++)assert.deepEqual(read(image,x,y),read(source,xs[x],ys[y]));
  assert.deepEqual(source.data,before);
  const identity=await buildNineSlicePixels(source,{...options,targetWidth:7,targetHeight:6});assert.deepEqual(identity.image.data,before);
  const unbounded=await buildNineSlicePixels(fixture(3,3),{left:0,right:0,top:0,bottom:0,targetWidth:2,targetHeight:2});
  const f=fixture(3,3);assert.deepEqual(read(unbounded.image,1,1),read(f,2,2));assert.deepEqual(read(unbounded.image,0,0),read(f,0,0));
});
test('nine-slice manifest exact fixed geometry incl zero margin rectangles and exclusive edges',()=>{
  const p=planNineSlice(5,4,{left:1,right:2,top:0,bottom:1,targetWidth:8,targetHeight:6});
  const report=nineSliceManifest(p);
  assert.deepEqual(report.margins,{left:1,top:0,right:2,bottom:1});
  assert.deepEqual(report.sourceRectangles[4],{region:'middle-center',x:1,y:0,width:2,height:3});assert.deepEqual(report.targetRectangles[4],{region:'middle-center',x:1,y:0,width:5,height:5});
  assert.deepEqual(report.sourceRectangles[8],{region:'bottom-right',x:3,y:3,width:2,height:1});assert.deepEqual(report.targetRectangles[8],{region:'bottom-right',x:6,y:5,width:2,height:1});
  assert.equal(report.sourceRectangles[0].height,0);assert.equal(report.targetRectangles.reduce((n,r)=>n+r.width*r.height,0),48);
});
test('invalid source/target/margins/bytes fail before work, cancellation and progress',async()=>{
  for(const options of [{left:-1},{left:1.1},{left:4,right:1},{top:3,bottom:2},{targetWidth:2},{targetHeight:0},{targetWidth:8193},{targetWidth:4000,targetHeight:2000}])assert.throws(()=>planNineSlice(5,5,options),RangeError);
  assert.throws(()=>planNineSlice(9000,1,{}),RangeError);assert.throws(()=>planNineSlice(3000,3000,{}),RangeError);
  await assert.rejects(buildNineSlicePixels({width:5,height:5,data:new Uint8ClampedArray(1)},{}),RangeError);
  const controller=new AbortController(),progress=[];
  await assert.rejects(buildNineSlicePixels(fixture(8,8),{targetWidth:8,targetHeight:200},{signal:controller.signal,onProgress:p=>progress.push(p),yieldControl:async()=>controller.abort()}),{name:'AbortError'});
  assert.deepEqual(progress,[{completed:64,total:200}]);
});

test('static exact RGBA PNG contains no animation chunks, preserves low/zero alpha and hidden RGB, validates bounds and cancellation',async()=>{
  const {encodeStaticRGBA}=await import('../src/export/animated-png.mjs');
  const {decodePNG}=await import('../tools/cli/png.mjs');
  const source=fixture(7,6),png=Buffer.from(await (await encodeStaticRGBA(source)).arrayBuffer());
  assert.deepEqual([...png.subarray(0,8)],[137,80,78,71,13,10,26,10]);
  const names=[];for(let off=8;off<png.length;){const len=png.readUInt32BE(off);names.push(png.toString('ascii',off+4,off+8));off+=12+len;}
  assert.deepEqual(names,['IHDR','IDAT','IEND']);
  const decoded=decodePNG(png);assert.equal(decoded.width,source.width);assert.equal(decoded.height,source.height);assert.deepEqual([...decoded.data],[...source.data]);
  await assert.rejects(encodeStaticRGBA(source,{maxBytes:20}),/byte limit/);
  await assert.rejects(encodeStaticRGBA({width:9000,height:1,data:new Uint8ClampedArray(1)}),RangeError);
  const controller=new AbortController();controller.abort();await assert.rejects(encodeStaticRGBA(source,{signal:controller.signal}),{name:'AbortError'});
});
