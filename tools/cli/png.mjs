// A deliberately bounded PNG reader for non-interlaced, SDR 8-bit images.
// Indexed PNG also supports 1/2/4-bit palette indices. No external dependencies.
import {inflateSync, deflateSync} from 'node:zlib';

export const MAX_PNG_BYTES = 32 * 1024 * 1024;
export const MAX_PNG_PIXELS = 4_000_000;
export const MAX_PNG_DIMENSION = 8192;
const SIGNATURE = Buffer.from([137,80,78,71,13,10,26,10]);
const CRC_TABLE = Uint32Array.from({length:256}, (_,index) => {
  let crc = index;
  for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xEDB88320:0);
  return crc>>>0;
});
function crc32(bytes) {
  let crc=0xFFFFFFFF;
  for(const b of bytes)crc=CRC_TABLE[(crc^b)&255]^(crc>>>8);
  return (crc^0xFFFFFFFF)>>>0;
}
function fail(message){throw new Error(message);}
function dimensions(width,height){
  if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||
    width>MAX_PNG_DIMENSION||height>MAX_PNG_DIMENSION||width*height>MAX_PNG_PIXELS){
    fail('PNG exceeds the 4-megapixel or 8,192-pixel dimension limit.');
  }
}
function paeth(a,b,c){
  const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);
  return pa<=pb&&pa<=pc?a:pb<=pc?b:c;
}
function chunk(type, data){
  const result=Buffer.alloc(12+data.length);
  result.writeUInt32BE(data.length);
  result.write(type,4,4,'ascii');
  data.copy(result,8);
  result.writeUInt32BE(crc32(result.subarray(4,8+data.length)),8+data.length);
  return result;
}
export function decodePNG(bytes){
  if(!(bytes instanceof Uint8Array))fail('PNG input must be bytes.');
  if(bytes.length>MAX_PNG_BYTES)fail('PNG input exceeds the 32 MiB limit.');
  const png=Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(!png.subarray(0,8).equals(SIGNATURE))fail('Invalid PNG signature.');
  let pos=8,header=null,palette=null,transparency=null,idat=[],seenIDAT=false,endIDAT=false,ended=false;
  let chunks=0;
  while(pos<png.length){
    if(++chunks>8192||png.length-pos<12)fail('Invalid or too many PNG chunks.');
    const length=png.readUInt32BE(pos);
    if(length>png.length-pos-12)fail('Truncated PNG chunk.');
    const type=png.toString('latin1',pos+4,pos+8);
    if(!/^[A-Za-z]{4}$/.test(type)||!/[A-Z]/.test(type[2]))fail('Invalid PNG chunk type.');
    const data=png.subarray(pos+8,pos+8+length);
    if(crc32(png.subarray(pos+4,pos+8+length))!==png.readUInt32BE(pos+8+length))fail('PNG chunk CRC mismatch.');
    pos+=12+length;
    if(!header&&type!=='IHDR')fail('PNG must begin with IHDR.');
    if(seenIDAT&&type!=='IDAT')endIDAT=true;
    if(type==='IHDR'){
      if(header||length!==13)fail('Invalid PNG IHDR.');
      const width=data.readUInt32BE(0),height=data.readUInt32BE(4),depth=data[8],colorType=data[9];
      dimensions(width,height);
      const channels=({0:1,2:3,3:1,4:2,6:4})[colorType];
      if(!channels||!(colorType===3?[1,2,4,8].includes(depth):depth===8)||
        data[10]!==0||data[11]!==0||data[12]!==0){
        fail('Unsupported PNG: expected non-interlaced 8-bit grayscale/RGB/alpha or 1/2/4/8-bit indexed PNG.');
      }
      header={width,height,depth,colorType,channels};
    }else if(type==='PLTE'){
      if(palette||seenIDAT||transparency||length===0||length%3||length>768||[0,4].includes(header.colorType)||
        (header.colorType===3&&length/3>2**header.depth))fail('Invalid PNG palette.');
      palette=data;
    }else if(type==='tRNS'){
      if(transparency||seenIDAT)fail('Invalid PNG transparency ordering.');
      if(header.colorType===3){
        if(!palette||length<1||length>palette.length/3)fail('Invalid indexed PNG transparency.');
      }else if(header.colorType===0){
        if(length!==2||data.readUInt16BE(0)>255)fail('Invalid grayscale PNG transparency.');
      }else if(header.colorType===2){
        if(length!==6||[0,2,4].some(i=>data.readUInt16BE(i)>255))fail('Invalid RGB PNG transparency.');
      }else fail('Unexpected PNG tRNS chunk.');
      transparency=data;
    }else if(type==='IDAT'){
      if(endIDAT||(header.colorType===3&&!palette))fail('Invalid PNG IDAT ordering.');
      seenIDAT=true;idat.push(data);
    }else if(type==='IEND'){
      if(length!==0||!seenIDAT||pos!==png.length)fail('Invalid PNG IEND or trailing bytes.');
      ended=true;break;
    }else if(['acTL','fcTL','fdAT'].includes(type)){
      fail('Animated PNG is not supported.');
    }else if(type[0]===type[0].toUpperCase())fail('Unsupported critical PNG chunk: '+type);
    // CRC-verified ancillary metadata is ignored (never decompressed or interpreted).
  }
  if(!ended)fail('PNG is missing IEND.');
  const {width,height,depth,colorType,channels}=header;
  const rowBytes=Math.ceil(width*channels*depth/8),bpp=Math.max(1,Math.ceil(channels*depth/8));
  const expected=(rowBytes+1)*height;
  const compressed=Buffer.concat(idat);
  let inflated;
  try{
    const result=inflateSync(compressed,{maxOutputLength:expected,info:true});
    inflated=result.buffer;
    if(result.engine.bytesWritten!==compressed.length||inflated.length!==expected)fail('Invalid PNG compressed data size.');
  }catch{fail('Invalid PNG compressed data or decompressed-size limit exceeded.');}
  const output=new Uint8ClampedArray(width*height*4);
  let prev=Buffer.alloc(rowBytes),row=Buffer.alloc(rowBytes);
  for(let y=0;y<height;y++){
    const start=y*(rowBytes+1),filter=inflated[start];
    if(filter>4)fail('Invalid PNG scanline filter.');
    for(let x=0;x<rowBytes;x++){
      const a=x>=bpp?row[x-bpp]:0,b=prev[x],c=x>=bpp?prev[x-bpp]:0;
      const delta=filter===0?0:filter===1?a:filter===2?b:filter===3?Math.floor((a+b)/2):paeth(a,b,c);
      row[x]=(inflated[start+1+x]+delta)&255;
    }
    for(let x=0;x<width;x++){
      const i=(y*width+x)*4,j=x*channels;
      if(colorType===3){
        const bit=x*depth,index=(row[bit>>>3]>>>(8-depth-(bit&7)))&((1<<depth)-1);
        if(index>=palette.length/3)fail('PNG pixel refers to a missing palette entry.');
        output[i]=palette[index*3];output[i+1]=palette[index*3+1];output[i+2]=palette[index*3+2];
        output[i+3]=transparency?.[index]??255;
      }else if(colorType===0||colorType===4){
        output[i]=output[i+1]=output[i+2]=row[j];
        output[i+3]=colorType===4?row[j+1]:(transparency&&row[j]===transparency.readUInt16BE(0)?0:255);
      }else{
        output[i]=row[j];output[i+1]=row[j+1];output[i+2]=row[j+2];
        output[i+3]=colorType===6?row[j+3]:(transparency&&[0,1,2].every(k=>row[j+k]===transparency.readUInt16BE(k*2))?0:255);
      }
    }
    [prev,row]=[row,prev];
  }
  return {width,height,data:output};
}

export function encodeRgbaPNG(image){
  const {width,height,data}=image??{};
  dimensions(width,height);
  if(!(data instanceof Uint8Array||data instanceof Uint8ClampedArray)||data.length!==width*height*4)fail('Invalid RGBA image.');
  const rowBytes=width*4,scanlines=Buffer.alloc((rowBytes+1)*height);
  const raw=Buffer.from(data.buffer,data.byteOffset,data.byteLength);
  // Sub filter (type 1) keeps flat palette-colored runs compact.
  for(let y=0;y<height;y++){
    const row=y*rowBytes,offset=y*(rowBytes+1);scanlines[offset]=1;
    for(let x=0;x<rowBytes;x++)scanlines[offset+x+1]=(raw[row+x]-(x>=4?raw[row+x-4]:0))&255;
  }
  const ihdr=Buffer.alloc(13);
  ihdr.writeUInt32BE(width);ihdr.writeUInt32BE(height,4);ihdr[8]=8;ihdr[9]=6;
  return Buffer.concat([SIGNATURE,chunk('IHDR',ihdr),chunk('IDAT',deflateSync(scanlines,{level:9})),chunk('IEND',Buffer.alloc(0))]);
}

