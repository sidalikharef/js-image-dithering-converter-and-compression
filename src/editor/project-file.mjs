import {DEFAULT_SETTINGS, EDITOR_STATE_VERSION, VIEWS, normalizeSettings} from './state.mjs';
import {validateGeometry} from './transforms.mjs';

/** Portable, self-contained binary project. No remote dependencies or URLs. */
export const PROJECT_MIME = 'application/vnd.ditherrune.project';
export const PROJECT_VERSION = 1;
export const MAX_PROJECT_SOURCE_BYTES = 40 * 1024 * 1024;
export const MAX_PROJECT_HEADER_BYTES = 64 * 1024;
const MAGIC = Uint8Array.of(0x44, 0x52, 0x55, 0x4e, 0x45, PROJECT_VERSION, 0x0d, 0x0a);
const PREFIX_BYTES = MAGIC.length + 4;
const TYPES = new Set(['image/png','image/jpeg','image/webp','image/gif','image/bmp','image/avif']);
const EXTENSIONS = new Map([
  ['png','image/png'],['jpg','image/jpeg'],['jpeg','image/jpeg'],['webp','image/webp'],
  ['gif','image/gif'],['bmp','image/bmp'],['avif','image/avif']
]);
const FORBIDDEN_KEYS = new Set(['__proto__','prototype','constructor']);

function object(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError(label + ' must be an object.');
  return value;
}

// Bound recursive traversal and reject forbidden keys, including in palette arrays.
function inspect(value, depth = 0) {
  if (depth > 12) throw new RangeError('Project metadata is too deeply nested.');
  if (value === null || typeof value !== 'object') return;
  for (const key of Object.keys(value)) {
    if (FORBIDDEN_KEYS.has(key)) throw new TypeError('Project metadata contains a forbidden key.');
    inspect(value[key], depth + 1);
  }
}

function knownKeys(value, keys, label) {
  object(value,label);
  for (const key of Object.keys(value)) {
    if (!keys.includes(key)) throw new TypeError(label + ' contains an unsupported property: ' + key);
  }
}

function normalizeProjectState(input) {
  inspect(input);
  knownKeys(input,['schemaVersion','settings','geometry','view','theme'],'Project state');
  if (input.schemaVersion !== EDITOR_STATE_VERSION) throw new Error('Unsupported editor state version.');
  const raw = object(input.settings,'Settings');
  const settings = normalizeSettings(raw,{strict:true});
  const keys = [...Object.keys(DEFAULT_SETTINGS),'paletteColors','outputHeight'];
  knownKeys(raw,keys,'Project settings');
  for (const key of Object.keys(raw)) {
    if (key === 'paletteColors' || key === 'outputHeight') continue;
    if (typeof raw[key] !== typeof DEFAULT_SETTINGS[key]) throw new TypeError('Invalid setting type: ' + key);
  }
  // Optional height is valid in v1 even if opened by a transition build.
  if (raw.outputHeight !== undefined) {
    if (!Number.isSafeInteger(raw.outputHeight) || raw.outputHeight < 0 || raw.outputHeight > 20000)
      throw new RangeError('Invalid project output height.');
    settings.outputHeight = raw.outputHeight;
  }
  const originalGeometry = object(input.geometry,'Geometry');
  knownKeys(originalGeometry,['rotation','mirrored','crop'],'Project geometry');
  if (originalGeometry.rotation !== undefined && typeof originalGeometry.rotation !== 'number') throw new TypeError('Invalid project rotation.');
  if (originalGeometry.mirrored !== undefined && typeof originalGeometry.mirrored !== 'boolean') throw new TypeError('Invalid project mirror.');
  const geometry = validateGeometry(originalGeometry);
  if (originalGeometry.crop !== undefined && originalGeometry.crop !== null) {
    const crop = originalGeometry.crop;
    knownKeys(crop,['x','y','width','height'],'Project crop');
    const {x,y,width,height} = crop;
    if (![x,y,width,height].every(v => typeof v === 'number' && Number.isFinite(v))
      || x < 0 || y < 0 || width <= 0 || height <= 0 || x + width > 1 + Number.EPSILON * 4 || y + height > 1 + Number.EPSILON * 4) {
      throw new RangeError('Invalid project crop bounds.');
    }
    // Keep source-normalized crop with the same canonical full-image omission.
    if (x !== 0 || y !== 0 || width !== 1 || height !== 1) geometry.crop = {x,y,width,height};
  }
  if (!VIEWS.has(input.view)) throw new RangeError('Invalid project view.');
  if (!['light','dark'].includes(input.theme)) throw new RangeError('Invalid project theme.');
  if (settings.mode === 'color' && settings.paletteId.startsWith('custom') && !settings.paletteColors)
    throw new Error('Custom project palette must include its colors.');
  return {schemaVersion:EDITOR_STATE_VERSION,settings,geometry,view:input.view,theme:input.theme};
}

function validFilename(filename) {
  if (typeof filename !== 'string' || !filename.trim() || filename.length > 255
    || /[\\/\u0000-\u001f\u007f]/u.test(filename) || filename === '.' || filename === '..')
    throw new TypeError('Invalid original image filename.');
  return filename;
}

function checkSourceSize(size) {
  if (!Number.isSafeInteger(size) || size < 1 || size > MAX_PROJECT_SOURCE_BYTES)
    throw new RangeError('Project source must be between 1 byte and 40 MiB.');
}

function sourceMime(type, filename) {
  const mime = (type === 'image/jpg' ? 'image/jpeg' : type === 'image/x-ms-bmp' ? 'image/bmp' : type)
    || EXTENSIONS.get(filename.split('.').pop().toLowerCase());
  if (!TYPES.has(mime)) throw new TypeError('Unsupported project source image type.');
  return mime;
}

function ascii(bytes, start, length) {
  return String.fromCharCode(...bytes.subarray(start,start+length));
}

// Signature checks prevent an active document from being passed off as an image.
// Actual image decoding, dimensions and pixel count are checked by the editor.
async function verifySource(blob,mime) {
  const b = new Uint8Array(await blob.slice(0,4096).arrayBuffer());
  let valid = false;
  switch (mime) {
    case 'image/png':
      valid = b.length >= 8 && [137,80,78,71,13,10,26,10].every((n,i) => n === b[i]); break;
    case 'image/jpeg':
      valid = b.length >= 3 && b[0] === 255 && b[1] === 216 && b[2] === 255; break;
    case 'image/webp':
      valid = b.length >= 12 && ascii(b,0,4) === 'RIFF' && ascii(b,8,4) === 'WEBP'; break;
    case 'image/gif':
      valid = b.length >= 6 && ['GIF87a','GIF89a'].includes(ascii(b,0,6)); break;
    case 'image/bmp':
      valid = b.length >= 2 && ascii(b,0,2) === 'BM'; break;
    case 'image/avif': {
      if (b.length < 16 || ascii(b,4,4) !== 'ftyp') break;
      const boxSize = new DataView(b.buffer).getUint32(0);
      if (boxSize < 16 || boxSize > b.length || boxSize % 4 !== 0) break;
      valid = ['avif','avis'].includes(ascii(b,8,4));
      for (let i=16; !valid && i+4<=boxSize; i+=4) valid = ['avif','avis'].includes(ascii(b,i,4));
      break;
    }
  }
  if (!valid) throw new TypeError('Project image bytes do not match the declared raster format.');
}

function requireBlob(value) {
  if (!(value instanceof Blob)) throw new TypeError('A Blob is required.');
}

export async function encodeProject({source,filename,state}) {
  requireBlob(source);
  checkSourceSize(source.size);
  validFilename(filename);
  const mime = sourceMime(source.type,filename);
  const normalized = normalizeProjectState(state);
  await verifySource(source,mime);
  const header = new TextEncoder().encode(JSON.stringify({
    version:PROJECT_VERSION, source:{filename,mime,size:source.size}, state:normalized
  }));
  if (!header.length || header.length > MAX_PROJECT_HEADER_BYTES) throw new RangeError('Project header exceeds 64 KiB.');
  const prefix = new Uint8Array(PREFIX_BYTES);
  prefix.set(MAGIC);
  new DataView(prefix.buffer).setUint32(MAGIC.length, header.length);
  return new Blob([prefix,header,source],{type:PROJECT_MIME});
}

export async function decodeProject(file) {
  requireBlob(file);
  if (file.size <= PREFIX_BYTES || file.size > PREFIX_BYTES + MAX_PROJECT_HEADER_BYTES + MAX_PROJECT_SOURCE_BYTES)
    throw new RangeError('Invalid project file size.');
  const prefix = new Uint8Array(await file.slice(0,PREFIX_BYTES).arrayBuffer());
  if (!MAGIC.every((n,i) => prefix[i] === n)) throw new TypeError('Not a supported DitherRune project version.');
  const headerLength = new DataView(prefix.buffer).getUint32(MAGIC.length);
  const offset = PREFIX_BYTES + headerLength;
  if (!headerLength || headerLength > MAX_PROJECT_HEADER_BYTES || offset >= file.size)
    throw new RangeError('Invalid project header size.');
  let header;
  try {
    const json = new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(await file.slice(PREFIX_BYTES,offset).arrayBuffer());
    header = JSON.parse(json);
  } catch {
    throw new TypeError('Project header is not valid UTF-8 JSON.');
  }
  inspect(header);
  knownKeys(header,['version','source','state'],'Project');
  if (header.version !== PROJECT_VERSION) throw new Error('Unsupported project version.');
  knownKeys(header.source,['filename','mime','size'],'Project source');
  const {filename,mime,size} = header.source;
  validFilename(filename);
  checkSourceSize(size);
  if (!TYPES.has(mime)) throw new TypeError('Unsupported project source image type.');
  if (file.size !== offset + size) throw new RangeError('Project file is truncated or contains trailing bytes.');
  const state = normalizeProjectState(header.state);
  const source = file.slice(offset,offset+size,mime);
  await verifySource(source,mime);
  return {source,filename,state};
}
