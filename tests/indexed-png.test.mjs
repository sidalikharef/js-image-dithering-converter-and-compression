import test from 'node:test';
import assert from 'node:assert/strict';
import {inflateSync} from 'node:zlib';
import {encodeIndexedPNG,validateIndexedPngDimensions} from '../src/export/indexed-png.mjs';
import {EXPORT_FORMATS, encodeCanvas, detectExportCapabilities} from '../src/export/formats.mjs';
import {safeOutputFilename} from '../src/export/filename.mjs';

// Independent PNG reader: CRC bitwise reference (not encoder's lookup table),
// zlib decompression through Node and per-index bit extraction.
function crc32(bytes) {
  let crc=0xffffffff;
  for(const byte of bytes){
    crc^=byte;
    for(let bit=0;bit<8;bit++) crc=(crc>>>1)^((crc&1)?0xedb88320:0);
  }
  return (crc^0xffffffff)>>>0;
}
async function decode(blob) {
  const png=Buffer.from(await blob.arrayBuffer());
  assert.equal(blob.type,'image/png');
  assert.deepEqual([...png.subarray(0,8)],[137,80,78,71,13,10,26,10]);
  const chunks=[];
  for(let pos=8;pos<png.length;){
    assert.ok(pos+12<=png.length);
    const len=png.readUInt32BE(pos),type=png.toString('ascii',pos+4,pos+8);
    assert.ok(pos+12+len<=png.length);
    const data=png.subarray(pos+8,pos+8+len);
    assert.equal(png.readUInt32BE(pos+8+len),crc32(png.subarray(pos+4,pos+8+len)));
    chunks.push({type,data});
    pos+=12+len;
    if(type==='IEND') assert.equal(pos,png.length);
  }
  const types=chunks.map(c=>c.type);
  assert.deepEqual(types,types.includes('tRNS')?['IHDR','PLTE','tRNS','IDAT','IEND']:['IHDR','PLTE','IDAT','IEND']);
  const header=chunks[0].data, palette=chunks[1].data;
  const width=header.readUInt32BE(0),height=header.readUInt32BE(4),depth=header[8];
  assert.equal(header.length,13);assert.equal(header[9],3);
  assert.deepEqual([...header.subarray(10)],[0,0,0]);
  assert.ok(palette.length>=3&&palette.length<=3*(1<<depth)&&palette.length%3===0);
  const alpha=chunks.find(c=>c.type==='tRNS')?.data??[];
  assert.ok(alpha.length<=palette.length/3);
  const raw=inflateSync(Buffer.concat(chunks.filter(c=>c.type==='IDAT').map(c=>c.data)));
  const stride=1+Math.ceil(width*depth/8);
  assert.equal(raw.length,stride*height);
  const pixels=[];
  for(let y=0;y<height;y++){
    assert.equal(raw[y*stride],0);
    for(let x=0;x<width;x++){
      const pos=x*depth;
      const index=(raw[y*stride+1+Math.floor(pos/8)]>>(8-depth-(pos%8)))&((1<<depth)-1);
      assert.ok(index<palette.length/3);
      pixels.push(...palette.subarray(index*3,index*3+3),alpha[index]??255);
    }
    const padding=8-(width*depth%8);
    if(padding<8) assert.equal(raw[(y+1)*stride-1]&((1<<padding)-1),0);
  }
  assert.equal(chunks.at(-1).data.length,0);
  return {width,height,depth,types,pixels,paletteEntries:palette.length/3,alpha};
}
function image(colors,width,height) {
  return {width,height,data:Uint8ClampedArray.from(Array.from({length:width*height},(_,i)=>colors[i%colors.length]).flat())};
}
for(const [count,depth] of [[1,1],[2,1],[3,2],[4,2],[5,4],[16,4],[17,8],[256,8]]) {
  test('exact indexed roundtrip with '+count+' colors, depth '+depth,async()=>{
    const source=image(Array.from({length:count},(_,i)=>[i,255-i,i^0x55,255]),257,2);
    const result=await decode(await encodeIndexedPNG(source));
    assert.equal(result.depth,depth);assert.equal(result.paletteEntries,count);
    assert.equal(result.width,source.width);assert.equal(result.height,source.height);
    assert.equal(result.types.includes('tRNS'),false);assert.deepEqual(result.pixels,[...source.data]);
  });
}
test('RGBA variants including hidden transparent RGB and partial alpha are retained',async()=>{
  const source=image([[120,45,3,0],[220,4,88,0],[120,45,3,127],[120,45,3,255]],5,3);
  const result=await decode(await encodeIndexedPNG(source));
  assert.equal(result.depth,2);assert.equal(result.paletteEntries,4);
  assert.deepEqual([...result.alpha],[0,0,127]);
  assert.deepEqual(result.pixels,[...source.data]);
});
test('refuses 257 exact RGBA entries, rather than losing transparency or mislabeling PNG',async()=>{
  const colors=Array.from({length:256},(_,i)=>[50,40,30,i]).concat([[51,40,30,0]]);
  await assert.rejects(encodeIndexedPNG(image(colors,257,1)),{code:'INDEXED_PNG_PALETTE_LIMIT',message:/regular PNG/});
});
test('dimension and data validation reject invalid and oversized sources before canvas reads',async()=>{
  assert.throws(()=>validateIndexedPngDimensions(5001,4000),{code:'INDEXED_PNG_SIZE_LIMIT'});
  assert.throws(()=>validateIndexedPngDimensions(32768,1),{code:'INDEXED_PNG_SIZE_LIMIT'});
  assert.doesNotThrow(()=>validateIndexedPngDimensions(5000,4000));
  await assert.rejects(encodeIndexedPNG({width:0,height:1,data:new Uint8Array()}),{code:'INVALID_IMAGE'});
  await assert.rejects(encodeIndexedPNG({width:1,height:1,data:new Uint8Array(3)}),{code:'INVALID_IMAGE'});
  await assert.rejects(encodeIndexedPNG({width:1,height:1,data:[0,0,0,255]}),{code:'INVALID_IMAGE'});
  await assert.rejects(encodeCanvas({width:5001,height:4000,getContext(){assert.fail('read oversized pixels');}},'indexed-png'),{code:'INDEXED_PNG_SIZE_LIMIT'});
});
test('format integration uses indexed pixels instead of canvas toBlob and handles filenames',async()=>{
  assert.deepEqual(EXPORT_FORMATS['indexed-png'],{mime:'image/png',extension:'png',lossy:false,quality:false,transparency:true});
  const canvas={width:5,height:3,getContext(){return {getImageData:()=>image([[0,0,0,255],[255,255,255,255]],this.width,this.height),fillRect(){},drawImage(){}};},toBlob(callback,type){callback(new Blob(['native'],{type}));}};
  const result=await decode(await encodeCanvas(canvas,'indexed-png'));
  assert.equal(result.width,5);assert.equal(result.depth,1);
  assert.equal(await (await encodeCanvas(canvas,'png')).text(),'native');
  const used=new Set();
  assert.equal(safeOutputFilename('photo.webp','indexed-png',used),'photo.png');
  assert.equal(safeOutputFilename('photo.jpg','png',used),'photo (2).png');
  const capabilities=await detectExportCapabilities(()=>canvas);
  assert.equal(capabilities.formats['indexed-png'],true);
});
test('browser without deflate compression never advertises indexed encoding',async()=>{
  const original=globalThis.CompressionStream;
  try {
    globalThis.CompressionStream=undefined;
    const source=image([[0,0,0,255]],1,1);
    await assert.rejects(encodeIndexedPNG(source),{code:'UNSUPPORTED_ENCODER',message:/regular PNG/});
    const capabilities=await detectExportCapabilities(()=>({getContext:()=>({getImageData:()=>source}),toBlob:(cb,type)=>cb(new Blob(['native'],{type}))}));
    assert.equal(capabilities.formats['indexed-png'],false);
    assert.equal(capabilities.formats.png,true);
  }finally{globalThis.CompressionStream=original;}
});
