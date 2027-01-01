import {createStoredZip} from '../batch/zip-writer.mjs';
import {encodeCanvas} from '../export/formats.mjs';

export const MAX_SPRITE_FRAMES=512;
export const MAX_SPRITE_PIXELS=20_000_000;
export const MAX_SPRITE_ARCHIVE_BYTES=128*1024*1024;

function integer(value,name,min,max=32767) {
  if(!Number.isSafeInteger(value)||value<min||value>max)throw new RangeError(`${name} must be a whole number from ${min} to ${max}.`);
  return value;
}

/** Slice complete, non-overlapping tiles, in row-major order. Coordinates are
 * pixel positions in the full processed output, never in the scaled preview. */
export function planSpriteSheet(width,height,{frameWidth,frameHeight,offsetX=0,offsetY=0,spacingX=0,spacingY=0}={}) {
  integer(width,'Sheet width',1);integer(height,'Sheet height',1);
  if(width*height>MAX_SPRITE_PIXELS)throw new RangeError('Sprite sheet exceeds the 20-megapixel output limit.');
  integer(frameWidth,'Frame width',1,width);integer(frameHeight,'Frame height',1,height);
  integer(offsetX,'Left offset',0,width-1);integer(offsetY,'Top offset',0,height-1);
  integer(spacingX,'Horizontal gap',0,width);integer(spacingY,'Vertical gap',0,height);
  if(frameWidth>width-offsetX||frameHeight>height-offsetY)throw new RangeError('No complete frames fit within this sheet.');
  const columns=1+Math.floor((width-offsetX-frameWidth)/(frameWidth+spacingX));
  const rows=1+Math.floor((height-offsetY-frameHeight)/(frameHeight+spacingY));
  const count=columns*rows;
  if(count>MAX_SPRITE_FRAMES)throw new RangeError(`Grid contains ${count} frames; maximum is ${MAX_SPRITE_FRAMES}. Increase the frame size.`);
  const frames=Array.from({length:count},(_,index)=>{
    const column=index%columns,row=Math.floor(index/columns);
    return {filename:`frame-${String(index+1).padStart(4,'0')}.png`,index:index+1,row,column,
      x:offsetX+column*(frameWidth+spacingX),y:offsetY+row*(frameHeight+spacingY),width:frameWidth,height:frameHeight};
  });
  const remainderRight=width-(offsetX+(columns-1)*(frameWidth+spacingX)+frameWidth);
  const remainderBottom=height-(offsetY+(rows-1)*(frameHeight+spacingY)+frameHeight);
  return {width,height,frameWidth,frameHeight,offsetX,offsetY,spacingX,spacingY,columns,rows,count,remainderRight,remainderBottom,frames};
}

export function spriteManifest(plan) {
  const valid=planSpriteSheet(plan.width,plan.height,plan);
  return {schemaVersion:1,coordinateSystem:'top-left; pixels; zero-based row and column',order:'row-major; frame index starts at one',
    sheet:{width:valid.width,height:valid.height},grid:{frameWidth:valid.frameWidth,frameHeight:valid.frameHeight,offsetX:valid.offsetX,offsetY:valid.offsetY,
    spacingX:valid.spacingX,spacingY:valid.spacingY,columns:valid.columns,rows:valid.rows,remainderRight:valid.remainderRight,remainderBottom:valid.remainderBottom},
    frames:valid.frames};
}

function checkCancelled(signal) {
  if(signal?.aborted)throw new DOMException('Sprite export cancelled.','AbortError');
}

// Read alpha in bounded stripes instead of materializing another complete
// full-resolution frame. Every nonzero alpha pixel is retained exactly.
export const MAX_TRIM_STRIPE_PIXELS=262_144;
export function spriteContentBounds(context,frame,{signal}={}) {
  const {x,y,width,height}=frame;
  if(![x,y,width,height].every(Number.isSafeInteger)||x<0||y<0||width<1||height<1||
     width>32767||height>32767||width*height>MAX_SPRITE_PIXELS)
    throw new RangeError('Invalid sprite frame bounds.');
  if(typeof context?.getImageData!=='function')throw new TypeError('Sprite source pixels are unavailable.');
  let left=width,top=height,right=-1,bottom=-1;
  const rowsPerStripe=Math.max(1,Math.floor(MAX_TRIM_STRIPE_PIXELS/width));
  for(let row=0;row<height;row+=rowsPerStripe){
    checkCancelled(signal);
    const rows=Math.min(rowsPerStripe,height-row);
    const pixels=context.getImageData(x,y+row,width,rows).data;
    if(!(pixels instanceof Uint8ClampedArray)||pixels.length!==width*rows*4)throw new Error('Invalid sprite alpha buffer.');
    for(let localY=0;localY<rows;localY++)for(let localX=0;localX<width;localX++){
      if(pixels[(localY*width+localX)*4+3]===0)continue;
      left=Math.min(left,localX);right=Math.max(right,localX);
      top=Math.min(top,row+localY);bottom=Math.max(bottom,row+localY);
    }
  }
  return right<0?null:{x:left,y:top,width:right-left+1,height:bottom-top+1};
}

/** Encode each frame independently without modifying the processed sheet.
 * Default v1 archives retain complete frames; opt-in v2 records exact trim
 * offsets and preserves empty cells with a 1×1 transparent PNG. */
export async function createSpriteArchive(sheet,plan,{signal,trimTransparent=false,createCanvas=()=>document.createElement('canvas'),encodePng=canvas=>encodeCanvas(canvas,'png'),onProgress=()=>{}}={}) {
  checkCancelled(signal);
  if(typeof trimTransparent!=='boolean')throw new TypeError('Transparent trimming must be enabled or disabled.');
  const valid=planSpriteSheet(plan.width,plan.height,plan);
  if(sheet?.width!==valid.width||sheet?.height!==valid.height)throw new RangeError('Sprite sheet dimensions changed. Open the tool again.');
  const sheetContext=trimTransparent?sheet.getContext?.('2d'):null;
  if(trimTransparent&&!sheetContext)throw new Error('Sprite source pixels are unavailable.');
  const canvas=createCanvas();canvas.width=trimTransparent?1:valid.frameWidth;canvas.height=trimTransparent?1:valid.frameHeight;
  const context=canvas.getContext('2d');
  if(!context)throw new Error('Could not allocate the sprite frame canvas.');
  const manifestValue=spriteManifest(valid);
  let manifest=trimTransparent?null:new Blob([JSON.stringify(manifestValue,null,2)+'\n'],{type:'application/json'});
  let bytes=manifest?.size??0;
  const entries=[],trimmedFrames=[];
  try{
    context.imageSmoothingEnabled=false;
    for(const frame of valid.frames){
      checkCancelled(signal);
      if(trimTransparent){
        const contentRect=spriteContentBounds(sheetContext,frame,{signal});
        const pngWidth=contentRect?.width??1,pngHeight=contentRect?.height??1;
        canvas.width=pngWidth;canvas.height=pngHeight;context.imageSmoothingEnabled=false;
        context.clearRect(0,0,pngWidth,pngHeight);
        if(contentRect)context.drawImage(sheet,frame.x+contentRect.x,frame.y+contentRect.y,pngWidth,pngHeight,0,0,pngWidth,pngHeight);
        trimmedFrames.push({...frame,contentRect,pngWidth,pngHeight,empty:contentRect===null});
      }else{
        context.clearRect(0,0,frame.width,frame.height);
        context.drawImage(sheet,frame.x,frame.y,frame.width,frame.height,0,0,frame.width,frame.height);
      }
      const blob=await encodePng(canvas);
      checkCancelled(signal);
      if(!(blob instanceof Blob)||blob.type!=='image/png'||blob.size===0)throw new Error('Sprite frame PNG encoding failed.');
      bytes+=blob.size;
      if(bytes>MAX_SPRITE_ARCHIVE_BYTES)throw new RangeError('Sprite archive exceeds the 128 MiB limit. Use fewer or smaller frames.');
      entries.push({name:frame.filename,data:blob});
      onProgress({stage:'encoding',completed:frame.index,total:valid.count});
    }
    if(trimTransparent){
      // Existing x/y/width/height continue to describe the original complete
      // sheet cell. contentRect is local to that cell, not the full sheet.
      manifest=new Blob([JSON.stringify({...manifestValue,schemaVersion:2,
        trim:{mode:'alpha-zero-only',coordinateSystem:'contentRect is relative to the original frame; top-left; zero-based pixels',
        emptyFrame:'contentRect null, empty true, transparent 1x1 PNG'},
        frames:trimmedFrames},null,2)+'\n'],{type:'application/json'});
      bytes+=manifest.size;
      if(bytes>MAX_SPRITE_ARCHIVE_BYTES)throw new RangeError('Sprite archive exceeds the 128 MiB limit. Use fewer or smaller frames.');
    }
    entries.push({name:'frames.json',data:manifest});
    const zip=await createStoredZip(entries,{signal,maxBytes:MAX_SPRITE_ARCHIVE_BYTES,
      onProgress:progress=>onProgress({stage:'archiving',...progress})});
    checkCancelled(signal);
    return zip;
  } finally {
    canvas.width=canvas.height=1;
  }
}

// Raw decoded RGBA sprite extraction for non-browser workflows. Coordinates
// come from the same v1 grid planner; straight RGBA (including RGB at alpha
// zero) is copied byte-for-byte, with no canvas, resampling or implicit trim.
export function rawSpriteFrame(image,frame){
  const {width,height,data}=image??{};
  integer(width,'Sheet width',1);integer(height,'Sheet height',1);
  if(width*height>MAX_SPRITE_PIXELS||!(data instanceof Uint8Array||data instanceof Uint8ClampedArray)||data.length!==width*height*4)
    throw new RangeError('Invalid raw RGBA sprite sheet.');
  const x=integer(frame?.x,'Frame left',0,width-1),y=integer(frame?.y,'Frame top',0,height-1);
  const w=integer(frame?.width,'Frame width',1,width-x),h=integer(frame?.height,'Frame height',1,height-y);
  const output=new Uint8ClampedArray(w*h*4),stride=w*4;
  for(let row=0;row<h;row++){
    const start=((y+row)*width+x)*4;
    output.set(data.subarray(start,start+stride),row*stride);
  }
  return {width:w,height:h,data:output};
}
export async function createRawSpriteArchive(image,plan,{encodePng,signal,onProgress=()=>{},maxBytes=MAX_SPRITE_ARCHIVE_BYTES}={}){
  checkCancelled(signal);
  const valid=planSpriteSheet(plan.width,plan.height,plan);
  if(image?.width!==valid.width||image?.height!==valid.height)
    throw new RangeError('Raw sprite sheet dimensions do not match the plan.');
  if(typeof encodePng!=='function')throw new TypeError('A raw PNG encoder is required.');
  if(!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>MAX_SPRITE_ARCHIVE_BYTES)
    throw new RangeError('Invalid sprite archive byte limit.');
  const manifest=new TextEncoder().encode(JSON.stringify(spriteManifest(valid),null,2)+'\n');
  let bytes=manifest.byteLength;
  if(bytes>maxBytes)throw new RangeError('Sprite archive exceeds the safe size limit.');
  const entries=[];
  for(const frame of valid.frames){
    checkCancelled(signal);
    const png=await encodePng(rawSpriteFrame(image,frame));
    checkCancelled(signal);
    if(!(png instanceof Uint8Array)||png.byteLength<8||![137,80,78,71,13,10,26,10].every((value,index)=>png[index]===value))
      throw new Error('Raw sprite frame PNG encoding failed.');
    bytes+=png.byteLength;
    if(bytes>maxBytes)throw new RangeError('Sprite archive exceeds the safe size limit.');
    entries.push({name:frame.filename,data:png});
    onProgress({stage:'encoding',completed:frame.index,total:valid.count});
  }
  entries.push({name:'frames.json',data:manifest});
  checkCancelled(signal);
  return createStoredZip(entries,{signal,maxBytes,onProgress:progress=>onProgress({stage:'archiving',...progress})});
}
