import test from 'node:test';
import assert from 'node:assert/strict';
import {planMaskExtraction,validateMaskExtractionPixels,extractMaskChannelPixels,buildMaskChannelExtraction,createMaskExtractZip} from '../src/editor/mask-channel-extract.mjs';
import {encodeRgbaPNG} from '../tools/cli/png.mjs';
const source={name:'../packed.png',width:2,height:2,size:80};
const rgba=new Uint8ClampedArray([1,2,3,255,32,64,128,255,0,255,100,255,255,0,240,255]);
const decoded={width:2,height:2,data:rgba};const now=async()=>{};
test('exact selected grayscale channels and inversion are opaque, canonical index ordering and safe filename map',async()=>{
  const plan=planMaskExtraction(source,[{channel:'blue',invert:true},{channel:'red',invert:false},{channel:'alpha',invert:true}]);
  assert.deepEqual(plan,{schemaVersion:1,scope:'browser-decoded-rgba-mask-extract',sourceName:'packed.png',width:2,height:2,outputAlpha:255,channels:[{sourceChannel:'red',invert:false,filename:'packed-red.png'},{sourceChannel:'blue',invert:true,filename:'packed-blue-inverted.png'},{sourceChannel:'alpha',invert:true,filename:'packed-alpha-inverted.png'}]});
  for(const [i,expected] of [[0,[1,32,0,255]],[1,[252,127,155,15]],[2,[0,0,0,0]]]){
    const out=await extractMaskChannelPixels(decoded,plan,plan.channels[i],{yieldControl:now});assert.deepEqual([...out.data],expected.flatMap(v=>[v,v,v,255]));
  }
  assert.deepEqual([...decoded.data],[1,2,3,255,32,64,128,255,0,255,100,255,255,0,240,255]);
});
test('preflight blocks selected RGB for any nonopaque pixel; alpha-only exact zero/one/low alpha allowed, strict bounds and cancellation',async()=>{
  const transparent={width:2,height:2,data:new Uint8ClampedArray([250,240,230,0,100,90,80,1,50,40,30,128,20,10,0,254])};
  const both=planMaskExtraction(source,[{channel:'red',invert:false},{channel:'alpha',invert:false}]);await assert.rejects(validateMaskExtractionPixels(transparent,both,{yieldControl:now}),/fully opaque/);
  const alpha=planMaskExtraction(source,[{channel:'alpha',invert:true}]);const out=await extractMaskChannelPixels(transparent,alpha,alpha.channels[0],{yieldControl:now});assert.deepEqual([...out.data],[255,254,127,1].flatMap(v=>[v,v,v,255]));
  assert.throws(()=>planMaskExtraction(source,[]),/one to four/);assert.throws(()=>planMaskExtraction(source,[{channel:'red',invert:false},{channel:'red',invert:true}]),/unique/);
  assert.throws(()=>planMaskExtraction({...source,width:2048,height:2048},[{channel:'alpha',invert:false}]),/4 million/);assert.throws(()=>planMaskExtraction({...source,size:9*1024*1024},[{channel:'alpha',invert:false}]),/8 MiB/);
  const controller=new AbortController();controller.abort();await assert.rejects(extractMaskChannelPixels(transparent,alpha,alpha.channels[0],{signal:controller.signal}),{name:'AbortError'});
});
test('malformed PNG and invalid channel plan reject before decode, ZIP refuses fabricated output',async()=>{
  let decode=0;const decodeImage=async()=>{decode++;throw Error('unexpected bitmap');};
  await assert.rejects(buildMaskChannelExtraction(new File(['not png'],'bad.png'),[{channel:'red',invert:false}],{decodeImage}));
  const file=new File([encodeRgbaPNG(decoded)],'valid.png',{type:'image/png'});await assert.rejects(buildMaskChannelExtraction(file,[],{decodeImage}),/one to four/);assert.equal(decode,0);
  await assert.rejects(createMaskExtractZip({plan:planMaskExtraction(source,[{channel:'red',invert:false}]),outputs:[]}),/valid channel/);
});
