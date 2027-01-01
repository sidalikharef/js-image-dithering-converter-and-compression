import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm,readdir,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {deflateSync,inflateSync,crc32} from 'node:zlib';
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


test('read-only CLI audit emits deterministic exact decoded local RGBA/indexed JSON including hidden transparent RGB',async t=>{
  const {folder}=await fixture(t);
  const input=join(folder,'large.audit.PNG'),indexed=join(folder,'indexed.png');
  const width=1100,height=300,pixels=[
    [255,0,0,255],[255,0,0,1],[255,0,0,128],[0,0,255,255],[0,0,0,0],[123,45,67,0]
  ];
  const data=new Uint8ClampedArray(width*height*4);
  for(let i=0;i<width*height;i++)data.set(pixels[i%pixels.length],i*4);
  const rgbaBytes=encodeRgbaPNG({width,height,data});await writeFile(input,rgbaBytes);
  // True indexed input encodes identical raw RGBA, including two hidden RGB values.
  const small={width:6,height:1,data:new Uint8ClampedArray(pixels.flat())};
  const indexedBytes=Buffer.from(await (await encodeIndexedPNG(small)).arrayBuffer());await writeFile(indexed,indexedBytes);
  assert.equal(indexedBytes[25],3);
  const before=await readdir(folder),run1=run('--audit','--require-indexed',input,indexed),run2=run('--audit','--require-indexed',input,indexed);
  assert.equal(run1.status,0,run1.stderr);assert.equal(run1.stderr,'');assert.equal(run1.stdout,run2.stdout);
  const report=JSON.parse(run1.stdout);
  assert.deepEqual({schemaVersion:report.schemaVersion,mode:report.mode,requireIndexed:report.requireIndexed},{schemaVersion:1,mode:'palette-audit',requireIndexed:true});
  const [large,file]=report.files;
  assert.deepEqual([large.path,large.status,large.indexedEligible],[input,'ok',true]);
  assert.deepEqual(large.audit,{schemaVersion:1,scope:'decoded-local-png',width,height,total:330000,transparent:110000,partial:110000,opaque:110000,
    rgbaCount:6,visibleColorCount:2,colorCountLimit:256,colors:[
      {hex:'#FF0000',count:165000,partial:110000,share:.5},{hex:'#0000FF',count:55000,partial:0,share:1/6}
    ]});
  assert.equal(file.path,indexed);assert.equal(file.indexedEligible,true);
  assert.deepEqual(file.audit,{schemaVersion:1,scope:'decoded-local-png',width:6,height:1,total:6,transparent:2,partial:2,opaque:2,rgbaCount:6,visibleColorCount:2,colorCountLimit:256,colors:[
    {hex:'#FF0000',count:3,partial:2,share:.5},{hex:'#0000FF',count:1,partial:0,share:1/6}
  ]});
  assert.deepEqual(await readFile(input),rgbaBytes);assert.deepEqual(await readFile(indexed),indexedBytes);
  assert.deepEqual(await readdir(folder),before);
});
test('CLI indexed gate distinguishes exact 256 from 257 RGBA including alpha and hidden RGB; overflow ranking is honest',async t=>{
  const {folder}=await fixture(t),exact=join(folder,'exact.png'),alpha=join(folder,'alpha.png'),rgb=join(folder,'rgb.png');
  const exactData=new Uint8ClampedArray(Array.from({length:256},(_,i)=>[0,0,0,i]).flat());
  const alphaData=new Uint8ClampedArray([...exactData,12,34,56,0]);
  const rgbData=new Uint8ClampedArray(Array.from({length:257},(_,i)=>[i%256,Math.floor(i/256),0,255]).flat());
  await writeFile(exact,encodeRgbaPNG({width:256,height:1,data:exactData}));
  await writeFile(alpha,encodeRgbaPNG({width:257,height:1,data:alphaData}));
  await writeFile(rgb,encodeRgbaPNG({width:257,height:1,data:rgbData}));
  const valid=run('--audit','--require-indexed',exact);assert.equal(valid.status,0,valid.stderr);
  const notGated=run('--audit',exact,alpha,rgb);assert.equal(notGated.status,0,notGated.stderr);
  const rows=JSON.parse(notGated.stdout).files;
  assert.equal(rows[0].audit.rgbaCount,256);assert.equal(rows[0].indexedEligible,true);
  assert.equal(rows[1].audit.rgbaCount,null);assert.equal(rows[1].audit.visibleColorCount,1);assert.equal(rows[1].audit.transparent,2);
  assert.equal(rows[1].audit.partial,254);assert.equal(rows[1].audit.opaque,1);
  assert.equal(rows[2].audit.colors,null);assert.equal(rows[2].audit.visibleColorCount,null);assert.equal(rows[2].audit.opaque,257);
  assert.equal(rows[2].audit.rgbaCount,null);
  const gated=run('--audit','--require-indexed',alpha,exact,rgb);assert.equal(gated.status,1);assert.match(gated.stderr,/exceeds 256 distinct RGBA entries/);
  assert.deepEqual(JSON.parse(gated.stdout).files.map(f=>f.indexedEligible),[false,true,false]);
});
test('CLI audit isolates malformed, animated, oversized, symlink and extension failures without writing; rejects conversion flags',async t=>{
  const {folder,input}=await fixture(t);
  const bad=join(folder,'bad.png'),animated=join(folder,'animated.png'),large=join(folder,'large.png'),linked=join(folder,'linked.png'),wrong=join(folder,'wrong.txt'),hidden=join(folder,'hidden.png'),output=join(folder,'no-write.png');
  const broken=encodeRgbaPNG(image);broken[29]^=1;await writeFile(bad,broken);
  await writeFile(animated,png(1,1,8,6,[0,0,0,0,0],[chunk('acTL',Buffer.alloc(8))]));
  await writeFile(large,png(8193,1,8,6,[0]));await symlink(input,linked);
  await writeFile(wrong,encodeRgbaPNG(image));await writeFile(hidden,encodeRgbaPNG({width:2,height:1,data:new Uint8ClampedArray([11,22,33,0,44,55,66,0])}));
  const before=await readdir(folder),bytes=await readFile(input);
  const mixed=run('--audit',bad,input,animated,large,linked,wrong,hidden);
  assert.equal(mixed.status,1);const files=JSON.parse(mixed.stdout).files;
  assert.deepEqual(files.map(f=>f.status),['error','ok','error','error','error','error','ok']);
  assert.match(files[0].error,/CRC/);assert.match(files[2].error,/Animated/);assert.match(files[3].error,/limit/);assert.match(files[4].error,/Not a regular file/);assert.match(files[5].error,/Expected a local .png/);
  assert.deepEqual(files[6].audit.colors,[]);assert.equal(files[6].audit.transparent,2);assert.equal(files[6].audit.rgbaCount,2);assert.equal(files[6].indexedEligible,true);
  for(const args of [
    ['--audit'],['--audit','-o',output,input],['--audit','--output-dir',folder,input],
    ['--audit','--palette','pico-8',input],['--audit','--format','indexed',input],
    ['--require-indexed',input],['--audit','https://example.invalid/file.png'],
    ['--audit',...Array(65).fill(input)]
  ]){const result=run(...args);assert.equal(result.status,1,args.join(' '));assert.equal(result.stdout,'');}
  assert.deepEqual(await readFile(input),bytes);assert.deepEqual(await readdir(folder),before);
});

test('CLI integer upscale emits new exact raw RGBA PNG at factors 2/3/8 with hidden RGB and alpha untouched',async t=>{
  const {input,folder}=await fixture(t),before=await readFile(input);
  for(const factor of [2,3,8]){
    const result=run('--upscale',String(factor),input);assert.equal(result.status,0,result.stderr);
    const output=join(folder,'input.upscaled-'+factor+'x.png'),bytes=await readFile(output);
    assert.equal(bytes[25],6);assert.match(result.stdout,new RegExp((image.width*factor)+'x'+(image.height*factor)));
    const scaled=decodePNG(bytes);assert.deepEqual([scaled.width,scaled.height],[image.width*factor,image.height*factor]);
    for(let y=0;y<scaled.height;y++)for(let x=0;x<scaled.width;x++){
      const from=(Math.floor(y/factor)*image.width+Math.floor(x/factor))*4,to=(y*scaled.width+x)*4;
      assert.deepEqual(scaled.data.subarray(to,to+4),image.data.subarray(from,from+4));
    }
    const report=run('--audit',output);assert.equal(report.status,0,report.stderr);
    const audit=JSON.parse(report.stdout).files[0].audit;
    assert.equal(audit.rgbaCount,6);assert.equal(audit.transparent,factor*factor);assert.equal(audit.partial,factor*factor);
    const repeated=run('--upscale',String(factor),input);assert.equal(repeated.status,1);assert.match(repeated.stderr,/already exists/);
    assert.deepEqual(await readFile(output),bytes);
  }
  assert.deepEqual(await readFile(input),before);
  assert.ok(!(await readdir(folder)).includes('input.dither.png'));
});
test('CLI upscale strict factor/options/output collision and bounds fail without writing inputs, valid siblings continue',async t=>{
  const {input,folder}=await fixture(t);
  const before=await readFile(input),invalid=join(folder,'invalid.png'),oversized=join(folder,'oversized.png'),wide=join(folder,'wide.png'),linked=join(folder,'linked.png');
  await writeFile(invalid,'bad png');
  await writeFile(oversized,encodeRgbaPNG({width:1001,height:1001,data:new Uint8ClampedArray(1001*1001*4)}));
  await writeFile(wide,encodeRgbaPNG({width:4097,height:1,data:new Uint8ClampedArray(4097*4)}));
  await symlink(input,linked);
  const noWrite=join(folder,'no-write.png');
  for(const args of [
    ['--upscale','1',input],['--upscale','9',input],['--upscale','2.5',input],['--upscale','NaN',input],['--upscale','2'],
    ['--upscale','2','--palette','pico-8',input],['--upscale','2','--format','indexed',input],['--upscale','2','--audit',input],
    ['--upscale','2','--require-indexed',input],['--upscale','2','-o',input,input],
    ['--upscale','2','-o',noWrite,input,invalid],['--upscale','2','--output-dir',folder,'-o',noWrite,input],
    ['--upscale','2',input,input],['--upscale','2','https://example.invalid/asset.png']
  ]){const result=run(...args);assert.equal(result.status,1,args.join(' '));}
  assert.ok(!(await readdir(folder)).includes('no-write.png'));
  const mixed=run('--upscale','2',invalid,oversized,wide,linked,input);
  assert.equal(mixed.status,1);assert.match(mixed.stderr,/Invalid PNG signature/);assert.match(mixed.stderr,/4,000,000-pixel limit/);
  assert.match(mixed.stderr,/8,192 px/);assert.match(mixed.stderr,/Not a regular file/);
  for(const stem of ['invalid','oversized','wide','linked'])assert.ok(!(await readdir(folder)).includes(stem+'.upscaled-2x.png'));
  assert.ok((await readdir(folder)).includes('input.upscaled-2x.png'));assert.deepEqual(await readFile(input),before);
  assert.ok((await readdir(folder)).every(name=>!name.includes('.tmp')));
});
test('CLI upscale respects explicit path and output directory and supports real indexed input without re-dithering',async t=>{
  const {folder,input}=await fixture(t),indexed=join(folder,'sprite.v3.png'),copy=join(folder,'copy.png');
  const raw=Buffer.from(await (await encodeIndexedPNG(image)).arrayBuffer());await writeFile(indexed,raw);
  const exact=run('--upscale','4','-o',copy,indexed);assert.equal(exact.status,0,exact.stderr);
  const scaled=decodePNG(await readFile(copy));assert.deepEqual([scaled.width,scaled.height],[12,8]);
  for(let y=0;y<scaled.height;y++)for(let x=0;x<scaled.width;x++){
    const i=(y*scaled.width+x)*4,j=(Math.floor(y/4)*3+Math.floor(x/4))*4;
    assert.deepEqual(scaled.data.slice(i,i+4),image.data.slice(j,j+4));
  }
  const distinct=join(folder,'rendered');await import('node:fs/promises').then(fs=>fs.mkdir(distinct));
  const batch=run('--upscale','3','--output-dir',distinct,indexed,input);assert.equal(batch.status,0,batch.stderr);
  assert.deepEqual((await readdir(distinct)).sort(),['input.upscaled-3x.png','sprite.v3.upscaled-3x.png']);
  assert.deepEqual(await readFile(indexed),raw);
});

test('CLI exact indexed RGB replacement preserves all unmatched bytes, hidden transparent RGB and very low alpha on RGBA and true indexed inputs',async t=>{
  const {folder}=await fixture(t),source=join(folder,'raw.v2.png'),indexed=join(folder,'indexed.png');
  const original={width:7,height:1,data:new Uint8ClampedArray([255,0,0,1,255,0,0,2,255,0,0,128,255,0,0,255,255,0,0,0,12,34,56,1,0,0,255,255])};
  const rgbaBytes=encodeRgbaPNG(original),indexedBytes=Buffer.from(await (await encodeIndexedPNG(original)).arrayBuffer());
  await writeFile(source,rgbaBytes);await writeFile(indexed,indexedBytes);
  const result=run('--recolor','#ff0000','--replace-with','#123456',source,indexed);assert.equal(result.status,0,result.stderr);
  assert.equal(result.stdout.match(/4 exact matches/g)?.length,2);
  for(const [name,input] of [['raw.v2',source],['indexed',indexed]]){
    const output=join(folder,name+'.rgb-FF0000-to-123456.png'),bytes=await readFile(output);
    assert.equal(bytes[25],3);const after=decodePNG(bytes);assert.deepEqual([after.width,after.height],[7,1]);
    const expected=original.data.slice();
    for(let i=0;i<4;i++)expected.set([18,52,86,original.data[i*4+3]],i*4);
    assert.deepEqual(after.data,expected);
    assert.equal(after.data[3],1);assert.equal(after.data[7],2);assert.deepEqual([...after.data.slice(16,20)],[255,0,0,0]);
    const again=run('--recolor','#FF0000','--replace-with','#123456',input);
    assert.equal(again.status,1);assert.match(again.stderr,/already exists/);assert.deepEqual(await readFile(output),bytes);
  }
  assert.deepEqual(await readFile(source),rgbaBytes);assert.deepEqual(await readFile(indexed),indexedBytes);
  assert.ok((await readdir(folder)).every(name=>!name.includes('.tmp')&&!name.includes('.dither.png')));
});
test('CLI exact recolor original 256-entry eligibility passes, 257 fails even if replacement would merge; visible match required',async t=>{
  const {folder}=await fixture(t),exact=join(folder,'exact.png'),over=join(folder,'over.png'),transparent=join(folder,'hidden.png'),none=join(folder,'none.png');
  const rgba256=new Uint8ClampedArray(Array.from({length:256},(_,i)=>[i,0,0,255]).flat());
  const rgba257=new Uint8ClampedArray([...rgba256,0,1,0,255]);
  await writeFile(exact,encodeRgbaPNG({width:256,height:1,data:rgba256}));
  await writeFile(over,encodeRgbaPNG({width:257,height:1,data:rgba257}));
  await writeFile(transparent,encodeRgbaPNG({width:2,height:1,data:new Uint8ClampedArray([0,0,0,0,1,0,0,255])}));
  await writeFile(none,encodeRgbaPNG({width:1,height:1,data:new Uint8ClampedArray([5,6,7,0])}));
  // Replacing black with existing #010000 would merge the original 257 entries
  // below the limit, but the original must still qualify before replacement.
  const result=run('--recolor','#000000','--replace-with','#010000',over,transparent,none,exact);
  assert.equal(result.status,1);assert.match(result.stderr,/at most 256 distinct RGBA entries/);
  assert.match(result.stderr,/Select an exact RGB color/);assert.match(result.stderr,/At least one exact visible RGB/);
  for(const stem of ['over','hidden','none'])assert.ok(!(await readdir(folder)).includes(stem+'.rgb-000000-to-010000.png'));
  const output=join(folder,'exact.rgb-000000-to-010000.png'),bytes=await readFile(output);
  assert.equal(bytes[25],3);const after=decodePNG(bytes);
  const expected=rgba256.slice();expected[0]=1;assert.deepEqual(after.data,expected);
  const report=JSON.parse(run('--audit','--require-indexed',output).stdout).files[0];assert.equal(report.audit.rgbaCount,255);assert.equal(report.indexedEligible,true);
});
test('CLI recolor rejects conflicting modes, incomplete selection, malformed/symlink and overwrite/input collisions; output-dir batches safe',async t=>{
  const {input,folder}=await fixture(t),before=await readFile(input),output=join(folder,'out.png'),bad=join(folder,'bad.png'),linked=join(folder,'linked.png');
  await writeFile(bad,'bad');await symlink(input,linked);
  const pair=['--recolor','#464028','--replace-with','#123456']; // below use exact actual input RGB #46280A
  const actual=['--recolor','#46280A','--replace-with','#123456'];
  for(const args of [
    ['--recolor','#46280A',input],['--replace-with','#123456',input],['--recolor','red','--replace-with','#123456',input],
    ['--recolor','#46280A','--replace-with','#46280a',input],[...actual],[...actual,'--audit',input],
    [...actual,'--upscale','2',input],[...actual,'--palette','pico-8',input],[...actual,'--format','rgba',input],
    [...actual,'-o',input,input],[...actual,'-o',output,input,bad],[...actual,input,input],
    [...actual,'--output-dir',folder,'-o',output,input],[...actual,'https://example.invalid/a.png']
  ]){const result=run(...args);assert.equal(result.status,1,args.join(' '));}
  assert.ok(!(await readdir(folder)).includes('out.png'));
  const noMatch=run(...pair,input);assert.equal(noMatch.status,1);assert.match(noMatch.stderr,/Select an exact RGB/);
  const target=join(folder,'results');await import('node:fs/promises').then(fs=>fs.mkdir(target));
  const mixed=run(...actual,'--output-dir',target,bad,linked,input);assert.equal(mixed.status,1);
  assert.match(mixed.stderr,/Invalid PNG signature/);assert.match(mixed.stderr,/Not a regular file/);
  assert.deepEqual(await readdir(target),['input.rgb-46280A-to-123456.png']);
  assert.deepEqual(await readFile(input),before);
  const explicit=run(...actual,'-o',output,input);assert.equal(explicit.status,0,explicit.stderr);
  const bytes=await readFile(output),repeat=run(...actual,'-o',output,input);assert.equal(repeat.status,1);
  assert.deepEqual(await readFile(output),bytes);
});

function independentlyReadStoredZip(bytes){
  const files=new Map(),localHeaders=[];let p=0;
  while(bytes.readUInt32LE(p)===0x04034b50){
    assert.equal(bytes.readUInt16LE(p+8),0);
    const checksum=bytes.readUInt32LE(p+14),size=bytes.readUInt32LE(p+18);
    assert.equal(bytes.readUInt32LE(p+22),size);
    const n=bytes.readUInt16LE(p+26),extra=bytes.readUInt16LE(p+28),name=bytes.subarray(p+30,p+30+n).toString('utf8'),start=p+30+n+extra;
    assert.ok(!files.has(name));const data=bytes.subarray(start,start+size);
    assert.equal(data.length,size);assert.equal(crc32(data),checksum);files.set(name,data);localHeaders.push({name,checksum,size,offset:p});p=start+size;
  }
  const centralStart=p;
  for(const expected of localHeaders){
    assert.equal(bytes.readUInt32LE(p),0x02014b50);assert.equal(bytes.readUInt16LE(p+10),0);
    assert.equal(bytes.readUInt32LE(p+16),expected.checksum);assert.equal(bytes.readUInt32LE(p+20),expected.size);
    assert.equal(bytes.readUInt32LE(p+24),expected.size);assert.equal(bytes.readUInt32LE(p+42),expected.offset);
    const n=bytes.readUInt16LE(p+28),extra=bytes.readUInt16LE(p+30),comment=bytes.readUInt16LE(p+32);
    assert.equal(bytes.subarray(p+46,p+46+n).toString('utf8'),expected.name);p+=46+n+extra+comment;
  }
  assert.equal(bytes.readUInt32LE(p),0x06054b50);assert.equal(bytes.readUInt16LE(p+8),files.size);
  assert.equal(bytes.readUInt16LE(p+10),files.size);assert.equal(bytes.readUInt32LE(p+12),p-centralStart);
  assert.equal(bytes.readUInt32LE(p+16),centralStart);assert.equal(bytes.readUInt16LE(p+20),0);assert.equal(p+22,bytes.length);
  return files;
}
test('CLI sprite slice ZIP CRC, order, exact v1 geometry/offset/gap/remainders and independently decoded pixels including hidden alpha',async t=>{
  const {folder}=await fixture(t),input=join(folder,'sheet.v1.png'),explicit=join(folder,'custom.zip');
  const width=11,height=9,data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)data.set([x*17,y*23,(x+y)*7,[0,1,128,255][(x+y)%4]],(y*width+x)*4);
  const before=encodeRgbaPNG({width,height,data});await writeFile(input,before);
  const args=['--slice','3x2','--offset-x','1','--offset-y','2','--spacing-x','1','--spacing-y','2'];
  const result=run(...args,input);assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/4 complete frames, 3x2/);
  const zipPath=join(folder,'sheet.v1.sprites.zip'),bytes=await readFile(zipPath),entries=independentlyReadStoredZip(bytes);
  const names=['frame-0001.png','frame-0002.png','frame-0003.png','frame-0004.png','frames.json'];
  assert.deepEqual([...entries.keys()],names);
  const frames=[[1,2],[5,2],[1,6],[5,6]].map(([x,y],index)=>({filename:names[index],index:index+1,row:Math.floor(index/2),column:index%2,x,y,width:3,height:2}));
  assert.deepEqual(JSON.parse(entries.get('frames.json').toString()),{schemaVersion:1,coordinateSystem:'top-left; pixels; zero-based row and column',order:'row-major; frame index starts at one',
    sheet:{width,height},grid:{frameWidth:3,frameHeight:2,offsetX:1,offsetY:2,spacingX:1,spacingY:2,columns:2,rows:2,remainderRight:3,remainderBottom:1},frames});
  let hidden=0,partial=0;
  for(const frame of frames){
    const source=entries.get(frame.filename);assert.equal(source[25],6);
    const png=decodePNG(source);assert.deepEqual([png.width,png.height],[3,2]);
    for(let y=0;y<2;y++)for(let x=0;x<3;x++){
      const from=((frame.y+y)*width+frame.x+x)*4,to=(y*3+x)*4;
      assert.deepEqual(png.data.slice(to,to+4),data.slice(from,from+4));
      if(data[from+3]===0&&data.slice(from,from+3).some(v=>v))hidden++;
      if(data[from+3]>0&&data[from+3]<255)partial++;
    }
  }
  assert.ok(hidden>0);assert.ok(partial>0);
  assert.equal(run(...args,'-o',explicit,input).status,0);assert.deepEqual(await readFile(explicit),bytes);
  assert.equal(run(...args,input).status,1);assert.deepEqual(await readFile(zipPath),bytes);assert.deepEqual(await readFile(input),before);
});
test('CLI sprite slice admits 512 complete cells, rejects 513/no-fit and malformed/linked sources while valid siblings continue',async t=>{
  const {folder,input}=await fixture(t),exact=join(folder,'exact.png'),over=join(folder,'over.png'),bad=join(folder,'bad.png'),linked=join(folder,'linked.png'),nofit=join(folder,'nofit.png');
  await writeFile(exact,encodeRgbaPNG({width:512,height:1,data:new Uint8ClampedArray(512*4)}));
  await writeFile(over,encodeRgbaPNG({width:513,height:1,data:new Uint8ClampedArray(513*4)}));
  await writeFile(bad,'not png');await symlink(input,linked);
  await writeFile(nofit,encodeRgbaPNG({width:1,height:1,data:new Uint8ClampedArray(4)}));
  const result=run('--slice','1x1',over,bad,linked,exact);assert.equal(result.status,1);
  assert.match(result.stderr,/maximum is 512/);assert.match(result.stderr,/Invalid PNG signature/);assert.match(result.stderr,/Not a regular file/);
  const archive=independentlyReadStoredZip(await readFile(join(folder,'exact.sprites.zip')));
  assert.equal(archive.size,513);assert.equal(JSON.parse(archive.get('frames.json')).frames.length,512);
  assert.deepEqual(decodePNG(archive.get('frame-0512.png')).data,new Uint8ClampedArray(4));
  for(const name of ['over','bad','linked'])assert.ok(!(await readdir(folder)).includes(name+'.sprites.zip'));
  const noComplete=run('--slice','2x2',nofit,input);assert.equal(noComplete.status,1);assert.match(noComplete.stderr,/Frame width/);assert.ok(!(await readdir(folder)).includes('nofit.sprites.zip'));
  assert.ok((await readdir(folder)).includes('input.sprites.zip'));assert.ok((await readdir(folder)).every(name=>!name.includes('.tmp')));
});
test('CLI sprite slice output-dir accepts real indexed PNG with hidden RGB; grid/options/path conflicts do not write or overwrite',async t=>{
  const {folder,input}=await fixture(t),indexed=join(folder,'indexed.v2.png'),output=join(folder,'explicit.zip'),wrong=join(folder,'wrong.png');
  const raw=Buffer.from(await (await encodeIndexedPNG(image)).arrayBuffer());await writeFile(indexed,raw);
  const before=await readFile(input);
  for(const args of [
    ['--slice','0x1',input],['--slice','1.5x2',input],['--slice','99999x1',input],['--slice','1x1'],
    ['--slice','1x1','--offset-x','-1',input],['--slice','1x1','--offset-y','2',input],['--slice','1x1','--spacing-x','1.2',input],
    ['--slice','1x1','--audit',input],['--slice','1x1','--upscale','2',input],['--slice','1x1','--recolor','#FF0000','--replace-with','#123456',input],
    ['--slice','1x1','--format','indexed',input],['--slice','1x1','--palette','pico-8',input],
    ['--offset-x','1',input],['--slice','1x1','--trim',input],['--slice','1x1','-o',wrong,input],['--slice','1x1','-o',input,input],
    ['--slice','1x1','-o',output,input,indexed],['--slice','1x1',input,input]
  ]){const result=run(...args);assert.equal(result.status,1,args.join(' '));}
  assert.ok(!(await readdir(folder)).includes('wrong.png'));assert.ok(!(await readdir(folder)).includes('explicit.zip'));
  const distinct=join(folder,'rendered');await import('node:fs/promises').then(fs=>fs.mkdir(distinct));
  const batch=run('--slice','1x1','--output-dir',distinct,indexed,input);assert.equal(batch.status,0,batch.stderr);
  assert.deepEqual((await readdir(distinct)).sort(),['indexed.v2.sprites.zip','input.sprites.zip']);
  const entries=independentlyReadStoredZip(await readFile(join(distinct,'indexed.v2.sprites.zip')));
  for(let i=0;i<6;i++)assert.deepEqual(decodePNG(entries.get('frame-'+String(i+1).padStart(4,'0')+'.png')).data,image.data.slice(i*4,i*4+4));
  assert.deepEqual(await readFile(indexed),raw);assert.deepEqual(await readFile(input),before);
});

test('CLI raw atlas reconstructs all original sprite RGBA including hidden alpha; exact manifest, duplicate names, gaps/padding/unused cells and ZIP CRC',async t=>{
  const {folder}=await fixture(t),fs=await import('node:fs/promises'),one=join(folder,'one'),two=join(folder,'two');
  await fs.mkdir(one);await fs.mkdir(two);
  const paths=[join(one,'sprite.png'),join(two,'sprite.png'),join(folder,'third.png')];
  const images=[
    {width:2,height:2,data:new Uint8ClampedArray([12,34,56,0,255,0,0,1,2,3,4,128,50,60,70,255])},
    {width:1,height:3,data:new Uint8ClampedArray([9,8,7,0,20,30,40,2,255,0,77,255])},
    {width:3,height:1,data:new Uint8ClampedArray([17,18,19,128,99,88,77,0,77,66,55,255])}
  ];
  const originals=[encodeRgbaPNG(images[0]),Buffer.from(await (await encodeIndexedPNG(images[1])).arrayBuffer()),encodeRgbaPNG(images[2])];
  for(let i=0;i<paths.length;i++)await writeFile(paths[i],originals[i]);
  const output=join(folder,'atlas.zip'),again=join(folder,'again.zip');
  const options=['--atlas','--columns','2','--cell-width','4','--cell-height','4','--gap','1','--padding','1','--alignment','center'];
  const result=run(...options,'-o',output,...paths);assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/3 local PNG sprites.*11x11, 2x2 cells/);
  const bytes=await readFile(output),entries=independentlyReadStoredZip(bytes);
  assert.deepEqual([...entries.keys()],['atlas.png','atlas.json']);
  const manifest=JSON.parse(entries.get('atlas.json').toString());
  assert.deepEqual(manifest.atlas,{filename:'atlas.png',width:11,height:11});
  assert.deepEqual(manifest.grid,{columns:2,rows:2,cellWidth:4,cellHeight:4,gap:1,padding:1,alignment:'center',unusedCells:1});
  assert.equal(manifest.schemaVersion,1);assert.equal(manifest.type,'ditherrune-fixed-cell-atlas');
  assert.deepEqual(manifest.sprites,[
    {id:'sprite-0001',name:'sprite.png',sourceName:'sprite.png',index:1,row:0,column:0,cell:{x:1,y:1,width:4,height:4},rect:{x:2,y:2,width:2,height:2}},
    {id:'sprite-0002',name:'sprite (2).png',sourceName:'sprite.png',index:2,row:0,column:1,cell:{x:6,y:1,width:4,height:4},rect:{x:7,y:1,width:1,height:3}},
    {id:'sprite-0003',name:'third.png',sourceName:'third.png',index:3,row:1,column:0,cell:{x:1,y:6,width:4,height:4},rect:{x:1,y:7,width:3,height:1}}
  ]);
  const atlas=decodePNG(entries.get('atlas.png'));assert.equal(entries.get('atlas.png')[25],6);
  const expected=new Uint8ClampedArray(11*11*4);
  for(let i=0;i<images.length;i++){
    const sprite=images[i],rect=manifest.sprites[i].rect;
    for(let y=0;y<sprite.height;y++)for(let x=0;x<sprite.width;x++){
      const from=(y*sprite.width+x)*4,to=((rect.y+y)*11+rect.x+x)*4;
      expected.set(sprite.data.slice(from,from+4),to);
    }
  }
  assert.deepEqual(atlas.data,expected);
  // Nonzero hidden source RGB is retained; transparent padding remains exactly zero.
  assert.deepEqual([...atlas.data.slice((2*11+2)*4,(2*11+3)*4)],[12,34,56,0]);
  assert.deepEqual([...atlas.data.slice(0,4)],[0,0,0,0]);
  assert.equal(run(...options,'-o',again,...paths).status,0);assert.deepEqual(await readFile(again),bytes);
  const collision=run(...options,'-o',output,...paths);assert.equal(collision.status,1);assert.match(collision.stderr,/already exists/);
  assert.deepEqual(await readFile(output),bytes);
  for(let i=0;i<paths.length;i++)assert.deepEqual(await readFile(paths[i]),originals[i]);
});
test('CLI atlas auto-fit and top-left alignment are deterministic without resampling; joint invalid source fails with no archive',async t=>{
  const {folder,input}=await fixture(t),other=join(folder,'other.png'),bad=join(folder,'bad.png'),linked=join(folder,'linked.png');
  const otherImage={width:1,height:3,data:new Uint8ClampedArray([5,6,7,0,2,3,4,1,8,9,10,255])};
  await writeFile(other,encodeRgbaPNG(otherImage));await writeFile(bad,'bad png');await symlink(input,linked);
  const output=join(folder,'fit.zip'),result=run('--atlas','-o',output,'--alignment','top-left',input,other);assert.equal(result.status,0,result.stderr);
  const entries=independentlyReadStoredZip(await readFile(output)),manifest=JSON.parse(entries.get('atlas.json'));
  assert.deepEqual([manifest.grid.cellWidth,manifest.grid.cellHeight,manifest.grid.alignment],[3,3,'top-left']);
  const atlas=decodePNG(entries.get('atlas.png')),expected=new Uint8ClampedArray(atlas.data.length),sprites=[image,otherImage];
  for(let i=0;i<sprites.length;i++){
    const rect=manifest.sprites[i].rect,cell=manifest.sprites[i].cell;
    assert.deepEqual([rect.x,rect.y],[cell.x,cell.y]);
    const sprite=sprites[i];
    for(let y=0;y<rect.height;y++)expected.set(sprite.data.slice(y*rect.width*4,(y+1)*rect.width*4),((rect.y+y)*atlas.width+rect.x)*4);
  }
  assert.deepEqual(atlas.data,expected);
  const rejected=join(folder,'rejected.zip');
  for(const invalid of [bad,linked,join(folder,'missing.png')]){
    const failure=run('--atlas','-o',rejected,input,invalid);assert.equal(failure.status,1);assert.ok(!(await readdir(folder)).includes('rejected.zip'));
  }
  assert.ok((await readdir(folder)).every(n=>!n.includes('.tmp')));
});
test('CLI atlas caps total decoded pixels/output allocation and rejects wrong modes/geometry/input sizes without partial output',async t=>{
  const {folder,input}=await fixture(t),fs=await import('node:fs/promises'),largeA=join(folder,'large-a.png'),largeB=join(folder,'large-b.png'),tooLong=join(folder,'large-file.png'),animated=join(folder,'animated.png');
  const large=encodeRgbaPNG({width:1500,height:1500,data:new Uint8ClampedArray(1500*1500*4)});
  await writeFile(largeA,large);await writeFile(largeB,large);
  await writeFile(tooLong,Buffer.alloc(1));await fs.truncate(tooLong,8*1024*1024+1);
  await writeFile(animated,png(1,1,8,6,[0,0,0,0,0],[chunk('acTL',Buffer.alloc(8))]));
  const output=join(folder,'blocked.zip'),wrong=join(folder,'wrong.png');
  const cumulative=run('--atlas','-o',output,largeA,largeB);
  assert.equal(cumulative.status,1);assert.match(cumulative.stderr,/4 MP total input/);
  const cap=run('--atlas','-o',output,'--columns','2','--cell-width','2048','--cell-height','2048',input,input);
  assert.equal(cap.status,1);assert.match(cap.stderr,/4,000,000-pixel output limit/);
  for(const args of [
    ['--atlas',input],['--atlas','-o',output],['--atlas','-o',wrong,input],['--atlas','--output-dir',folder,input],
    ['--atlas','-o',output,'--columns','2',input],['--atlas','-o',output,'--cell-width','1',input],['--atlas','-o',output,'--gap','129',input],
    ['--atlas','-o',output,'--alignment','scale',input],['--atlas','-o',output,input,tooLong],['--atlas','-o',output,input,animated],
    ['--atlas','-o',output,'--audit',input],['--atlas','-o',output,'--upscale','2',input],['--atlas','-o',output,'--slice','1x1',input],
    ['--atlas','-o',output,'--recolor','#46280A','--replace-with','#123456',input],['--atlas','-o',output,'--format','rgba',input],
    ['--columns','1',input],['--atlas','-o',output,...Array(65).fill(input)]
  ]){const result=run(...args);assert.equal(result.status,1,args.join(' '));}
  assert.ok(!(await readdir(folder)).includes('blocked.zip'));assert.ok(!(await readdir(folder)).includes('wrong.png'));
  assert.ok((await readdir(folder)).every(n=>!n.includes('.tmp')));
});

function independentlyDecodeAPNG(bytes){
  assert.deepEqual([...bytes.subarray(0,8)],[137,80,78,71,13,10,26,10]);
  let offset=8,width,height,framesExpected,plays,sequence=0,sawEnd=false;
  const frames=[],types=[];
  while(offset<bytes.length){
    const length=bytes.readUInt32BE(offset),type=bytes.subarray(offset+4,offset+8).toString(),data=bytes.subarray(offset+8,offset+8+length);
    assert.equal(data.length,length);
    assert.equal(crc32(bytes.subarray(offset+4,offset+8+length)),bytes.readUInt32BE(offset+8+length));
    types.push(type);
    if(type==='IHDR'){
      assert.equal(types.length,1);assert.equal(data.length,13);width=data.readUInt32BE(0);height=data.readUInt32BE(4);
      assert.deepEqual([...data.slice(8)],[8,6,0,0,0]);
    }else if(type==='acTL'){
      assert.equal(types.length,2);framesExpected=data.readUInt32BE(0);plays=data.readUInt32BE(4);
    }else if(type==='fcTL'){
      assert.equal(data.length,26);assert.equal(data.readUInt32BE(0),sequence++);
      assert.deepEqual([data.readUInt32BE(4),data.readUInt32BE(8),data.readUInt32BE(12),data.readUInt32BE(16)],[width,height,0,0]);
      assert.deepEqual([...data.slice(24)],[0,0]); // dispose NONE; blend SOURCE
      frames.push({numerator:data.readUInt16BE(20),denominator:data.readUInt16BE(22),parts:[]});
    }else if(type==='IDAT'){
      assert.equal(frames.length,1);frames[0].parts.push(data);
    }else if(type==='fdAT'){
      assert.ok(frames.length>1);assert.equal(data.readUInt32BE(0),sequence++);frames.at(-1).parts.push(data.slice(4));
    }else if(type==='IEND'){
      assert.equal(length,0);sawEnd=true;assert.equal(offset+12,bytes.length);
    }else assert.fail('Unexpected APNG chunk '+type);
    offset+=12+length;
  }
  assert.ok(sawEnd);assert.equal(frames.length,framesExpected);
  return {width,height,plays,types,frames:frames.map(frame=>{
    const inflated=inflateSync(Buffer.concat(frame.parts)),stride=width*4+1,data=new Uint8ClampedArray(width*height*4);
    assert.equal(inflated.length,stride*height);
    for(let y=0;y<height;y++){assert.equal(inflated[y*stride],0);data.set(inflated.slice(y*stride+1,(y+1)*stride),y*width*4);}
    return {numerator:frame.numerator,denominator:frame.denominator,data};
  })};
}
test('CLI APNG selected contiguous raw frames exact CRC/zlib RGBA, hidden alpha, FPS and finite/infinite play counts',async t=>{
  const {folder}=await fixture(t),source=join(folder,'sprite.v3.png'),forever=join(folder,'forever.png');
  const width=11,height=5,data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)data.set([x*19,y*41,(x+y)*11,[0,1,128,255][(x+y)%4]],(y*width+x)*4);
  const original=encodeRgbaPNG({width,height,data});await writeFile(source,original);
  const args=['--animate','2x2','--offset-x','1','--offset-y','1','--spacing-x','1','--spacing-y','1','--start','2','--end','3','--fps','12'];
  const run1=run(...args,'--plays','2',source);assert.equal(run1.status,0,run1.stderr);
  assert.match(run1.stdout,/2 frames, 2x2, 12 fps, 2 total plays/);
  const output=join(folder,'sprite.v3.animation.png'),bytes=await readFile(output),apng=independentlyDecodeAPNG(bytes);
  assert.deepEqual([apng.width,apng.height,apng.plays],[2,2,2]);
  assert.deepEqual(apng.types,['IHDR','acTL','fcTL','IDAT','fcTL','fdAT','IEND']);
  let hidden=0,partial=0;
  for(let f=0;f<2;f++){
    const frame=apng.frames[f],x0=[4,7][f],y0=1;
    assert.deepEqual([frame.numerator,frame.denominator],[1,12]);
    for(let y=0;y<2;y++)for(let x=0;x<2;x++){
      const from=((y0+y)*width+x0+x)*4,to=(y*2+x)*4;
      assert.deepEqual(frame.data.slice(to,to+4),data.slice(from,from+4));
      if(data[from+3]===0&&data.slice(from,from+3).some(v=>v))hidden++;
      if(data[from+3]>0&&data[from+3]<255)partial++;
    }
  }
  assert.ok(hidden>0);assert.ok(partial>0);
  const second=run(...args,'--plays','0','-o',forever,source);assert.equal(second.status,0,second.stderr);
  const infinite=independentlyDecodeAPNG(await readFile(forever));assert.equal(infinite.plays,0);assert.deepEqual(infinite.frames,apng.frames);
  const third=run(...args,'--plays','2',source);assert.equal(third.status,1);assert.match(third.stderr,/already exists/);assert.deepEqual(await readFile(output),bytes);
  assert.deepEqual(await readFile(source),original);
  const indexed=join(folder,'indexed.png'),indexedBytes=Buffer.from(await (await encodeIndexedPNG({width,height,data})).arrayBuffer());
  await writeFile(indexed,indexedBytes);
  const directory=join(folder,'animations');await import('node:fs/promises').then(fs=>fs.mkdir(directory));
  const batch=run(...args,'--plays','2','--output-dir',directory,source,indexed);assert.equal(batch.status,0,batch.stderr);
  for(const name of ['sprite.v3.animation.png','indexed.animation.png'])assert.deepEqual(await readFile(join(directory,name)),bytes);
  assert.deepEqual(await readFile(indexed),indexedBytes);
});
test('CLI APNG explicit bounded range/controls, no incompatible mode, no unsupported deflate output or partial failures',async t=>{
  const {folder,input}=await fixture(t),output=join(folder,'output.png'),bad=join(folder,'bad.png'),wrong=join(folder,'wrong.apng'),preload=join(folder,'no-deflate.mjs');
  await writeFile(bad,'not PNG');await writeFile(preload,'globalThis.CompressionStream = undefined;\n');
  const valid=['--animate','1x1','--start','1','--end','2','--fps','24','--plays','99'];
  const invalid=[
    ['--animate','1x1',input],['--animate','1x1','--start','1','--end','2','--fps','8',input],
    ['--animate','1x1','--start','2','--end','1','--fps','8','--plays','1',input],
    ['--animate','1x1','--start','1','--end','1','--fps','8','--plays','1',input],
    ['--animate','1x1','--start','1','--end','257','--fps','8','--plays','1',input],
    ['--animate','1x1','--start','1','--end','2','--fps','25','--plays','1',input],
    ['--animate','1x1','--start','1','--end','2','--fps','1.5','--plays','1',input],
    ['--animate','1x1','--start','1','--end','2','--fps','8','--plays','100',input],
    ['--animate','1100x1000','--start','1','--end','2','--fps','8','--plays','1',input],
    ['--animate','1x1','--start','5','--end','7','--fps','8','--plays','1',input],
    [...valid,'--audit',input],[...valid,'--slice','1x1',input],[...valid,'--atlas','-o',output,input],
    [...valid,'--upscale','2',input],[...valid,'--recolor','#46280A','--replace-with','#123456',input],
    [...valid,'--palette','pico-8',input],[...valid,'--format','rgba',input],['--fps','8',input],
    [...valid,'-o',wrong,input],[...valid,'-o',input,input],[...valid,input,input]
  ];
  for(const args of invalid){const r=run(...args);assert.equal(r.status,1,args.join(' '));}
  const unavailable=spawnSync(process.execPath,['--import',preload,entry,...valid,'-o',output,input],{encoding:'utf8',timeout:15000});
  assert.equal(unavailable.status,1);assert.match(unavailable.stderr,/deflate CompressionStream/);
  assert.ok(!(await readdir(folder)).includes('output.png'));assert.ok(!(await readdir(folder)).includes('wrong.apng'));
  const before=await readFile(input),mixed=run(...valid,bad,input);assert.equal(mixed.status,1);assert.match(mixed.stderr,/Invalid PNG signature/);
  assert.ok(!(await readdir(folder)).includes('bad.animation.png'));
  const bytes=await readFile(join(folder,'input.animation.png')),decoded=independentlyDecodeAPNG(bytes);
  assert.equal(decoded.plays,99);assert.deepEqual(decoded.frames.map(f=>[f.numerator,f.denominator]),[[1,24],[1,24]]);
  assert.deepEqual(decoded.frames[0].data,image.data.slice(0,4));assert.deepEqual(decoded.frames[1].data,image.data.slice(4,8));
  const animatedInput=run(...valid,join(folder,'input.animation.png'));assert.equal(animatedInput.status,1);assert.match(animatedInput.stderr,/Animated PNG/);
  assert.deepEqual(await readFile(input),before);
  assert.ok((await readdir(folder)).every(name=>!name.includes('.tmp')));
});

function independentlyDecodeStaticRgba(bytes){
  assert.deepEqual([...bytes.slice(0,8)],[137,80,78,71,13,10,26,10]);
  let p=8,width,height;const parts=[],types=[];
  while(p<bytes.length){
    const length=bytes.readUInt32BE(p),type=bytes.subarray(p+4,p+8).toString(),data=bytes.subarray(p+8,p+8+length);
    assert.equal(data.length,length);assert.equal(crc32(bytes.subarray(p+4,p+8+length)),bytes.readUInt32BE(p+8+length));types.push(type);
    if(type==='IHDR'){width=data.readUInt32BE(0);height=data.readUInt32BE(4);assert.deepEqual([...data.slice(8)],[8,6,0,0,0]);}
    else if(type==='IDAT')parts.push(data);
    else if(type==='IEND'){assert.equal(length,0);assert.equal(p+12,bytes.length);}
    else assert.fail('Unexpected chunk '+type);
    p+=12+length;
  }
  assert.equal(types[0],'IHDR');assert.equal(types.at(-1),'IEND');
  const inflated=inflateSync(Buffer.concat(parts)),stride=width*4+1,output=new Uint8ClampedArray(width*height*4);
  assert.equal(inflated.length,stride*height);
  for(let y=0;y<height;y++){
    const filter=inflated[y*stride];assert.ok(filter===0||filter===1);
    for(let x=0;x<width*4;x++){
      const i=y*width*4+x,left=filter===1&&x>=4?output[i-4]:0;
      output[i]=(inflated[y*stride+1+x]+left)&255;
    }
  }
  return {width,height,data:output};
}
function bruteRawOutline(image,thickness,shape,padded,rgb){
  const pad=padded?thickness:0,width=image.width+pad*2,height=image.height+pad*2,data=new Uint8ClampedArray(width*height*4);
  const sample=(x,y)=>x>=0&&x<image.width&&y>=0&&y<image.height?image.data.subarray((y*image.width+x)*4,(y*image.width+x)*4+4):[0,0,0,0];
  let count=0;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    let pixel=sample(x-pad,y-pad);
    if(pixel[3]===0){
      let occupied=false;
      for(let dy=-thickness;dy<=thickness;dy++)for(let dx=-thickness;dx<=thickness;dx++){
        if(shape==='diamond'&&Math.abs(dx)+Math.abs(dy)>thickness)continue;
        if(sample(x-pad+dx,y-pad+dy)[3]>0)occupied=true;
      }
      if(occupied){pixel=[...rgb,255];count++;}
    }
    data.set(pixel,(y*width+x)*4);
  }
  return {image:{width,height,data},count};
}
test('CLI outline exact independent RGBA PNG CRC/zlib and silhouette geometry, raw hidden/low alpha from RGBA and indexed inputs',async t=>{
  const {folder}=await fixture(t),source=join(folder,'sprite.v2.png'),indexed=join(folder,'indexed.png');
  const width=11,height=9,data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)data.set([x*13+1,y*17+2,(x+y)*9+3,0],(y*width+x)*4);
  for(const [x,y,alpha] of [[0,0,1],[5,4,2],[6,4,128],[10,8,255]])data[(y*width+x)*4+3]=alpha;
  const original={width,height,data},raw=encodeRgbaPNG(original),idx=Buffer.from(await (await encodeIndexedPNG(original)).arrayBuffer());
  await writeFile(source,raw);await writeFile(indexed,idx);
  for(const [n,shape,extent] of [[1,'diamond','pad'],[2,'square','same'],[3,'diamond','same'],[4,'square','pad']]){
    const flags=['--outline',String(n),'--outline-color','#a1b2C3','--outline-shape',shape,'--outline-canvas',extent];
    const result=run(...flags,source,indexed);assert.equal(result.status,0,result.stderr);
    const expected=bruteRawOutline(original,n,shape,extent==='pad',[161,178,195]);
    const suffix='.outline-'+n+'px-'+shape+'-'+extent+'-A1B2C3.png';
    const bytes=await readFile(join(folder,'sprite.v2'+suffix)),indexedOutput=await readFile(join(folder,'indexed'+suffix));
    assert.deepEqual(bytes,indexedOutput);assert.deepEqual(independentlyDecodeStaticRgba(bytes),expected.image);
    assert.deepEqual(decodePNG(bytes),expected.image);
    assert.match(result.stdout,new RegExp(expected.count+' outline pixels'));
    assert.equal(run(...flags,source).status,1);assert.deepEqual(await readFile(join(folder,'sprite.v2'+suffix)),bytes);
  }
  assert.deepEqual(await readFile(source),raw);assert.deepEqual(await readFile(indexed),idx);
});
test('CLI outline empty, opaque and unmatched hidden bytes, explicit output and batch directory',async t=>{
  const {folder}=await fixture(t),empty=join(folder,'empty.png'),opaque=join(folder,'opaque.png'),explicit=join(folder,'explicit.png');
  const allTransparent={width:3,height:2,data:new Uint8ClampedArray([11,22,33,0,44,55,66,0,77,88,99,0,101,102,103,0,104,105,106,0,107,108,109,0])};
  const allOpaque={width:3,height:2,data:allTransparent.data.slice()};for(let i=3;i<allOpaque.data.length;i+=4)allOpaque.data[i]=255;
  await writeFile(empty,encodeRgbaPNG(allTransparent));await writeFile(opaque,encodeRgbaPNG(allOpaque));
  const target=join(folder,'results');await import('node:fs/promises').then(fs=>fs.mkdir(target));
  const flags=['--outline','2','--outline-color','#C7F31B'];
  let result=run(...flags,'--output-dir',target,empty,opaque);assert.equal(result.status,0,result.stderr);
  for(const [name,image] of [['empty',allTransparent],['opaque',allOpaque]]){
    const expected=bruteRawOutline(image,2,'diamond',true,[199,243,27]);
    const decoded=independentlyDecodeStaticRgba(await readFile(join(target,name+'.outline-2px-diamond-pad-C7F31B.png')));
    assert.deepEqual(decoded,expected.image);assert.equal(expected.count>0,name==='opaque');
  }
  result=run(...flags,'--outline-canvas','same','-o',explicit,opaque);assert.equal(result.status,0,result.stderr);
  assert.deepEqual(independentlyDecodeStaticRgba(await readFile(explicit)),allOpaque);assert.match(result.stdout,/0 outline pixels/);
});
test('CLI outline rejects bounds, conflicts, malformed/animated/symlink inputs and output overwrite; valid siblings still complete',async t=>{
  const {folder,input}=await fixture(t),bad=join(folder,'bad.png'),linked=join(folder,'linked.png'),large=join(folder,'large.png'),wide=join(folder,'wide.png'),animated=join(folder,'animated.png'),out=join(folder,'out.png');
  const before=await readFile(input);await writeFile(bad,'invalid');await symlink(input,linked);
  await writeFile(large,encodeRgbaPNG({width:2000,height:2000,data:new Uint8ClampedArray(4_000_000*4)}));
  await writeFile(wide,encodeRgbaPNG({width:8192,height:1,data:new Uint8ClampedArray(8192*4)}));
  await writeFile(animated,png(1,1,8,6,[0,1,2,3,255],[chunk('acTL',Buffer.from([0,0,0,2,0,0,0,0]))]));
  const flags=['--outline','1','--outline-color','#C7F31B'];
  for(const args of [
    ['--outline','1',input],['--outline-color','#C7F31B',input],['--outline-shape','square',input],
    ['--outline','0','--outline-color','#C7F31B',input],['--outline','5','--outline-color','#C7F31B',input],
    ['--outline','1.5','--outline-color','#C7F31B',input],['--outline','1','--outline-color','#ABC',input],
    ['--outline','1','--outline-color','#ABCDEF00',input],
    [...flags,'--outline-shape','circle',input],[...flags,'--outline-canvas','crop',input],
    [...flags,'--audit',input],[...flags,'--upscale','2',input],[...flags,'--palette','pico-8',input],
    [...flags,'--format','indexed',input],[...flags,'--slice','1x1',input],[...flags,'--atlas',input],
    [...flags,'-o',input,input],[...flags,'-o',out,input,bad],[...flags,input,input],
    [...flags,'--output-dir',folder,'-o',out,input],[...flags,'https://example.invalid/a.png']
  ])assert.equal(run(...args).status,1,args.join(' '));
  assert.ok(!(await readdir(folder)).includes('out.png'));
  const mixed=run(...flags,bad,linked,large,wide,animated,input);assert.equal(mixed.status,1);
  assert.match(mixed.stderr,/Invalid PNG signature/);assert.match(mixed.stderr,/Not a regular file/);
  assert.match(mixed.stderr,/4 MP/);assert.match(mixed.stderr,/8,192 px/);assert.match(mixed.stderr,/Animated PNG/);
  for(const stem of ['bad','linked','large','wide','animated'])assert.ok(!(await readdir(folder)).includes(stem+'.outline-1px-diamond-pad-C7F31B.png'));
  assert.ok((await readdir(folder)).includes('input.outline-1px-diamond-pad-C7F31B.png'));
  assert.deepEqual(await readFile(input),before);assert.ok((await readdir(folder)).every(n=>!n.includes('.tmp')));
});

test('CLI tile audit exact decoded RGBA/true indexed edges, alpha policy, coordinates and optional gate without writes',async t=>{
  const {folder}=await fixture(t),input=join(folder,'tile.png'),indexed=join(folder,'tile-indexed.png'),matching=join(folder,'matching.png');
  const width=4,height=5,data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)data.set([x*20+1,y*30+2,x+y+3,0],(y*width+x)*4);
  const rows=[
    [[10,20,30,255],[40,50,60,255]],
    [[9,8,7,0],[255,0,0,1]],
    [[10,20,30,1],[10,20,30,2]],
    [[10,20,30,1],[11,20,30,2]],
    [[10,100,200,0],[200,100,10,0]]
  ];
  for(let y=0;y<height;y++){data.set(rows[y][0],y*width*4);data.set(rows[y][1],(y*width+width-1)*4);}
  const image={width,height,data},raw=encodeRgbaPNG(image),idx=Buffer.from(await (await encodeIndexedPNG(image)).arrayBuffer());
  await writeFile(input,raw);await writeFile(indexed,idx);
  const matchImage={width:3,height:3,data:new Uint8ClampedArray([
    8,9,10,0,20,30,40,1,1,2,3,0,
    50,60,70,128,200,100,50,255,50,60,70,128,
    255,254,253,0,20,30,40,1,90,91,92,0
  ])};
  const matchBytes=encodeRgbaPNG(matchImage);await writeFile(matching,matchBytes);
  const names=(await readdir(folder)).sort();
  const result=run('--tile-audit',input,indexed,matching);assert.equal(result.status,0,result.stderr);assert.equal(result.stderr,'');
  const report=JSON.parse(result.stdout);assert.equal(report.mode,'tile-seam-audit');assert.equal(report.requireMatchingEdges,false);
  const [a,b,c]=report.files;assert.equal(a.matchingEdges,false);assert.equal(b.matchingEdges,false);assert.equal(c.matchingEdges,true);
  assert.deepEqual(a.audit,b.audit);assert.equal(a.audit.scope,'decoded-local-png');assert.equal(a.audit.reportLimitPerAxis,1024);
  assert.deepEqual(a.audit.horizontal.mismatches,[
    {coordinate:0,first:rows[0][0],second:rows[0][1],difference:'rgb'},
    {coordinate:1,first:rows[1][0],second:rows[1][1],difference:'alpha'},
    {coordinate:2,first:rows[2][0],second:rows[2][1],difference:'alpha'},
    {coordinate:3,first:rows[3][0],second:rows[3][1],difference:'rgb-and-alpha'}
  ]);
  assert.deepEqual(a.audit.vertical.mismatches,[
    {coordinate:0,first:rows[0][0],second:rows[4][0],difference:'alpha'},
    {coordinate:3,first:rows[0][1],second:rows[4][1],difference:'alpha'}
  ]);
  assert.deepEqual([a.audit.horizontal.matching,a.audit.horizontal.total,a.audit.horizontal.mismatchCount,a.audit.horizontal.reportedMismatchCount,a.audit.horizontal.omittedMismatchCount],[1,5,4,4,0]);
  assert.deepEqual([a.audit.vertical.matching,a.audit.vertical.total,a.audit.vertical.mismatchCount],[2,4,2]);
  const gated=run('--tile-audit','--require-matching-edges',input,matching);
  assert.equal(gated.status,1);assert.match(gated.stderr,/horizontal 4, vertical 2/);
  assert.equal(JSON.parse(gated.stdout).files[1].matchingEdges,true);
  const clean=run('--tile-audit','--require-matching-edges',matching);assert.equal(clean.status,0,clean.stderr);
  assert.equal(run('--tile-audit',input,indexed,matching).stdout,result.stdout);
  assert.deepEqual((await readdir(folder)).sort(),names);
  assert.deepEqual(await readFile(input),raw);assert.deepEqual(await readFile(indexed),idx);assert.deepEqual(await readFile(matching),matchBytes);
});
test('CLI tile audit reports exact counts beyond coordinate cap on both axes, no downscale or false matching',async t=>{
  const {folder}=await fixture(t),horizontal=join(folder,'long-y.png'),vertical=join(folder,'long-x.png');
  const tall={width:2,height:1500,data:new Uint8ClampedArray(2*1500*4)};
  for(let y=0;y<tall.height;y++)tall.data.set([255,0,0,1],(y*2+1)*4);
  const wide={width:1700,height:2,data:new Uint8ClampedArray(1700*2*4)};
  for(let x=0;x<wide.width;x++)wide.data.set([1,2,3,255],(wide.width+x)*4);
  await writeFile(horizontal,encodeRgbaPNG(tall));await writeFile(vertical,encodeRgbaPNG(wide));
  const result=run('--tile-audit','--require-matching-edges',horizontal,vertical);assert.equal(result.status,1);
  const files=JSON.parse(result.stdout).files;assert.equal(files.length,2);
  for(const [file,axis,total,other] of [[files[0],'horizontal',1500,'vertical'],[files[1],'vertical',1700,'horizontal']]){
    assert.equal(file.matchingEdges,false);const r=file.audit[axis];
    assert.equal(r.matching,0);assert.equal(r.total,total);assert.equal(r.mismatchCount,total);
    assert.equal(r.reportedMismatchCount,1024);assert.equal(r.omittedMismatchCount,total-1024);
    assert.deepEqual(r.mismatches.map(m=>m.coordinate),Array.from({length:1024},(_,i)=>i));
    assert.ok(r.mismatches.every(m=>m.difference==='alpha'));assert.equal(file.audit[other].mismatchCount,0);
  }
  assert.equal(files[0].audit.height,1500);assert.equal(files[1].audit.width,1700);
  assert.match(result.stderr,/horizontal 1500, vertical 0/);assert.match(result.stderr,/horizontal 0, vertical 1700/);
  assert.ok(Buffer.byteLength(result.stdout)<2_000_000);
});
test('CLI tile audit strict local PNG, conflicting modes/output flags fail and report independent errors without writes',async t=>{
  const {folder,input}=await fixture(t),bad=join(folder,'bad.png'),linked=join(folder,'linked.png'),wrong=join(folder,'wrong.txt'),animated=join(folder,'animated.png'),output=join(folder,'out.png');
  const before=await readFile(input);await writeFile(bad,'bad');await symlink(input,linked);await writeFile(wrong,before);
  await writeFile(animated,png(1,1,8,6,[0,1,2,3,255],[chunk('acTL',Buffer.from([0,0,0,2,0,0,0,0]))]));
  const names=(await readdir(folder)).sort();
  for(const args of [
    ['--tile-audit'],['--require-matching-edges',input],['--tile-audit','--audit',input],
    ['--tile-audit','--require-indexed',input],['--tile-audit','-o',output,input],
    ['--tile-audit','--output-dir',folder,input],['--tile-audit','--palette','pico-8',input],
    ['--tile-audit','--outline','1','--outline-color','#C7F31B',input],['--tile-audit','--upscale','2',input],
    ['--tile-audit','https://example.invalid/tile.png'],['--tile-audit',...Array(65).fill(input)]
  ])assert.equal(run(...args).status,1,args.join(' '));
  const mixed=run('--tile-audit',bad,linked,wrong,animated,input);assert.equal(mixed.status,1);
  const report=JSON.parse(mixed.stdout);assert.deepEqual(report.files.map(f=>f.status),['error','error','error','error','ok']);
  assert.match(mixed.stderr,/Invalid PNG signature/);assert.match(mixed.stderr,/Not a regular file/);assert.match(mixed.stderr,/Expected a local .png/);assert.match(mixed.stderr,/Animated PNG/);
  assert.deepEqual((await readdir(folder)).sort(),names);assert.deepEqual(await readFile(input),before);
});

const CLI_PICO8=['#000000','#1D2B53','#7E2553','#008751','#AB5236','#5F574F','#C2C3C7','#FFF1E8','#FF004D','#FFA300','#FFEC27','#00E436','#29ADFF','#83769C','#FF77A8','#FFCCAA'];
function assertRawPaletteTexture(image,colors,columns,cell){
  assert.deepEqual([image.width,image.height],[columns*cell,Math.ceil(colors.length/columns)*cell]);
  const rgba=colors.map(h=>[parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16),255]);
  for(let y=0;y<image.height;y++)for(let x=0;x<image.width;x++){
    const index=Math.floor(y/cell)*columns+Math.floor(x/cell),expected=rgba[index]||[0,0,0,0],at=(y*image.width+x)*4;
    for(let c=0;c<4;c++)assert.equal(image.data[at+c],expected[c]);
  }
}
test('CLI palette texture exact independent raw grid/strip/column PNG and deterministic separate manifest map',async t=>{
  const {folder}=await fixture(t),names=(await readdir(folder)).sort();
  const grid=join(folder,'grid.png'),h=join(folder,'h.png'),v=join(folder,'v.png');
  const geometry=['--texture-layout','grid','--texture-cell','8','--texture-columns','5'];
  const m=run('--palette-texture-map','--palette','pico-8',...geometry);assert.equal(m.status,0,m.stderr);
  assert.deepEqual((await readdir(folder)).sort(),names);
  const manifest=JSON.parse(m.stdout);
  assert.deepEqual(manifest,{schemaVersion:1,scope:'opaque-srgb-palette-texture',paletteName:'PICO-8',order:'row-major-zero-based',
    layout:'grid',cellSize:8,columns:5,rows:4,width:40,height:32,unusedCells:4,
    entries:CLI_PICO8.map((hex,index)=>({index,hex,x:index%5*8,y:Math.floor(index/5)*8,width:8,height:8}))});
  assert.equal(run('--palette-texture-map','--palette','pico-8',...geometry).stdout,m.stdout);
  let result=run('--palette-texture','--palette','pico-8',...geometry,'-o',grid);assert.equal(result.status,0,result.stderr);
  assert.match(result.stdout,/40x32, 16 palette colors, 4 unused cells/);
  const bytes=await readFile(grid);assertRawPaletteTexture(independentlyDecodeStaticRgba(bytes),CLI_PICO8,5,8);
  assert.equal(run('--palette-texture','--palette','pico-8',...geometry,'-o',grid).status,1);assert.deepEqual(await readFile(grid),bytes);
  result=run('--palette-texture','--palette','pico-8','--texture-layout','horizontal','--texture-cell','1','-o',h);assert.equal(result.status,0,result.stderr);
  assertRawPaletteTexture(independentlyDecodeStaticRgba(await readFile(h)),CLI_PICO8,16,1);
  result=run('--palette-texture','--palette','pico-8','--texture-layout','vertical','--texture-cell','2','-o',v);assert.equal(result.status,0,result.stderr);
  assertRawPaletteTexture(independentlyDecodeStaticRgba(await readFile(v)),CLI_PICO8,1,2);
});
test('CLI palette texture maximum RGB332 strip exact, custom JSON/GPL/HEX/CSS input and palette name preserved',async t=>{
  const {folder}=await fixture(t),max=join(folder,'rgb332.png');
  const rgb332=Array.from({length:256},(_,i)=>'#'+[(i>>5&7)*255/7,(i>>2&7)*255/7,(i&3)*255/3].map(v=>Math.round(v).toString(16).padStart(2,'0')).join('').toUpperCase());
  let result=run('--palette-texture','--palette','rgb332','--texture-layout','horizontal','--texture-cell','32','-o',max);
  assert.equal(result.status,0,result.stderr);assertRawPaletteTexture(independentlyDecodeStaticRgba(await readFile(max)),rgb332,256,32);
  const colors=['#123456','#ABCDEF','#000000'];
  const fixtures=[
    ['named.json',JSON.stringify({schemaVersion:1,name:'JSON Night',colors}),'JSON Night'],
    ['named.gpl','GIMP Palette\nName: GPL Night\n#\n18 52 86\n171 205 239\n0 0 0\n','GPL Night'],
    ['plain.hex',colors.join('\n')+'\n','plain'],
    ['plain-css.css',':root {--a: #123456; --b: #ABCDEF; --c: #000000;}','plain-css']
  ];
  for(const [file,text,name] of fixtures){
    const input=join(folder,file),out=join(folder,file+'.png');await writeFile(input,text);
    const args=['--palette-file',input,'--texture-layout','grid','--texture-columns','2','--texture-cell','3'];
    const names=(await readdir(folder)).sort(),mapResult=run('--palette-texture-map',...args);assert.equal(mapResult.status,0,mapResult.stderr);
    const m=JSON.parse(mapResult.stdout);assert.equal(m.paletteName,name);assert.deepEqual(m.entries.map(e=>e.hex),colors);
    assert.deepEqual((await readdir(folder)).sort(),names);
    const r=run('--palette-texture',...args,'-o',out);assert.equal(r.status,0,r.stderr);
    assertRawPaletteTexture(independentlyDecodeStaticRgba(await readFile(out)),colors,2,3);
    assert.equal(await readFile(input,'utf8'),text);
  }
});
test('CLI palette texture strict palette-only operation, no inferred output or arbitrary writes, malformed/symlink/overwrite fails safely',async t=>{
  const {folder,input}=await fixture(t),output=join(folder,'out.png'),bad=join(folder,'bad.hex'),linked=join(folder,'linked.hex'),valid=join(folder,'valid.hex'),wrong=join(folder,'out.txt');
  await writeFile(bad,'invalid');await writeFile(valid,'#000000\n#FFFFFF\n');await symlink(valid,linked);
  const names=(await readdir(folder)).sort(),before=await readFile(input);
  for(const args of [
    ['--palette-texture'],['--palette-texture-map'],
    ['--palette-texture','--palette','pico-8'],['--palette-texture-map','--palette','pico-8','-o',output],
    ['--palette-texture','--palette','pico-8','-o',output,input],['--palette-texture-map','--palette','pico-8',input],
    ['--palette-texture','--palette','pico-8','--output-dir',folder],
    ['--palette-texture','--palette','pico-8','--palette-file',valid,'-o',output],
    ['--palette-texture-map','--palette','missing-palette'],['--palette-texture-map','--palette-file',bad],
    ['--palette-texture','--palette-file',linked,'-o',output],['--palette-texture','--palette','pico-8','-o',wrong],
    ['--palette-texture','--palette','pico-8','-o',input],['--palette-texture','--palette','pico-8','-o','https://example.invalid/x.png'],
    ['--palette-texture-map','--palette','pico-8','--texture-layout','circle'],
    ['--palette-texture-map','--palette','pico-8','--texture-cell','0'],
    ['--palette-texture-map','--palette','pico-8','--texture-cell','33'],
    ['--palette-texture-map','--palette','pico-8','--texture-columns','17'],
    ['--palette-texture-map','--palette','pico-8','--texture-layout','horizontal','--texture-columns','3'],
    ['--palette-texture-map','--palette','pico-8','--palette-texture'],
    ['--palette-texture-map','--palette','pico-8','--audit'],
    ['--palette-texture','--palette','pico-8','--format','indexed','-o',output],
    ['--texture-cell','1',input]
  ])assert.equal(run(...args).status,1,args.join(' '));
  assert.deepEqual((await readdir(folder)).sort(),names);assert.deepEqual(await readFile(input),before);
  assert.ok((await readdir(folder)).every(n=>!n.includes('.tmp')));
});

function independentlyCheckRawPadding(original,padded,padding,mode){
  assert.deepEqual([padded.width,padded.height],[original.width+2*padding,original.height+2*padding]);
  function coord(n,extent){return mode==='clamp'?Math.max(0,Math.min(extent-1,n-padding)):((n-padding)%extent+extent)%extent;}
  for(let y=0;y<padded.height;y++)for(let x=0;x<padded.width;x++){
    const a=(coord(y,original.height)*original.width+coord(x,original.width))*4,b=(y*padded.width+x)*4;
    assert.deepEqual(padded.data.subarray(b,b+4),original.data.subarray(a,a+4));
  }
}
test('CLI texture padding exact independent raw PNG RGBA including hidden alpha, indexed input, clamp/wrap and tiny source',async t=>{
  const {folder}=await fixture(t),rawInput=join(folder,'tile.v2.png'),indexed=join(folder,'indexed.png'),tiny=join(folder,'tiny.png');
  const width=5,height=3,data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)data.set([x*31+5,y*71+7,(x+y)*17+9,[0,1,2,128,255][(x+y)%5]],(y*width+x)*4);
  const original={width,height,data},raw=encodeRgbaPNG(original),idx=Buffer.from(await (await encodeIndexedPNG(original)).arrayBuffer());
  await writeFile(rawInput,raw);await writeFile(indexed,idx);
  for(const [padding,mode] of [[1,'clamp'],[2,'wrap'],[8,'clamp'],[8,'wrap']]){
    const args=['--pad-texture',String(padding),'--pad-mode',mode];
    const r=run(...args,rawInput,indexed);assert.equal(r.status,0,r.stderr);
    const suffix='.pad-'+padding+'px-'+mode+'.png',bytes=await readFile(join(folder,'tile.v2'+suffix));
    assert.deepEqual(bytes,await readFile(join(folder,'indexed'+suffix)));
    const decoded=independentlyDecodeStaticRgba(bytes);independentlyCheckRawPadding(original,decoded,padding,mode);
    assert.equal(decoded.width*decoded.height-width*height,(width+2*padding)*(height+2*padding)-width*height);
    assert.match(r.stdout,new RegExp((decoded.width*decoded.height-width*height)+' copied border pixels'));
    assert.equal(run(...args,rawInput).status,1);assert.deepEqual(await readFile(join(folder,'tile.v2'+suffix)),bytes);
  }
  const one={width:1,height:3,data:new Uint8ClampedArray([11,22,33,0,44,55,66,1,77,88,99,2])};
  const tinyBytes=encodeRgbaPNG(one);await writeFile(tiny,tinyBytes);
  const padded=run('--pad-texture','8','--pad-mode','wrap',tiny);assert.equal(padded.status,0,padded.stderr);
  independentlyCheckRawPadding(one,independentlyDecodeStaticRgba(await readFile(join(folder,'tiny.pad-8px-wrap.png'))),8,'wrap');
  assert.deepEqual(await readFile(rawInput),raw);assert.deepEqual(await readFile(indexed),idx);assert.deepEqual(await readFile(tiny),tinyBytes);
});
test('CLI texture padding default clamp, explicit output directory, entirely transparent hidden RGB retained',async t=>{
  const {folder,input}=await fixture(t),empty=join(folder,'hidden.png'),explicit=join(folder,'explicit.png');
  const original={width:2,height:2,data:new Uint8ClampedArray([1,2,3,0,4,5,6,0,7,8,9,0,10,11,12,0])};
  await writeFile(empty,encodeRgbaPNG(original));
  const r=run('--pad-texture','3','-o',explicit,empty);assert.equal(r.status,0,r.stderr);
  independentlyCheckRawPadding(original,independentlyDecodeStaticRgba(await readFile(explicit)),3,'clamp');
  const dir=join(folder,'results');await import('node:fs/promises').then(fs=>fs.mkdir(dir));
  const result=run('--pad-texture','2','--pad-mode','wrap','--output-dir',dir,empty,input);assert.equal(result.status,0,result.stderr);
  assert.deepEqual((await readdir(dir)).sort(),['hidden.pad-2px-wrap.png','input.pad-2px-wrap.png']);
  independentlyCheckRawPadding(original,independentlyDecodeStaticRgba(await readFile(join(dir,'hidden.pad-2px-wrap.png'))),2,'wrap');
});
test('CLI texture padding rejects conflicting flags, malformed/animated/symlink/oversized padded assets and output collisions',async t=>{
  const {folder,input}=await fixture(t),bad=join(folder,'bad.png'),linked=join(folder,'linked.png'),large=join(folder,'large.png'),wide=join(folder,'wide.png'),animated=join(folder,'animated.png'),out=join(folder,'out.png');
  const before=await readFile(input);await writeFile(bad,'invalid');await symlink(input,linked);
  await writeFile(large,encodeRgbaPNG({width:2000,height:2000,data:new Uint8ClampedArray(4_000_000*4)}));
  await writeFile(wide,encodeRgbaPNG({width:8192,height:1,data:new Uint8ClampedArray(8192*4)}));
  await writeFile(animated,png(1,1,8,6,[0,1,2,3,255],[chunk('acTL',Buffer.from([0,0,0,2,0,0,0,0]))]));
  const flags=['--pad-texture','1'];
  for(const args of [
    ['--pad-mode','wrap',input],['--pad-texture','0',input],['--pad-texture','9',input],['--pad-texture','1.5',input],
    [...flags],[...flags,'--pad-mode','mirror',input],[...flags,'--audit',input],[...flags,'--tile-audit',input],
    [...flags,'--upscale','2',input],[...flags,'--outline','1','--outline-color','#C7F31B',input],
    [...flags,'--palette','pico-8',input],[...flags,'--format','indexed',input],[...flags,'--slice','1x1',input],
    [...flags,'--atlas',input],[...flags,'-o',input,input],[...flags,'-o',out,input,bad],
    [...flags,input,input],[...flags,'--output-dir',folder,'-o',out,input],[...flags,'https://example.invalid/a.png']
  ])assert.equal(run(...args).status,1,args.join(' '));
  assert.ok(!(await readdir(folder)).includes('out.png'));
  const result=run(...flags,bad,linked,large,wide,animated,input);assert.equal(result.status,1);
  assert.match(result.stderr,/Invalid PNG signature/);assert.match(result.stderr,/Not a regular file/);assert.match(result.stderr,/4 MP/);assert.match(result.stderr,/8,192 px/);assert.match(result.stderr,/Animated PNG/);
  for(const stem of ['bad','linked','large','wide','animated'])assert.ok(!(await readdir(folder)).includes(stem+'.pad-1px-clamp.png'));
  assert.ok((await readdir(folder)).includes('input.pad-1px-clamp.png'));assert.deepEqual(await readFile(input),before);
  assert.ok((await readdir(folder)).every(n=>!n.includes('.tmp')));
});

const orderKnown=['#FFFFFF','#00FF00','#0000FF','#FF0000','#000000','#777777','#FFFF00','#FF00FF','#00FFFF'];
const orderExpected={
  'luminance-asc':['#000000','#0000FF','#777777','#FF0000','#FF00FF','#00FF00','#00FFFF','#FFFF00','#FFFFFF'],
  'luminance-desc':['#FFFFFF','#FFFF00','#00FFFF','#00FF00','#FF00FF','#FF0000','#777777','#0000FF','#000000'],
  hue:['#000000','#777777','#FFFFFF','#FF0000','#FFFF00','#00FF00','#00FFFF','#0000FF','#FF00FF'],
  rgb:['#000000','#0000FF','#00FF00','#00FFFF','#777777','#FF0000','#FF00FF','#FFFF00','#FFFFFF'],
  reverse:[...orderKnown].reverse()
};
test('CLI palette order every method exact independently known RGB, reversible index mapping and no map writes',async t=>{
  const {folder}=await fixture(t),input=join(folder,'known.json');
  const text=JSON.stringify({schemaVersion:1,name:'Known Colors',colors:orderKnown});await writeFile(input,text);
  for(const [method,expected] of Object.entries(orderExpected)){
    const before=(await readdir(folder)).sort();const map=run('--palette-order-map',method,'--palette-file',input);
    assert.equal(map.status,0,map.stderr);assert.deepEqual((await readdir(folder)).sort(),before);
    assert.equal(run('--palette-order-map',method,'--palette-file',input).stdout,map.stdout);
    assert.deepEqual(JSON.parse(map.stdout),{schemaVersion:1,scope:'palette-color-order-only',indexBase:0,sourceName:'Known Colors',outputName:'Known Colors Ordered',method,originalColors:orderKnown,orderedColors:expected,moved:orderKnown.filter((hex,i)=>hex!==expected[i]).length,mapping:orderKnown.map((hex,oldIndex)=>({oldIndex,newIndex:expected.indexOf(hex),hex}))});
    const out=join(folder,method+'.json'),result=run('--palette-order',method,'--palette-file',input,'-o',out);
    assert.equal(result.status,0,result.stderr);assert.deepEqual(JSON.parse(await readFile(out,'utf8')),{schemaVersion:1,name:'Known Colors Ordered',colors:expected});assert.equal(await readFile(input,'utf8'),text);
  }
});
test('CLI palette order validates all input formats and independently parses exact output formats, 256 colors and built-in source',async t=>{
  const {folder}=await fixture(t);const expected=['#FFFFFF','#123456','#000000'];
  const fixtures=[
    ['source.gpl','GIMP Palette\nName: My GPL\n#\n0 0 0\n18 52 86\n255 255 255\n','My GPL','gpl'],
    ['source.hex','#000000\n#123456\n#FFFFFF\n','source','hex'],
    ['source.txt','#000000\n#123456\n#FFFFFF\n','source','txt'],
    ['source.css',':root {--a:#000000;--b:#123456;--c:#FFFFFF;}','source','css']
  ];
  for(const [file,text,name,ext] of fixtures){
    const input=join(folder,file),out=join(folder,'ordered.'+ext);await writeFile(input,text);
    const r=run('--palette-order','reverse','--palette-file',input,'-o',out);assert.equal(r.status,0,r.stderr);
    const content=await readFile(out,'utf8');const parsed=ext==='gpl'?content.split('\n').filter(line=>/^\d+\s+\d+\s+\d+/.test(line)).map(line=>'#'+line.match(/^\d+\s+\d+\s+\d+/)[0].split(/\s+/).map(v=>Number(v).toString(16).padStart(2,'0')).join('').toUpperCase()):[...content.matchAll(/#[0-9A-F]{6}\b/g)].map(m=>m[0]);
    assert.deepEqual(parsed,expected);const map=JSON.parse(run('--palette-order-map','reverse','--palette-file',input).stdout);assert.equal(map.sourceName,name);assert.deepEqual(map.orderedColors,expected);assert.equal(await readFile(input,'utf8'),text);
  }
  const max=join(folder,'max.hex'),out=join(folder,'max-ordered.hex');const colors=Array.from({length:256},(_,i)=>'#'+i.toString(16).padStart(2,'0').toUpperCase()+'0102');await writeFile(max,colors.join('\n'));
  const r=run('--palette-order','reverse','--palette-file',max,'-o',out);assert.equal(r.status,0,r.stderr);assert.deepEqual((await readFile(out,'utf8')).split('\n').filter(l=>/^#/.test(l)),[...colors].reverse());
  const built=run('--palette-order-map','reverse','--palette','pico-8');assert.equal(built.status,0,built.stderr);const map=JSON.parse(built.stdout);assert.equal(map.sourceName,'PICO-8');assert.deepEqual(map.originalColors,CLI_PICO8);assert.deepEqual(map.orderedColors,[...CLI_PICO8].reverse());
});
test('CLI palette order rejects ambiguous modes, invalid methods/inputs, output collisions and map writes without changing files',async t=>{
  const {folder,input}=await fixture(t),valid=join(folder,'valid.hex'),bad=join(folder,'bad.hex'),linked=join(folder,'linked.hex'),output=join(folder,'fresh.hex'),invalidUTF=join(folder,'invalid-utf.hex'),existing=join(folder,'existing.css');
  await writeFile(valid,'#000000\n#FFFFFF\n');await writeFile(bad,'#000000\n#000000\n');await writeFile(invalidUTF,Buffer.from([255,254,255]));await writeFile(existing,'do not overwrite');await symlink(valid,linked);
  const names=(await readdir(folder)).sort(),original=await readFile(valid),pngBefore=await readFile(input);
  for(const args of [
    ['--palette-order'],['--palette-order-map','reverse'],['--palette-order','reverse','--palette','pico-8'],['--palette-order-map','unknown','--palette','pico-8'],
    ['--palette-order-map','reverse','--palette','pico-8','-o',output],['--palette-order','reverse','--palette','pico-8','-o',output,input],
    ['--palette-order-map','reverse','--palette-file',bad],['--palette-order-map','reverse','--palette-file',invalidUTF],['--palette-order-map','reverse','--palette-file',linked],
    ['--palette-order-map','reverse','--palette-file',valid,'--palette','pico-8'],['--palette-order','reverse','--palette-file',valid,'-o',valid],
    ['--palette-order','reverse','--palette-file',valid,'-o',existing],['--palette-order','reverse','--palette-file',valid,'-o',join(folder,'missing','new.hex')],
    ['--palette-order','reverse','--palette-file',valid,'-o',input],['--palette-order','reverse','--palette-file',valid,'-o','https://example.invalid/out.hex'],
    ['--palette-order','reverse','--palette','pico-8','--output-dir',folder],['--palette-order-map','reverse','--palette','pico-8','--format','indexed'],
    ['--palette-order-map','reverse','--palette','pico-8','--palette-order','rgb'],['--palette-order-map','reverse','--palette','pico-8','--audit'],
    ['--palette-order-map','reverse','--palette','pico-8','--palette-texture-map'],['--palette-order-map','reverse','--palette','pico-8','--texture-cell','2']
  ])assert.equal(run(...args).status,1,args.join(' '));
  assert.deepEqual((await readdir(folder)).sort(),names);assert.deepEqual(await readFile(valid),original);assert.deepEqual(await readFile(input),pngBefore);assert.equal(await readFile(existing,'utf8'),'do not overwrite');
});

test('CLI RGB pack exact raw decoded channel bytes, low/hidden alpha, constants/inversion, independent PNG and readonly deterministic map',async t=>{
  const {folder}=await fixture(t),r=join(folder,'red-mask.png'),g=join(folder,'alpha-mask.png'),out=join(folder,'orm.png');
  const opaque=new Uint8ClampedArray([10,20,30,255,40,50,60,255,70,80,90,255,100,110,120,255,130,140,150,255,160,170,180,255]);
  const alpha=new Uint8ClampedArray([250,240,230,0,210,200,190,1,180,170,160,128,150,140,130,254,120,110,100,255,90,80,70,15]);
  const a=encodeRgbaPNG({width:3,height:2,data:opaque}),b=encodeRgbaPNG({width:3,height:2,data:alpha});await writeFile(r,a);await writeFile(g,b);
  const lanes=['--red-file',r,'--red-channel','green','--green-file',g,'--green-channel','alpha','--green-invert','--blue-value','200','--blue-invert'];
  const names=(await readdir(folder)).sort(),map=run('--pack-rgb-map',...lanes);assert.equal(map.status,0,map.stderr);assert.deepEqual((await readdir(folder)).sort(),names);assert.equal(run('--pack-rgb-map',...lanes).stdout,map.stdout);
  assert.deepEqual(JSON.parse(map.stdout),{schemaVersion:1,scope:'decoded-local-rgb-mask-pack',width:3,height:2,alpha:255,lanes:[{output:'red',mode:'image',sourceName:'red-mask.png',sourceChannel:'green',invert:false},{output:'green',mode:'image',sourceName:'alpha-mask.png',sourceChannel:'alpha',invert:true},{output:'blue',mode:'constant',value:200,invert:true,finalValue:55}]});
  const result=run('--pack-rgb',...lanes,'-o',out);assert.equal(result.status,0,result.stderr);
  const decoded=independentlyDecodeStaticRgba(await readFile(out));assert.deepEqual([decoded.width,decoded.height],[3,2]);
  const expected=[];for(let i=0;i<opaque.length;i+=4)expected.push(opaque[i+1],255-alpha[i+3],55,255);assert.deepEqual([...decoded.data],expected);
  assert.deepEqual(await readFile(r),a);assert.deepEqual(await readFile(g),b);
});
test('CLI RGB pack transparent true indexed PNG alpha lane and same-file raw RGB lanes preserve exact channel mapping',async t=>{
  const {folder}=await fixture(t),indexed=join(folder,'indexed.png'),opaquePath=join(folder,'opaque.png'),out=join(folder,'indexed-packed.png');
  const hidden=new Uint8ClampedArray([5,6,7,0,10,11,12,1,20,21,22,128,30,31,32,255]);
  await writeFile(indexed,new Uint8Array(await (await encodeIndexedPNG({width:2,height:2,data:hidden})).arrayBuffer()));
  const opaque=new Uint8ClampedArray([12,34,56,255,78,90,12,255,34,56,78,255,90,12,34,255]);await writeFile(opaquePath,encodeRgbaPNG({width:2,height:2,data:opaque}));
  const args=['--red-file',indexed,'--red-channel','alpha','--green-file',opaquePath,'--green-channel','red','--blue-file',opaquePath,'--blue-channel','blue','--blue-invert'];
  const result=run('--pack-rgb',...args,'-o',out);assert.equal(result.status,0,result.stderr);
  const bytes=independentlyDecodeStaticRgba(await readFile(out));assert.deepEqual([bytes.width,bytes.height],[2,2]);
  const expected=[];for(let i=0;i<hidden.length;i+=4)expected.push(hidden[i+3],opaque[i],255-opaque[i+2],255);assert.deepEqual([...bytes.data],expected);
});
test('CLI RGB pack fails closed for opacity, malformed/animated/linked/oversized/mismatched PNGs, strict lanes and output collisions',async t=>{
  const {folder,input}=await fixture(t),opaque=join(folder,'opaque.png'),mismatch=join(folder,'mismatch.png'),animated=join(folder,'animated.png'),bad=join(folder,'bad.png'),linked=join(folder,'linked.png'),large=join(folder,'large.png'),out=join(folder,'out.png');
  await writeFile(opaque,encodeRgbaPNG({width:3,height:2,data:new Uint8ClampedArray(24).fill(255)}));
  await writeFile(mismatch,encodeRgbaPNG({width:2,height:2,data:new Uint8ClampedArray(16).fill(255)}));
  await writeFile(animated,await readFile(fileURLToPath(new URL('./fixtures/animations/original-alpha.apng',import.meta.url))));await writeFile(bad,'not png');await symlink(input,linked);await writeFile(large,Buffer.alloc(8*1024*1024+1));
  const base=['--red-file',opaque,'--red-channel','green','--green-value','64','--blue-value','0'];
  const before=(await readdir(folder)).sort(),original=await readFile(input);
  for(const args of [
    ['--pack-rgb'],['--pack-rgb-map',...base,'-o',out],['--pack-rgb',...base],['--pack-rgb',...base,'-o',out,input],
    ['--pack-rgb-map','--red-value','0','--green-value','1','--blue-value','2'],['--pack-rgb-map','--red-file',opaque,'--green-value','0','--blue-value','0'],
    ['--pack-rgb-map',...base,'--red-value','1'],['--pack-rgb-map',...base,'--green-channel','red'],['--pack-rgb-map','--red-file',input,'--red-channel','blue','--green-value','0','--blue-value','0'],
    ['--pack-rgb-map','--red-file',opaque,'--red-channel','unknown','--green-value','0','--blue-value','0'],
    ['--pack-rgb-map','--red-file',opaque,'--red-channel','red','--green-value','256','--blue-value','0'],
    ['--pack-rgb-map','--red-file',opaque,'--red-channel','red','--green-value','1.5','--blue-value','0'],
    ...[animated,bad,linked,large].map(file=>['--pack-rgb-map','--red-file',file,'--red-channel','alpha','--green-value','0','--blue-value','0']),
    ['--pack-rgb','--red-file',opaque,'--red-channel','red','--green-file',mismatch,'--green-channel','red','--blue-value','0','-o',out],
    ['--pack-rgb',...base,'-o',opaque],['--pack-rgb',...base,'-o',input],['--pack-rgb',...base,'-o',join(folder,'wrong.zip')],['--pack-rgb',...base,'-o',join(folder,'missing','x.png')],
    ['--pack-rgb',...base,'-o','https://example.invalid/x.png'],['--pack-rgb',...base,'--output-dir',folder],['--pack-rgb-map',...base,'--audit'],['--pack-rgb-map',...base,'--pack-rgb'],['--pack-rgb-map',...base,'--palette','pico-8'],['--red-value','1',input]
  ])assert.equal(run(...args).status,1,args.join(' '));
  assert.deepEqual((await readdir(folder)).sort(),before);assert.deepEqual(await readFile(input),original);
});

const extractExpected=(data,channel,invert=false)=>Array.from(data).filter((_,i)=>i%4===channel).flatMap(v=>{const b=invert?255-v:v;return [b,b,b,255];});
test('CLI raw channel extraction exact PNG bytes and canonical selected ZIP/manifest, independent CRC and pack roundtrip',async t=>{
  const {folder}=await fixture(t),src=join(folder,'packed.png'),out=join(folder,'channels.zip'),single=join(folder,'green.png');
  const rgba=new Uint8ClampedArray([10,20,30,255,40,50,60,255,70,80,90,255,100,110,120,255,130,140,150,255,160,170,180,255]);
  const original=encodeRgbaPNG({width:3,height:2,data:rgba});await writeFile(src,original);
  // Input selection order may differ; the archive is always canonical R,G,B,A.
  const result=run('--extract-channels','alpha,blue,red,green','--invert-channels','blue','-o',out,src);assert.equal(result.status,0,result.stderr);
  const entries=independentlyReadStoredZip(await readFile(out));
  const names=['packed-red.png','packed-green.png','packed-blue-inverted.png','packed-alpha.png'];
  assert.deepEqual([...entries.keys()],[...names,'channels.json']);
  const manifest=JSON.parse(entries.get('channels.json').toString());assert.deepEqual(manifest,{schemaVersion:1,scope:'decoded-local-rgba-mask-extract',sourceName:'packed.png',width:3,height:2,outputAlpha:255,channels:['red','green','blue','alpha'].map((sourceChannel,i)=>({sourceChannel,invert:i===2,filename:names[i]}))});
  for(let i=0;i<4;i++){
    const decoded=independentlyDecodeStaticRgba(entries.get(names[i]));assert.deepEqual([decoded.width,decoded.height],[3,2]);assert.deepEqual([...decoded.data],extractExpected(rgba,i,i===2));
  }
  const only=run('--extract-channels','green','--invert-channels','green','-o',single,src);assert.equal(only.status,0,only.stderr);assert.deepEqual([...independentlyDecodeStaticRgba(await readFile(single)).data],extractExpected(rgba,1,true));
  // Repack the three actual extracted PNGs with inverse blue, recovering every original byte.
  for(const name of names.slice(0,3))await writeFile(join(folder,name),entries.get(name));
  const roundtrip=join(folder,'roundtrip.png'),packed=run('--pack-rgb','--red-file',join(folder,names[0]),'--red-channel','red','--green-file',join(folder,names[1]),'--green-channel','red','--blue-file',join(folder,names[2]),'--blue-channel','red','--blue-invert','-o',roundtrip);
  assert.equal(packed.status,0,packed.stderr);assert.deepEqual([...independentlyDecodeStaticRgba(await readFile(roundtrip)).data],[...rgba]);assert.deepEqual(await readFile(src),original);
});
test('CLI exact raw true indexed and RGBA alpha-only extraction including fully transparent hidden and low alpha',async t=>{
  const {folder}=await fixture(t),raw=new Uint8ClampedArray([250,240,230,0,210,200,190,1,180,170,160,128,150,140,130,254,120,110,100,255,90,80,70,15]);
  const rgba=join(folder,'transparent.png'),indexed=join(folder,'indexed.png'),single=join(folder,'alpha.png'),zip=join(folder,'alpha-inverted.zip');
  await writeFile(rgba,encodeRgbaPNG({width:3,height:2,data:raw}));await writeFile(indexed,new Uint8Array(await (await encodeIndexedPNG({width:3,height:2,data:raw})).arrayBuffer()));
  const a=run('--extract-channels','alpha','-o',single,rgba);assert.equal(a.status,0,a.stderr);assert.deepEqual([...independentlyDecodeStaticRgba(await readFile(single)).data],extractExpected(raw,3));
  const b=run('--extract-channels','alpha','--invert-channels','alpha','-o',zip,indexed);assert.equal(b.status,0,b.stderr);const entries=independentlyReadStoredZip(await readFile(zip));
  assert.deepEqual([...entries.keys()],['indexed-alpha-inverted.png','channels.json']);assert.deepEqual([...independentlyDecodeStaticRgba(entries.get('indexed-alpha-inverted.png')).data],extractExpected(raw,3,true));
});
test('CLI raw extraction rejects invalid lists, malformed/animated/linked/oversized PNG, nonopaque RGB, conflicting modes and output collisions',async t=>{
  const {folder,input}=await fixture(t),opaque=join(folder,'opaque.png'),bad=join(folder,'bad.png'),linked=join(folder,'linked.png'),animated=join(folder,'animated.png'),oversize=join(folder,'oversize.png'),out=join(folder,'fresh.zip');
  await writeFile(opaque,encodeRgbaPNG({width:3,height:2,data:new Uint8ClampedArray(24).fill(255)}));await writeFile(bad,'bad PNG');await symlink(opaque,linked);await writeFile(animated,await readFile(fileURLToPath(new URL('./fixtures/animations/original-alpha.apng',import.meta.url))));await writeFile(oversize,Buffer.alloc(8*1024*1024+1));
  const names=(await readdir(folder)).sort(),before=await readFile(input);
  for(const args of [
    ['--extract-channels','red','-o',out],['--extract-channels','red',opaque],['--extract-channels','red','-o',out,opaque,input],
    ['--extract-channels','red,red','-o',out,opaque],['--extract-channels','red,','-o',out,opaque],['--extract-channels','foo','-o',out,opaque],
    ['--extract-channels','red','--invert-channels','alpha','-o',out,opaque],['--extract-channels','red','--invert-channels','red,red','-o',out,opaque],
    ['--extract-channels','red,green','-o',join(folder,'multi.png'),opaque],['--extract-channels','red','-o',join(folder,'wrong.txt'),opaque],
    ['--extract-channels','red','-o',out,input],['--extract-channels','alpha,red','-o',out,input],
    ...[bad,linked,animated,oversize].map(file=>['--extract-channels','alpha','-o',out,file]),
    ['--extract-channels','alpha','-o',input,input],['--extract-channels','red','-o',opaque,opaque],['--extract-channels','red','-o',join(folder,'no-dir','out.png'),opaque],
    ['--extract-channels','alpha','-o','https://example.invalid/masks.zip',input],['--extract-channels','red','--output-dir',folder,opaque],
    ['--extract-channels','red','--pack-rgb','-o',out,opaque],['--extract-channels','red','--audit','-o',out,opaque],['--extract-channels','red','--format','indexed','-o',out,opaque],['--invert-channels','red',opaque]
  ])assert.equal(run(...args).status,1,args.join(' '));
  assert.deepEqual((await readdir(folder)).sort(),names);assert.deepEqual(await readFile(input),before);assert.ok((await readdir(folder)).every(n=>!n.includes('.tmp')));
});

test('CLI sprite pivots exact independent row-major raw grid geometry and override map; deterministic stdout and no writes',async t=>{
  const {folder}=await fixture(t),input=join(folder,'sheet.png'),override=join(folder,'overrides.json');
  const image={width:11,height:9,data:new Uint8ClampedArray(11*9*4)};const bytes=encodeRgbaPNG(image);await writeFile(input,bytes);
  const overrideText=JSON.stringify({schemaVersion:1,overrides:[{frameIndex:2,x:2,y:0}]});await writeFile(override,overrideText);
  const args=['--sprite-pivots','3x2','--offset-x','1','--offset-y','2','--spacing-x','1','--spacing-y','2','--pivot-anchor','bottom-center','--pivot-overrides',override,input];
  const before=(await readdir(folder)).sort(),result=run(...args);assert.equal(result.status,0,result.stderr);assert.equal(run(...args).stdout,result.stdout);
  const map=JSON.parse(result.stdout);assert.deepEqual(map,{schemaVersion:1,scope:'sprite-complete-frame-pivots',coordinateSystem:'zero-based integer pixel-center indices; top-left origin; original untrimmed complete frames',order:'row-major; frameIndex zero-based, frameNumber one-based',sheet:{width:11,height:9},grid:{frameWidth:3,frameHeight:2,offsetX:1,offsetY:2,spacingX:1,spacingY:2,columns:2,rows:2,remainderRight:3,remainderBottom:1},sharedPreset:'bottom-center',sharedPivot:{x:1,y:1},overrideCount:1,frames:[
    {frameIndex:0,frameNumber:1,filename:'frame-0001.png',row:0,column:0,rect:{x:1,y:2,width:3,height:2},pivot:{x:1,y:1},sheetPivot:{x:2,y:3},overridden:false},
    {frameIndex:1,frameNumber:2,filename:'frame-0002.png',row:0,column:1,rect:{x:5,y:2,width:3,height:2},pivot:{x:1,y:1},sheetPivot:{x:6,y:3},overridden:false},
    {frameIndex:2,frameNumber:3,filename:'frame-0003.png',row:1,column:0,rect:{x:1,y:6,width:3,height:2},pivot:{x:2,y:0},sheetPivot:{x:3,y:6},overridden:true},
    {frameIndex:3,frameNumber:4,filename:'frame-0004.png',row:1,column:1,rect:{x:5,y:6,width:3,height:2},pivot:{x:1,y:1},sheetPivot:{x:6,y:7},overridden:false}]});
  assert.deepEqual((await readdir(folder)).sort(),before);assert.deepEqual(await readFile(input),bytes);assert.equal(await readFile(override,'utf8'),overrideText);
});
test('CLI sprite pivots nine anchors, default center, raw indexed geometry and exact 512 complete-frame bound',async t=>{
  const {folder}=await fixture(t),raw=join(folder,'raw.png'),indexed=join(folder,'indexed.png'),max=join(folder,'max.png'),over=join(folder,'over.png');
  await writeFile(raw,encodeRgbaPNG({width:4,height:6,data:new Uint8ClampedArray(4*6*4)}));
  await writeFile(indexed,new Uint8Array(await (await encodeIndexedPNG({width:4,height:6,data:new Uint8ClampedArray(4*6*4)})).arrayBuffer()));
  const anchors={'top-left':[0,0],'top-center':[1,0],'top-right':[3,0],'center-left':[0,2],center:[1,2],'center-right':[3,2],'bottom-left':[0,5],'bottom-center':[1,5],'bottom-right':[3,5]};
  for(const [anchor,expected] of Object.entries(anchors)){const result=run('--sprite-pivots','4x6','--pivot-anchor',anchor,indexed);assert.equal(result.status,0,result.stderr);const map=JSON.parse(result.stdout);assert.deepEqual([map.sharedPivot.x,map.sharedPivot.y],expected);assert.deepEqual(map.frames[0].pivot,map.sharedPivot);}
  const result=run('--sprite-pivots','4x6',raw);assert.equal(result.status,0,result.stderr);assert.equal(JSON.parse(result.stdout).sharedPreset,'center');
  await writeFile(max,encodeRgbaPNG({width:512,height:1,data:new Uint8ClampedArray(512*4)}));await writeFile(over,encodeRgbaPNG({width:513,height:1,data:new Uint8ClampedArray(513*4)}));
  const limit=run('--sprite-pivots','1x1',max);assert.equal(limit.status,0,limit.stderr);const frames=JSON.parse(limit.stdout).frames;assert.equal(frames.length,512);assert.deepEqual(frames[511].sheetPivot,{x:511,y:0});assert.equal(run('--sprite-pivots','1x1',over).status,1);
});
test('CLI sprite pivots rejects malformed override schema/UTF-8/bounds/duplicates/symlink and invalid modes/archive writes/PNG before any output',async t=>{
  const {folder,input}=await fixture(t),bad=join(folder,'bad.png'),linked=join(folder,'linked.png'),animated=join(folder,'animated.png'),valid=join(folder,'valid.json'),link=join(folder,'linked.json'),oversize=join(folder,'large.json'),utf=join(folder,'utf.json'),output=join(folder,'must-not-exist.json');
  await writeFile(bad,'not PNG');await symlink(input,linked);await writeFile(animated,await readFile(fileURLToPath(new URL('./fixtures/animations/original-alpha.apng',import.meta.url))));
  await writeFile(valid,JSON.stringify({schemaVersion:1,overrides:[]}));await symlink(valid,link);await writeFile(oversize,Buffer.alloc(64*1024+1));await writeFile(utf,Buffer.from([255,254]));
  const invalid=[null,[],{schemaVersion:2,overrides:[]},{schemaVersion:1,overrides:[],unknown:1},{schemaVersion:1,overrides:{}},
    {schemaVersion:1,overrides:[{frameIndex:0,x:0,y:0,extra:true}]},{schemaVersion:1,overrides:[{frameIndex:0,x:0}]},{schemaVersion:1,overrides:[{frameIndex:'0',x:0,y:0}]},
    {schemaVersion:1,overrides:[{frameIndex:0,x:1.5,y:0}]},{schemaVersion:1,overrides:[{frameIndex:0,x:3,y:0}]},{schemaVersion:1,overrides:[{frameIndex:0,x:0,y:-1}]},
    {schemaVersion:1,overrides:[{frameIndex:1,x:0,y:0}]},{schemaVersion:1,overrides:[{frameIndex:0,x:0,y:0},{frameIndex:0,x:1,y:0}]},
    {schemaVersion:1,overrides:Array.from({length:513},(_,frameIndex)=>({frameIndex,x:0,y:0}))}];
  for(const [i,value] of invalid.entries()){const path=join(folder,`invalid-${i}.json`);await writeFile(path,JSON.stringify(value));const result=run('--sprite-pivots','3x2','--pivot-overrides',path,input);assert.equal(result.status,1,JSON.stringify(value));assert.equal(result.stdout,'');}
  const names=(await readdir(folder)).sort(),original=await readFile(input);
  for(const args of [
    ['--sprite-pivots','3x2'],['--sprite-pivots','3x2',input,bad],['--sprite-pivots','0x2',input],['--sprite-pivots','3x2','--pivot-anchor','invalid',input],
    ['--sprite-pivots','3x2','--offset-x','5',input],... [bad,linked,animated].map(p=>['--sprite-pivots','3x2',p]),
    ...[link,oversize,utf,bad].map(p=>['--sprite-pivots','3x2','--pivot-overrides',p,input]),
    ['--sprite-pivots','3x2','-o',output,input],['--sprite-pivots','3x2','--output-dir',folder,input],['--sprite-pivots','3x2','--slice','3x2',input],
    ['--sprite-pivots','3x2','--animate','3x2',input],['--sprite-pivots','3x2','--audit',input],['--sprite-pivots','3x2','--palette','pico-8',input],['--pivot-anchor','center',input],['--pivot-overrides',valid,input]
  ]){const result=run(...args);assert.equal(result.status,1,args.join(' '));assert.equal(result.stdout,'');}
  assert.deepEqual((await readdir(folder)).sort(),names);assert.deepEqual(await readFile(input),original);
});

test('CLI sprite hitboxes exact independent row-major raw geometry, explicit none and rectangle overrides, deterministic read-only JSON',async t=>{
  const {folder}=await fixture(t),input=join(folder,'sheet.png'),override=join(folder,'overrides.json');
  const bytes=encodeRgbaPNG({width:11,height:9,data:new Uint8ClampedArray(11*9*4)});await writeFile(input,bytes);
  const overrideText=JSON.stringify({schemaVersion:1,overrides:[{frameIndex:1,hitbox:null},{frameIndex:2,hitbox:{x:1,y:1,width:2,height:1}}]});await writeFile(override,overrideText);
  const args=['--sprite-hitboxes','3x2','--offset-x','1','--offset-y','2','--spacing-x','1','--spacing-y','2','--hitbox-default','full-frame','--hitbox-overrides',override,input];
  const before=(await readdir(folder)).sort(),result=run(...args);assert.equal(result.status,0,result.stderr);assert.equal(run(...args).stdout,result.stdout);
  const full={x:0,y:0,width:3,height:2},selected={x:1,y:1,width:2,height:1};
  assert.deepEqual(JSON.parse(result.stdout),{schemaVersion:1,scope:'sprite-complete-frame-hitboxes',coordinateSystem:'zero-based integer pixel edges; top-left origin; original untrimmed complete frames; right and bottom exclusive',order:'row-major; frameIndex zero-based, frameNumber one-based',sheet:{width:11,height:9},grid:{frameWidth:3,frameHeight:2,offsetX:1,offsetY:2,spacingX:1,spacingY:2,columns:2,rows:2,remainderRight:3,remainderBottom:1},sharedPreset:'full-frame',sharedHitbox:full,overrideCount:2,frames:[
    {frameIndex:0,frameNumber:1,filename:'frame-0001.png',row:0,column:0,rect:{x:1,y:2,width:3,height:2},hitbox:full,sheetHitbox:{x:1,y:2,width:3,height:2},overridden:false},
    {frameIndex:1,frameNumber:2,filename:'frame-0002.png',row:0,column:1,rect:{x:5,y:2,width:3,height:2},hitbox:null,sheetHitbox:null,overridden:true},
    {frameIndex:2,frameNumber:3,filename:'frame-0003.png',row:1,column:0,rect:{x:1,y:6,width:3,height:2},hitbox:selected,sheetHitbox:{x:2,y:7,width:2,height:1},overridden:true},
    {frameIndex:3,frameNumber:4,filename:'frame-0004.png',row:1,column:1,rect:{x:5,y:6,width:3,height:2},hitbox:full,sheetHitbox:{x:5,y:6,width:3,height:2},overridden:false}]});
  assert.deepEqual((await readdir(folder)).sort(),before);assert.deepEqual(await readFile(input),bytes);assert.equal(await readFile(override,'utf8'),overrideText);
});
test('CLI sprite hitboxes default none, exact 512 raw indexed complete frames and explicit shared full frame',async t=>{
  const {folder}=await fixture(t),indexed=join(folder,'indexed.png'),over=join(folder,'over.png');
  await writeFile(indexed,new Uint8Array(await (await encodeIndexedPNG({width:512,height:1,data:new Uint8ClampedArray(512*4)})).arrayBuffer()));await writeFile(over,encodeRgbaPNG({width:513,height:1,data:new Uint8ClampedArray(513*4)}));
  const none=run('--sprite-hitboxes','1x1',indexed);assert.equal(none.status,0,none.stderr);const map=JSON.parse(none.stdout);assert.equal(map.sharedPreset,'none');assert.equal(map.sharedHitbox,null);assert.equal(map.frames.length,512);assert.ok(map.frames.every(f=>f.hitbox===null&&f.sheetHitbox===null&&!f.overridden));
  const full=run('--sprite-hitboxes','1x1','--hitbox-default','full-frame',indexed);assert.equal(full.status,0,full.stderr);assert.deepEqual(JSON.parse(full.stdout).frames[511].sheetHitbox,{x:511,y:0,width:1,height:1});
  const invalid=run('--sprite-hitboxes','1x1',over);assert.equal(invalid.status,1);assert.equal(invalid.stdout,'');
});
test('CLI hitboxes rejects malformed overrides, rectangle schema/bounds, duplicate indices, invalid sources and mode/output conflicts',async t=>{
  const {folder,input}=await fixture(t),bad=join(folder,'bad.png'),linked=join(folder,'linked.png'),animated=join(folder,'animated.png'),valid=join(folder,'valid.json'),link=join(folder,'linked.json'),oversize=join(folder,'large.json'),utf=join(folder,'utf.json'),output=join(folder,'must-not-exist.json');
  await writeFile(bad,'not PNG');await symlink(input,linked);await writeFile(animated,await readFile(fileURLToPath(new URL('./fixtures/animations/original-alpha.apng',import.meta.url))));
  await writeFile(valid,JSON.stringify({schemaVersion:1,overrides:[]}));await symlink(valid,link);await writeFile(oversize,Buffer.alloc(64*1024+1));await writeFile(utf,Buffer.from([255,254]));
  const rect={x:0,y:0,width:1,height:1},invalid=[null,[],{schemaVersion:2,overrides:[]},{schemaVersion:1,overrides:[],unknown:1},{schemaVersion:1,overrides:{}},
    ...[{frameIndex:0},{frameIndex:0,hitbox:null,extra:true},{frameIndex:'0',hitbox:null},{frameIndex:1,hitbox:null},{frameIndex:0,hitbox:[]},{frameIndex:0,hitbox:{...rect,extra:1}},{frameIndex:0,hitbox:{...rect,x:0.5}},{frameIndex:0,hitbox:{...rect,x:-1}},{frameIndex:0,hitbox:{...rect,width:0}},{frameIndex:0,hitbox:{...rect,x:2,width:2}},{frameIndex:0,hitbox:{...rect,y:1,height:2}}].map(e=>({schemaVersion:1,overrides:[e]})),
    {schemaVersion:1,overrides:[{frameIndex:0,hitbox:null},{frameIndex:0,hitbox:rect}]},{schemaVersion:1,overrides:Array.from({length:513},(_,frameIndex)=>({frameIndex,hitbox:null}))}];
  for(const [i,value] of invalid.entries()){const path=join(folder,`invalid-${i}.json`);await writeFile(path,JSON.stringify(value));const result=run('--sprite-hitboxes','3x2','--hitbox-overrides',path,input);assert.equal(result.status,1,JSON.stringify(value));assert.equal(result.stdout,'');}
  const names=(await readdir(folder)).sort(),original=await readFile(input);
  for(const args of [
    ['--sprite-hitboxes','3x2'],['--sprite-hitboxes','3x2',input,bad],['--sprite-hitboxes','0x2',input],['--sprite-hitboxes','3x2','--hitbox-default','invalid',input],
    ['--sprite-hitboxes','3x2','--offset-x','5',input],...[bad,linked,animated].map(p=>['--sprite-hitboxes','3x2',p]),...[link,oversize,utf,bad].map(p=>['--sprite-hitboxes','3x2','--hitbox-overrides',p,input]),
    ['--sprite-hitboxes','3x2','-o',output,input],['--sprite-hitboxes','3x2','--output-dir',folder,input],['--sprite-hitboxes','3x2','--slice','3x2',input],['--sprite-hitboxes','3x2','--sprite-pivots','3x2',input],
    ['--sprite-hitboxes','3x2','--animate','3x2',input],['--sprite-hitboxes','3x2','--audit',input],['--sprite-hitboxes','3x2','--palette','pico-8',input],['--hitbox-default','none',input],['--hitbox-overrides',valid,input]
  ]){const result=run(...args);assert.equal(result.status,1,args.join(' '));assert.equal(result.stdout,'');}
  assert.deepEqual((await readdir(folder)).sort(),names);assert.deepEqual(await readFile(input),original);
});

test('CLI nine-slice exact raw RGBA nearest center mapping with independent known coordinates, hidden/low alpha, and read-only geometry',async t=>{
  const {folder}=await fixture(t),input=join(folder,'panel.png'),out=join(folder,'resized.png');
  const raw=new Uint8ClampedArray(7*6*4);for(let i=0;i<42;i++)raw.set([i*7%256,i*13%256,i*19%256,[0,1,15,128,254,255][i%6]],i*4);
  const original=encodeRgbaPNG({width:7,height:6,data:raw});await writeFile(input,original);
  const geometry=['--slice-left','2','--slice-right','1','--slice-top','1','--slice-bottom','2'],args=['--nine-slice-map','10x5',...geometry,input],names=(await readdir(folder)).sort();
  const report=run(...args);assert.equal(report.status,0,report.stderr);assert.equal(run(...args).stdout,report.stdout);assert.deepEqual((await readdir(folder)).sort(),names);
  const map=JSON.parse(report.stdout);assert.equal(map.scope,'nine-slice-raw-decoded-rgba');assert.deepEqual(map.source,{width:7,height:6});assert.deepEqual(map.target,{width:10,height:5});assert.deepEqual(map.margins,{left:2,right:1,top:1,bottom:2});
  assert.deepEqual(map.sourceRectangles[4],{region:'middle-center',x:2,y:1,width:4,height:3});assert.deepEqual(map.targetRectangles[4],{region:'middle-center',x:2,y:1,width:7,height:2});
  assert.deepEqual(map.sourceRectangles[8],{region:'bottom-right',x:6,y:4,width:1,height:2});assert.deepEqual(map.targetRectangles[8],{region:'bottom-right',x:9,y:3,width:1,height:2});
  const result=run('--nine-slice','10x5',...geometry,'-o',out,input);assert.equal(result.status,0,result.stderr);
  const image=independentlyDecodeStaticRgba(await readFile(out));assert.deepEqual([image.width,image.height],[10,5]);
  const xs=[0,1,2,2,3,4,4,5,5,6],ys=[0,1,3,4,5],expected=ys.flatMap(y=>xs.flatMap(x=>[...raw.slice((y*7+x)*4,(y*7+x)*4+4)]));
  assert.deepEqual([...image.data],expected);assert.deepEqual(await readFile(input),original);
  const old=await readFile(out);assert.equal(run('--nine-slice','10x5',...geometry,'-o',out,input).status,1);assert.deepEqual(await readFile(out),old);
});
test('CLI nine-slice true indexed PNG source, zero margins, identity dimensions, exact 4 MP target validation',async t=>{
  const {folder}=await fixture(t),image={width:3,height:3,data:new Uint8ClampedArray([1,2,3,0,11,12,13,1,21,22,23,15,31,32,33,128,41,42,43,255,51,52,53,254,61,62,63,0,71,72,73,1,81,82,83,255])};
  const input=join(folder,'indexed.png'),out=join(folder,'resized.png'),identity=join(folder,'identity.png');await writeFile(input,new Uint8Array(await (await encodeIndexedPNG(image)).arrayBuffer()));
  const geometry=['--slice-left','0','--slice-right','0','--slice-top','0','--slice-bottom','0'];
  let result=run('--nine-slice','2x2',...geometry,'-o',out,input);assert.equal(result.status,0,result.stderr);assert.deepEqual([...independentlyDecodeStaticRgba(await readFile(out)).data],[...image.data.slice(0,4),...image.data.slice(8,12),...image.data.slice(24,28),...image.data.slice(32,36)]);
  result=run('--nine-slice','3x3',...geometry,'-o',identity,input);assert.equal(result.status,0,result.stderr);assert.deepEqual([...independentlyDecodeStaticRgba(await readFile(identity)).data],[...image.data]);
  result=run('--nine-slice-map','2000x2000',...geometry,input);assert.equal(result.status,0,result.stderr);assert.deepEqual(JSON.parse(result.stdout).target,{width:2000,height:2000});
  result=run('--nine-slice-map','2001x2000',...geometry,input);assert.equal(result.status,1);assert.equal(result.stdout,'');
});
test('CLI nine-slice rejects invalid geometry/flags/source/output and leaves all files untouched',async t=>{
  const {folder,input}=await fixture(t),bad=join(folder,'bad.png'),linked=join(folder,'linked.png'),animated=join(folder,'animated.png'),out=join(folder,'new.png');
  await writeFile(bad,'bad PNG');await symlink(input,linked);await writeFile(animated,await readFile(fileURLToPath(new URL('./fixtures/animations/original-alpha.apng',import.meta.url))));
  const before=(await readdir(folder)).sort(),original=await readFile(input),m=['--slice-left','1','--slice-right','1','--slice-top','0','--slice-bottom','1'];
  for(const args of [
    ['--nine-slice','8x4',...m,input],['--nine-slice','8x4',...m,'-o',out],['--nine-slice','8x4',...m,'-o',out,input,bad],['--nine-slice','8x4','-o',out,input],
    ['--nine-slice','0x4',...m,'-o',out,input],['--nine-slice','1x4',...m,'-o',out,input],['--nine-slice','8193x4',...m,'-o',out,input],
    ['--nine-slice','2001x2000',...m,'-o',out,input],['--nine-slice','8x4','--slice-left','3',...m.slice(2),'-o',out,input],
    ['--nine-slice','8x4','--slice-left','1.5',...m.slice(2),'-o',out,input],['--nine-slice','8x4','--slice-left','-1',...m.slice(2),'-o',out,input],
    ...[bad,linked,animated].map(file=>['--nine-slice','8x4',...m,'-o',out,file]),['--nine-slice','8x4',...m,'-o',input,input],
    ['--nine-slice','8x4',...m,'-o',join(folder,'wrong.txt'),input],['--nine-slice','8x4',...m,'--output-dir',folder,input],
    ['--nine-slice','8x4',...m,'--audit','-o',out,input],['--nine-slice','8x4',...m,'--palette','pico-8','-o',out,input],
    ['--nine-slice-map','8x4',...m,'-o',out,input],['--nine-slice-map','8x4',...m,'--nine-slice','8x4',input],['--slice-left','1',input]
  ]){const r=run(...args);assert.equal(r.status,1,args.join(' '));assert.equal(r.stdout,'');}
  assert.deepEqual((await readdir(folder)).sort(),before);assert.deepEqual(await readFile(input),original);
});

test('CLI explicit forward bytes match historical default, raw reverse and endpoint-once ping-pong preserve every RGBA frame and exact timing',async t=>{
  const {folder}=await fixture(t),source=join(folder,'sequence.png'),indexed=join(folder,'indexed.png'),explicit=join(folder,'explicit.png');
  const width=13,height=5,data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)data.set([x*17%256,y*41,(x+y)*11%256,[0,1,128,255][(x+y)%4]],(y*width+x)*4);
  const raw=encodeRgbaPNG({width,height,data});await writeFile(source,raw);await writeFile(indexed,new Uint8Array(await (await encodeIndexedPNG({width,height,data})).arrayBuffer()));
  const args=['--animate','2x2','--offset-x','1','--offset-y','1','--spacing-x','1','--start','1','--end','4','--fps','12','--plays','3'];
  let result=run(...args,source);assert.equal(result.status,0,result.stderr);
  const forward=await readFile(join(folder,'sequence.animation.png'));result=run(...args,'--animation-order','forward','-o',explicit,source);assert.equal(result.status,0,result.stderr);assert.deepEqual(await readFile(explicit),forward);
  function verify(bytes,order,plays){
    const animation=independentlyDecodeAPNG(bytes);assert.deepEqual([animation.width,animation.height,animation.plays],[2,2,plays]);assert.equal(animation.frames.length,order.length);
    for(const [i,n] of order.entries()){const f=animation.frames[i],x0=[1,4,7,10][n-1];assert.deepEqual([f.numerator,f.denominator],[1,12]);
      const expected=[...data.slice((width+x0)*4,(width+x0+2)*4),...data.slice((2*width+x0)*4,(2*width+x0+2)*4)];assert.deepEqual([...f.data],expected);}
  }
  verify(forward,[1,2,3,4],3);
  result=run(...args,'--animation-order','reverse',source);assert.equal(result.status,0,result.stderr);verify(await readFile(join(folder,'sequence.animation-reverse.png')),[4,3,2,1],3);
  result=run(...args,'--animation-order','ping-pong',indexed);assert.equal(result.status,0,result.stderr);verify(await readFile(join(folder,'indexed.animation-ping-pong.png')),[1,2,3,4,3,2],3);
  assert.deepEqual(await readFile(source),raw);
  const before=await readFile(join(folder,'sequence.animation-reverse.png'));assert.equal(run(...args,'--animation-order','reverse',source).status,1);assert.deepEqual(await readFile(join(folder,'sequence.animation-reverse.png')),before);
});
test('CLI ping-pong caps encoded frame count, validates explicit order and conflicts without partial output',async t=>{
  const {folder,input}=await fixture(t),source=join(folder,'long.png'),out=join(folder,'max.png'),invalid=join(folder,'invalid.png'),data=new Uint8ClampedArray(130*4);
  for(let x=0;x<130;x++)data.set([x,x+1,x+2,x%2?0:255],x*4);await writeFile(source,encodeRgbaPNG({width:130,height:1,data}));
  const base=['--animate','1x1','--start','1','--fps','6','--plays','0','--animation-order','ping-pong'];
  const valid=run(...base,'--end','129','-o',out,source);assert.equal(valid.status,0,valid.stderr);const apng=independentlyDecodeAPNG(await readFile(out));assert.equal(apng.plays,0);assert.equal(apng.frames.length,256);
  assert.deepEqual([...apng.frames[128].data],[...data.slice(128*4,129*4)]);assert.deepEqual([...apng.frames[129].data],[...data.slice(127*4,128*4)]);assert.deepEqual([...apng.frames[255].data],[...data.slice(4,8)]);
  const names=(await readdir(folder)).sort();
  for(const args of [
    [...base,'--end','130','-o',invalid,source],[...base,'--end','1','-o',invalid,source],[...base,'--end','3','--animation-order','reverse','-o',invalid,source],
    ['--animate','1x1','--start','1','--end','2','--fps','6','--plays','1','--animation-order','random','-o',invalid,source],
    ['--animation-order','reverse',input],['--slice','1x1','--animation-order','reverse',input],
    [...base,'--end','3','--tile-audit','-o',invalid,source]
  ]){const r=run(...args);assert.equal(r.status,1,args.join(' '));assert.equal(r.stdout,'');}
  assert.deepEqual((await readdir(folder)).sort(),names);
});

test('CLI alpha trim/map exact raw low-alpha bounds with independently decoded PNG, hidden interior RGB and visible reconstruction',async t=>{
  const {folder}=await fixture(t),input=join(folder,'raw.png'),out=join(folder,'trimmed.png'),width=7,height=6,data=new Uint8ClampedArray(width*height*4);
  for(let i=0;i<42;i++)data.set([i,100+i,200-i,0],i*4);
  for(const [x,y,rgba] of [[2,1,[5,6,7,1]],[4,4,[50,60,70,255]],[3,3,[20,30,40,128]]])data.set(rgba,(y*width+x)*4);
  const original=encodeRgbaPNG({width,height,data});await writeFile(input,original);const names=(await readdir(folder)).sort();
  const result=run('--trim-alpha-map',input);assert.equal(result.status,0,result.stderr);assert.equal(run('--trim-alpha-map',input).stdout,result.stdout);assert.deepEqual((await readdir(folder)).sort(),names);
  assert.deepEqual(JSON.parse(result.stdout),{schemaVersion:1,scope:'alpha-bounds-raw-decoded-rgba',coordinateSystem:'zero-based integer pixel edges; top-left origin; right and bottom exclusive',alphaRule:'retain every pixel in the minimum rectangle containing alpha > 0; outside omitted area reconstructs as transparent',source:{width:7,height:6},empty:false,contentRect:{x:2,y:1,width:3,height:4},stored:{width:3,height:4},offset:{x:2,y:1}});
  const trim=run('--trim-alpha','-o',out,input);assert.equal(trim.status,0,trim.stderr);const image=independentlyDecodeStaticRgba(await readFile(out));assert.deepEqual([image.width,image.height],[3,4]);
  const expected=[];for(let y=1;y<5;y++)for(let x=2;x<5;x++)expected.push(...data.slice((y*width+x)*4,(y*width+x)*4+4));assert.deepEqual([...image.data],expected);
  const reconstruction=new Uint8ClampedArray(data.length);for(let y=0;y<4;y++)reconstruction.set(image.data.slice(y*12,(y+1)*12),((y+1)*width+2)*4);
  for(let i=0;i<42;i++){assert.equal(reconstruction[i*4+3],data[i*4+3]);if(data[i*4+3])assert.deepEqual(reconstruction.slice(i*4,i*4+4),data.slice(i*4,i*4+4));}
  assert.deepEqual(await readFile(input),original);const bytes=await readFile(out);assert.equal(run('--trim-alpha','-o',out,input).status,1);assert.deepEqual(await readFile(out),bytes);
});
test('CLI alpha trim canonical transparent 1×1, true indexed partially transparent dot, fully opaque identity and exact map',async t=>{
  const {folder}=await fixture(t),empty=join(folder,'empty.png'),dot=join(folder,'dot.png'),opaque=join(folder,'opaque.png');
  const raw=new Uint8ClampedArray(4*3*4);for(let i=0;i<12;i++)raw.set([i,17,42,0],i*4);
  await writeFile(empty,encodeRgbaPNG({width:4,height:3,data:raw}));raw.set([8,9,10,1],(2*4+3)*4);
  await writeFile(dot,new Uint8Array(await (await encodeIndexedPNG({width:4,height:3,data:raw})).arrayBuffer()));
  const opaqueData=new Uint8ClampedArray(4*3*4);for(let i=0;i<12;i++)opaqueData.set([i,19,31,255],i*4);await writeFile(opaque,encodeRgbaPNG({width:4,height:3,data:opaqueData}));
  for(const [input,name,rect,bytes] of [[empty,'empty-trim.png',null,[0,0,0,0]],[dot,'dot-trim.png',{x:3,y:2,width:1,height:1},[8,9,10,1]],[opaque,'opaque-trim.png',{x:0,y:0,width:4,height:3},[...opaqueData]]]){
    const out=join(folder,name),result=run('--trim-alpha','-o',out,input);assert.equal(result.status,0,result.stderr);const png=independentlyDecodeStaticRgba(await readFile(out));assert.deepEqual([...png.data],bytes);
    const report=run('--trim-alpha-map',input);assert.equal(report.status,0,report.stderr);const m=JSON.parse(report.stdout);assert.equal(m.empty,rect===null);assert.deepEqual(m.contentRect,rect);assert.deepEqual(m.offset,rect?{x:rect.x,y:rect.y}:null);assert.deepEqual(m.stored,{width:rect?.width??1,height:rect?.height??1});
  }
});
test('CLI alpha trim strict read-only map, one local PNG, output conflicts, invalid static/symlink and no writes on errors',async t=>{
  const {folder,input}=await fixture(t),bad=join(folder,'bad.png'),link=join(folder,'linked.png'),animated=join(folder,'animated.png'),output=join(folder,'new.png');
  await writeFile(bad,'bad');await symlink(input,link);await writeFile(animated,await readFile(fileURLToPath(new URL('./fixtures/animations/original-alpha.apng',import.meta.url))));
  const names=(await readdir(folder)).sort(),original=await readFile(input);
  for(const args of [
    ['--trim-alpha',input],['--trim-alpha','-o',output],['--trim-alpha','-o',output,input,bad],['--trim-alpha-map'],['--trim-alpha-map',input,bad],
    ...[bad,link,animated].flatMap(file=>[['--trim-alpha','-o',output,file],['--trim-alpha-map',file]]),
    ['--trim-alpha','-o',input,input],['--trim-alpha','-o',join(folder,'wrong.txt'),input],['--trim-alpha','--output-dir',folder,input],['--trim-alpha-map','-o',output,input],
    ['--trim-alpha','--trim-alpha-map','-o',output,input],['--trim-alpha','--audit','-o',output,input],['--trim-alpha-map','--nine-slice-map','2x2',input],['--trim-alpha-map','--palette','pico-8',input]
  ]){const r=run(...args);assert.equal(r.status,1,args.join(' '));assert.equal(r.stdout,'');}
  assert.deepEqual((await readdir(folder)).sort(),names);assert.deepEqual(await readFile(input),original);
});

test('CLI simultaneous palette swap exact independent raw PNG, non-cascading chain, hidden RGB/alpha and deterministic read-only counts',async t=>{
  const {folder}=await fixture(t),input=join(folder,'source.png'),index=join(folder,'indexed.png'),rulesFile=join(folder,'rules.json'),out=join(folder,'variant.png'),out2=join(folder,'indexed-variant.png');
  const raw=new Uint8ClampedArray([1,2,3,255,4,5,6,1,1,2,3,0,7,8,9,128,99,88,77,255,4,5,6,255]);
  const original=encodeRgbaPNG({width:6,height:1,data:raw});await writeFile(input,original);await writeFile(index,new Uint8Array(await (await encodeIndexedPNG({width:6,height:1,data:raw})).arrayBuffer()));
  const rules=[{from:'#010203',to:'#040506'},{from:'#040506',to:'#070809'},{from:'#070809',to:'#040506'},{from:'#111111',to:'#222222'}],text=JSON.stringify({schemaVersion:1,rules});await writeFile(rulesFile,text);
  const names=(await readdir(folder)).sort();const map=run('--palette-swap-map',rulesFile,input);assert.equal(map.status,0,map.stderr);assert.equal(run('--palette-swap-map',rulesFile,input).stdout,map.stdout);assert.deepEqual((await readdir(folder)).sort(),names);
  assert.deepEqual(JSON.parse(map.stdout),{schemaVersion:1,scope:'palette-swap-raw-decoded-rgba',dimensions:{width:6,height:1},mapping:'simultaneous exact original visible RGB; no cascading; alpha-zero pixels untouched',rules:[{...rules[0],count:1,partial:0},{...rules[1],count:2,partial:1},{...rules[2],count:1,partial:1},{...rules[3],count:0,partial:0}],matched:4,partial:2,unchanged:2,unmatchedRules:1});
  for(const [src,path] of [[input,out],[index,out2]]){const r=run('--palette-swap',rulesFile,'-o',path,src);assert.equal(r.status,0,r.stderr);assert.deepEqual([...independentlyDecodeStaticRgba(await readFile(path)).data],[4,5,6,255,7,8,9,1,1,2,3,0,4,5,6,128,99,88,77,255,7,8,9,255]);}
  assert.deepEqual(await readFile(input),original);assert.equal(await readFile(rulesFile,'utf8'),text);
  const before=await readFile(out);assert.equal(run('--palette-swap',rulesFile,'-o',out,input).status,1);assert.deepEqual(await readFile(out),before);
});
test('CLI swap maps zero matches explicitly, never generates no-op PNG, supports raw >256 RGBA colors',async t=>{
  const {folder}=await fixture(t),input=join(folder,'many.png'),rules=join(folder,'rules.json'),zero=join(folder,'zero.json'),output=join(folder,'variant.png'),absent=join(folder,'absent.png'),data=new Uint8ClampedArray(600*4);
  for(let i=0;i<600;i++)data.set([i%256,Math.floor(i/256),100,i%255+1],i*4);
  data.set([9,8,7,0],0);
  await writeFile(input,encodeRgbaPNG({width:600,height:1,data}));await writeFile(rules,JSON.stringify({schemaVersion:1,rules:[{from:'#010064',to:'#FFFFFF'}]}));await writeFile(zero,JSON.stringify({schemaVersion:1,rules:[{from:'#090807',to:'#FFFFFF'}]}));
  const r=run('--palette-swap',rules,'-o',output,input);assert.equal(r.status,0,r.stderr);const expected=data.slice();expected.set([255,255,255,2],4);assert.deepEqual([...independentlyDecodeStaticRgba(await readFile(output)).data],[...expected]);
  const names=(await readdir(folder)).sort(),map=run('--palette-swap-map',zero,input);assert.equal(map.status,0,map.stderr);const m=JSON.parse(map.stdout);assert.equal(m.matched,0);assert.equal(m.unmatchedRules,1);assert.equal(m.unchanged,600);
  const none=run('--palette-swap',zero,'-o',absent,input);assert.equal(none.status,1);assert.equal(none.stdout,'');assert.match(none.stderr,/No exact visible RGB matches/);assert.deepEqual((await readdir(folder)).sort(),names);
});
test('CLI swap strict local JSON rules/schema, unique source, conflicts, symlinks/UTF8/size and no partial writes',async t=>{
  const {folder,input}=await fixture(t),valid=join(folder,'valid.json'),linked=join(folder,'linked.json'),large=join(folder,'large.json'),utf=join(folder,'utf.json'),bad=join(folder,'bad.png'),sourceLink=join(folder,'linked.png'),animated=join(folder,'animated.png'),out=join(folder,'fresh.png');
  const rule={from:'#46280A',to:'#FFFFFF'};await writeFile(valid,JSON.stringify({schemaVersion:1,rules:[rule]}));await symlink(valid,linked);await writeFile(large,Buffer.alloc(64*1024+1));await writeFile(utf,Buffer.from([255,254]));await writeFile(bad,'bad');await symlink(input,sourceLink);await writeFile(animated,await readFile(fileURLToPath(new URL('./fixtures/animations/original-alpha.apng',import.meta.url))));
  const invalid=[null,[],{schemaVersion:2,rules:[rule]},{schemaVersion:1,rules:[rule],extra:true},{schemaVersion:1,rules:[]},{schemaVersion:1,rules:[{...rule,extra:1}]},{schemaVersion:1,rules:[{...rule,to:rule.from}]},{schemaVersion:1,rules:[rule,{from:rule.from.toLowerCase(),to:'#000000'}]},{schemaVersion:1,rules:[{from:'#123',to:'#FFFFFF'}]},{schemaVersion:1,rules:Array.from({length:17},(_,i)=>({from:'#'+i.toString(16).padStart(6,'0'),to:'#FFFFFF'}))}];
  for(const [i,value] of invalid.entries()){const path=join(folder,'invalid-'+i+'.json');await writeFile(path,JSON.stringify(value));const r=run('--palette-swap-map',path,input);assert.equal(r.status,1,JSON.stringify(value));assert.equal(r.stdout,'');}
  const names=(await readdir(folder)).sort(),original=await readFile(input);
  for(const args of [
    ['--palette-swap',valid,input],['--palette-swap',valid,'-o',out],['--palette-swap',valid,'-o',out,input,bad],
    ['--palette-swap-map',valid],['--palette-swap-map',valid,input,bad],...[linked,large,utf,bad].map(file=>['--palette-swap-map',file,input]),
    ...[bad,sourceLink,animated].map(file=>['--palette-swap',valid,'-o',out,file]),['--palette-swap',valid,'-o',input,input],
    ['--palette-swap',valid,'-o',join(folder,'bad.txt'),input],['--palette-swap-map',valid,'-o',out,input],['--palette-swap',valid,'--output-dir',folder,input],
    ['--palette-swap',valid,'--palette-swap-map',valid,'-o',out,input],['--palette-swap',valid,'--audit','-o',out,input],['--palette-swap-map',valid,'--palette','pico-8',input]
  ]){const r=run(...args);assert.equal(r.status,1,args.join(' '));assert.equal(r.stdout,'');}
  assert.deepEqual((await readdir(folder)).sort(),names);assert.deepEqual(await readFile(input),original);
});

test('CLI exact duplicate raw complete frames with hidden RGB identity, independent SHA and geometry, read-only deterministic JSON',async t=>{
  const {folder,input}=await fixture(t);const width=11,height=7,data=new Uint8ClampedArray(width*height*4);data.fill(77);const cell=2,patterns=[0,1,0,2,1,2],frames=[];
  for(let i=0;i<6;i++){const bytes=new Uint8ClampedArray([30,40,50,255,13+patterns[i],5,6,0,70,20,8,1,10,11,12,128]);frames.push(Buffer.from(bytes));const left=1+(i%3)*3,top=1+Math.floor(i/3)*3;for(let y=0;y<cell;y++)data.set(bytes.subarray(y*8,y*8+8),((top+y)*width+left)*4);}
  const original=encodeRgbaPNG({width,height,data});await writeFile(input,original);const args=['--sprite-duplicates','2x2','--offset-x','1','--offset-y','1','--spacing-x','1','--spacing-y','1',input];
  const result=run(...args);assert.equal(result.status,0,result.stderr);assert.equal(run(...args).stdout,result.stdout);const report=JSON.parse(result.stdout);
  assert.equal(report.schemaVersion,1);assert.equal(report.scope,'sprite-complete-frame-duplicates-raw-decoded-rgba');assert.equal(report.sourceScope,'raw-decoded-rgba');assert.match(report.equality,/raw decoded/);
  assert.deepEqual(report.groups.map(g=>g.members),[[0,2],[1,4],[3,5]]);const {createHash}=await import('node:crypto');assert.deepEqual(report.groups.map(g=>g.sha256),[0,1,3].map(i=>createHash('sha256').update(frames[i]).digest('hex')));
  assert.equal(report.uniqueCount,3);assert.equal(report.duplicateCount,3);assert.equal(report.rawFrameBytes,96);assert.equal(report.uniqueRawBytes,48);assert.equal(report.estimatedAvoidableRawBytes,48);assert.match(report.estimateScope,/not a PNG or ZIP/);
  assert.deepEqual(report.frames.map(f=>[f.frameIndex,f.rect.x,f.rect.y,f.representativeIndex]),[[0,1,1,0],[1,4,1,1],[2,7,1,0],[3,1,4,3],[4,4,4,1],[5,7,4,3]]);
  assert.deepEqual(await readFile(input),original);assert.deepEqual(await readdir(folder),['input.png']);
});
test('CLI exact duplicate report true indexed decode, 512 bound and no duplicate distinct hidden raw values',async t=>{
  const {folder,input}=await fixture(t);const indexed=join(folder,'indexed.png'),data=new Uint8ClampedArray(512*4);for(let i=0;i<512;i++)data.set([10+(i%2),20,30,0],i*4);await writeFile(indexed,Buffer.from(await (await encodeIndexedPNG({width:512,height:1,data})).arrayBuffer()));
  const result=run('--sprite-duplicates','1x1',indexed);assert.equal(result.status,0,result.stderr);const report=JSON.parse(result.stdout);assert.equal(report.frameCount,512);assert.equal(report.uniqueCount,2);assert.equal(report.duplicateCount,510);assert.equal(report.frames[511].representativeIndex,1);assert.equal(report.groups[0].members.length,256);
  await writeFile(input,encodeRgbaPNG({width:513,height:1,data:new Uint8ClampedArray(513*4)}));const over=run('--sprite-duplicates','1x1',input);assert.equal(over.status,1);assert.equal(over.stdout,'');
});
test('CLI duplicate report rejects unsafe paths, nonstatic PNG, unsupported flags and invalid geometry with zero writes',async t=>{
  const {folder,input}=await fixture(t),bad=join(folder,'bad.png'),linked=join(folder,'linked.png'),animated=join(folder,'animated.png'),out=join(folder,'map.json');await writeFile(bad,'invalid');await symlink(input,linked);await writeFile(animated,png(1,1,8,6,[0,1,2,3,255],[chunk('acTL',Buffer.from([0,0,0,2,0,0,0,1]))]));
  const before=(await readdir(folder)).sort();for(const args of [['--sprite-duplicates','1x1'],['--sprite-duplicates','1x1',input,bad],['--sprite-duplicates','0x1',input],['--sprite-duplicates','4x2',input],['--sprite-duplicates','1x1','-o',out,input],['--sprite-duplicates','1x1','--output-dir',folder,input],['--sprite-duplicates','1x1','--slice','1x1',input],['--sprite-duplicates','1x1','--sprite-hitboxes','1x1',input],['--sprite-duplicates','1x1','--audit',input],['--sprite-duplicates','1x1','--palette','pico-8',input],...[bad,linked,animated].map(p=>['--sprite-duplicates','1x1',p])]){const result=run(...args);assert.equal(result.status,1,JSON.stringify(args));assert.equal(result.stdout,'');}
  assert.deepEqual((await readdir(folder)).sort(),before);
});
