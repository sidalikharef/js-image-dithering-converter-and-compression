import test from 'node:test';
import assert from 'node:assert/strict';
import {planTexturePadding,textureSourceCoordinate,texturePaddingCopies,buildTexturePadding,padDecodedLocalPNG} from '../src/export/texture-padding.mjs';

test('texture padding exact geometry and preflight bounds',()=>{
  assert.deepEqual(planTexturePadding(3,2,{padding:2,mode:'wrap'}),{width:3,height:2,padding:2,mode:'wrap',outputWidth:7,outputHeight:6,pixels:42,paddingPixels:36});
  assert.equal(planTexturePadding(1998,1998,{padding:1}).pixels,4_000_000);
  for(const [w,h,p] of [[0,1,{}],[1,1,{padding:0}],[1,1,{padding:9}],[1,1,{padding:2.5}],[1,1,{mode:'mirror'}],[8192,1,{}],[2000,2000,{}]])assert.throws(()=>planTexturePadding(w,h,p),RangeError);
});
test('exact copy partitions map every center, border and corner pixel including degenerate wrap',()=>{
  for(const [width,height] of [[1,1],[1,4],[2,3],[7,2],[13,10]])for(let padding=1;padding<=8;padding++)for(const mode of ['clamp','wrap']){
    const plan=planTexturePadding(width,height,{padding,mode}),copies=texturePaddingCopies(plan),counts=new Uint8Array(plan.pixels);
    assert.equal(copies.length,1+padding*4+4*padding*padding);
    for(const c of copies)for(let dy=0;dy<c.height;dy++)for(let dx=0;dx<c.width;dx++){
      const x=c.dx+dx,y=c.dy+dy;
      const map=(n,size)=>mode==='clamp'?Math.max(0,Math.min(size-1,n-padding)):((n-padding)%size+size)%size;
      assert.equal(c.sx+dx,map(x,width));assert.equal(c.sy+dy,map(y,height));
      assert.equal(textureSourceCoordinate(x,padding,width,mode),map(x,width));
      counts[y*plan.outputWidth+x]++;
    }
    assert.ok(counts.every(v=>v===1));
  }
  for(const args of [[-1,2,3,'wrap'],[7,2,3,'wrap'],[1,2,0,'clamp'],[1,2,3,'bad']])assert.throws(()=>textureSourceCoordinate(...args),RangeError);
});
test('invalid plan or abort fails before allocation, cancelled draw releases canvas',async()=>{
  let allocated=0;
  await assert.rejects(()=>buildTexturePadding({width:2000,height:2000},{padding:1},{createCanvas:()=>{allocated++;}}),RangeError);
  const controller=new AbortController();const output={width:0,height:0,getContext:()=>({drawImage(){}})};
  await assert.rejects(()=>buildTexturePadding({width:10,height:8},{padding:2},{signal:controller.signal,createCanvas:()=>{allocated++;return output;},yieldControl:async()=>controller.abort()}),{name:'AbortError'});
  assert.equal(allocated,1);assert.equal(output.width,1);assert.equal(output.height,1);
});

test('raw sibling copies hidden and partial alpha byte-for-byte including periodic smaller source',()=>{
  const data=new Uint8ClampedArray([12,34,56,0,255,0,77,1,41,173,255,2]),source={width:1,height:3,data},before=data.slice();
  for(const mode of ['clamp','wrap']){
    const {image,plan}=padDecodedLocalPNG(source,{padding:8,mode});
    assert.equal(plan.paddingPixels,image.width*image.height-3);
    for(let y=0;y<image.height;y++)for(let x=0;x<image.width;x++){
      const sy=mode==='clamp'?Math.max(0,Math.min(2,y-8)):((y-8)%3+3)%3;
      assert.deepEqual(image.data.subarray((y*image.width+x)*4,(y*image.width+x)*4+4),data.subarray(sy*4,sy*4+4));
    }
  }
  assert.deepEqual(data,before);assert.throws(()=>padDecodedLocalPNG({...source,data:new Uint8Array(4)},{padding:1}),RangeError);
});
