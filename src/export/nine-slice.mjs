export const NINE_SLICE_MAX_SIDE=8192,NINE_SLICE_MAX_PIXELS=4_000_000;
const dimension=v=>Number.isSafeInteger(v)&&v>=1&&v<=NINE_SLICE_MAX_SIDE;
const margin=v=>Number.isSafeInteger(v)&&v>=0&&v<NINE_SLICE_MAX_SIDE;
const abort=signal=>{if(signal?.aborted)throw new DOMException('Nine-slice export cancelled.','AbortError');};
const yieldDefault=()=>new Promise(resolve=>setTimeout(resolve,0));

export function planNineSlice(width,height,{left=1,top=1,right=1,bottom=1,targetWidth=width,targetHeight=height}={}){
  if(!dimension(width)||!dimension(height)||width*height>NINE_SLICE_MAX_PIXELS)throw new RangeError('Full processed source must fit 8,192 px per side and 4 MP.');
  if(![left,top,right,bottom].every(margin)||left+right>=width||top+bottom>=height)
    throw new RangeError('Margins must be nonnegative whole pixels and leave at least one center pixel per axis.');
  if(!dimension(targetWidth)||!dimension(targetHeight)||targetWidth*targetHeight>NINE_SLICE_MAX_PIXELS)
    throw new RangeError('Target must fit 8,192 px per side and 4 MP.');
  if(left+right>=targetWidth||top+bottom>=targetHeight)
    throw new RangeError('Target must leave at least one center pixel per axis after fixed margins.');
  return {width,height,left,top,right,bottom,targetWidth,targetHeight,pixels:targetWidth*targetHeight};
}

// Select a source pixel by mapping destination pixel centers through the
// independently stretched center interval. Fixed margin pixels never scale.
function axisMap(source,target,leading,trailing){
  const result=new Uint16Array(target),sourceCenter=source-leading-trailing,targetCenter=target-leading-trailing;
  for(let d=0;d<target;d++){
    result[d]=d<leading?d:d>=target-trailing?source-target+d:
      leading+Math.floor((2*(d-leading)+1)*sourceCenter/(2*targetCenter));
  }
  return result;
}
export async function buildNineSlicePixels(image,options,{signal,onProgress=()=>{},yieldControl=yieldDefault}={}){
  abort(signal);const p=planNineSlice(image?.width,image?.height,options),data=image?.data;
  if(!(data instanceof Uint8Array||data instanceof Uint8ClampedArray)||data.length!==p.width*p.height*4)throw new RangeError('Expected exact decoded RGBA source pixels.');
  const xs=axisMap(p.width,p.targetWidth,p.left,p.right),ys=axisMap(p.height,p.targetHeight,p.top,p.bottom),result=new Uint8ClampedArray(p.pixels*4);
  for(let y=0;y<p.targetHeight;y++){
    abort(signal);const sy=ys[y]*p.width*4,dy=y*p.targetWidth*4;
    for(let x=0;x<p.targetWidth;x++){
      const sp=sy+xs[x]*4,dp=dy+x*4;
      result[dp]=data[sp];result[dp+1]=data[sp+1];result[dp+2]=data[sp+2];result[dp+3]=data[sp+3];
    }
    if((y+1)%64===0||y+1===p.targetHeight){onProgress({completed:y+1,total:p.targetHeight});await yieldControl();}
  }
  abort(signal);return {plan:p,image:{width:p.targetWidth,height:p.targetHeight,data:result}};
}
function rectangles(width,height,left,top,right,bottom){
  const xs=[0,left,width-right,width],ys=[0,top,height-bottom,height];
  const rows=['top','middle','bottom'],cols=['left','center','right'];
  return rows.flatMap((row,y)=>cols.map((col,x)=>({region:row+'-'+col,x:xs[x],y:ys[y],width:xs[x+1]-xs[x],height:ys[y+1]-ys[y]})));
}
export function nineSliceManifest(input){
  const p=planNineSlice(input?.width,input?.height,input);
  return {schemaVersion:1,scope:'nine-slice-processed-rgba',coordinateSystem:'zero-based integer pixel edges; top-left origin; right and bottom exclusive',mapping:'fixed margins unchanged; center axes nearest destination-pixel-center sampling',
    source:{width:p.width,height:p.height},target:{width:p.targetWidth,height:p.targetHeight},
    margins:{left:p.left,top:p.top,right:p.right,bottom:p.bottom},
    sourceRectangles:rectangles(p.width,p.height,p.left,p.top,p.right,p.bottom),
    targetRectangles:rectangles(p.targetWidth,p.targetHeight,p.left,p.top,p.right,p.bottom)};
}
