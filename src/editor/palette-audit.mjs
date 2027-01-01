// Exact rendered-pixel audit. Keep at most 256 RGB buckets and 257 RGBA keys;
// transparency counters remain exact even when the color ranking overflows.
export const MAX_AUDIT_COLORS=256;
export const MAX_FULL_AUDIT_PIXELS=20_000_000;
export const MAX_AUDIT_STRIPE_PIXELS=262144;
const MAX_PREVIEW_PIXELS=1024*1024;
const MAX_FULL_AUDIT_SIDE=32767;

function accumulator(width,height,scope){
  const rgb=new Map(),rgba=new Set(),total=width*height;
  let transparent=0,partial=0,opaque=0,rgbOverflow=false,seen=0;
  return {
    add(data){
      if(!(data instanceof Uint8ClampedArray)||data.length%4||seen+data.length/4>total)
        throw new RangeError('Invalid RGBA audit stripe.');
      seen+=data.length/4;
      for(let i=0;i<data.length;i+=4){
        const alpha=data[i+3],key=(data[i]<<16)|(data[i+1]<<8)|data[i+2];
        if(rgba.size<=MAX_AUDIT_COLORS)rgba.add((key*256+alpha)>>>0);
        if(alpha===0){transparent++;continue;}
        if(alpha===255)opaque++;else partial++;
        if(rgbOverflow)continue;
        const bucket=rgb.get(key);
        if(bucket){bucket.count++;if(alpha!==255)bucket.partial++;}
        else if(rgb.size===MAX_AUDIT_COLORS){rgbOverflow=true;rgb.clear();}
        else rgb.set(key,{count:1,partial:alpha===255?0:1});
      }
    },
    finish(){
      if(seen!==total)throw new RangeError('Incomplete RGBA audit.');
      const colors=rgbOverflow?null:[...rgb].sort((a,b)=>b[1].count-a[1].count||a[0]-b[0]).map(([key,bucket])=>({
        hex:'#'+key.toString(16).padStart(6,'0').toUpperCase(),
        count:bucket.count,partial:bucket.partial,share:bucket.count/total
      }));
      return {schemaVersion:1,scope,width,height,total,transparent,partial,opaque,
        visibleColorCount:colors?.length??null,rgbaCount:rgba.size<=MAX_AUDIT_COLORS?rgba.size:null,
        colorCountLimit:MAX_AUDIT_COLORS,colors};
    }
  };
}
export function auditPreviewPalette({width,height,data}) {
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||
     width>1024||height>1024||width*height>MAX_PREVIEW_PIXELS||
     !(data instanceof Uint8ClampedArray)||data.length!==width*height*4)
    throw new RangeError('Expected a preview image no larger than 1024 × 1024 pixels.');
  const result=accumulator(width,height,'rendered-preview');
  result.add(data);return result.finish();
}

export function validateFullAuditDimensions(width,height){
  if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||
    width>MAX_FULL_AUDIT_SIDE||height>MAX_FULL_AUDIT_SIDE||width*height>MAX_FULL_AUDIT_PIXELS)
    throw new RangeError('Full-resolution palette audit exceeds 20 MP or 32,767 px per side.');
  return {width,height};
}
const cancelled=signal=>{if(signal?.aborted)throw new DOMException('Palette audit cancelled.','AbortError');};

// This input is the full-resolution result from the existing export pipeline,
// never a stretched preview. Read bounded contiguous row stripes, discard each
// temporary ImageData, and yield so close / cancel can interrupt long scans.
export async function auditFullResolutionPalette(canvas,{signal,onProgress=()=>{},yieldControl=()=>new Promise(resolve=>setTimeout(resolve,0))}={}){
  cancelled(signal);
  const {width,height}=validateFullAuditDimensions(canvas?.width,canvas?.height);
  const context=canvas.getContext('2d');
  if(!context)throw new Error('Could not read full-resolution processed pixels.');
  const result=accumulator(width,height,'processed-full-resolution');
  const rows=Math.max(1,Math.floor(MAX_AUDIT_STRIPE_PIXELS/width));
  for(let y=0;y<height;y+=rows){
    cancelled(signal);
    const h=Math.min(rows,height-y);
    const stripe=context.getImageData(0,y,width,h);
    if(stripe.width!==width||stripe.height!==h||stripe.data?.length!==width*h*4)
      throw new RangeError('Invalid full-resolution RGBA audit stripe.');
    result.add(stripe.data);
    onProgress({completed:y+h,total:height});
    await yieldControl();
  }
  cancelled(signal);
  return result.finish();
}

// Audit decoded local PNG bytes directly (CLI). This is neither a browser
// display preview nor a transformed/dithered processed-output snapshot.
export function auditDecodedLocalPNG({width,height,data}={}){
  if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||
     width>8192||height>8192||width*height>4_000_000||
     !(data instanceof Uint8ClampedArray)||data.length!==width*height*4)
    throw new RangeError('Expected decoded local PNG RGBA within 4 MP and 8,192 px per side.');
  const result=accumulator(width,height,'decoded-local-png');
  result.add(data);return result.finish();
}
