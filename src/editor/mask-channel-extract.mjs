import {inspectAtlasPng} from './sprite-atlas.mjs';
import {MASK_PACK_MAX_SIDE,MASK_PACK_MAX_PIXELS,MASK_PACK_FILE_BYTES,maskPackPreview} from './mask-channel-pack.mjs';
import {safeOutputFilename} from '../export/filename.mjs';
import {encodeCanvas} from '../export/formats.mjs';
import {createStoredZip} from '../batch/zip-writer.mjs';

export const MASK_EXTRACT_CHANNELS=Object.freeze(['red','green','blue','alpha']);
export const MASK_EXTRACT_ARCHIVE_BYTES=64*1024*1024;
const cancelled=signal=>{if(signal?.aborted)throw new DOMException('Channel extraction cancelled.','AbortError');};
const yieldToUI=()=>new Promise(resolve=>setTimeout(resolve,0));

export function planMaskExtraction(source,selections){
  if(!Number.isSafeInteger(source?.width)||!Number.isSafeInteger(source?.height)||source.width<1||source.height<1||source.width>MASK_PACK_MAX_SIDE||source.height>MASK_PACK_MAX_SIDE||source.width*source.height>MASK_PACK_MAX_PIXELS)
    throw new RangeError('Source PNG must be at most 2,048 px per side and 4 million pixels.');
  if(!Number.isSafeInteger(source.size)||source.size<33||source.size>MASK_PACK_FILE_BYTES)throw new RangeError('Choose a nonempty static PNG no larger than 8 MiB.');
  if(!Array.isArray(selections)||!selections.length||selections.length>4||selections.some(s=>!MASK_EXTRACT_CHANNELS.includes(s?.channel)||typeof s.invert!=='boolean')||new Set(selections.map(s=>s.channel)).size!==selections.length)
    throw new RangeError('Choose one to four unique red, green, blue or alpha channels.');
  const sourceName=safeOutputFilename(source.name||'mask.png','png'),used=new Set();
  const channels=[...selections].sort((a,b)=>MASK_EXTRACT_CHANNELS.indexOf(a.channel)-MASK_EXTRACT_CHANNELS.indexOf(b.channel)).map(s=>({sourceChannel:s.channel,invert:s.invert,filename:safeOutputFilename(sourceName,'png',used,{suffix:`-${s.channel}${s.invert?'-inverted':''}`})}));
  return {schemaVersion:1,scope:'browser-decoded-rgba-mask-extract',sourceName,width:source.width,height:source.height,outputAlpha:255,channels};
}
function validatePixels(decoded,plan){
  if(!decoded||decoded.width!==plan.width||decoded.height!==plan.height||!(decoded.data instanceof Uint8Array||decoded.data instanceof Uint8ClampedArray)||decoded.data.length!==plan.width*plan.height*4)throw new RangeError('Decoded PNG dimensions differ from the validated source.');
}
/** Check entire input before emitting any selected RGB channels, because
 * browser RGB bytes at nonopaque pixels may have premultiplication loss. */
export async function validateMaskExtractionPixels(decoded,plan,{signal,yieldControl=yieldToUI}={}){
  validatePixels(decoded,plan);cancelled(signal);
  if(plan.channels.some(c=>c.sourceChannel!=='alpha')){
    for(let y=0;y<plan.height;y++){
      cancelled(signal);
      for(let x=0;x<plan.width;x++)if(decoded.data[(y*plan.width+x)*4+3]!==255)throw new RangeError('RGB extraction requires a fully opaque PNG. Deselect red, green and blue to extract alpha only from this transparent source.');
      if((y+1)%32===0||y+1===plan.height)await yieldControl();
    }
  }
  cancelled(signal);
}
/** A selected decoded source channel replicated to RGB, output A=255. */
export async function extractMaskChannelPixels(decoded,plan,selection,{signal,yieldControl=yieldToUI,alreadyValidated=false}={}){
  if(!plan.channels.some(c=>c.sourceChannel===selection?.sourceChannel&&c.invert===selection?.invert))throw new RangeError('Choose a channel in the validated extraction plan.');
  if(alreadyValidated)validatePixels(decoded,plan);else await validateMaskExtractionPixels(decoded,plan,{signal,yieldControl});
  const channel=MASK_EXTRACT_CHANNELS.indexOf(selection.sourceChannel),data=new Uint8ClampedArray(plan.width*plan.height*4);
  for(let y=0;y<plan.height;y++){
    cancelled(signal);
    for(let x=0;x<plan.width;x++){
      const at=(y*plan.width+x)*4,source=decoded.data[at+channel],value=selection.invert?255-source:source;
      data[at]=data[at+1]=data[at+2]=value;data[at+3]=255;
    }
    if((y+1)%32===0||y+1===plan.height)await yieldControl();
  }
  cancelled(signal);return {width:plan.width,height:plan.height,data};
}

/** Inspect and decode one local static PNG exactly once. All selected output
 * lanes are validated before encoding any; each grayscale RGBA PNG is encoded
 * sequentially and its full temporary canvas immediately released. */
export async function buildMaskChannelExtraction(file,selections,{signal,onProgress=()=>{},yieldControl=yieldToUI,createCanvas=()=>document.createElement('canvas'),
  decodeImage=input=>createImageBitmap(input,{imageOrientation:'none',premultiplyAlpha:'none',colorSpaceConversion:'none'}),encodePng=canvas=>encodeCanvas(canvas,'png')}={}){
  cancelled(signal);onProgress({stage:'inspect'});
  const meta=await inspectAtlasPng(file,{signal}),plan=planMaskExtraction(meta,selections);
  let bitmap,sourceCanvas,decoded;
  try{
    onProgress({stage:'decode'});bitmap=await decodeImage(file);cancelled(signal);
    if(bitmap.width!==plan.width||bitmap.height!==plan.height)throw new Error('Decoded PNG dimensions differ from its header.');
    sourceCanvas=createCanvas();sourceCanvas.width=plan.width;sourceCanvas.height=plan.height;
    const ctx=sourceCanvas.getContext('2d',{willReadFrequently:true});if(!ctx)throw new Error('Could not allocate source canvas.');
    ctx.imageSmoothingEnabled=false;ctx.globalCompositeOperation='copy';ctx.drawImage(bitmap,0,0);bitmap.close?.();bitmap=null;
    decoded={width:plan.width,height:plan.height,data:ctx.getImageData(0,0,plan.width,plan.height).data};
  }finally{bitmap?.close?.();if(sourceCanvas)sourceCanvas.width=sourceCanvas.height=1;}
  onProgress({stage:'validate'});await validateMaskExtractionPixels(decoded,plan,{signal,yieldControl});
  const outputs=[];let total=0;
  for(const selection of plan.channels){
    cancelled(signal);onProgress({stage:'extract',channel:selection.sourceChannel});
    const image=await extractMaskChannelPixels(decoded,plan,selection,{signal,yieldControl,alreadyValidated:true});
    let canvas;
    try{
      canvas=createCanvas();canvas.width=plan.width;canvas.height=plan.height;
      const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Could not allocate grayscale output canvas.');
      const pixels=ctx.createImageData(plan.width,plan.height);pixels.data.set(image.data);ctx.putImageData(pixels,0,0);
      const blob=await encodePng(canvas);cancelled(signal);
      if(!blob||blob.type!=='image/png'||!blob.size||blob.size>32*1024*1024)throw new Error('Could not encode a lossless grayscale PNG within 32 MiB.');
      total+=blob.size;if(total>MASK_EXTRACT_ARCHIVE_BYTES)throw new RangeError('Selected grayscale PNGs exceed the 64 MiB combined output limit.');
      outputs.push({...selection,blob,preview:maskPackPreview(image,'rgb')});
    }finally{if(canvas)canvas.width=canvas.height=1;}
  }
  cancelled(signal);return {plan,outputs};
}
export async function createMaskExtractZip(result,{signal,onProgress}={}){
  cancelled(signal);
  if(!result?.plan||!Array.isArray(result.outputs)||result.outputs.length!==result.plan.channels.length||!result.outputs.length||result.outputs.some((o,i)=>o.filename!==result.plan.channels[i].filename||!(o.blob instanceof Blob)||o.blob.type!=='image/png'))throw new TypeError('Build valid channel outputs first.');
  const entries=result.outputs.map(o=>({name:o.filename,data:o.blob}));entries.push({name:'channels.json',data:new Blob([JSON.stringify(result.plan,null,2)+'\n'],{type:'application/json'})});
  const zip=await createStoredZip(entries,{signal,maxBytes:MASK_EXTRACT_ARCHIVE_BYTES,onProgress});cancelled(signal);return zip;
}
