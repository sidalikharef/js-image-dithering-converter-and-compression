import {inspectAtlasPng,MAX_ATLAS_FILE_BYTES,MAX_ATLAS_CELL_DIMENSION} from './sprite-atlas.mjs';
import {encodeCanvas} from '../export/formats.mjs';
import {safeOutputFilename} from '../export/filename.mjs';

export const MASK_PACK_MAX_SIDE=MAX_ATLAS_CELL_DIMENSION;
export const MASK_PACK_MAX_PIXELS=4_000_000;
export const MASK_PACK_FILE_BYTES=MAX_ATLAS_FILE_BYTES;
export const MASK_PACK_TOTAL_BYTES=3*MASK_PACK_FILE_BYTES;
export const MASK_PACK_OUTPUTS=Object.freeze(['red','green','blue']);
const inputs=Object.freeze(['red','green','blue','alpha']);
const cancelled=signal=>{if(signal?.aborted)throw new DOMException('Channel pack cancelled.','AbortError');};
const yieldToUI=()=>new Promise(resolve=>setTimeout(resolve,0));
const byte=value=>Number.isSafeInteger(value)&&value>=0&&value<=255;
function validateLane(lane){
  if(!lane||!['constant','image'].includes(lane.mode)||typeof lane.invert!=='boolean')throw new TypeError('Choose valid constant or PNG lanes.');
  if(lane.mode==='constant'&&!byte(lane.value))throw new RangeError('Constant channel values must be whole bytes from 0 to 255.');
  if(lane.mode==='image'&&!inputs.includes(lane.sourceChannel))throw new RangeError('Choose red, green, blue or alpha for each source PNG.');
}
export function planMaskPack(lanes){
  if(!Array.isArray(lanes)||lanes.length!==3)throw new RangeError('Choose exactly three output channels: red, green and blue.');
  let width=0,height=0,bytes=0;
  const planned=lanes.map((lane,i)=>{
    validateLane(lane);const output=MASK_PACK_OUTPUTS[i];
    if(lane.mode==='constant')return {output,mode:'constant',value:lane.value,invert:lane.invert,finalValue:lane.invert?255-lane.value:lane.value};
    if(!Number.isSafeInteger(lane.width)||!Number.isSafeInteger(lane.height)||lane.width<1||lane.height<1||lane.width>MASK_PACK_MAX_SIDE||lane.height>MASK_PACK_MAX_SIDE||lane.width*lane.height>MASK_PACK_MAX_PIXELS)
      throw new RangeError('Each PNG must be at most 2,048 px per side and 4 million pixels.');
    if(!Number.isSafeInteger(lane.size)||lane.size<33||lane.size>MASK_PACK_FILE_BYTES)throw new RangeError('Each PNG must be no larger than 8 MiB.');
    bytes+=lane.size;if(bytes>MASK_PACK_TOTAL_BYTES)throw new RangeError('PNG inputs exceed 24 MiB total.');
    if(width&&(lane.width!==width||lane.height!==height))throw new RangeError(`All source PNGs must have identical dimensions; ${output} is ${lane.width} × ${lane.height}, expected ${width} × ${height}.`);
    width=lane.width;height=lane.height;
    return {output,mode:'image',sourceName:safeOutputFilename(lane.name||'mask.png','png'),sourceChannel:lane.sourceChannel,invert:lane.invert};
  });
  if(!width)throw new RangeError('Choose at least one source PNG to define the output dimensions.');
  return {schemaVersion:1,scope:'browser-decoded-rgb-mask-pack',width,height,alpha:255,lanes:planned};
}

export function allocateMaskPack(plan){
  if(!Number.isSafeInteger(plan?.width)||!Number.isSafeInteger(plan?.height)||plan.width<1||plan.height<1||plan.width>MASK_PACK_MAX_SIDE||plan.height>MASK_PACK_MAX_SIDE||plan.width*plan.height>MASK_PACK_MAX_PIXELS)throw new RangeError('Invalid bounded mask output dimensions.');
  const data=new Uint8ClampedArray(plan.width*plan.height*4);
  for(let i=3;i<data.length;i+=4)data[i]=255;
  return {width:plan.width,height:plan.height,data};
}

/** Write a single output lane. Browser-decoded RGB is only accepted from
 * entirely opaque source pixels, because canvas premultiplication can lose
 * hidden and very-low-alpha RGB. Alpha source sampling is always permitted. */
export async function writeMaskPackLane(image,plan,index,decoded,{signal,yieldControl=yieldToUI}={}){
  const lane=plan.lanes[index];if(!lane||image.width!==plan.width||image.height!==plan.height||image.data.length!==plan.width*plan.height*4)throw new RangeError('Invalid output lane or RGBA buffer.');
  const source=lane.mode==='image'?inputs.indexOf(lane.sourceChannel):-1;
  if(source>=0&&(!(decoded instanceof Uint8Array||decoded instanceof Uint8ClampedArray)||decoded.length!==image.data.length))throw new RangeError('Decoded PNG size differs from the validated dimensions.');
  for(let y=0;y<plan.height;y++){
    cancelled(signal);
    for(let x=0;x<plan.width;x++){
      const at=(y*plan.width+x)*4;let value=lane.value;
      if(source>=0){
        if(source!==3&&decoded[at+3]!==255)throw new RangeError(`${lane.output} lane: RGB sampling requires a fully opaque PNG. Select its alpha channel or use an opaque source.`);
        value=decoded[at+source];
      }
      image.data[at+index]=lane.invert?255-value:value;
    }
    if((y+1)%32===0||y+1===plan.height)await yieldControl();
  }
  cancelled(signal);
}

/** Bounded exact nearest source-cell preview. Separate grayscale lanes are
 * generated from the already-packed opaque bytes, not a second decode. */
export function maskPackPreview(image,channel='rgb',maxSide=256){
  if(!Number.isSafeInteger(maxSide)||maxSide<1||maxSide>256||!['rgb',...MASK_PACK_OUTPUTS].includes(channel))throw new RangeError('Invalid mask preview.');
  const scale=Math.min(1,maxSide/Math.max(image.width,image.height)),width=Math.max(1,Math.floor(image.width*scale)),height=Math.max(1,Math.floor(image.height*scale));
  const data=new Uint8ClampedArray(width*height*4),source=MASK_PACK_OUTPUTS.indexOf(channel);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const a=(Math.floor(y*image.height/height)*image.width+Math.floor(x*image.width/width))*4,b=(y*width+x)*4;
    if(source>=0)data.fill(image.data[a+source],b,b+3);else data.set(image.data.subarray(a,a+3),b);
    data[b+3]=255;
  }
  return {width,height,data};
}

/** Inspect every actual local static PNG before any bitmap allocation; then
 * decode one source lane at a time and release its bitmap/canvas immediately. */
export async function buildMaskChannelPack(lanes,{signal,onProgress=()=>{},onPreview=()=>{},yieldControl=yieldToUI,
  createCanvas=()=>document.createElement('canvas'),decodeImage=file=>createImageBitmap(file,{imageOrientation:'none',premultiplyAlpha:'none',colorSpaceConversion:'none'}),encodePng=canvas=>encodeCanvas(canvas,'png')}={}){
  cancelled(signal);if(!Array.isArray(lanes)||lanes.length!==3)throw new RangeError('Choose exactly three output channels.');
  const inspected=[];
  for(const [i,lane] of lanes.entries()){
    validateLane(lane);cancelled(signal);
    if(lane.mode==='constant'){inspected.push({...lane});continue;}
    onProgress({stage:'inspect',channel:MASK_PACK_OUTPUTS[i]});
    try{inspected.push({...lane,...await inspectAtlasPng(lane.file,{signal})});}
    catch(error){if(signal?.aborted)throw error;throw new Error(`${MASK_PACK_OUTPUTS[i]} lane: ${error.message}`);}
  }
  const plan=planMaskPack(inspected),image=allocateMaskPack(plan);
  for(const [i,lane] of inspected.entries()){
    cancelled(signal);onProgress({stage:'pack',channel:MASK_PACK_OUTPUTS[i]});
    if(lane.mode==='constant'){await writeMaskPackLane(image,plan,i,null,{signal,yieldControl});continue;}
    let bitmap,canvas;
    try{
      bitmap=await decodeImage(lane.file);cancelled(signal);
      if(bitmap.width!==plan.width||bitmap.height!==plan.height)throw new Error('Decoded PNG dimensions differ from its header.');
      canvas=createCanvas();canvas.width=plan.width;canvas.height=plan.height;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)throw new Error('Could not allocate source canvas.');
      ctx.imageSmoothingEnabled=false;ctx.globalCompositeOperation='copy';ctx.drawImage(bitmap,0,0);
      bitmap.close?.();bitmap=null;
      const decoded=ctx.getImageData(0,0,plan.width,plan.height).data;
      await writeMaskPackLane(image,plan,i,decoded,{signal,yieldControl});
    }finally{bitmap?.close?.();if(canvas)canvas.width=canvas.height=1;}
  }
  let output;
  try{
    cancelled(signal);onProgress({stage:'encode'});output=createCanvas();output.width=plan.width;output.height=plan.height;
    const ctx=output.getContext('2d');if(!ctx)throw new Error('Could not allocate packed output canvas.');
    const pixels=ctx.createImageData(plan.width,plan.height);pixels.data.set(image.data);ctx.putImageData(pixels,0,0);
    const blob=await encodePng(output);cancelled(signal);
    if(!blob||blob.type!=='image/png'||!blob.size||blob.size>32*1024*1024)throw new Error('Could not encode a lossless PNG within the 32 MiB output limit.');
    const previews=Object.fromEntries(['rgb',...MASK_PACK_OUTPUTS].map(channel=>[channel,maskPackPreview(image,channel)]));
    onPreview(previews);cancelled(signal);return {blob,plan};
  }finally{if(output)output.width=output.height=1;}
}
