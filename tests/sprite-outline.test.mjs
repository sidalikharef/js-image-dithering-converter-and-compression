import test from 'node:test';
import assert from 'node:assert/strict';
import {planSpriteOutline,outlineDistances,outlineDecodedLocalPNG} from '../src/export/sprite-outline.mjs';

test('outline plans validate all geometry and cap allocations before reading',()=>{
  assert.deepEqual(planSpriteOutline(4,3,{thickness:2}),{width:4,height:3,thickness:2,shape:'diamond',padded:true,pad:2,color:'#C7F31B',outputWidth:8,outputHeight:7,pixels:56});
  assert.equal(planSpriteOutline(2000,2000,{padded:false}).pixels,4_000_000);
  for(const [w,h,o] of [[2000,2000,{}],[8193,1,{padded:false}],[0,1,{}],[1,1,{thickness:0}],[1,1,{thickness:5}],[1,1,{shape:'circle'}],[1,1,{padded:1}],[1,1,{color:'#abc'}]])assert.throws(()=>planSpriteOutline(w,h,o));
});

test('distance transform matches independent brute-force geometry including alpha 1, empty and opaque silhouettes',async()=>{
  for(const kind of ['pattern','empty','opaque'])for(const shape of ['diamond','square'])for(const padded of [false,true])for(let thickness=1;thickness<=4;thickness++){
    const width=11,height=9,data=new Uint8Array(width*height*4),occupied=[];
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      if(kind==='opaque'||(kind==='pattern'&&((x*7+y*13)%17)<4)){
        data[(y*width+x)*4+3]=1+(x+y)%255;occupied.push([x,y]);
      }
    }
    const plan=planSpriteOutline(width,height,{thickness,shape,padded});
    const actual=await outlineDistances(plan,(y,n)=>data.subarray(y*width*4,(y+n)*width*4),{yieldControl:async()=>{}});
    for(let y=0;y<plan.outputHeight;y++)for(let x=0;x<plan.outputWidth;x++){
      let expected=thickness+1;
      for(const [sx,sy] of occupied){
        const dx=Math.abs(x-plan.pad-sx),dy=Math.abs(y-plan.pad-sy);
        expected=Math.min(expected,shape==='diamond'?dx+dy:Math.max(dx,dy));
      }
      assert.equal(actual[y*plan.outputWidth+x],expected,JSON.stringify({kind,shape,padded,thickness,x,y}));
    }
  }
});

test('large striped mask progress is bounded and abort stops further reads',async()=>{
  const plan=planSpriteOutline(1024,1024,{thickness:2,padded:false});
  const controller=new AbortController();let reads=0;
  await assert.rejects(()=>outlineDistances(plan,(y,n)=>{
    reads++;assert.ok(n*1024<=262144);return new Uint8Array(1024*n*4);
  },{signal:controller.signal,yieldControl:async()=>controller.abort()}),{name:'AbortError'});
  assert.equal(reads,1);
  let invalidReads=0;
  await assert.rejects(()=>outlineDistances({...plan,width:9000},()=>{invalidReads++;}),RangeError);
  assert.equal(invalidReads,0);
});

test('raw sibling preserves untouched data and rejects bad lengths and cancellation before publication',async()=>{
  const image={width:3,height:1,data:new Uint8ClampedArray([12,34,56,1,1,2,3,0,77,88,99,0])};
  const before=image.data.slice(),r=await outlineDecodedLocalPNG(image,{thickness:1,padded:false,color:'#ABCDEF'});
  assert.deepEqual([...r.image.data],[12,34,56,1,171,205,239,255,77,88,99,0]);
  assert.equal(r.outlinePixels,1);assert.deepEqual(image.data,before);
  await assert.rejects(()=>outlineDecodedLocalPNG({...image,data:new Uint8Array(4)},{}),RangeError);
  const controller=new AbortController();
  await assert.rejects(()=>outlineDecodedLocalPNG(image,{thickness:1,padded:false},{signal:controller.signal,yieldControl:async()=>controller.abort()}),{name:'AbortError'});
});
