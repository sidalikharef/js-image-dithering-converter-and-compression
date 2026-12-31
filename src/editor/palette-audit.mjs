// Analyze the rendered preview, not the source or full export. Keep at most
// 256 RGB buckets and 257 RGBA keys; all transparency counters remain exact.
export const MAX_AUDIT_COLORS=256;
const MAX_PREVIEW_PIXELS=1024*1024;

export function auditPreviewPalette({width,height,data}) {
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||
     width>1024||height>1024||width*height>MAX_PREVIEW_PIXELS||
     !(data instanceof Uint8ClampedArray)||data.length!==width*height*4)
    throw new RangeError('Expected a preview image no larger than 1024 × 1024 pixels.');
  const rgb=new Map(),rgba=new Set();
  let transparent=0,partial=0,opaque=0,rgbOverflow=false;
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
  const total=width*height;
  const colors=rgbOverflow?null:[...rgb].sort((a,b)=>b[1].count-a[1].count||a[0]-b[0]).map(([key,bucket])=>({
    hex:'#'+key.toString(16).padStart(6,'0').toUpperCase(),
    count:bucket.count,partial:bucket.partial,share:bucket.count/total
  }));
  return {schemaVersion:1,scope:'rendered-preview',width,height,total,transparent,partial,opaque,
    visibleColorCount:colors?.length??null,rgbaCount:rgba.size<=MAX_AUDIT_COLORS?rgba.size:null,
    colorCountLimit:MAX_AUDIT_COLORS,colors};
}
