import {encodeCanvas} from './formats.mjs';
export const TEXTURE_PADDING_MAX_SIDE=8192,TEXTURE_PADDING_MAX_PIXELS=4_000_000;
const cancelled=signal=>{if(signal?.aborted)throw new DOMException('Texture padding cancelled.','AbortError');};
const defaultYield=()=>new Promise(resolve=>setTimeout(resolve,0));

export function planTexturePadding(width,height,{padding=2,mode='clamp'}={}){
  if(!Number.isSafeInteger(width)||width<1||!Number.isSafeInteger(height)||height<1)
    throw new RangeError('A valid full-resolution processed image is required.');
  if(!Number.isInteger(padding)||padding<1||padding>8)throw new RangeError('Choose an integer edge padding of 1–8 pixels.');
  if(!['clamp','wrap'].includes(mode))throw new RangeError('Choose clamp/extrude or periodic wrap padding.');
  const outputWidth=width+padding*2,outputHeight=height+padding*2,pixels=outputWidth*outputHeight;
  if(outputWidth>TEXTURE_PADDING_MAX_SIDE||outputHeight>TEXTURE_PADDING_MAX_SIDE||pixels>TEXTURE_PADDING_MAX_PIXELS)
    throw new RangeError('Padded output exceeds 8,192 px per side or 4 MP. Reduce processed output dimensions.');
  return {width,height,padding,mode,outputWidth,outputHeight,pixels,paddingPixels:pixels-width*height};
}
// Map a padded coordinate back to its original pixel. Clamp repeats the
// nearest edge; wrap is periodic and still works when padding exceeds extent.
export function textureSourceCoordinate(coordinate,padding,extent,mode){
  if(!Number.isSafeInteger(coordinate)||!Number.isSafeInteger(extent)||extent<1||
    !Number.isInteger(padding)||padding<1||padding>8||coordinate<0||coordinate>=extent+2*padding||
    !['clamp','wrap'].includes(mode))throw new RangeError('Invalid padded coordinate.');
  const n=coordinate-padding;
  return mode==='clamp'?Math.min(extent-1,Math.max(0,n)):((n%extent)+extent)%extent;
}
// Every destination pixel is written once from a same-size source rectangle.
// The center is copied once, then the one-pixel edge strips and corner pixels.
export function texturePaddingCopies(plan){
  const p=planTexturePadding(plan.width,plan.height,plan);
  const {width:w,height:h,padding:n,mode}=p;
  const copies=[{sx:0,sy:0,width:w,height:h,dx:n,dy:n}];
  const borderX=[...Array.from({length:n},(_,i)=>i),...Array.from({length:n},(_,i)=>n+w+i)];
  const borderY=[...Array.from({length:n},(_,i)=>i),...Array.from({length:n},(_,i)=>n+h+i)];
  const xAt=x=>textureSourceCoordinate(x,n,w,mode),yAt=y=>textureSourceCoordinate(y,n,h,mode);
  for(const y of borderY)copies.push({sx:0,sy:yAt(y),width:w,height:1,dx:n,dy:y});
  for(const x of borderX)copies.push({sx:xAt(x),sy:0,width:1,height:h,dx:x,dy:n});
  for(const y of borderY)for(const x of borderX)copies.push({sx:xAt(x),sy:yAt(y),width:1,height:1,dx:x,dy:y});
  return copies;
}
export async function buildTexturePadding(source,options,{signal,onProgress=()=>{},onPreview=()=>{},yieldControl=defaultYield,createCanvas=()=>document.createElement('canvas'),encode=canvas=>encodeCanvas(canvas,'png')}={}){
  cancelled(signal);const plan=planTexturePadding(source?.width,source?.height,options),copies=texturePaddingCopies(plan);
  let output;
  try{
    output=createCanvas();output.width=plan.outputWidth;output.height=plan.outputHeight;
    const ctx=output.getContext('2d');if(!ctx)throw new Error('Could not allocate padded texture canvas.');
    ctx.imageSmoothingEnabled=false;
    for(let i=0;i<copies.length;i++){
      cancelled(signal);const c=copies[i];
      ctx.drawImage(source,c.sx,c.sy,c.width,c.height,c.dx,c.dy,c.width,c.height);
      onProgress({stage:'copy',completed:i+1,total:copies.length});
      if((i+1)%16===0||i+1===copies.length)await yieldControl();
    }
    cancelled(signal);onProgress({stage:'encode',completed:0,total:1});
    const blob=await encode(output);cancelled(signal);
    if(!blob||blob.type!=='image/png'||!blob.size||blob.size>32*1024*1024)throw new Error('Padded PNG could not be encoded within the 32 MiB file limit.');
    onPreview(output,plan);onProgress({stage:'encode',completed:1,total:1});
    return {blob,plan};
  }finally{if(output)output.width=output.height=1;}
}

// Strict decoded raw RGBA counterpart for the local CLI. Use the same
// disjoint source-rectangle mapping as Canvas; raw copying retains hidden
// RGB bytes under alpha zero as well as all visible alpha and colors.
export function padDecodedLocalPNG(image,options){
  const plan=planTexturePadding(image?.width,image?.height,options),data=image?.data;
  if(!(data instanceof Uint8Array||data instanceof Uint8ClampedArray)||data.length!==plan.width*plan.height*4)
    throw new RangeError('Invalid decoded RGBA PNG.');
  const output=new Uint8ClampedArray(plan.pixels*4);
  for(const c of texturePaddingCopies(plan)){
    for(let y=0;y<c.height;y++){
      const start=((c.sy+y)*plan.width+c.sx)*4,dest=((c.dy+y)*plan.outputWidth+c.dx)*4;
      output.set(data.subarray(start,start+c.width*4),dest);
    }
  }
  return {plan,image:{width:plan.outputWidth,height:plan.outputHeight,data:output}};
}
