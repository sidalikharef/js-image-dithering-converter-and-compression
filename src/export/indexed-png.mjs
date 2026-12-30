// Lossless indexed PNG (color type 3), with exact 8-bit RGBA palette entries.
// The input is the decoded pixel buffer; hidden RGB under alpha=0 is retained.
export const MAX_INDEXED_PNG_PIXELS = 20_000_000;
const MAX_DIMENSION = 32_767;
const PNG_SIGNATURE = Uint8Array.of(137,80,78,71,13,10,26,10);
const CRC_TABLE = Uint32Array.from({length:256}, (_,index) => {
  let crc=index;
  for(let bit=0;bit<8;bit++) crc=(crc>>>1)^((crc&1)?0xEDB88320:0);
  return crc>>>0;
});
const fail=(message,code)=>Object.assign(new Error(message),{code});

export function validateIndexedPngDimensions(width,height) {
  if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1) {
    throw fail('Indexed PNG requires positive integer image dimensions.','INVALID_IMAGE');
  }
  if(width>MAX_DIMENSION||height>MAX_DIMENSION||width*height>MAX_INDEXED_PNG_PIXELS) {
    throw fail('Indexed PNG output exceeds the 20-megapixel or 32,767-pixel dimension limit. Reduce image dimensions.','INDEXED_PNG_SIZE_LIMIT');
  }
}

function deflateStream() {
  try {return new CompressionStream('deflate');}
  catch {throw fail('Indexed PNG encoding is not supported by this browser. Choose regular PNG.','UNSUPPORTED_ENCODER');}
}

function rgbaKey(data,offset) {
  return ((data[offset]<<24)|(data[offset+1]<<16)|(data[offset+2]<<8)|data[offset+3])>>>0;
}

function chunk(type, data) {
  const header=new Uint8Array(8);
  const view=new DataView(header.buffer);
  view.setUint32(0,data.byteLength);
  for(let i=0;i<4;i++) header[4+i]=type.charCodeAt(i);
  let crc=0xFFFFFFFF;
  for(let i=4;i<8;i++) crc=CRC_TABLE[(crc^header[i])&255]^(crc>>>8);
  for(const byte of data) crc=CRC_TABLE[(crc^byte)&255]^(crc>>>8);
  const trailer=new Uint8Array(4);
  new DataView(trailer.buffer).setUint32(0,(crc^0xFFFFFFFF)>>>0);
  // Separate Blob parts avoid duplicating an entire compressed payload.
  return [header,data,trailer];
}

/**
 * Accepts an ImageData-compatible object with an 8-bit RGBA buffer.
 * Palette ordering follows first occurrence. All colors, including RGB at
 * alpha zero, count toward the 256-entry limit. Never quantizes or flattens.
 * The per-image raw scanline allocation is bounded to 20MP + row overhead.
 * No canvas or DOM is required, so callers can run this inside a worker.
 */
export async function encodeIndexedPNG(image) {
  const {width,height,data}=image??{};
  validateIndexedPngDimensions(width,height);
  if(!(data instanceof Uint8Array||data instanceof Uint8ClampedArray)||data.length!==width*height*4) {
    throw fail('Invalid 8-bit RGBA image buffer.','INVALID_IMAGE');
  }
  const stream=deflateStream();
  const indices=new Map();
  for(let offset=0;offset<data.length;offset+=4){
    const key=rgbaKey(data,offset);
    if(!indices.has(key)){
      if(indices.size===256) {
        throw fail('Indexed PNG supports at most 256 distinct RGBA colors, including alpha. Choose regular PNG or reduce colors and alpha variation.','INDEXED_PNG_PALETTE_LIMIT');
      }
      indices.set(key,indices.size);
    }
  }
  const depth=indices.size<=2?1:indices.size<=4?2:indices.size<=16?4:8;
  const palette=new Uint8Array(indices.size*3), alpha=new Uint8Array(indices.size);
  let alphaLength=0;
  for(const [key,index] of indices){
    palette[index*3]=key>>>24;
    palette[index*3+1]=(key>>>16)&255;
    palette[index*3+2]=(key>>>8)&255;
    alpha[index]=key&255;
    if(alpha[index]!==255) alphaLength=index+1;
  }

  const rowBytes=Math.ceil(width*depth/8);
  const stride=1+rowBytes;
  const scanlines=new Uint8Array(stride*height);
  for(let y=0,offset=0;y<height;y++){
    const start=y*stride+1; // First byte is PNG filter type zero (none).
    for(let x=0;x<width;x++,offset+=4){
      const bit=x*depth;
      scanlines[start+(bit>>>3)]|=indices.get(rgbaKey(data,offset))<<(8-depth-(bit&7));
    }
  }
  // CompressionStream('deflate') emits the zlib wrapper required by PNG IDAT.
  // Read all output concurrently with the stream; no writable backpressure lock.
  const compressed=new Uint8Array(await new Response(new Blob([scanlines]).stream().pipeThrough(stream)).arrayBuffer());
  const ihdr=new Uint8Array(13);
  const view=new DataView(ihdr.buffer);
  view.setUint32(0,width);view.setUint32(4,height);
  ihdr[8]=depth;ihdr[9]=3; // Indexed color; compression/filter/interlace default to 0.
  const parts=[PNG_SIGNATURE,...chunk('IHDR',ihdr),...chunk('PLTE',palette)];
  if(alphaLength)parts.push(...chunk('tRNS',alpha.subarray(0,alphaLength)));
  parts.push(...chunk('IDAT',compressed),...chunk('IEND',new Uint8Array()));
  return new Blob(parts,{type:'image/png'});
}
