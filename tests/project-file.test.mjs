import test from 'node:test';
import assert from 'node:assert/strict';
import {encodeProject,decodeProject,PROJECT_MIME,MAX_PROJECT_SOURCE_BYTES,MAX_PROJECT_HEADER_BYTES} from '../src/editor/project-file.mjs';
import {createEditorState} from '../src/editor/state.mjs';

const png = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZlSAAAAAASUVORK5CYII=','base64'));
const inputBlob = () => new Blob([png],{type:'image/png'});
const plainState = () => createEditorState({settings:{width:512},geometry:{rotation:90,mirrored:true},view:'compare',theme:'light'});
const project = async () => encodeProject({source:inputBlob(),filename:'échantillon.png',state:plainState()});

async function mutateHeader(file,edit) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const length = new DataView(bytes.buffer).getUint32(8);
  const header = JSON.parse(new TextDecoder().decode(bytes.subarray(12,12+length)));
  const changed = new TextEncoder().encode(edit(header) ?? JSON.stringify(header));
  const prefix = bytes.slice(0,12);
  new DataView(prefix.buffer).setUint32(8,changed.length);
  return new Blob([prefix,changed,bytes.slice(12+length)]);
}

test('preserves source bytes, filename, mime, settings, geometry, view and theme', async () => {
  const file = await project();
  assert.equal(file.type,PROJECT_MIME);
  const decoded = await decodeProject(file);
  assert.equal(decoded.filename,'échantillon.png');
  assert.equal(decoded.source.type,'image/png');
  assert.deepEqual(new Uint8Array(await decoded.source.arrayBuffer()),png);
  assert.deepEqual(decoded.state,plainState());
});

test('portable color project embeds palette, crop and independent output height',async () => {
  const state = createEditorState({
    settings:{mode:'color',paletteId:'custom-example',paletteName:'Ocean',paletteColors:['#012345','#FEDCBA'],width:320},
    geometry:{rotation:180,mirrored:false},view:'side-by-side'
  });
  state.geometry.crop = {x:0.125,y:0.25,width:0.5,height:0.75};
  state.settings.outputHeight = 200;
  const decoded = await decodeProject(await encodeProject({source:inputBlob(),filename:'ocean.png',state}));
  assert.deepEqual(decoded.state,state);
});

test('empty MIME derives supported raster type from extension and signature',async () => {
  const result = await decodeProject(await encodeProject({source:new Blob([png]),filename:'X.PNG',state:plainState()}));
  assert.equal(result.source.type,'image/png');
});

test('source may be at exact 40 MiB bound without metadata or byte loss',async () => {
  const source = new Blob([png,new Uint8Array(MAX_PROJECT_SOURCE_BYTES-png.length)],{type:'image/png'});
  const decoded = await decodeProject(await encodeProject({source,filename:'large.png',state:plainState()}));
  assert.equal(decoded.source.size,source.size);
  assert.deepEqual(new Uint8Array(await decoded.source.slice(0,png.length).arrayBuffer()),png);
});

test('rejects empty and oversized source',async () => {
  for (const source of [new Blob([],{type:'image/png'}),new Blob([new Uint8Array(MAX_PROJECT_SOURCE_BYTES+1)],{type:'image/png'})]) {
    await assert.rejects(encodeProject({source,filename:'x.png',state:plainState()}),/40 MiB/);
  }
});

test('rejects non-raster, mismatched magic, path-like filenames',async () => {
  await assert.rejects(encodeProject({source:new Blob(['<svg/>'],{type:'image/svg+xml'}),filename:'x.svg',state:plainState()}),/type/);
  await assert.rejects(encodeProject({source:new Blob(['<svg/>'],{type:'image/png'}),filename:'x.png',state:plainState()}),/bytes/);
  for (const filename of ['../x.png','C:\\x.png','..','x\u0000.png']) {
    await assert.rejects(encodeProject({source:inputBlob(),filename,state:plainState()}),/filename/);
  }
});

test('rejects unknown versions, corrupt prefix and incorrect metadata',async () => {
  const original = await project();
  const bytes = new Uint8Array(await original.arrayBuffer());
  bytes[5]++;
  await assert.rejects(decodeProject(new Blob([bytes])),/version/);
  await assert.rejects(decodeProject(await mutateHeader(original,h=>{h.version=2;})),/version/);
  await assert.rejects(decodeProject(await mutateHeader(original,h=>{h.source.size=0;})),/40 MiB/);
  await assert.rejects(decodeProject(await mutateHeader(original,h=>{h.source.mime='image/svg+xml';})),/type/);
});

test('rejects truncated payload, trailing data, zero or oversized declared header',async () => {
  const original = await project();
  for (const file of [original.slice(0,7),original.slice(0,-1),new Blob([original,Uint8Array.of(0)])])
    await assert.rejects(decodeProject(file), /size|truncated|trailing/);
  for (const length of [0,MAX_PROJECT_HEADER_BYTES+1]) {
    const bytes = new Uint8Array(await original.arrayBuffer());
    new DataView(bytes.buffer).setUint32(8,length);
    await assert.rejects(decodeProject(new Blob([bytes])),/header size/);
  }
});

test('rejects malformed UTF-8 and JSON',async () => {
  const bytes = new Uint8Array(await (await project()).arrayBuffer());
  bytes[13]=0xff;
  await assert.rejects(decodeProject(new Blob([bytes])),/UTF-8 JSON/);
  await assert.rejects(decodeProject(await mutateHeader(await project(),()=>'{oops')),/UTF-8 JSON/);
});

test('rejects nested dangerous keys, unrecognized properties and URLs',async () => {
  const original = await project();
  const poisoned = await mutateHeader(original,h=>JSON.stringify(h).replace('"settings":{','"settings":{"__proto__":{"evil":true},'));
  await assert.rejects(decodeProject(poisoned),/forbidden key/);
  assert.equal({}.evil,undefined);
  await assert.rejects(decodeProject(await mutateHeader(original,h=>{h.source.url='https://example.org';})),/unsupported property/);
  await assert.rejects(decodeProject(await mutateHeader(original,h=>{h.state.settings.paletteColors=[{constructor:{}},'#FFFFFF'];})),/forbidden key/);
});

test('rejects invalid settings, geometry, crop, view and theme without coercion',async () => {
  const original=await project();
  for (const change of [
    h=>{h.state.settings.width='512';},h=>{h.state.settings.width=0;},h=>{h.state.settings.outputHeight=20001;},
    h=>{h.state.geometry.rotation=45;},h=>{h.state.geometry.mirrored=1;},h=>{h.state.geometry.crop={x:0,y:0,width:2,height:1};},
    h=>{h.state.view='remote';},h=>{h.state.theme='blue';},h=>{h.state.settings.paletteColors=['#123456','#123456'];},
    h=>{h.state.settings.mode='color';h.state.settings.paletteId='custom-lost';delete h.state.settings.paletteColors;}
  ]) await assert.rejects(decodeProject(await mutateHeader(original,change)));
});
