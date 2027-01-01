export const ALPHA_TRIM_MAX_SIDE=8192,ALPHA_TRIM_MAX_PIXELS=4_000_000;
const validDimension=v=>Number.isSafeInteger(v)&&v>=1&&v<=ALPHA_TRIM_MAX_SIDE;
const abort=signal=>{if(signal?.aborted)throw new DOMException('Alpha trim cancelled.','AbortError');};
const yieldDefault=()=>new Promise(resolve=>setTimeout(resolve,0));
export function validateAlphaTrimDimensions(width,height){
  if(!validDimension(width)||!validDimension(height)||width*height>ALPHA_TRIM_MAX_PIXELS)
    throw new RangeError('Full processed image must fit 8,192 px per side and 4 MP.');
  return {width,height,pixels:width*height};
}
export async function trimAlphaBounds(image,{signal,onProgress=()=>{},yieldControl=yieldDefault}={}){
  abort(signal);const p=validateAlphaTrimDimensions(image?.width,image?.height),data=image?.data;
  if(!(data instanceof Uint8Array||data instanceof Uint8ClampedArray)||data.length!==p.pixels*4)
    throw new RangeError('Expected exact decoded RGBA pixels.');
  let left=p.width,top=p.height,right=-1,bottom=-1;
  for(let y=0;y<p.height;y++){
    abort(signal);
    for(let x=0;x<p.width;x++)if(data[(y*p.width+x)*4+3]>0){left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=Math.max(bottom,y);}
    if((y+1)%64===0||y+1===p.height){onProgress({stage:'scan',completed:y+1,total:p.height});await yieldControl();}
  }
  abort(signal);
  const empty=right<0;
  if(empty)return {source:{width:p.width,height:p.height},empty:true,contentRect:null,image:{width:1,height:1,data:new Uint8ClampedArray(4)}};
  const width=right-left+1,height=bottom-top+1,contentRect={x:left,y:top,width,height},out=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++){
    abort(signal);const begin=((top+y)*p.width+left)*4;out.set(data.subarray(begin,begin+width*4),y*width*4);
    if((y+1)%64===0||y+1===height){onProgress({stage:'copy',completed:y+1,total:height});await yieldControl();}
  }
  abort(signal);return {source:{width:p.width,height:p.height},empty:false,contentRect,image:{width,height,data:out}};
}
export function alphaTrimManifest(result){
  const p=validateAlphaTrimDimensions(result?.source?.width,result?.source?.height),r=result?.contentRect,image=result?.image;
  if(typeof result.empty!=='boolean'||!image||!validDimension(image.width)||!validDimension(image.height))throw new RangeError('Invalid alpha trim result.');
  if(result.empty){
    if(r!==null||image.width!==1||image.height!==1)throw new RangeError('Empty alpha trim requires the canonical transparent 1×1 result.');
  }else if(!r||![r.x,r.y,r.width,r.height].every(Number.isSafeInteger)||r.x<0||r.y<0||r.width<1||r.height<1||
    r.x+r.width>p.width||r.y+r.height>p.height||image.width!==r.width||image.height!==r.height)
    throw new RangeError('Invalid alpha trim bounds.');
  return {schemaVersion:1,scope:'alpha-bounds-processed-rgba',coordinateSystem:'zero-based integer pixel edges; top-left origin; right and bottom exclusive',
    alphaRule:'retain every pixel in the minimum rectangle containing alpha > 0; outside omitted area reconstructs as transparent',
    source:{width:p.width,height:p.height},empty:result.empty,contentRect:r?{...r}:null,
    stored:{width:image.width,height:image.height},offset:r?{x:r.x,y:r.y}:null};
}
