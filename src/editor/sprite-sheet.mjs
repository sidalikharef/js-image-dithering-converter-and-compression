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

/** Encode each frame independently without modifying the processed sheet. */
export async function createSpriteArchive(sheet,plan,{signal,createCanvas=()=>document.createElement('canvas'),encodePng=canvas=>encodeCanvas(canvas,'png'),onProgress=()=>{}}={}) {
  checkCancelled(signal);
  const valid=planSpriteSheet(plan.width,plan.height,plan);
  if(sheet?.width!==valid.width||sheet?.height!==valid.height)throw new RangeError('Sprite sheet dimensions changed. Open the tool again.');
  const canvas=createCanvas();canvas.width=valid.frameWidth;canvas.height=valid.frameHeight;
  const context=canvas.getContext('2d');
  if(!context)throw new Error('Could not allocate the sprite frame canvas.');
  const manifest=new Blob([JSON.stringify(spriteManifest(valid),null,2)+'\n'],{type:'application/json'});
  let bytes=manifest.size;
  const entries=[];
  try{
    context.imageSmoothingEnabled=false;
    for(const frame of valid.frames){
      checkCancelled(signal);
      context.clearRect(0,0,frame.width,frame.height);
      context.drawImage(sheet,frame.x,frame.y,frame.width,frame.height,0,0,frame.width,frame.height);
      const blob=await encodePng(canvas);
      checkCancelled(signal);
      if(!(blob instanceof Blob)||blob.type!=='image/png'||blob.size===0)throw new Error('Sprite frame PNG encoding failed.');
      bytes+=blob.size;
      if(bytes>MAX_SPRITE_ARCHIVE_BYTES)throw new RangeError('Sprite archive exceeds the 128 MiB limit. Use fewer or smaller frames.');
      entries.push({name:frame.filename,data:blob});
      onProgress({stage:'encoding',completed:frame.index,total:valid.count});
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
