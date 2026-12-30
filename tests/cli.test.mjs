import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm,readdir,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {deflateSync,crc32} from 'node:zlib';
import {fileURLToPath} from 'node:url';
import {decodePNG,encodeRgbaPNG} from '../tools/cli/png.mjs';
import {encodeIndexedPNG} from '../src/export/indexed-png.mjs';

const entry=fileURLToPath(new URL('../tools/ditherrune-cli.mjs',import.meta.url));
const image={width:3,height:2,data:new Uint8ClampedArray([
  70,40,10,255,100,100,100,128,120,120,120,0,
  200,200,200,255,10,20,30,255,255,200,150,255
])};
const run=(...args)=>spawnSync(process.execPath,[entry,...args],{encoding:'utf8',timeout:15000});
const fixture=async(t)=>{
  const folder=await mkdtemp(join(tmpdir(),'ditherrune-cli-'));
  t.after(()=>rm(folder,{recursive:true,force:true}));
  const input=join(folder,'input.png');await writeFile(input,encodeRgbaPNG(image));
  return {folder,input};
};
function chunk(type,data){
  const result=Buffer.alloc(12+data.length);result.writeUInt32BE(data.length);result.write(type,4,4,'ascii');
  data.copy(result,8);result.writeUInt32BE(crc32(result.subarray(4,8+data.length)),8+data.length);return result;
}
function png(width,height,depth,type,rows,extra=[],compressed=null){
  const h=Buffer.alloc(13);h.writeUInt32BE(width);h.writeUInt32BE(height,4);h[8]=depth;h[9]=type;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',h),...extra,
    chunk('IDAT',compressed??deflateSync(Buffer.from(rows))),chunk('IEND',Buffer.alloc(0))]);
}
test('RGBA PNG round trip preserves hidden colors and alpha',()=>{
  assert.deepEqual(decodePNG(encodeRgbaPNG(image)),image);
});
test('PNG decoder supports indexed packed depths and transparency; existing indexed encoder is interoperable',async()=>{
  const data=new Uint8ClampedArray([10,20,30,0,255,0,0,128,10,20,30,0,255,0,0,128]);
  const input={width:2,height:2,data};
  const bytes=Buffer.from(await (await encodeIndexedPNG(input)).arrayBuffer());
  assert.equal(bytes[24],1);assert.equal(bytes[25],3);
  assert.deepEqual(decodePNG(bytes),input);
  const indexed=png(3,1,2,3,[0,0b00011000],[chunk('PLTE',Buffer.from([0,0,0,50,60,70,255,255,255])),chunk('tRNS',Buffer.from([0,255,128]))]);
  assert.deepEqual([...decodePNG(indexed).data],[0,0,0,0,50,60,70,255,255,255,255,128]);
});
test('RGB and grayscale transparency and each PNG reverse filter work',()=>{
  const rgb=png(2,1,8,2,[0,5,6,7,8,9,10],[chunk('tRNS',Buffer.from([0,5,0,6,0,7]))]);
  assert.deepEqual([...decodePNG(rgb).data],[5,6,7,0,8,9,10,255]);
  const gray=png(2,1,8,0,[0,11,12],[chunk('tRNS',Buffer.from([0,11]))]);
  assert.deepEqual([...decodePNG(gray).data],[11,11,11,0,12,12,12,255]);
  const ga=png(2,1,8,4,[0,7,255,9,100]);
  assert.deepEqual([...decodePNG(ga).data],[7,7,7,255,9,9,9,100]);
  // Each row reconstructs a known two-pixel gray sample.
  const filtered=png(2,5,8,0,[0,10,20,1,11,10,2,1,1,3,7,6,4,1,1]);
  assert.deepEqual([...decodePNG(filtered).data].filter((_,i)=>i%4===0),[10,20,11,21,12,22,13,23,14,24]);
});
test('PNG malformed CRC, filter, chunks, palette, inflation bounds, animation, and trailing data fail',()=>{
  const good=encodeRgbaPNG(image),bad=Buffer.from(good);bad[29]^=1;
  assert.throws(()=>decodePNG(bad),/CRC/);
  assert.throws(()=>decodePNG(good.subarray(0,-4)),/chunk|IEND/);
  assert.throws(()=>decodePNG(Buffer.concat([good,Buffer.from([0])])),/IEND|trailing/);
  assert.throws(()=>decodePNG(png(1,1,8,6,[5,0,0,0,255])),/filter/);
  assert.throws(()=>decodePNG(png(8193,1,8,6,[0])),/limit/);
  assert.throws(()=>decodePNG(png(1,1,8,6,[0,0,0,0,0,0])),/compressed/);
  assert.throws(()=>decodePNG(png(1,1,8,6,[0],[],Buffer.concat([deflateSync(Buffer.from([0,0,0,0,0])),Buffer.from([1])]))),/compressed/);
  assert.throws(()=>decodePNG(png(1,1,1,3,[0,128],[chunk('PLTE',Buffer.from([0,0,0]))])),/palette/);
  assert.throws(()=>decodePNG(png(1,1,8,6,[0,0,0,0,0],[chunk('acTL',Buffer.alloc(8))])),/Animated/);
  assert.throws(()=>decodePNG(png(1,1,16,6,[0,0,0,0,0])),/Unsupported/);
});
test('CLI help/list and invalid args use meaningful exit codes',()=>{
  assert.match(run('--help').stdout,/Usage:/);
  assert.match(run('--list-palettes').stdout,/black-white/);
  assert.match(run('--list-algorithms').stdout,/floyd-steinberg/);
  for(const args of [[],['--unknown'],['--seed','-2'],['--help','--palette','x'],['https://example.invalid/input.png']])assert.equal(run(...args).status,1);
});
test('actual CLI entrypoint batch, deterministic seeded bytes, alpha and indexed output',async t=>{
  const {folder,input}=await fixture(t);
  const second=join(folder,'second.png');await writeFile(second,encodeRgbaPNG(image));
  const result=run('--algorithm','random','--seed','42','--format','indexed',input,second);
  assert.equal(result.status,0,result.stderr);
  const a=await readFile(join(folder,'input.dither.png')),b=await readFile(join(folder,'second.dither.png'));
  assert.deepEqual(a,b);assert.equal(a[25],3);
  const pixels=decodePNG(a).data;
  assert.deepEqual([...pixels].filter((_,i)=>i%4===3),[255,128,0,255,255,255]);
  const rgb=run('--alpha','composite','--background','#FF0000','--format','rgba','--palette','cool-duotone','-o',join(folder,'out.png'),input);
  assert.equal(rgb.status,0,rgb.stderr);
  const out=await readFile(join(folder,'out.png'));assert.equal(out[25],6);
  assert.ok([...decodePNG(out).data].filter((_,i)=>i%4===3).every(v=>v===255));
});
test('CLI custom palette imported locally and output never replaces existing paths',async t=>{
  const {folder,input}=await fixture(t);
  const palette=join(folder,'custom.hex'),output=join(folder,'out.png');
  await writeFile(palette,'#ABC\n#123456\n');
  const result=run('--palette-file',palette,'-o',output,input);
  assert.equal(result.status,0,result.stderr);
  const outputBytes=await readFile(output);
  const pixels=decodePNG(outputBytes).data;
  for(let i=0;i<pixels.length;i+=4)if(pixels[i+3])assert.ok(['170,187,204','18,52,86'].includes([...pixels.slice(i,i+3)].join(',')));
  const failed=run('-o',output,input);assert.equal(failed.status,1);assert.match(failed.stderr,/already exists/);
  assert.deepEqual(await readFile(output),outputBytes);
  const collision=run('-o',input,input);assert.equal(collision.status,1);
  const linked=join(folder,'link.png');await symlink(input,linked);
  assert.equal(run(linked).status,1);
  assert.ok((await readdir(folder)).every(name=>!name.includes('.tmp')));
});
test('batch reports individual malformed input and continues independent jobs',async t=>{
  const {folder,input}=await fixture(t);
  const bad=join(folder,'bad.png');await writeFile(bad,'not png');
  const result=run(bad,input);
  assert.equal(result.status,1);assert.match(result.stderr,/Invalid PNG signature/);
  assert.ok((await readFile(join(folder,'input.dither.png'))).length>0);
  assert.ok(!(await readdir(folder)).includes('bad.dither.png'));
});

