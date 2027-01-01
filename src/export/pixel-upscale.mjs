import {encodeCanvas} from './formats.mjs';

export const UPSCALE_MAX_PIXELS=20_000_000;
export const UPSCALE_MAX_SIDE=8192;
export const UPSCALE_MAX_PNG_BYTES=64*1024*1024;
const STRIPE_PIXELS=262144;
const cancelled=signal=>{if(signal?.aborted)throw new DOMException('Pixel upscale cancelled.','AbortError');};

export function planPixelUpscale(width,height,factor){
  if(!Number.isSafeInteger(width)||width<1||!Number.isSafeInteger(height)||height<1)
    throw new RangeError('A valid full-resolution processed image is required.');
  if(!Number.isInteger(factor)||factor<2||factor>8)
    throw new RangeError('Choose an integer enlargement from 2× to 8×.');
  const outputWidth=width*factor,outputHeight=height*factor;
  if(outputWidth>UPSCALE_MAX_SIDE||outputHeight>UPSCALE_MAX_SIDE||outputWidth*outputHeight>UPSCALE_MAX_PIXELS)
    throw new RangeError('Scaled output exceeds 8,192 px per side or 20 MP. Choose a smaller factor or reduce the base size.');
  return {width,height,factor,outputWidth,outputHeight,pixels:outputWidth*outputHeight};
}

// Scale an already rendered full-resolution canvas. Exact integer rectangles
// and disabled smoothing replicate existing pixels; no re-dither or resample
// of the original source. Process bounded stripes and yield for cancellation.
export async function exportPixelUpscale(source,factor,{signal,onProgress=()=>{},createCanvas=()=>document.createElement('canvas'),
  encode=canvas=>encodeCanvas(canvas,'png'),yieldControl=()=>new Promise(resolve=>setTimeout(resolve,0))}={}){
  cancelled(signal);
  const plan=planPixelUpscale(source?.width,source?.height,factor);
  let destination;
  try {
    destination=createCanvas();destination.width=plan.outputWidth;destination.height=plan.outputHeight;
    const context=destination.getContext('2d');
    if(!context)throw new Error('Could not allocate the scaled PNG canvas.');
    context.imageSmoothingEnabled=false;
    const rows=Math.max(1,Math.floor(STRIPE_PIXELS/(plan.outputWidth*factor)));
    for(let y=0;y<plan.height;y+=rows){
      cancelled(signal);
      const height=Math.min(rows,plan.height-y);
      context.drawImage(source,0,y,plan.width,height,0,y*factor,plan.outputWidth,height*factor);
      onProgress({stage:'scale',completed:y+height,total:plan.height});
      await yieldControl();
    }
    cancelled(signal);
    onProgress({stage:'encode',completed:0,total:1});
    const blob=await encode(destination);
    cancelled(signal);
    if(!blob||blob.type!=='image/png'||blob.size===0||blob.size>UPSCALE_MAX_PNG_BYTES)
      throw new Error('Scaled PNG could not be encoded within the 64 MiB file limit.');
    onProgress({stage:'encode',completed:1,total:1});
    return {blob,plan};
  }finally{
    if(destination)destination.width=destination.height=1;
  }
}

// Pure integer RGBA replication for scripts with a decoded byte buffer. The
// CLI supplies its stricter 4 MP limit before allocating the destination.
// Unlike Canvas, this also retains hidden RGB at alpha zero byte-for-byte.
export function replicateRgbaPixels(image,factor,{maxPixels=UPSCALE_MAX_PIXELS}={}){
  if(!Number.isSafeInteger(maxPixels)||maxPixels<1||maxPixels>UPSCALE_MAX_PIXELS)throw new RangeError('Invalid pixel upscale allocation limit.');
  const plan=planPixelUpscale(image?.width,image?.height,factor);
  if(plan.pixels>maxPixels)throw new RangeError('Scaled output exceeds the '+maxPixels.toLocaleString('en-US')+'-pixel limit. Choose a smaller factor or source.');
  const data=image?.data;
  if(!(data instanceof Uint8Array||data instanceof Uint8ClampedArray)||data.length!==plan.width*plan.height*4)
    throw new RangeError('Invalid decoded RGBA pixel buffer.');
  const output=new Uint8ClampedArray(plan.pixels*4),stride=plan.outputWidth*4;
  for(let y=0;y<plan.height;y++){
    const row=y*factor*stride;
    for(let x=0;x<plan.width;x++){
      const pixel=(y*plan.width+x)*4,position=row+x*factor*4;
      for(let dx=0;dx<factor;dx++){const at=position+dx*4;for(let c=0;c<4;c++)output[at+c]=data[pixel+c];}
    }
    for(let dy=1;dy<factor;dy++)output.copyWithin(row+dy*stride,row,row+stride);
  }
  return {width:plan.outputWidth,height:plan.outputHeight,data:output};
}
