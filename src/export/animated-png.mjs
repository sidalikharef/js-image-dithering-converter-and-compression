// W3C PNG Third Edition, Animated PNG chunks:
// https://www.w3.org/TR/png-3/#apng
// Each full-sized frame replaces the entire prior frame. No quantization,
// resampling, trimming, metadata from the source, or external codec.
export const MAX_APNG_FRAMES=256;
export const MAX_APNG_DIMENSION=4096;
export const MAX_APNG_FRAME_PIXELS=1_048_576;
export const MAX_APNG_TOTAL_PIXELS=20_000_000;
export const MAX_APNG_BYTES=64*1024*1024;
export const MAX_APNG_PLAYS=99;

const SIGNATURE=Uint8Array.of(137,80,78,71,13,10,26,10);
const CRC_TABLE=Uint32Array.from({length:256},(_,index)=>{
  let crc=index;
  for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xEDB88320:0);
  return crc>>>0;
});
const fail=(message,code)=>Object.assign(new Error(message),{code});
function checkCancelled(signal){if(signal?.aborted)throw new DOMException('Animation export cancelled.','AbortError');}
function compressor(){
  try{return new CompressionStream('deflate');}
  catch{throw fail('Animated PNG export requires browser deflate support. Use regular PNG frames + JSON instead.','UNSUPPORTED_ENCODER');}
}
export function supportsAnimatedPNG() {try{compressor();return true;}catch{return false;}}

export function validateAnimatedPNG({width,height,frameCount,fps,plays}={}){
  if(![width,height].every(value=>Number.isSafeInteger(value)&&value>=1&&value<=MAX_APNG_DIMENSION)||width*height>MAX_APNG_FRAME_PIXELS)
    throw fail('Animated PNG frames must be at most 4,096 px per side and 1,048,576 pixels each. Choose smaller sprite cells.','APNG_SIZE_LIMIT');
  if(!Number.isSafeInteger(frameCount)||frameCount<2||frameCount>MAX_APNG_FRAMES)
    throw fail('Select 2–256 consecutive frames for animated PNG.','APNG_FRAME_LIMIT');
  if(width*height*frameCount>MAX_APNG_TOTAL_PIXELS)
    throw fail('Animation exceeds the 20-megapixel total frame-pixel limit. Shorten your range or reduce frame size.','APNG_SIZE_LIMIT');
  if(!Number.isSafeInteger(fps)||fps<1||fps>24)
    throw fail('Animation speed must be 1–24 frames per second.','INVALID_FPS');
  if(!Number.isSafeInteger(plays)||plays<0||plays>MAX_APNG_PLAYS)
    throw fail('Number of plays must be 0 (forever) or 1–99.','INVALID_PLAYS');
  return {width,height,frameCount,fps,plays};
}

function chunk(type,...payloads){
  const length=payloads.reduce((sum,payload)=>sum+payload.byteLength,0);
  const header=new Uint8Array(8),view=new DataView(header.buffer);
  view.setUint32(0,length);
  for(let i=0;i<4;i++)header[4+i]=type.charCodeAt(i);
  let crc=0xFFFFFFFF;
  for(let i=4;i<8;i++)crc=CRC_TABLE[(crc^header[i])&255]^(crc>>>8);
  for(const payload of payloads)for(const byte of payload)crc=CRC_TABLE[(crc^byte)&255]^(crc>>>8);
  const trailer=new Uint8Array(4);
  new DataView(trailer.buffer).setUint32(0,(crc^0xFFFFFFFF)>>>0);
  return [header,...payloads,trailer];
}
function uint32(value){const bytes=new Uint8Array(4);new DataView(bytes.buffer).setUint32(0,value);return bytes;}
function frameControl(sequence,width,height,fps){
  const bytes=new Uint8Array(26),view=new DataView(bytes.buffer);
  view.setUint32(0,sequence);view.setUint32(4,width);view.setUint32(8,height);
  // offsets are zero, exact delay is 1/FPS seconds; dispose NONE (0),
  // blend SOURCE (0). Full frame replaces even the transparent prior pixels.
  view.setUint16(20,1);view.setUint16(22,fps);
  return bytes;
}

async function compressRgbaFrame(frame,width,height,signal){
  if(frame?.width!==width||frame?.height!==height||
      !(frame.data instanceof Uint8ClampedArray||frame.data instanceof Uint8Array)||frame.data.length!==width*height*4)
    throw fail('Animated PNG frame dimensions or RGBA buffer changed. Open the sprite sheet again.','INVALID_FRAME');
  const bytesPerRow=width*4,stride=bytesPerRow+1;
  const scanlines=new Uint8Array(stride*height);
  for(let y=0;y<height;y++){
    // First byte of each row is filter type zero. Copy straight RGBA as-is.
    scanlines.set(frame.data.subarray(y*bytesPerRow,(y+1)*bytesPerRow),y*stride+1);
  }
  const compressed=new Uint8Array(await new Response(new Blob([scanlines]).stream().pipeThrough(compressor(),signal?{signal}:{})).arrayBuffer());
  checkCancelled(signal);
  return compressed;
}

/** Encode exact RGBA frames in selection order. Only one raw frame/scanline
 * buffer is retained at a time; compressed PNG parts are bounded separately. */
export async function encodeAnimatedPNG(input,{signal,readFrame,onProgress=()=>{},maxBytes=MAX_APNG_BYTES}={}){
  checkCancelled(signal);
  const {width,height,frameCount,fps,plays}=validateAnimatedPNG(input);
  if(typeof readFrame!=='function')throw new TypeError('A sprite frame source is required.');
  if(!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>MAX_APNG_BYTES)throw new RangeError('Invalid animation byte limit.');
  if(!supportsAnimatedPNG())compressor(); // descriptive fail before reading frames.
  let sequence=0,totalBytes=0;
  const parts=[];
  function append(...next){
    const bytes=next.reduce((sum,value)=>sum+value.byteLength,0);
    if(totalBytes+bytes>maxBytes)throw fail('Animated PNG exceeds the 64 MiB output limit. Shorten the range or reduce frame dimensions.','APNG_OUTPUT_LIMIT');
    totalBytes+=bytes;parts.push(...next);
  }
  const ihdr=new Uint8Array(13),header=new DataView(ihdr.buffer);
  header.setUint32(0,width);header.setUint32(4,height);ihdr[8]=8;ihdr[9]=6;
  append(SIGNATURE,...chunk('IHDR',ihdr),...chunk('acTL',uint32(frameCount),uint32(plays)));
  for(let index=0;index<frameCount;index++){
    checkCancelled(signal);
    const frame=await readFrame(index);
    checkCancelled(signal);
    const compressed=await compressRgbaFrame(frame,width,height,signal);
    append(...chunk('fcTL',frameControl(sequence++,width,height,fps)));
    if(index===0)append(...chunk('IDAT',compressed));
    else append(...chunk('fdAT',uint32(sequence++),compressed));
    onProgress({completed:index+1,total:frameCount});
  }
  checkCancelled(signal);
  append(...chunk('IEND',new Uint8Array()));
  return new Blob(parts,{type:'image/png'});
}

// Static RGBA path uses the same standards-compliant lossless scanlines and
// PNG chunks as APNG, without animation control chunks or canvas re-encoding.
export async function encodeStaticRGBA(image,{signal,maxBytes=32*1024*1024}={}){
  const {width,height}=image??{};
  if(![width,height].every(v=>Number.isSafeInteger(v)&&v>=1&&v<=8192)||width*height>4_000_000||
      !(image.data instanceof Uint8Array||image.data instanceof Uint8ClampedArray)||image.data.length!==width*height*4)
    throw new RangeError('Static RGBA output must have valid pixels and fit 8,192 px/side and 4 MP.');
  if(!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>32*1024*1024)throw new RangeError('Invalid static PNG byte limit.');
  if(signal?.aborted)throw new DOMException('PNG export cancelled.','AbortError');
  if(!supportsAnimatedPNG())throw fail('Exact RGBA PNG export requires local deflate CompressionStream support.','UNSUPPORTED_ENCODER');
  const ihdr=new Uint8Array(13),header=new DataView(ihdr.buffer);
  header.setUint32(0,width);header.setUint32(4,height);ihdr[8]=8;ihdr[9]=6;
  const compressed=await compressRgbaFrame(image,width,height,signal);
  const parts=[SIGNATURE,...chunk('IHDR',ihdr),...chunk('IDAT',compressed),...chunk('IEND',new Uint8Array())];
  if(parts.reduce((n,p)=>n+p.byteLength,0)>maxBytes)throw fail('Static RGBA PNG exceeds the output byte limit.','PNG_OUTPUT_LIMIT');
  if(signal?.aborted)throw new DOMException('PNG export cancelled.','AbortError');
  return new Blob(parts,{type:'image/png'});
}
