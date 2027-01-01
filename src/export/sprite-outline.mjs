import {encodeCanvas} from './formats.mjs';

export const OUTLINE_MAX_PIXELS=4_000_000;
export const OUTLINE_MAX_SIDE=8192;
const STRIPE_PIXELS=262144;
const cancelled=signal=>{if(signal?.aborted)throw new DOMException('Outline cancelled.','AbortError');};
const defaultYield=()=>new Promise(resolve=>setTimeout(resolve,0));

export function planSpriteOutline(width,height,{thickness=1,shape='diamond',padded=true,color='#C7F31B'}={}){
  if(!Number.isSafeInteger(width)||width<1||!Number.isSafeInteger(height)||height<1)
    throw new RangeError('A valid full-resolution processed image is required.');
  if(!Number.isInteger(thickness)||thickness<1||thickness>4)throw new RangeError('Choose a thickness of 1–4 pixels.');
  if(!['diamond','square'].includes(shape)||typeof padded!=='boolean')throw new RangeError('Choose a valid outline shape and canvas mode.');
  if(typeof color!=='string'||!/^#[a-f\d]{6}$/i.test(color))throw new RangeError('Choose an exact six-digit RGB color.');
  const pad=padded?thickness:0,outputWidth=width+2*pad,outputHeight=height+2*pad,pixels=outputWidth*outputHeight;
  if(outputWidth>OUTLINE_MAX_SIDE||outputHeight>OUTLINE_MAX_SIDE||pixels>OUTLINE_MAX_PIXELS)
    throw new RangeError('Outline output exceeds 8,192 px per side or 4 MP. Reduce processed output dimensions.');
  return {width,height,thickness,shape,padded,pad,color:color.toUpperCase(),outputWidth,outputHeight,pixels};
}

// Capped two-pass distance transform: 4 neighbors = Manhattan distance,
// 8 neighbors = Chebyshev distance. Original alpha > 0 is distance zero.
export async function outlineDistances(plan,readAlpha,{signal,onProgress=()=>{},yieldControl=defaultYield}={}){
  cancelled(signal);
  // Revalidate before any allocation, including caller-provided plan objects.
  plan=planSpriteOutline(plan.width,plan.height,plan);
  const {width,height,pad,thickness,outputWidth:w,outputHeight:h,shape}=plan;
  const distances=new Uint8Array(plan.pixels);distances.fill(thickness+1);
  const rows=Math.max(1,Math.floor(STRIPE_PIXELS/w));
  for(let y=0;y<height;y+=rows){
    cancelled(signal);
    const n=Math.min(rows,height-y),rgba=readAlpha(y,n);
    if(!(rgba instanceof Uint8Array||rgba instanceof Uint8ClampedArray)||rgba.length!==width*n*4)throw new Error('Invalid processed RGBA stripe.');
    for(let j=0;j<n;j++)for(let x=0;x<width;x++)if(rgba[(j*width+x)*4+3]>0)distances[(y+j+pad)*w+x+pad]=0;
    onProgress({stage:'scan',completed:y+n,total:height});await yieldControl();
  }
  const square=shape==='square';
  for(let start=0;start<h;start+=rows){
    cancelled(signal);
    const end=Math.min(h,start+rows);
    for(let y=start;y<end;y++)for(let x=0;x<w;x++){
      const i=y*w+x;if(distances[i]===0)continue;
      let d=distances[i];
      if(x>0)d=Math.min(d,distances[i-1]+1);
      if(y>0){
        d=Math.min(d,distances[i-w]+1);
        if(square){if(x>0)d=Math.min(d,distances[i-w-1]+1);if(x+1<w)d=Math.min(d,distances[i-w+1]+1);}
      }
      distances[i]=d;
    }
    onProgress({stage:'forward',completed:end,total:h});await yieldControl();
  }
  for(let end=h;end>0;end-=rows){
    cancelled(signal);
    const start=Math.max(0,end-rows);
    for(let y=end-1;y>=start;y--)for(let x=w-1;x>=0;x--){
      const i=y*w+x;if(distances[i]===0)continue;
      let d=distances[i];
      if(x+1<w)d=Math.min(d,distances[i+1]+1);
      if(y+1<h){
        d=Math.min(d,distances[i+w]+1);
        if(square){if(x>0)d=Math.min(d,distances[i+w-1]+1);if(x+1<w)d=Math.min(d,distances[i+w+1]+1);}
      }
      distances[i]=d;
    }
    onProgress({stage:'backward',completed:h-start,total:h});await yieldControl();
  }
  cancelled(signal);return distances;
}

// The output canvas receives the original processed canvas at 1:1, then
// opaque outline-only stripes source-over. Transparent mask pixels do not
// touch the source, avoiding an extra unpremultiply/re-premultiply pass.
export async function buildSpriteOutline(source,options,{signal,onProgress=()=>{},yieldControl=defaultYield,createCanvas=()=>document.createElement('canvas'),encode=canvas=>encodeCanvas(canvas,'png'),onPreview=()=>{}}={}){
  cancelled(signal);
  const plan=planSpriteOutline(source?.width,source?.height,options);
  const sourceContext=source.getContext('2d');
  if(!sourceContext)throw new Error('Could not read the processed source.');
  const distances=await outlineDistances(plan,(y,n)=>sourceContext.getImageData(0,y,plan.width,n).data,{signal,onProgress,yieldControl});
  const {outputWidth:w,outputHeight:h,pad,thickness,color}=plan;
  const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
  const rows=Math.max(1,Math.floor(STRIPE_PIXELS/w));
  let destination,stripe,outlinePixels=0;
  try{
    destination=createCanvas();destination.width=w;destination.height=h;
    stripe=createCanvas();stripe.width=w;stripe.height=Math.min(h,rows);
    const ctx=destination.getContext('2d'),mask=stripe.getContext('2d');
    if(!ctx||!mask)throw new Error('Could not allocate the outline PNG canvas.');
    ctx.imageSmoothingEnabled=false;ctx.drawImage(source,pad,pad);
    for(let y=0;y<h;y+=rows){
      cancelled(signal);
      const n=Math.min(rows,h-y),image=mask.createImageData(w,n),data=image.data;
      for(let i=0;i<w*n;i++){
        const d=distances[y*w+i];if(d===0||d>thickness)continue;
        const p=i*4;data[p]=rgb[0];data[p+1]=rgb[1];data[p+2]=rgb[2];data[p+3]=255;outlinePixels++;
      }
      mask.putImageData(image,0,0);
      ctx.drawImage(stripe,0,0,w,n,0,y,w,n);
      onProgress({stage:'paint',completed:y+n,total:h});await yieldControl();
    }
    cancelled(signal);onProgress({stage:'encode',completed:0,total:1});
    const blob=await encode(destination);
    cancelled(signal);
    if(!blob||blob.type!=='image/png'||!blob.size||blob.size>64*1024*1024)throw new Error('Outline PNG could not be encoded within the 64 MiB file limit.');
    onPreview(destination,plan);onProgress({stage:'encode',completed:1,total:1});
    return {blob,plan,outlinePixels};
  }finally{
    if(stripe)stripe.width=stripe.height=1;
    if(destination)destination.width=destination.height=1;
  }
}

// Exact raw RGBA companion for a strict local PNG decoder. The destination
// starts with transparent padding, then copies every source byte unchanged.
// Only distance-selected original alpha-zero/padding pixels are overwritten.
export async function outlineDecodedLocalPNG(image,options,{signal,yieldControl=async()=>{}}={}){
  cancelled(signal);
  const plan=planSpriteOutline(image?.width,image?.height,options),data=image?.data;
  if(!(data instanceof Uint8Array||data instanceof Uint8ClampedArray)||data.length!==plan.width*plan.height*4)
    throw new RangeError('Invalid decoded RGBA buffer.');
  const distances=await outlineDistances(plan,(y,n)=>data.subarray(y*plan.width*4,(y+n)*plan.width*4),{signal,yieldControl});
  const output=new Uint8ClampedArray(plan.pixels*4);
  const {width,height,outputWidth:w,outputHeight:h,pad,thickness,color}=plan;
  const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
  const rows=Math.max(1,Math.floor(STRIPE_PIXELS/w));
  for(let y=0;y<height;y++){
    output.set(data.subarray(y*width*4,(y+1)*width*4),((y+pad)*w+pad)*4);
  }
  let outlinePixels=0;
  for(let start=0;start<h;start+=rows){
    cancelled(signal);
    const end=Math.min(h,start+rows);
    for(let i=start*w;i<end*w;i++){
      const d=distances[i];if(d===0||d>thickness)continue;
      const p=i*4;output[p]=rgb[0];output[p+1]=rgb[1];output[p+2]=rgb[2];output[p+3]=255;outlinePixels++;
    }
    await yieldControl();
  }
  cancelled(signal);
  return {image:{width:w,height:h,data:output},plan,outlinePixels};
}
