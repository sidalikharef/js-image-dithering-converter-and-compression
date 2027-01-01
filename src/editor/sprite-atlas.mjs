import {safeOutputFilename} from '../export/filename.mjs';
import {encodeCanvas} from '../export/formats.mjs';
import {createStoredZip} from '../batch/zip-writer.mjs';

export const MAX_ATLAS_FILES=64;
export const MAX_ATLAS_FILE_BYTES=8*1024*1024;
export const MAX_ATLAS_INPUT_BYTES=32*1024*1024;
export const MAX_ATLAS_INPUT_PIXELS=16_000_000;
export const MAX_ATLAS_CELL_DIMENSION=2048;
export const MAX_ATLAS_DIMENSION=4096;
export const MAX_ATLAS_PIXELS=16_000_000;
export const MAX_ATLAS_OUTPUT_BYTES=64*1024*1024;
const MAX_PNG_CHUNKS=4096;
const PNG_SIGNATURE=[137,80,78,71,13,10,26,10];

function checkCancelled(signal){if(signal?.aborted)throw new DOMException('Atlas operation cancelled.','AbortError');}
function integer(value,name,min,max){
  if(!Number.isSafeInteger(value)||value<min||value>max)throw new RangeError(`${name} must be a whole number from ${min} to ${max}.`);
  return value;
}
/** Validate the actual static PNG container before any bitmap allocation. We
 * intentionally reject animated PNG; this tool assembles static sprite files. */
export async function inspectAtlasPng(file,{signal}={}){
  checkCancelled(signal);
  if(!(file instanceof Blob)||file.size<33||file.size>MAX_ATLAS_FILE_BYTES)
    throw new RangeError('Each PNG must be a nonempty file no larger than 8 MiB.');
  const bytes=new Uint8Array(await file.arrayBuffer());
  checkCancelled(signal);
  if(!PNG_SIGNATURE.every((v,i)=>bytes[i]===v))throw new TypeError('Expected a static PNG image.');
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  let offset=8,chunks=0,width=0,height=0,sawIDAT=false,ended=false;
  while(offset<bytes.length){
    checkCancelled(signal);
    if(++chunks>MAX_PNG_CHUNKS||offset+12>bytes.length)throw new TypeError('Invalid PNG chunk structure.');
    const length=view.getUint32(offset),type=String.fromCharCode(...bytes.subarray(offset+4,offset+8)),start=offset+8;
    if(length>bytes.length-offset-12||!/^[A-Za-z]{4}$/.test(type))throw new TypeError('Invalid PNG chunk structure.');
    if(['acTL','fcTL','fdAT'].includes(type))throw new TypeError('Animated PNG is not a static sprite. Choose individual PNG frames.');
    if(type==='IHDR'){
      if(chunks!==1||length!==13)throw new TypeError('Invalid PNG image header.');
      width=view.getUint32(start);height=view.getUint32(start+4);
      integer(width,'PNG width',1,MAX_ATLAS_CELL_DIMENSION);integer(height,'PNG height',1,MAX_ATLAS_CELL_DIMENSION);
    }else if(chunks===1)throw new TypeError('PNG image header is missing.');
    else if(type==='IDAT')sawIDAT=true;
    offset+=length+12;
    if(type==='IEND'){
      if(length!==0||!sawIDAT||offset!==bytes.length)throw new TypeError('Invalid PNG image end or trailing data.');
      ended=true;break;
    }
  }
  if(!ended)throw new TypeError('PNG file is incomplete.');
  return {file,name:safeOutputFilename(file.name||'sprite.png','png'),width,height,size:file.size};
}

/** Atomic bounded add. PNG metadata is inspected sequentially; no image is
 * decoded until the user explicitly builds the atlas. */
export async function inspectAtlasFiles(files,{existing=[],signal}={}){
  if(!Array.isArray(files)||!Array.isArray(existing)||!files.length)
    throw new TypeError('Choose at least one static PNG.');
  if(files.length+existing.length>MAX_ATLAS_FILES)throw new RangeError('Atlas accepts up to 64 PNG files.');
  let bytes=0,pixels=0;
  for(const entry of existing){bytes+=entry.size;pixels+=entry.width*entry.height;}
  for(const file of files){
    if(!(file instanceof Blob)||file.size<33||file.size>MAX_ATLAS_FILE_BYTES)
      throw new RangeError('Each PNG must be a nonempty file no larger than 8 MiB.');
    bytes+=file.size;
  }
  if(bytes>MAX_ATLAS_INPUT_BYTES)throw new RangeError('Atlas input files exceed 32 MiB total.');
  const added=[];
  for(const file of files){
    checkCancelled(signal);
    let entry;
    try{entry=await inspectAtlasPng(file,{signal});}
    catch(error){if(signal?.aborted)throw error;throw new Error(`${safeOutputFilename(file.name||'sprite.png','png')}: ${error.message}`);}
    pixels+=entry.width*entry.height;
    if(pixels>MAX_ATLAS_INPUT_PIXELS)throw new RangeError('Atlas input images exceed 16 million total pixels.');
    added.push(entry);
  }
  checkCancelled(signal);return added;
}
export function atlasFitSettings(entries){
  if(!Array.isArray(entries)||!entries.length)return {cellWidth:64,cellHeight:64,columns:1};
  const cellWidth=Math.max(...entries.map(entry=>entry.width)),cellHeight=Math.max(...entries.map(entry=>entry.height));
  // Aim for a roughly square occupied grid without silently scaling sprites.
  const ideal=Math.ceil(Math.sqrt(entries.length*cellHeight/cellWidth));
  return {cellWidth,cellHeight,columns:Math.max(1,Math.min(entries.length,Math.floor(MAX_ATLAS_DIMENSION/cellWidth),ideal))};
}
/** Exact fixed cells, row-major, no scaling or cropping. Coordinates are
 * zero-based top-left pixels in the resulting transparent PNG. */
export function planSpriteAtlas(entries,{columns,cellWidth,cellHeight,gap=0,padding=0,alignment='center'}={}){
  if(!Array.isArray(entries)||entries.length<1||entries.length>MAX_ATLAS_FILES)throw new RangeError('Choose 1–64 sprites.');
  integer(columns,'Columns',1,entries.length);
  integer(cellWidth,'Cell width',1,MAX_ATLAS_CELL_DIMENSION);integer(cellHeight,'Cell height',1,MAX_ATLAS_CELL_DIMENSION);
  integer(gap,'Cell gap',0,128);integer(padding,'Outer padding',0,128);
  if(!['center','top-left'].includes(alignment))throw new RangeError('Choose center or top-left alignment.');
  const rows=Math.ceil(entries.length/columns);
  const width=padding*2+columns*cellWidth+(columns-1)*gap,height=padding*2+rows*cellHeight+(rows-1)*gap;
  if(width>MAX_ATLAS_DIMENSION||height>MAX_ATLAS_DIMENSION||width*height>MAX_ATLAS_PIXELS)
    throw new RangeError('Atlas exceeds 4,096 px per side or 16 million output pixels. Reduce columns, cells or padding.');
  const usedNames=new Set();let inputPixels=0;
  const sprites=entries.map((entry,i)=>{
    const spriteWidth=integer(entry?.width,'Sprite width',1,MAX_ATLAS_CELL_DIMENSION),spriteHeight=integer(entry?.height,'Sprite height',1,MAX_ATLAS_CELL_DIMENSION);
    const sourceName=safeOutputFilename(entry.name||'sprite.png','png');
    if(spriteWidth>cellWidth||spriteHeight>cellHeight)throw new RangeError(`${sourceName} (${spriteWidth} × ${spriteHeight} px) does not fit the chosen cell. Fit cells to the largest sprite or increase cell size.`);
    inputPixels+=spriteWidth*spriteHeight;
    if(inputPixels>MAX_ATLAS_INPUT_PIXELS)throw new RangeError('Atlas input images exceed 16 million total pixels.');
    const column=i%columns,row=Math.floor(i/columns),cellX=padding+column*(cellWidth+gap),cellY=padding+row*(cellHeight+gap);
    const x=cellX+(alignment==='center'?Math.floor((cellWidth-spriteWidth)/2):0);
    const y=cellY+(alignment==='center'?Math.floor((cellHeight-spriteHeight)/2):0);
    return {id:`sprite-${String(i+1).padStart(4,'0')}`,name:safeOutputFilename(sourceName,'png',usedNames),sourceName,index:i+1,row,column,
      cell:{x:cellX,y:cellY,width:cellWidth,height:cellHeight},rect:{x,y,width:spriteWidth,height:spriteHeight}};
  });
  return {schemaVersion:1,type:'ditherrune-fixed-cell-atlas',coordinateSystem:'top-left; zero-based pixels; row-major order',
    atlas:{filename:'atlas.png',width,height},
    grid:{columns,rows,cellWidth,cellHeight,gap,padding,alignment,unusedCells:columns*rows-entries.length},sprites};
}

/** Decode one accepted PNG at a time. The caller releases the returned full
 * canvas after creating its bounded display preview. No source is modified. */
export async function buildSpriteAtlas(entries,settings,{signal,createCanvas=()=>document.createElement('canvas'),
  decodeImage=file=>createImageBitmap(file,{imageOrientation:'none'}),encodePng=canvas=>encodeCanvas(canvas,'png'),onProgress=()=>{}}={}){
  checkCancelled(signal);
  const manifest=planSpriteAtlas(entries,settings);
  if(entries.some(entry=>!(entry.file instanceof Blob)||entry.file.size<33||entry.file.size>MAX_ATLAS_FILE_BYTES)||entries.reduce((sum,entry)=>sum+entry.file.size,0)>MAX_ATLAS_INPUT_BYTES)
    throw new RangeError('Atlas input exceeds the local file limit.');
  const canvas=createCanvas();
  canvas.width=manifest.atlas.width;canvas.height=manifest.atlas.height;
  let success=false;
  try{
    const context=canvas.getContext('2d');
    if(!context)throw new Error('Could not allocate the atlas canvas.');
    context.imageSmoothingEnabled=false;context.clearRect(0,0,canvas.width,canvas.height);
    for(let index=0;index<entries.length;index++){
      checkCancelled(signal);
      const sprite=manifest.sprites[index],entry=entries[index];
      let image;
      try{
        const actual=await inspectAtlasPng(entry.file,{signal});
        if(actual.width!==sprite.rect.width||actual.height!==sprite.rect.height)throw new Error('Sprite PNG header changed. Add the file again.');
        image=await decodeImage(entry.file);
        checkCancelled(signal);
        if(image?.width!==sprite.rect.width||image?.height!==sprite.rect.height)
          throw new Error('Decoded sprite geometry differs from its PNG header.');
        // No destination width/height: source decoded pixels are placed 1:1.
        context.drawImage(image,sprite.rect.x,sprite.rect.y);
      }catch(error){if(signal?.aborted)throw error;throw new Error(`${sprite.name}: ${error.message||'Unable to decode PNG.'}`);}
      finally{image?.close?.();}
      onProgress({stage:'drawing',completed:index+1,total:entries.length});
    }
    checkCancelled(signal);onProgress({stage:'encoding',completed:entries.length,total:entries.length});
    const blob=await encodePng(canvas);
    checkCancelled(signal);
    if(!(blob instanceof Blob)||blob.type!=='image/png'||!blob.size)throw new Error('Atlas PNG encoding failed.');
    if(blob.size>MAX_ATLAS_OUTPUT_BYTES)throw new RangeError('Atlas PNG exceeds the 64 MiB output limit.');
    success=true;return {canvas,blob,manifest};
  }finally{if(!success)canvas.width=canvas.height=1;}
}
export async function createSpriteAtlasZip(blob,manifest,{signal,onProgress}={}){
  checkCancelled(signal);
  if(!(blob instanceof Blob)||blob.type!=='image/png'||!blob.size)throw new TypeError('Build the atlas before exporting.');
  if(manifest?.type!=='ditherrune-fixed-cell-atlas'||manifest.schemaVersion!==1||!Array.isArray(manifest.sprites)||!manifest.sprites.length||manifest.sprites.length>MAX_ATLAS_FILES)
    throw new TypeError('Invalid atlas manifest.');
  const metadata=new Blob([JSON.stringify(manifest,null,2)+'\n'],{type:'application/json'});
  if(metadata.size>64*1024)throw new RangeError('Atlas manifest exceeds 64 KiB.');
  if(blob.size+metadata.size>MAX_ATLAS_OUTPUT_BYTES)throw new RangeError('Atlas archive exceeds the 64 MiB output limit.');
  return createStoredZip([{name:'atlas.png',data:blob},{name:'atlas.json',data:metadata}],{signal,maxBytes:MAX_ATLAS_OUTPUT_BYTES,onProgress});
}

// Raw decoded PNG workflows use the same fixed-cell planner and manifest,
// with a caller-selected stricter pixel limit (e.g. the CLI's 4 MP).
function enforceRawAtlasBound(manifest,maxPixels){
  if(!Number.isSafeInteger(maxPixels)||maxPixels<1||maxPixels>MAX_ATLAS_PIXELS)
    throw new RangeError('Invalid raw atlas pixel allocation limit.');
  if(manifest.atlas.width*manifest.atlas.height>maxPixels)
    throw new RangeError('Atlas exceeds the '+maxPixels.toLocaleString('en-US')+'-pixel output limit.');
}
export function fitRawAtlasGrid(entries,settings={},{maxPixels=MAX_ATLAS_PIXELS}={}){
  if(!Array.isArray(entries)||!entries.length||entries.length>MAX_ATLAS_FILES)throw new RangeError('Choose 1–64 sprites.');
  const fit=atlasFitSettings(entries);
  const candidate={cellWidth:settings.cellWidth??fit.cellWidth,cellHeight:settings.cellHeight??fit.cellHeight,
    gap:settings.gap??0,padding:settings.padding??0,alignment:settings.alignment??'center'};
  if(settings.columns!==undefined){
    const explicit={...candidate,columns:settings.columns};
    enforceRawAtlasBound(planSpriteAtlas(entries,explicit),maxPixels);return explicit;
  }
  if(!Number.isSafeInteger(maxPixels)||maxPixels<1||maxPixels>MAX_ATLAS_PIXELS)
    throw new RangeError('Invalid raw atlas pixel allocation limit.');
  let best=null,bestScore=Infinity,reason;
  for(let columns=1;columns<=entries.length;columns++){
    const config={...candidate,columns};
    try{
      const plan=planSpriteAtlas(entries,config);
      enforceRawAtlasBound(plan,maxPixels);
      const score=Math.abs(Math.log(plan.atlas.width/plan.atlas.height))+.25*plan.grid.unusedCells/entries.length;
      if(score<bestScore){bestScore=score;best=config;}
    }catch(error){reason??=error.message;}
  }
  if(!best)throw new RangeError('No complete atlas grid fits within the limits. '+(reason||'Choose local PNG sprites.'));
  return best;
}

// No canvas compositing: place exact source RGBA rows in transparent fixed
// cells, preserving hidden RGB at alpha zero and every other channel.
export function buildRawSpriteAtlas(entries,settings,{maxPixels=MAX_ATLAS_PIXELS,signal,onProgress=()=>{}}={}){
  checkCancelled(signal);
  const manifest=planSpriteAtlas(entries,settings);
  enforceRawAtlasBound(manifest,maxPixels);
  let total=0;
  for(const entry of entries){
    if(!(entry.data instanceof Uint8Array||entry.data instanceof Uint8ClampedArray)||entry.data.length!==entry.width*entry.height*4)
      throw new RangeError('Invalid decoded raw sprite buffer.');
    total+=entry.width*entry.height;
    if(total>maxPixels)throw new RangeError('Decoded sprites exceed the raw atlas pixel limit.');
  }
  const {width,height}=manifest.atlas,data=new Uint8ClampedArray(width*height*4);
  for(let i=0;i<entries.length;i++){
    checkCancelled(signal);
    const entry=entries[i],rect=manifest.sprites[i].rect;
    const rowBytes=entry.width*4;
    for(let row=0;row<entry.height;row++){
      data.set(entry.data.subarray(row*rowBytes,(row+1)*rowBytes),((rect.y+row)*width+rect.x)*4);
    }
    onProgress({completed:i+1,total:entries.length});
  }
  checkCancelled(signal);
  return {image:{width,height,data},manifest};
}
