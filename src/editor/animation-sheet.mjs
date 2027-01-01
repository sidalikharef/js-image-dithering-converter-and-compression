import {encodeCanvas} from '../export/formats.mjs';
import {createStoredZip} from '../batch/zip-writer.mjs';

export const MAX_ANIMATION_INPUT_BYTES=16*1024*1024;
export const MAX_ANIMATION_FRAMES=128;
export const MAX_ANIMATION_FRAME_SIDE=1024;
export const MAX_ANIMATION_PIXELS=16_000_000;
export const MAX_ANIMATION_SHEET_SIDE=4096;
export const MAX_ANIMATION_OUTPUT_BYTES=64*1024*1024;
const PNG_SIGNATURE=[137,80,78,71,13,10,26,10];
const MAX_PNG_CHUNKS=8192,MAX_GIF_BLOCKS=131072;
const invalid=message=>new TypeError(message);

function cancelled(signal){if(signal?.aborted)throw new DOMException('Animation sheet operation cancelled.','AbortError');}
function validateFrameSize(width,height){
  if(![width,height].every(v=>Number.isSafeInteger(v)&&v>=1&&v<=MAX_ANIMATION_FRAME_SIDE))
    throw new RangeError('Animation frames must be at most 1,024 px per side.');
}
function validateCount(width,height,frameCount){
  validateFrameSize(width,height);
  if(!Number.isSafeInteger(frameCount)||frameCount<2||frameCount>MAX_ANIMATION_FRAMES)
    throw new RangeError('Choose an actual animation with 2–128 frames.');
  if(width*height*frameCount>MAX_ANIMATION_PIXELS)
    throw new RangeError('Animation exceeds 16 million decoded frame pixels.');
}

// Preflight only the bounded container structure. Browser ImageDecoder still
// validates and decodes actual PNG/GIF image data. W3C PNG 3rd edition and GIF89a:
// https://www.w3.org/TR/png-3/ and https://www.w3.org/Graphics/GIF/spec-gif89a.txt
function inspectAPNG(bytes,signal){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  let offset=8,chunks=0,width=0,height=0,frameCount=0,frameControls=0,sawIDAT=false,ended=false;
  while(offset<bytes.length){
    cancelled(signal);
    if(++chunks>MAX_PNG_CHUNKS||offset+12>bytes.length)throw invalid('Invalid or excessive PNG chunks.');
    const length=view.getUint32(offset),type=String.fromCharCode(...bytes.subarray(offset+4,offset+8)),data=offset+8;
    if(length>bytes.length-offset-12||!/^[A-Za-z]{4}$/.test(type))throw invalid('Truncated PNG chunk.');
    if(chunks===1&&type!=='IHDR')throw invalid('PNG is missing its image header.');
    if(type==='IHDR'){
      if(chunks!==1||length!==13)throw invalid('Invalid PNG image header.');
      width=view.getUint32(data);height=view.getUint32(data+4);validateFrameSize(width,height);
    }else if(type==='acTL'){
      if(frameCount||sawIDAT||length!==8)throw invalid('Invalid APNG animation header.');
      frameCount=view.getUint32(data);validateCount(width,height,frameCount);
    }else if(type==='fcTL'){
      if(!frameCount||length!==26)throw invalid('Invalid APNG frame control.');
      if(++frameControls>frameCount)throw invalid('APNG contains more frames than declared.');
      const w=view.getUint32(data+4),h=view.getUint32(data+8),x=view.getUint32(data+12),y=view.getUint32(data+16);
      if(w<1||h<1||x+w>width||y+h>height||bytes[data+24]>2||bytes[data+25]>1)
        throw invalid('APNG frame exceeds its declared canvas or has invalid controls.');
    }else if(type==='fdAT'){
      if(!frameCount||!frameControls||length<5)throw invalid('Invalid APNG frame data.');
    }else if(type==='IDAT')sawIDAT=true;
    offset+=12+length;
    if(type==='IEND'){
      if(length!==0||!sawIDAT||offset!==bytes.length)throw invalid('Invalid PNG end or trailing bytes.');
      ended=true;break;
    }
  }
  if(!ended)throw invalid('PNG is incomplete.');
  if(!frameCount)throw invalid('This is a static PNG, not an animated PNG.');
  if(frameControls!==frameCount)throw invalid('APNG frame count differs from its declaration.');
  return {format:'APNG',type:'image/png',width,height,frameCount};
}

function inspectGIF(bytes,signal){
  if(bytes.length<13)throw invalid('Incomplete GIF logical screen.');
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const width=view.getUint16(6,true),height=view.getUint16(8,true);validateFrameSize(width,height);
  let offset=13,blocks=0,frameCount=0,ended=false;
  const countBlock=()=>{cancelled(signal);if(++blocks>MAX_GIF_BLOCKS)throw invalid('GIF contains too many data blocks.');};
  const skip=n=>{if(n<0||offset+n>bytes.length)throw invalid('Truncated GIF block.');offset+=n;};
  function skipColorTable(packed){if(packed&0x80)skip(3*(2**((packed&7)+1)));}
  function skipSubBlocks(required=false){
    let found=false;
    for(;;){
      countBlock();if(offset>=bytes.length)throw invalid('GIF sub-block terminator is missing.');
      const length=bytes[offset++];if(length===0)break;
      found=true;skip(length);
    }
    if(required&&!found)throw invalid('GIF image data is missing.');
  }
  skipColorTable(bytes[10]);
  while(offset<bytes.length){
    countBlock();
    const marker=bytes[offset++];
    if(marker===0x3B){if(offset!==bytes.length)throw invalid('GIF contains trailing bytes.');ended=true;break;}
    if(marker===0x21){
      if(offset>=bytes.length)throw invalid('GIF extension is incomplete.');
      const label=bytes[offset++];
      // Text graphics have ambiguous frame semantics for a sprite extractor.
      if(label===0x01)throw invalid('GIF plain-text rendering extensions are not supported.');
      skipSubBlocks();continue;
    }
    if(marker!==0x2C||offset+9>bytes.length)throw invalid('Invalid GIF image descriptor.');
    const x=view.getUint16(offset,true),y=view.getUint16(offset+2,true),w=view.getUint16(offset+4,true),h=view.getUint16(offset+6,true),packed=bytes[offset+8];
    if(w<1||h<1||x+w>width||y+h>height)throw invalid('GIF frame exceeds its logical screen.');
    offset+=9;skipColorTable(packed);
    if(offset>=bytes.length||bytes[offset]<2||bytes[offset]>8)throw invalid('Invalid GIF minimum LZW code size.');
    offset++;skipSubBlocks(true);
    frameCount++;
    if(frameCount>MAX_ANIMATION_FRAMES||width*height*frameCount>MAX_ANIMATION_PIXELS)
      throw new RangeError('GIF exceeds 128 frames or 16 million decoded frame pixels.');
  }
  if(!ended)throw invalid('GIF trailer is missing.');
  if(frameCount<2)throw invalid('This is a static GIF, not an animation.');
  validateCount(width,height,frameCount);
  return {format:'GIF',type:'image/gif',width,height,frameCount};
}
export function inspectAnimationBytes(bytes,{signal}={}){
  cancelled(signal);
  if(!(bytes instanceof Uint8Array)||bytes.length<13||bytes.length>MAX_ANIMATION_INPUT_BYTES)
    throw new RangeError('Choose a local APNG or GIF no larger than 16 MiB.');
  if(PNG_SIGNATURE.every((v,i)=>bytes[i]===v))return inspectAPNG(bytes,signal);
  const signature=String.fromCharCode(...bytes.subarray(0,6));
  if(signature==='GIF87a'||signature==='GIF89a')return inspectGIF(bytes,signal);
  throw invalid('Only actual animated PNG and GIF files are supported.');
}
export async function animationSheetCapabilities(Decoder=globalThis.ImageDecoder){
  if(typeof Decoder!=='function'||typeof Decoder.isTypeSupported!=='function')return {apng:false,gif:false};
  async function supports(type){try{return !!await Decoder.isTypeSupported(type);}catch{return false;}}
  const [apng,gif]=await Promise.all([supports('image/png'),supports('image/gif')]);
  return {apng,gif};
}
function sourceName(name,format){
  return String(name||('animation.'+(format==='GIF'?'gif':'png'))).split(/[\\/]/).pop()
    .replace(/[\u0000-\u001f\u007f]/g,'').slice(0,160)||'animation';
}
function loopInfo(track){
  const repeats=track.repetitionCount;
  if(repeats===Infinity)return {loopKnown:true,infinite:true,repetitionCount:null,plays:null};
  if(Number.isSafeInteger(repeats)&&repeats>=0&&repeats<Number.MAX_SAFE_INTEGER)
    return {loopKnown:true,infinite:false,repetitionCount:repeats,plays:repeats+1};
  return {loopKnown:false,infinite:false,repetitionCount:null,plays:null};
}
function microseconds(value,{nonnegative=false}={}){
  return Number.isSafeInteger(value)&&(!nonnegative||value>=0)?value:null;
}
async function openAnimationDecoder(bytes,meta,signal,Decoder){
  cancelled(signal);
  const supported=await animationSheetCapabilities(Decoder);
  cancelled(signal);
  if(!(meta.format==='APNG'?supported.apng:supported.gif))
    throw new Error(`This browser cannot decode ${meta.format} animations with ImageDecoder.`);
  const decoder=new Decoder({data:bytes,type:meta.type,preferAnimation:true});
  let closed=false;
  const dispose=()=>{
    signal?.removeEventListener('abort',dispose);
    if(!closed){closed=true;try{decoder.close();}catch{/* already closed */}}
  };
  signal?.addEventListener('abort',dispose,{once:true});
  try{
    cancelled(signal);
    await Promise.all([decoder.tracks.ready,decoder.completed]);
    cancelled(signal);
    const track=decoder.tracks.selectedTrack;
    if(!track?.animated||track.frameCount!==meta.frameCount)
      throw new Error('Browser did not confirm the same animated frame count as the checked file.');
    return {decoder,track,dispose};
  }catch(error){dispose();cancelled(signal);throw error;}
}
async function decodeFullFrame(decoder,index,meta,signal){
  cancelled(signal);
  const {image,complete}=await decoder.decode({frameIndex:index,completeFramesOnly:true});
  try{
    cancelled(signal);
    if(!complete||image.displayWidth!==meta.width||image.displayHeight!==meta.height)
      throw new Error('Decoded frame geometry or completeness differs from the checked animation.');
    return image;
  }catch(error){image?.close?.();throw error;}
}
export async function inspectAnimationFile(file,{signal,Decoder=globalThis.ImageDecoder}={}){
  cancelled(signal);
  if(!(file instanceof Blob)||file.size<13||file.size>MAX_ANIMATION_INPUT_BYTES)
    throw new RangeError('Choose a local APNG or GIF no larger than 16 MiB.');
  const bytes=new Uint8Array(await file.arrayBuffer());
  const meta=inspectAnimationBytes(bytes,{signal});
  const handle=await openAnimationDecoder(bytes,meta,signal,Decoder);
  try{
    const frame=await decodeFullFrame(handle.decoder,0,meta,signal);frame.close();
    return {...meta,filename:sourceName(file.name,meta.format),size:file.size,bytes,loop:loopInfo(handle.track)};
  }finally{handle.dispose();}
}
export function planAnimationSheet(meta,columns){
  validateCount(meta?.width,meta?.height,meta?.frameCount);
  if(!Number.isSafeInteger(columns)||columns<1||columns>meta.frameCount)throw new RangeError(`Columns must be a whole number from 1 to ${meta.frameCount}.`);
  const rows=Math.ceil(meta.frameCount/columns),width=meta.width*columns,height=meta.height*rows;
  if(width>MAX_ANIMATION_SHEET_SIDE||height>MAX_ANIMATION_SHEET_SIDE||width*height>MAX_ANIMATION_PIXELS)
    throw new RangeError('Sheet exceeds 4,096 px per side or 16 million output pixels. Choose a different column count.');
  const frames=Array.from({length:meta.frameCount},(_,i)=>{
    const column=i%columns,row=Math.floor(i/columns);
    return {index:i+1,row,column,x:column*meta.width,y:row*meta.height,width:meta.width,height:meta.height};
  });
  return {sheet:{filename:'animation-sheet.png',width,height},
    grid:{columns,rows,frameWidth:meta.width,frameHeight:meta.height,unusedCells:columns*rows-meta.frameCount},frames};
}
export function chooseAnimationColumns(meta){
  validateCount(meta?.width,meta?.height,meta?.frameCount);
  let choice=null,best=Infinity;
  for(let columns=1;columns<=meta.frameCount;columns++){
    try{
      const {sheet,grid}=planAnimationSheet(meta,columns);
      const score=Math.abs(Math.log(sheet.width/sheet.height))+grid.unusedCells/meta.frameCount*.25;
      if(score<best){best=score;choice=columns;}
    }catch{/* try other exact layouts */}
  }
  if(choice===null)throw new RangeError('No exact sheet layout fits the output limits.');
  return choice;
}

export async function buildAnimationSheet(input,columns,{signal,Decoder=globalThis.ImageDecoder,
  createCanvas=()=>document.createElement('canvas'),encodePng=canvas=>encodeCanvas(canvas,'png'),onProgress=()=>{}}={}){
  cancelled(signal);
  const meta=inspectAnimationBytes(input?.bytes,{signal});
  if(meta.type!==input.type||meta.width!==input.width||meta.height!==input.height||meta.frameCount!==input.frameCount)
    throw new Error('Animation input changed. Choose the file again.');
  const plan=planAnimationSheet(meta,columns),handle=await openAnimationDecoder(input.bytes,meta,signal,Decoder);
  let canvas,success=false;
  try{
    canvas=createCanvas();canvas.width=plan.sheet.width;canvas.height=plan.sheet.height;
    const context=canvas.getContext('2d');
    if(!context)throw new Error('Could not allocate the animation sheet.');
    context.imageSmoothingEnabled=false;context.clearRect(0,0,canvas.width,canvas.height);
    const frames=[];
    for(const frame of plan.frames){
      cancelled(signal);
      const image=await decodeFullFrame(handle.decoder,frame.index-1,meta,signal);
      try{
        context.drawImage(image,frame.x,frame.y);
        frames.push({...frame,durationMicroseconds:microseconds(image.duration,{nonnegative:true}),timestampMicroseconds:microseconds(image.timestamp)});
      }finally{image.close();}
      onProgress({stage:'drawing',completed:frame.index,total:plan.frames.length});
    }
    cancelled(signal);
    const timing={source:'browser ImageDecoder',unit:'microseconds',...loopInfo(handle.track)};
    // Close decoder before output encoding to release its internal frame state.
    handle.dispose();
    const manifest={schemaVersion:1,type:'ditherrune-animation-sheet',coordinateSystem:'top-left; zero-based pixels; row-major order',
      source:{filename:input.filename,format:meta.format,type:meta.type,width:meta.width,height:meta.height,frameCount:meta.frameCount},
      timing,sheet:plan.sheet,grid:plan.grid,frames};
    onProgress({stage:'encoding',completed:frames.length,total:frames.length});
    const blob=await encodePng(canvas);cancelled(signal);
    if(!(blob instanceof Blob)||blob.type!=='image/png'||!blob.size)throw new Error('Animation sheet PNG encoding failed.');
    if(blob.size>MAX_ANIMATION_OUTPUT_BYTES)throw new RangeError('Animation sheet PNG exceeds 64 MiB.');
    success=true;return {canvas,blob,manifest};
  }catch(error){cancelled(signal);throw error;}
  finally{handle.dispose();if(canvas&&!success)canvas.width=canvas.height=1;}
}
export async function createAnimationSheetZip(blob,manifest,{signal,onProgress}={}){
  cancelled(signal);
  if(!(blob instanceof Blob)||blob.type!=='image/png'||!blob.size)throw new TypeError('Build the animation sheet before exporting.');
  if(manifest?.type!=='ditherrune-animation-sheet'||manifest.schemaVersion!==1||!Array.isArray(manifest.frames)||manifest.frames.length<2||manifest.frames.length>MAX_ANIMATION_FRAMES)
    throw new TypeError('Invalid animation sheet manifest.');
  const metadata=new Blob([JSON.stringify(manifest,null,2)+'\n'],{type:'application/json'});
  if(metadata.size>128*1024||blob.size+metadata.size>MAX_ANIMATION_OUTPUT_BYTES)
    throw new RangeError('Animation sheet archive exceeds its size limit.');
  return createStoredZip([{name:'animation-sheet.png',data:blob},{name:'animation.json',data:metadata}],{signal,maxBytes:MAX_ANIMATION_OUTPUT_BYTES,onProgress});
}
