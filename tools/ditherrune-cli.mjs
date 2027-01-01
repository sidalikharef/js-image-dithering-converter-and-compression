#!/usr/bin/env node
import {open, lstat, stat, link, unlink} from 'node:fs/promises';
import {constants as fsConstants} from 'node:fs';
import {basename, dirname, extname, join, resolve} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {TextDecoder} from 'node:util';
import {ALGORITHMS, processColorImage, listPalettes, getPalette, parsePaletteJSON} from '../src/engine/index.mjs';
import {detectPaletteFormat, importPaletteText, exportPaletteText, MAX_PALETTE_TEXT_BYTES} from '../src/engine/palettes/interchange.mjs';
import {planMaskExtraction,validateMaskExtractionPixels,extractMaskChannelPixels,createMaskExtractZip,MASK_EXTRACT_CHANNELS,MASK_EXTRACT_ARCHIVE_BYTES} from '../src/editor/mask-channel-extract.mjs';
import {planMaskPack,allocateMaskPack,writeMaskPackLane,MASK_PACK_FILE_BYTES,MASK_PACK_OUTPUTS} from '../src/editor/mask-channel-pack.mjs';
import {orderPalette,paletteOrderManifest,PALETTE_ORDER_METHODS} from '../src/engine/color/palette-order.mjs';
import {serializePaletteJSON} from '../src/engine/color/palette-validation.mjs';
import {encodeIndexedPNG} from '../src/export/indexed-png.mjs';
import {auditDecodedLocalPNG} from '../src/editor/palette-audit.mjs';
import {inspectDecodedTileSeams} from '../src/editor/tile-inspector.mjs';
import {decodePNG, encodeRgbaPNG, MAX_PNG_BYTES, MAX_PNG_PIXELS, MAX_PNG_DIMENSION} from './cli/png.mjs';
import {spriteHitboxManifest} from '../src/editor/sprite-hitboxes.mjs';
import {reportSpriteDuplicates} from '../src/editor/sprite-duplicates.mjs';
import {spritePivotManifest,SPRITE_PIVOT_PRESETS} from '../src/editor/sprite-pivots.mjs';
import {planSpriteSheet,createRawSpriteArchive,rawSpriteFrame,MAX_SPRITE_FRAMES} from '../src/editor/sprite-sheet.mjs';
import {validateAnimationRange,spritePlaybackSequence,SPRITE_PLAYBACK_ORDERS,MIN_SPRITE_FPS,MAX_SPRITE_FPS} from '../src/editor/sprite-animation.mjs';
import {encodeAnimatedPNG,validateAnimatedPNG,supportsAnimatedPNG,MAX_APNG_PLAYS} from '../src/export/animated-png.mjs';
import {inspectAtlasPng,fitRawAtlasGrid,buildRawSpriteAtlas,createSpriteAtlasZip,MAX_ATLAS_FILE_BYTES,MAX_ATLAS_INPUT_BYTES,MAX_ATLAS_CELL_DIMENSION} from '../src/editor/sprite-atlas.mjs';
import {replicateRgbaPixels} from '../src/export/pixel-upscale.mjs';
import {planSpriteOutline,outlineDecodedLocalPNG} from '../src/export/sprite-outline.mjs';
import {applyPaletteSwap,paletteSwapManifest,parsePaletteSwapPreset,MAX_SWAP_PRESET_BYTES} from '../src/export/palette-swap.mjs';
import {trimAlphaBounds,alphaTrimManifest} from '../src/export/alpha-trim.mjs';
import {planNineSlice,buildNineSlicePixels,nineSliceManifest} from '../src/export/nine-slice.mjs';
import {planTexturePadding,padDecodedLocalPNG} from '../src/export/texture-padding.mjs';
import {buildPaletteTexture,paletteTextureManifest} from '../src/export/palette-texture.mjs';
import {validateRecolorPair,recolorDecodedLocalPNG} from '../src/export/indexed-recolor.mjs';

const MAX_FILES=64;
const MAX_PALETTE_WORK=128_000_000;
const HELP='DitherRune CLI — deterministic local PNG dithering\n\n'+
  'Usage:\n'+
  '  node tools/ditherrune-cli.mjs [options] input.png [more.png ...]\n'+
  '  node tools/ditherrune-cli.mjs --audit [--require-indexed] input.png [more.png ...]\n'+
  '  node tools/ditherrune-cli.mjs --tile-audit [--require-matching-edges] input.png [more.png ...]\n'+
  '  node tools/ditherrune-cli.mjs --palette-texture --palette ID -o texture.png [texture options]\n'+
  '  node tools/ditherrune-cli.mjs --palette-texture-map --palette-file palette.gpl [texture options]\n'+
  '  node tools/ditherrune-cli.mjs --palette-order METHOD --palette ID -o ordered.hex\n'+
  '  node tools/ditherrune-cli.mjs --palette-order-map METHOD --palette-file palette.gpl\n'+
  '  node tools/ditherrune-cli.mjs --pack-rgb --red-file ao.png --red-channel red --green-file rough.png --green-channel red --blue-value 0 -o orm.png\n'+
  '  node tools/ditherrune-cli.mjs --pack-rgb-map [same explicit three lane settings, no output]\n'+
  '  node tools/ditherrune-cli.mjs --extract-channels red,green,blue [--invert-channels blue] -o masks.zip packed.png\n'+
  '  node tools/ditherrune-cli.mjs --extract-channels alpha -o opacity.png source.png\n'+
  '  node tools/ditherrune-cli.mjs --upscale N [-o FILE | --output-dir DIRECTORY] input.png [more.png ...]\n'+
  '  node tools/ditherrune-cli.mjs --pad-texture N [--pad-mode clamp|wrap] input.png [more.png ...]\n'+
  '  node tools/ditherrune-cli.mjs --palette-swap rules.json -o variant.png input.png\n'+
  '  node tools/ditherrune-cli.mjs --palette-swap-map rules.json input.png\n'+
  '  node tools/ditherrune-cli.mjs --trim-alpha -o trimmed.png input.png\n'+
  '  node tools/ditherrune-cli.mjs --trim-alpha-map input.png\n'+
  '  node tools/ditherrune-cli.mjs --nine-slice WIDTHxHEIGHT --slice-left N --slice-right N --slice-top N --slice-bottom N -o panel.png input.png\n'+
  '  node tools/ditherrune-cli.mjs --nine-slice-map WIDTHxHEIGHT [same four explicit margins] input.png\n'+
  '  node tools/ditherrune-cli.mjs --outline N --outline-color HEX [outline options] input.png [more.png ...]\n'+
  '  node tools/ditherrune-cli.mjs --recolor HEX --replace-with HEX input.png [more.png ...]\n'+
  '  node tools/ditherrune-cli.mjs --slice WIDTHxHEIGHT [grid options] input.png [more.png ...]\n'+
  '  node tools/ditherrune-cli.mjs --sprite-pivots WIDTHxHEIGHT [grid options] --pivot-anchor center [--pivot-overrides overrides.json] input.png\n'+
  '  node tools/ditherrune-cli.mjs --sprite-hitboxes WIDTHxHEIGHT [grid options] [--hitbox-default full-frame] [--hitbox-overrides overrides.json] input.png\n'+
  '  node tools/ditherrune-cli.mjs --sprite-duplicates WIDTHxHEIGHT [grid options] input.png\n'+
  '  node tools/ditherrune-cli.mjs --animate WIDTHxHEIGHT --start N --end N --fps N --plays N [--animation-order forward|reverse|ping-pong] input.png\n'+
  '  node tools/ditherrune-cli.mjs --atlas -o atlas.zip [atlas options] sprite.png [more.png ...]\n'+
  '  node tools/ditherrune-cli.mjs --list-palettes | --list-algorithms | --help\n\n'+
  'Options:\n'+
  '  -o, --output FILE          Explicit output path for the selected operation\n'+
  '  --output-dir DIRECTORY     Existing directory for operation output files\n'+
  '  --palette ID               Built-in palette (default: black-white)\n'+
  '  --palette-file FILE        Local JSON/GPL/HEX/TXT/CSS palette (instead of --palette)\n'+
  '  --algorithm ID             Dithering algorithm (default: floyd-steinberg)\n'+
  '  --format rgba|indexed      Lossless PNG output (default: rgba)\n'+
  '  --alpha preserve|composite Transparency handling (default: preserve)\n'+
  '  --background HEX           Composite background (default: #FFFFFF)\n'+
  '  --method rgb|linear-rgb|lab76 Color-distance method (default: rgb)\n'+
  '  --strength N               Error diffusion strength (0–1)\n'+
  '  --ordered-strength N       Bayer strength (0–1)\n'+
  '  --matrix-size 2|4|8        Bayer matrix size\n'+
  '  --randomness N             Random dithering strength (0–1)\n'+
  '  --seed N                   Unsigned 32-bit random seed (default: 1)\n'+
  '  --serpentine               Alternate diffusion scan directions\n'+
  '  --audit                    Read-only exact decoded PNG palette/alpha JSON to stdout\n'+
  '  --require-indexed          Audit only: exit nonzero if any PNG exceeds 256 RGBA entries\n'+
  '  --tile-audit               Read-only exact opposite-edge PNG report (bounded coordinates)\n'+
  '  --require-matching-edges   Tile audit only: exit nonzero on any opposite-edge mismatch\n'+
  '  --palette-texture          Exact palette-only RGBA PNG; explicit palette and -o required\n'+
  '  --palette-texture-map      Read-only palette texture coordinates JSON to stdout\n'+
  '  --palette-order METHOD     Reorder exact RGB; explicit palette and -o .json/.gpl/.hex/.txt/.css\n'+
  '  --palette-order-map METHOD Read-only original-to-new zero-based palette index map JSON\n'+
  '  METHOD: luminance-asc | luminance-desc | hue | rgb | reverse\n'+
  '  --pack-rgb                 Pack three explicit raw decoded PNG/constant lanes, opaque PNG -o required\n'+
  '  --pack-rgb-map             Validate all lanes and emit read-only exact mapping JSON to stdout\n'+
  '  --red-file FILE | --red-value N   Red lane PNG or constant byte (0–255)\n'+
  '  --red-channel red|green|blue|alpha Required for a red PNG lane; --red-invert optional\n'+
  '  --green-file/--green-value/--green-channel/--green-invert and equivalent --blue-* flags\n'+
  '  --extract-channels LIST    Selected raw red,green,blue,alpha grayscale masks, explicit output\n'+
  '  --invert-channels LIST     Optional unique subset of selected channels to invert (255-byte)\n'+
  '  --texture-layout horizontal|vertical|grid Texture geometry (default grid)\n'+
  '  --texture-cell N           Square swatch size in pixels (1–32, default 16)\n'+
  '  --texture-columns N        Requested grid columns (2–16, grid only, default 4)\n'+
  '  --upscale N                Separate exact 2–8× raw RGBA PNG enlargement (no dither)\n'+
  '  --pad-texture N            Separate raw PNG copied border of 1–8 pixels per edge\n'+
  '  --pad-mode clamp|wrap      Nearest edge extrusion or periodic wrap (default clamp)\n'+
  '  --palette-swap FILE        Simultaneous 1–16 exact RGB rules from local JSON; explicit -o PNG required\n'+
  '  --palette-swap-map FILE    Read-only exact raw RGB match report from same rules JSON\n'+
  '  --trim-alpha               Exact raw alpha > 0 bounds crop, explicit -o PNG required\n'+
  '  --trim-alpha-map           Read-only exact raw alpha bounds JSON to stdout\n'+
  '  --nine-slice WIDTHxHEIGHT  Resize raw RGBA with fixed margins; explicit -o PNG required\n'+
  '  --nine-slice-map WIDTHxHEIGHT Read-only exact source/target slice geometry JSON\n'+
  '  --slice-left N --slice-right N --slice-top N --slice-bottom N  Four explicit nonnegative pixel margins\n'+
  '  --outline N                Separate 1–4 px raw RGBA silhouette outline\n'+
  '  --outline-color HEX        Required exact opaque six-digit RGB outline color\n'+
  '  --outline-shape diamond|square Neighbor geometry (default diamond)\n'+
  '  --outline-canvas pad|same   Pad each edge by thickness or retain extent (default pad)\n'+
  '  --recolor HEX              Exact existing visible RGB to replace (indexed output only)\n'+
  '  --replace-with HEX         Exact replacement RGB; requires --recolor\n'+
  '  --slice WIDTHxHEIGHT       Exact complete sprite cells as ZIP with v1 frames.json\n'+
  '  --sprite-pivots WIDTHxHEIGHT Read-only complete-frame pivot metadata JSON to stdout\n'+
  '  --pivot-anchor PRESET      Shared top/center/bottom anchor, default center\n'+
  '  --pivot-overrides FILE     Local schemaVersion 1 JSON, max 512 exact frame overrides\n'+
  '  --sprite-hitboxes WIDTHxHEIGHT Read-only complete-frame collision rectangle JSON to stdout\n'+
  '  --sprite-duplicates WIDTHxHEIGHT Read-only exact raw complete-frame duplicate groups JSON\n'+
  '  --hitbox-default none|full-frame Shared rectangle preset (default none)\n'+
  '  --hitbox-overrides FILE   Local schemaVersion 1 JSON, explicit frame rectangles or null\n'+
  '  --offset-x N               Sprite left offset in pixels (default 0)\n'+
  '  --offset-y N               Sprite top offset in pixels (default 0)\n'+
  '  --spacing-x N              Sprite horizontal gap in pixels (default 0)\n'+
  '  --spacing-y N              Sprite vertical gap in pixels (default 0)\n'+
  '  --animate WIDTHxHEIGHT     Lossless APNG of selected raw sprite frames\n'+
  '  --start N                  First complete frame (one-based, required with --animate)\n'+
  '  --end N                    Last complete frame, inclusive (required with --animate)\n'+
  '  --fps N                    Exact integer 1–24 FPS (required with --animate)\n'+
  '  --plays N                  0 = forever, 1–99 total plays (required with --animate)\n'+
  '  --animation-order forward|reverse|ping-pong Playback/APNG order (default forward)\n'+
  '  --atlas                    Assemble input PNGs into one fixed-cell atlas ZIP\n'+
  '  --columns N                Atlas columns (default: fit bounded square-like grid)\n'+
  '  --cell-width N             Atlas cell width (default: largest sprite width)\n'+
  '  --cell-height N            Atlas cell height (default: largest sprite height)\n'+
  '  --gap N                    Atlas gap between cells (0–128, default 0)\n'+
  '  --padding N                Atlas outer padding (0–128, default 0)\n'+
  '  --alignment center|top-left Atlas cell alignment (default center)\n'+
  '  --                         End option parsing (for paths starting with -)\n\n'+
  'No existing files are overwritten. Up to 64 local PNG files per invocation.\n';
const packValueOptions=MASK_PACK_OUTPUTS.flatMap(channel=>['file','value','channel'].map(option=>`--${channel}-${option}`));
const packInvertOptions=MASK_PACK_OUTPUTS.map(channel=>`--${channel}-invert`);
const values=new Set([...packValueOptions,'--output','--output-dir','--palette','--palette-file','--algorithm','--format','--alpha','--background','--method','--strength','--ordered-strength','--matrix-size','--randomness','--seed','--upscale','--pad-texture','--pad-mode','--nine-slice','--nine-slice-map','--slice-left','--slice-right','--slice-top','--slice-bottom','--outline','--outline-color','--outline-shape','--outline-canvas','--texture-layout','--texture-cell','--texture-columns','--palette-order','--palette-order-map','--palette-swap','--palette-swap-map','--extract-channels','--invert-channels','--recolor','--replace-with','--slice','--sprite-pivots','--pivot-anchor','--pivot-overrides','--sprite-hitboxes','--sprite-duplicates','--hitbox-default','--hitbox-overrides','--offset-x','--offset-y','--spacing-x','--spacing-y','--columns','--cell-width','--cell-height','--gap','--padding','--alignment','--animate','--start','--end','--fps','--plays','--animation-order']);
function fail(message){throw new Error(message);}
function localPath(value){
  if(/^[A-Za-z][A-Za-z0-9+.-]*:\/\//.test(value)||value.includes('\0'))fail('Only local filesystem paths are supported.');
  return resolve(value);
}
function parseArgs(args){
  const options=new Map(),files=[];
  let positional=false;
  for(let i=0;i<args.length;i++){
    const arg=args[i];
    if(!positional&&arg==='--'){positional=true;continue;}
    if(positional||!arg.startsWith('-')){files.push(localPath(arg));continue;}
    const key=arg==='-o'?'--output':arg==='-h'?'--help':arg;
    if(options.has(key))fail('Duplicate option: '+key);
    if(values.has(key)){
      const value=args[++i];
      if(value===undefined||value.startsWith('-'))fail('Missing value for '+key+'.');
      options.set(key,value);
    }else if(['--help','--list-algorithms','--list-palettes','--serpentine','--audit','--require-indexed','--tile-audit','--require-matching-edges','--trim-alpha','--trim-alpha-map','--palette-texture','--palette-texture-map','--atlas','--pack-rgb','--pack-rgb-map',...packInvertOptions].includes(key))options.set(key,true);
    else fail('Unknown option: '+arg);
  }
  if(files.length>MAX_FILES)fail('At most 64 input files are allowed.');
  return {options,files};
}
function enumValue(options,key,choices,fallback){
  const value=options.get(key)??fallback;
  if(!choices.includes(value))fail(key+' must be one of: '+choices.join(', ')+'.');
  return value;
}
function numberValue(options,key,min,max,fallback,integer=false){
  if(!options.has(key))return fallback;
  const raw=options.get(key);
  if(!/^(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)$/.test(raw))fail(key+' requires a numeric literal.');
  const value=Number(raw);
  if(!Number.isFinite(value)||value<min||value>max||(integer&&!Number.isSafeInteger(value)))fail(key+' must be '+(integer?'an integer ':'')+'between '+min+' and '+max+'.');
  return value;
}
async function readBounded(path,limit){
  // Reject nonregular files (including symlinks) before opening; O_NOFOLLOW
  // protects against a replacement symlink, O_NONBLOCK against a replaced FIFO.
  const initial=await lstat(path);
  if(!initial.isFile())fail('Not a regular file: '+path);
  const handle=await open(path,fsConstants.O_RDONLY|(fsConstants.O_NOFOLLOW??0)|(fsConstants.O_NONBLOCK??0));
  try{
    const info=await handle.stat();
    if(!info.isFile()||info.size>limit)fail('File is not regular or exceeds '+limit+' bytes: '+path);
    if(initial.dev!==info.dev||initial.ino!==info.ino)fail('Input changed while opening: '+path);
    const buffer=Buffer.alloc(info.size+1);
    let offset=0;
    while(offset<buffer.length){
      const {bytesRead}=await handle.read(buffer,offset,buffer.length-offset,offset);
      if(!bytesRead)break;
      offset+=bytesRead;
    }
    if(offset!==info.size)fail('Input file size changed while reading: '+path);
    return buffer.subarray(0,offset);
  }finally{await handle.close();}
}
async function loadPaletteDefinition(options,{useFileName=false}={}){
  if(options.has('--palette')&&options.has('--palette-file'))fail('Choose either --palette or --palette-file, not both.');
  if(!options.has('--palette-file'))return getPalette(options.get('--palette')??'black-white');
  const path=localPath(options.get('--palette-file'));
  const format=detectPaletteFormat(path),json=extname(path).toLowerCase()==='.json';
  if(!format&&!json)fail('Unsupported palette file extension.');
  const bytes=await readBounded(path,json?64*1024:MAX_PALETTE_TEXT_BYTES);
  let text;
  try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{fail('Palette file must be valid UTF-8.');}
  const name=useFileName?(basename(path,extname(path)).trim().slice(0,64)||'Imported palette'):'Imported palette';
  return json?parsePaletteJSON(text):importPaletteText(text,format,{name});
}
async function loadPalette(options){return (await loadPaletteDefinition(options)).colors;}
async function ensureAbsent(path){
  try{await lstat(path);}catch(error){if(error.code==='ENOENT')return;throw error;}
  fail('Output already exists (not overwritten): '+path);
}
async function publishExclusive(path,data){
  // Link a complete temporary file into place atomically without replacing any
  // existing output, including files created concurrently after preflight.
  const temporary=join(dirname(path),'.ditherrune-'+randomUUID()+'.tmp');
  let created=false;
  try{
    const handle=await open(temporary,'wx',0o600);
    created=true;
    try{await handle.writeFile(data);}finally{await handle.close();}
    try{await link(temporary,path);}catch(error){if(error.code==='EEXIST')fail('Output already exists (not overwritten): '+path);throw error;}
  }finally{if(created)await unlink(temporary);}
}
async function prepareJobs(options,files,{suffix='.dither',extension='.png'}={}){
  const single=options.get('--output'),folder=options.get('--output-dir');
  if(single&&folder)fail('Choose --output or --output-dir, not both.');
  if(single&&files.length!==1)fail('--output requires exactly one input.');
  if(folder&&!(await stat(localPath(folder))).isDirectory())fail('--output-dir must be an existing directory.');
  const inputs=new Set(files),outputs=new Set(),jobs=[];
  for(const input of files){
    if(extname(input).toLowerCase()!=='.png')fail('Expected a local .png file: '+input);
    const output=single?localPath(single):join(folder?localPath(folder):dirname(input),basename(input,extname(input))+suffix+extension);
    if(extname(output).toLowerCase()!==extension)fail('Output path must end in '+extension+'.');
    if(inputs.has(output)||outputs.has(output))fail('Input/output collision or duplicate output: '+output);
    outputs.add(output);
    await ensureAbsent(output);
    if(!(await stat(dirname(output))).isDirectory())fail('Output directory must exist: '+dirname(output));
    jobs.push({input,output});
  }
  return jobs;
}
async function auditFiles(options,files){
  if([...options.keys()].some(key=>!['--audit','--require-indexed'].includes(key)))
    fail('--audit is read-only; do not combine it with conversion or output options.');
  if(!files.length)fail('Provide at least one local PNG for --audit.');
  const requireIndexed=options.has('--require-indexed'),reports=[];
  let failures=0;
  for(const input of files){
    try{
      if(extname(input).toLowerCase()!=='.png')fail('Expected a local .png file: '+input);
      const image=decodePNG(await readBounded(input,MAX_PNG_BYTES));
      const audit=auditDecodedLocalPNG(image),indexedEligible=audit.rgbaCount!==null;
      reports.push({path:input,status:'ok',indexedEligible,audit});
      if(requireIndexed&&!indexedEligible){
        failures++;console.error('DitherRune: '+input+': exceeds 256 distinct RGBA entries.');
      }
    }catch(error){
      failures++;reports.push({path:input,status:'error',error:error.message});
      console.error('DitherRune: '+input+': '+error.message);
    }
  }
  // One deterministic JSON document, including independent input failures.
  // Nothing is written by the CLI: callers can redirect stdout themselves.
  process.stdout.write(JSON.stringify({schemaVersion:1,mode:'palette-audit',requireIndexed,files:reports},null,2)+'\n');
  if(failures)process.exitCode=1;
}
const paletteTextureOptions=['--texture-layout','--texture-cell','--texture-columns'];
async function paletteTextureFile(options,files){
  const mapOnly=options.has('--palette-texture-map'),mode=mapOnly?'--palette-texture-map':'--palette-texture';
  if([...options.keys()].some(key=>![mode,'--palette','--palette-file',...paletteTextureOptions,...(mapOnly?[]:['--output'])].includes(key)))
    fail(mode+' is a separate palette-only operation; do not combine it with conversion, audit or other output modes.');
  if(files.length)fail(mode+' accepts no image or positional input; choose an explicit palette.');
  if(!options.has('--palette')&&!options.has('--palette-file'))fail(mode+' requires --palette ID or --palette-file FILE.');
  if(options.has('--palette')&&options.has('--palette-file'))fail('Choose either --palette or --palette-file, not both.');
  const layout=enumValue(options,'--texture-layout',['horizontal','vertical','grid'],'grid');
  if(layout!=='grid'&&options.has('--texture-columns'))fail('--texture-columns is only valid with grid layout.');
  const settings={layout,cellSize:numberValue(options,'--texture-cell',1,32,16,true),columns:numberValue(options,'--texture-columns',2,16,4,true)};
  let output;
  if(!mapOnly){
    if(!options.has('--output'))fail('--palette-texture requires an explicit -o .png output path.');
    output=localPath(options.get('--output'));
    if(extname(output).toLowerCase()!=='.png')fail('Output path must end in .png.');
    await ensureAbsent(output);
    if(!(await stat(dirname(output))).isDirectory())fail('Output directory must exist: '+dirname(output));
  }
  const palette=await loadPaletteDefinition(options,{useFileName:true});
  if(mapOnly){
    process.stdout.write(JSON.stringify(paletteTextureManifest(palette.colors,settings,palette.name),null,2)+'\n');
    return;
  }
  const result=buildPaletteTexture(palette.colors,settings),bytes=encodeRgbaPNG(result.image);
  await publishExclusive(output,bytes);
  console.log(output+' ('+result.plan.width+'x'+result.plan.height+', '+result.plan.entries.length+' palette colors, '+result.plan.unusedCells+' unused cells, '+bytes.length+' bytes)');
}
async function paletteOrderFile(options,files){
  const mapOnly=options.has('--palette-order-map'),mode=mapOnly?'--palette-order-map':'--palette-order';
  if([...options.keys()].some(key=>![mode,'--palette','--palette-file',...(mapOnly?[]:['--output'])].includes(key)))
    fail(mode+' is a separate palette-only operation; do not combine it with conversion, audit or other output modes.');
  if(files.length)fail(mode+' accepts no image or positional input; choose an explicit palette.');
  if(options.has('--palette')===options.has('--palette-file'))fail(mode+' requires exactly one of --palette ID or --palette-file FILE.');
  const method=enumValue(options,mode,Object.keys(PALETTE_ORDER_METHODS));
  let output,format;
  if(!mapOnly){
    if(!options.has('--output'))fail('--palette-order requires an explicit -o .json, .gpl, .hex, .txt or .css output path.');
    output=localPath(options.get('--output'));
    format=extname(output).toLowerCase()==='.json'?'json':detectPaletteFormat(output);
    if(!format)fail('Output path must end in .json, .gpl, .hex, .txt or .css.');
    await ensureAbsent(output);
    if(!(await stat(dirname(output))).isDirectory())fail('Output directory must exist: '+dirname(output));
  }
  const source=await loadPaletteDefinition(options,{useFileName:true}),name=source.name.slice(0,54)+' Ordered';
  if(mapOnly){
    process.stdout.write(JSON.stringify(paletteOrderManifest(source.name,name,source.colors,method),null,2)+'\n');
    return;
  }
  const result=orderPalette(source.colors,method),palette={name,colors:result.colors};
  const content=format==='json'?serializePaletteJSON(palette):exportPaletteText(palette,format);
  await publishExclusive(output,Buffer.from(content,'utf8'));
  console.log(output+' ('+result.colors.length+' exact colors, '+result.moved+' indices moved, '+method+')');
}
async function packRgbFile(options,files){
  const mapOnly=options.has('--pack-rgb-map'),mode=mapOnly?'--pack-rgb-map':'--pack-rgb';
  if([...options.keys()].some(key=>![mode,...packValueOptions,...packInvertOptions,...(mapOnly?[]:['--output'])].includes(key)))
    fail(mode+' is a separate exact channel operation; do not combine it with conversion, audit or other output modes.');
  if(files.length)fail(mode+' accepts no positional PNG input; choose three explicit lanes.');
  let output;
  if(!mapOnly){
    if(!options.has('--output'))fail('--pack-rgb requires an explicit -o .png output path.');
    output=localPath(options.get('--output'));
    if(extname(output).toLowerCase()!=='.png')fail('Output path must end in .png.');
    await ensureAbsent(output);
    if(!(await stat(dirname(output))).isDirectory())fail('Output directory must exist: '+dirname(output));
  }
  const lanes=[];
  // Every file is checked as a local regular bounded PNG before any raw decode.
  // The shared static PNG inspector rejects animated containers, large sides and
  // invalid chunk structure; the independent CLI decoder validates CRC/format.
  for(const channel of MASK_PACK_OUTPUTS){
    const fileKey=`--${channel}-file`,valueKey=`--${channel}-value`,channelKey=`--${channel}-channel`,invert=options.has(`--${channel}-invert`);
    if(options.has(fileKey)===options.has(valueKey))fail(`Choose exactly one of ${fileKey} or ${valueKey}.`);
    if(options.has(valueKey)){
      if(options.has(channelKey))fail(channelKey+' is only valid with '+fileKey+'.');
      lanes.push({mode:'constant',value:numberValue(options,valueKey,0,255,undefined,true),invert});continue;
    }
    if(!options.has(channelKey))fail(channelKey+' is required with '+fileKey+'.');
    const sourceChannel=enumValue(options,channelKey,['red','green','blue','alpha']),path=localPath(options.get(fileKey));
    if(extname(path).toLowerCase()!=='.png')fail('Expected a local .png file: '+path);
    if(output===path)fail('Input/output collision: '+path);
    const bytes=await readBounded(path,MASK_PACK_FILE_BYTES);
    let meta;try{meta=await inspectAtlasPng(new File([bytes],basename(path),{type:'image/png'}));}catch(error){fail(channel+' lane: '+error.message);}
    lanes.push({mode:'image',sourceChannel,invert,name:meta.name,width:meta.width,height:meta.height,size:meta.size,bytes});
  }
  const plan=planMaskPack(lanes),image=allocateMaskPack(plan);
  for(const [i,lane] of lanes.entries()){
    const decoded=lane.mode==='image'?decodePNG(lane.bytes):null;
    if(decoded&&(decoded.width!==plan.width||decoded.height!==plan.height))fail('Decoded PNG dimensions differ from the validated header.');
    await writeMaskPackLane(image,plan,i,decoded?.data??null,{yieldControl:async()=>{}});
  }
  if(mapOnly){process.stdout.write(JSON.stringify({...plan,scope:'decoded-local-rgb-mask-pack'},null,2)+'\n');return;}
  const bytes=encodeRgbaPNG(image);await publishExclusive(output,bytes);
  console.log(output+' ('+image.width+'x'+image.height+', three exact RGB lanes, alpha 255, '+bytes.length+' bytes)');
}
function extractChannelList(value,label){
  const items=value.split(',');
  if(!items.length||items.length>4||items.some(item=>!MASK_EXTRACT_CHANNELS.includes(item))||new Set(items).size!==items.length)
    fail(label+' requires a comma-separated list of unique red,green,blue,alpha channels.');
  return items;
}
async function extractChannelFile(options,files){
  if([...options.keys()].some(key=>!['--extract-channels','--invert-channels','--output'].includes(key)))
    fail('--extract-channels is a separate exact grayscale operation; do not combine with conversion, audit or other output modes.');
  if(files.length!==1||!options.has('--output'))fail('--extract-channels requires exactly one local PNG and an explicit -o .png or .zip path.');
  const selected=extractChannelList(options.get('--extract-channels'),'--extract-channels'),inverted=options.has('--invert-channels')?extractChannelList(options.get('--invert-channels'),'--invert-channels'):[];
  if(inverted.some(channel=>!selected.includes(channel)))fail('--invert-channels must be a subset of the selected channels.');
  const input=files[0],output=localPath(options.get('--output')),extension=extname(output).toLowerCase();
  if(extname(input).toLowerCase()!=='.png')fail('Expected a local .png file: '+input);
  if(!['.png','.zip'].includes(extension)||extension==='.png'&&selected.length!==1)fail('Choose .png for one selected channel or .zip for selected channels and channels.json.');
  if(input===output)fail('Input/output collision: '+output);
  await ensureAbsent(output);if(!(await stat(dirname(output))).isDirectory())fail('Output directory must exist: '+dirname(output));
  const bytes=await readBounded(input,MASK_PACK_FILE_BYTES),meta=await inspectAtlasPng(new File([bytes],basename(input),{type:'image/png'}));
  const plan={...planMaskExtraction(meta,selected.map(channel=>({channel,invert:inverted.includes(channel)}))),scope:'decoded-local-rgba-mask-extract'};
  const decoded=decodePNG(bytes),yieldControl=async()=>{};
  // One raw decode and complete opacity scan before producing any outputs.
  await validateMaskExtractionPixels(decoded,plan,{yieldControl});
  if(extension==='.png'){
    const image=await extractMaskChannelPixels(decoded,plan,plan.channels[0],{yieldControl,alreadyValidated:true}),png=encodeRgbaPNG(image);
    await publishExclusive(output,png);console.log(output+' ('+plan.width+'x'+plan.height+', '+plan.channels[0].sourceChannel+' exact opaque grayscale, '+png.length+' bytes)');return;
  }
  const outputs=[];let total=0;
  for(const selection of plan.channels){
    const image=await extractMaskChannelPixels(decoded,plan,selection,{yieldControl,alreadyValidated:true}),png=encodeRgbaPNG(image);
    total+=png.length;if(total>MASK_EXTRACT_ARCHIVE_BYTES)fail('Selected PNGs exceed the 64 MiB combined output limit.');
    outputs.push({...selection,blob:new Blob([png],{type:'image/png'})});
  }
  const zip=await createMaskExtractZip({plan,outputs}),archive=new Uint8Array(await zip.arrayBuffer());
  await publishExclusive(output,archive);console.log(output+' ('+plan.channels.length+' exact opaque grayscale PNGs and channels.json, '+archive.length+' bytes)');
}
async function tileAuditFiles(options,files){
  if([...options.keys()].some(key=>!['--tile-audit','--require-matching-edges'].includes(key)))
    fail('--tile-audit is read-only; do not combine it with conversion or output options.');
  if(!files.length)fail('Provide at least one local PNG for --tile-audit.');
  const requireMatchingEdges=options.has('--require-matching-edges'),reports=[];
  let failures=0;
  for(const input of files){
    try{
      if(extname(input).toLowerCase()!=='.png')fail('Expected a local .png file: '+input);
      const image=decodePNG(await readBounded(input,MAX_PNG_BYTES)),audit=inspectDecodedTileSeams(image);
      const matchingEdges=audit.horizontal.mismatchCount===0&&audit.vertical.mismatchCount===0;
      reports.push({path:input,status:'ok',matchingEdges,audit});
      if(requireMatchingEdges&&!matchingEdges){
        failures++;
        console.error('DitherRune: '+input+': opposite-edge mismatches: horizontal '+audit.horizontal.mismatchCount+', vertical '+audit.vertical.mismatchCount+'.');
      }
    }catch(error){
      failures++;reports.push({path:input,status:'error',error:error.message});
      console.error('DitherRune: '+input+': '+error.message);
    }
  }
  process.stdout.write(JSON.stringify({schemaVersion:1,mode:'tile-seam-audit',requireMatchingEdges,files:reports},null,2)+'\n');
  if(failures)process.exitCode=1;
}
async function upscaleFiles(options,files){
  if([...options.keys()].some(key=>!['--upscale','--output','--output-dir'].includes(key)))
    fail('--upscale is a separate exact enlargement; do not combine it with dithering, format, palette or audit options.');
  if(!files.length)fail('Provide at least one local PNG for --upscale.');
  const factor=numberValue(options,'--upscale',2,8,null,true);
  const jobs=await prepareJobs(options,files,{suffix:'.upscaled-'+factor+'x'});
  let failures=0;
  for(const {input,output} of jobs){
    try{
      const image=decodePNG(await readBounded(input,MAX_PNG_BYTES));
      const scaled=replicateRgbaPixels(image,factor,{maxPixels:MAX_PNG_PIXELS});
      const bytes=encodeRgbaPNG(scaled);
      await publishExclusive(output,bytes);
      console.log(input+' -> '+output+' ('+scaled.width+'x'+scaled.height+', '+bytes.length+' bytes)');
    }catch(error){failures++;console.error('DitherRune: '+input+': '+error.message);}
  }
  if(failures)process.exitCode=1;
}
async function padTextureFiles(options,files){
  if([...options.keys()].some(key=>!['--pad-texture','--pad-mode','--output','--output-dir'].includes(key)))
    fail('--pad-texture is a separate raw RGBA PNG operation; do not combine it with other processing, palette, format or audit options.');
  if(!files.length)fail('Provide at least one local PNG for --pad-texture.');
  const padding=numberValue(options,'--pad-texture',1,8,null,true),mode=enumValue(options,'--pad-mode',['clamp','wrap'],'clamp');
  const settings=planTexturePadding(1,1,{padding,mode});
  const jobs=await prepareJobs(options,files,{suffix:'.pad-'+padding+'px-'+mode});
  let failures=0;
  for(const {input,output} of jobs){
    try{
      const source=decodePNG(await readBounded(input,MAX_PNG_BYTES));
      const result=padDecodedLocalPNG(source,settings),bytes=encodeRgbaPNG(result.image);
      await publishExclusive(output,bytes);
      console.log(input+' -> '+output+' ('+result.image.width+'x'+result.image.height+', '+result.plan.paddingPixels+' copied border pixels, '+bytes.length+' bytes)');
    }catch(error){failures++;console.error('DitherRune: '+input+': '+error.message);}
  }
  if(failures)process.exitCode=1;
}
const outlineOptions=['--outline-color','--outline-shape','--outline-canvas'];
async function readPaletteSwapRules(path){
  if(extname(path).toLowerCase()!=='.json')fail('Palette swap requires a local .json rules file.');
  const bytes=await readBounded(path,MAX_SWAP_PRESET_BYTES);let text;
  try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{fail('Palette swap rules must be valid UTF-8 JSON.');}
  return parsePaletteSwapPreset(text);
}
async function paletteSwapFile(options,files){
  const map=options.has('--palette-swap-map'),flag=map?'--palette-swap-map':'--palette-swap';
  if([...options.keys()].some(key=>![flag,...(map?[]:['--output'])].includes(key)))
    fail(flag+' is a separate simultaneous raw RGB replacement operation; do not combine with other modes or output options.');
  if(files.length!==1)fail(flag+' requires exactly one local PNG.');
  const input=files[0];if(extname(input).toLowerCase()!=='.png')fail('Expected a local .png file: '+input);
  const rules=await readPaletteSwapRules(localPath(options.get(flag)));let output;
  if(!map){
    if(!options.has('--output'))fail('--palette-swap requires an explicit -o .png output path.');
    output=localPath(options.get('--output'));if(extname(output).toLowerCase()!=='.png')fail('Palette swap output must end in .png.');
    await ensureAbsent(output);if(!(await stat(dirname(output))).isDirectory())fail('Output directory must exist: '+dirname(output));
  }
  const image=decodePNG(await readBounded(input,MAX_PNG_BYTES)),result=await applyPaletteSwap(image,rules);
  if(map){process.stdout.write(JSON.stringify({...paletteSwapManifest(result),scope:'palette-swap-raw-decoded-rgba'},null,2)+'\n');return;}
  if(!result.matched)fail('No exact visible RGB matches; no output written. Use --palette-swap-map for the read-only report.');
  const bytes=encodeRgbaPNG(result.image);await publishExclusive(output,bytes);
  console.log(input+' -> '+output+' ('+result.image.width+'x'+result.image.height+', '+result.matched+' exact matches, '+bytes.length+' bytes)');
}
async function trimAlphaFile(options,files){
  const map=options.has('--trim-alpha-map'),flag=map?'--trim-alpha-map':'--trim-alpha';
  if([...options.keys()].some(key=>![flag,...(map?[]:['--output'])].includes(key)))
    fail(flag+' is a separate exact raw PNG alpha-bounds operation; do not combine with other modes or output options.');
  if(files.length!==1)fail(flag+' requires exactly one local PNG.');
  const input=files[0];if(extname(input).toLowerCase()!=='.png')fail('Expected a local .png file: '+input);
  let output;
  if(!map){
    if(!options.has('--output'))fail('--trim-alpha requires an explicit -o .png output path.');
    output=localPath(options.get('--output'));if(extname(output).toLowerCase()!=='.png')fail('Alpha trim output must end in .png.');
    await ensureAbsent(output);if(!(await stat(dirname(output))).isDirectory())fail('Output directory must exist: '+dirname(output));
  }
  const image=decodePNG(await readBounded(input,MAX_PNG_BYTES)),result=await trimAlphaBounds(image);
  if(map){const report={...alphaTrimManifest(result),scope:'alpha-bounds-raw-decoded-rgba'};process.stdout.write(JSON.stringify(report,null,2)+'\n');return;}
  const bytes=encodeRgbaPNG(result.image);await publishExclusive(output,bytes);
  console.log(input+' -> '+output+' ('+result.image.width+'x'+result.image.height+', '+(result.empty?'empty placeholder':'alpha > 0 bounds')+', '+bytes.length+' bytes)');
}
const nineMarginOptions=['--slice-left','--slice-right','--slice-top','--slice-bottom'];
async function nineSliceFile(options,files){
  const map=options.has('--nine-slice-map'),flag=map?'--nine-slice-map':'--nine-slice';
  if([...options.keys()].some(key=>![flag,...nineMarginOptions,...(map?[]:['--output'])].includes(key)))
    fail(flag+' is a separate exact raw PNG geometry operation; do not combine with other modes or output options.');
  if(files.length!==1)fail(flag+' requires exactly one local PNG.');
  if(nineMarginOptions.some(key=>!options.has(key)))fail(flag+' requires all four explicit nonnegative --slice-left/right/top/bottom margins.');
  const dims=/^([1-9][0-9]{0,4})x([1-9][0-9]{0,4})$/i.exec(options.get(flag));
  if(!dims||Number(dims[1])>MAX_PNG_DIMENSION||Number(dims[2])>MAX_PNG_DIMENSION)fail(flag+' requires positive whole WIDTHxHEIGHT up to 8,192 per side.');
  const settings={targetWidth:Number(dims[1]),targetHeight:Number(dims[2])};
  for(const key of nineMarginOptions)settings[key.slice(8)]=numberValue(options,key,0,MAX_PNG_DIMENSION-1,0,true);
  const input=files[0];if(extname(input).toLowerCase()!=='.png')fail('Expected a local .png file: '+input);
  let output;
  if(!map){
    if(!options.has('--output'))fail('--nine-slice requires an explicit -o .png output path.');
    output=localPath(options.get('--output'));if(extname(output).toLowerCase()!=='.png')fail('Nine-slice output must end in .png.');
    await ensureAbsent(output);if(!(await stat(dirname(output))).isDirectory())fail('Output directory must exist: '+dirname(output));
  }
  const image=decodePNG(await readBounded(input,MAX_PNG_BYTES)),plan=planNineSlice(image.width,image.height,settings);
  if(map){const report={...nineSliceManifest(plan),scope:'nine-slice-raw-decoded-rgba'};process.stdout.write(JSON.stringify(report,null,2)+'\n');return;}
  const result=await buildNineSlicePixels(image,plan),bytes=encodeRgbaPNG(result.image);
  await publishExclusive(output,bytes);
  console.log(input+' -> '+output+' ('+plan.targetWidth+'x'+plan.targetHeight+', '+bytes.length+' bytes)');
}
async function outlineFiles(options,files){
  if([...options.keys()].some(key=>!['--outline','--output','--output-dir',...outlineOptions].includes(key)))
    fail('--outline is a separate raw RGBA PNG operation; do not combine it with other processing, palette, format or audit options.');
  if(!options.has('--outline-color'))fail('--outline requires --outline-color HEX.');
  if(!files.length)fail('Provide at least one local PNG for --outline.');
  const thickness=numberValue(options,'--outline',1,4,null,true),
    shape=enumValue(options,'--outline-shape',['diamond','square'],'diamond'),
    extent=enumValue(options,'--outline-canvas',['pad','same'],'pad');
  const settings=planSpriteOutline(1,1,{thickness,shape,padded:extent==='pad',color:options.get('--outline-color')});
  const suffix='.outline-'+thickness+'px-'+shape+'-'+extent+'-'+settings.color.slice(1);
  const jobs=await prepareJobs(options,files,{suffix});
  let failures=0;
  for(const {input,output} of jobs){
    try{
      const image=decodePNG(await readBounded(input,MAX_PNG_BYTES));
      const result=await outlineDecodedLocalPNG(image,settings);
      const bytes=encodeRgbaPNG(result.image);
      await publishExclusive(output,bytes);
      console.log(input+' -> '+output+' ('+result.image.width+'x'+result.image.height+', '+result.outlinePixels+' outline pixels, '+bytes.length+' bytes)');
    }catch(error){failures++;console.error('DitherRune: '+input+': '+error.message);}
  }
  if(failures)process.exitCode=1;
}
async function recolorFiles(options,files){
  if([...options.keys()].some(key=>!['--recolor','--replace-with','--output','--output-dir'].includes(key)))
    fail('--recolor is separate exact indexed color replacement; do not combine it with dithering, format, palette, upscale or audit options.');
  if(!options.has('--replace-with'))fail('--recolor requires --replace-with HEX.');
  if(!files.length)fail('Provide at least one local PNG for --recolor.');
  const pair=validateRecolorPair(options.get('--recolor'),options.get('--replace-with'));
  const suffix='.rgb-'+pair.from.slice(1)+'-to-'+pair.to.slice(1);
  const jobs=await prepareJobs(options,files,{suffix});
  let failures=0;
  for(const {input,output} of jobs){
    try{
      const image=decodePNG(await readBounded(input,MAX_PNG_BYTES));
      const recolored=await recolorDecodedLocalPNG(image,pair.from,pair.to);
      const bytes=Buffer.from(await (await encodeIndexedPNG(recolored.image)).arrayBuffer());
      await publishExclusive(output,bytes);
      console.log(input+' -> '+output+' ('+image.width+'x'+image.height+', '+recolored.plan.count+' exact matches, '+bytes.length+' bytes)');
    }catch(error){failures++;console.error('DitherRune: '+input+': '+error.message);}
  }
  if(failures)process.exitCode=1;
}
const sliceGridOptions=['--offset-x','--offset-y','--spacing-x','--spacing-y'];
const animationOptions=['--start','--end','--fps','--plays'];
function readSpriteGrid(options,flag){
  const match=/^([1-9][0-9]{0,4})x([1-9][0-9]{0,4})$/i.exec(options.get(flag));
  if(!match||Number(match[1])>MAX_PNG_DIMENSION||Number(match[2])>MAX_PNG_DIMENSION)
    fail(flag+' requires WIDTHxHEIGHT positive whole-pixel dimensions up to 8,192, such as 16x16.');
  return {frameWidth:Number(match[1]),frameHeight:Number(match[2]),
    offsetX:numberValue(options,'--offset-x',0,MAX_PNG_DIMENSION,0,true),
    offsetY:numberValue(options,'--offset-y',0,MAX_PNG_DIMENSION,0,true),
    spacingX:numberValue(options,'--spacing-x',0,MAX_PNG_DIMENSION,0,true),
    spacingY:numberValue(options,'--spacing-y',0,MAX_PNG_DIMENSION,0,true)};
}
async function readPivotOverrides(options){
  if(!options.has('--pivot-overrides'))return [];
  const path=localPath(options.get('--pivot-overrides'));
  if(extname(path).toLowerCase()!=='.json')fail('--pivot-overrides requires a local .json file.');
  const bytes=await readBounded(path,64*1024);let data;
  try{data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{fail('Pivot overrides must be valid UTF-8 JSON.');}
  if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).sort().join(',')!=='overrides,schemaVersion'||data.schemaVersion!==1||!Array.isArray(data.overrides)||data.overrides.length>MAX_SPRITE_FRAMES)
    fail('Pivot overrides require exactly schemaVersion 1 and an overrides array of at most 512 entries.');
  for(const e of data.overrides){
    if(!e||typeof e!=='object'||Array.isArray(e)||Object.keys(e).sort().join(',')!=='frameIndex,x,y'||![e.frameIndex,e.x,e.y].every(Number.isSafeInteger))
      fail('Each pivot override must contain exactly integer frameIndex, x and y.');
  }
  return data.overrides;
}
async function spritePivotsFile(options,files){
  if([...options.keys()].some(key=>!['--sprite-pivots','--pivot-anchor','--pivot-overrides',...sliceGridOptions].includes(key)))
    fail('--sprite-pivots is read-only; do not combine with output, conversion, audit or other processing modes.');
  if(files.length!==1)fail('--sprite-pivots requires exactly one local PNG.');
  const input=files[0];if(extname(input).toLowerCase()!=='.png')fail('Expected a local .png file: '+input);
  const grid=readSpriteGrid(options,'--sprite-pivots'),preset=enumValue(options,'--pivot-anchor',Object.keys(SPRITE_PIVOT_PRESETS),'center'),overrides=await readPivotOverrides(options);
  const image=decodePNG(await readBounded(input,MAX_PNG_BYTES)),plan=planSpriteSheet(image.width,image.height,grid);
  const report=spritePivotManifest(plan,{preset,overrides});process.stdout.write(JSON.stringify(report,null,2)+'\n');
}
async function readHitboxOverrides(options){
  if(!options.has('--hitbox-overrides'))return [];
  const path=localPath(options.get('--hitbox-overrides'));
  if(extname(path).toLowerCase()!=='.json')fail('--hitbox-overrides requires a local .json file.');
  const bytes=await readBounded(path,64*1024);let data;
  try{data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{fail('Hitbox overrides must be valid UTF-8 JSON.');}
  if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).sort().join(',')!=='overrides,schemaVersion'||data.schemaVersion!==1||!Array.isArray(data.overrides)||data.overrides.length>MAX_SPRITE_FRAMES)
    fail('Hitbox overrides require exactly schemaVersion 1 and an overrides array of at most 512 entries.');
  for(const e of data.overrides){
    if(!e||typeof e!=='object'||Array.isArray(e)||Object.keys(e).sort().join(',')!=='frameIndex,hitbox'||!Number.isSafeInteger(e.frameIndex))
      fail('Each hitbox override requires exactly integer frameIndex and hitbox.');
    const r=e.hitbox;
    if(r!==null&&(!r||typeof r!=='object'||Array.isArray(r)||Object.keys(r).sort().join(',')!=='height,width,x,y'||![r.x,r.y,r.width,r.height].every(Number.isSafeInteger)))
      fail('Each hitbox must be null or exactly integer x, y, width and height.');
  }
  return data.overrides;
}
async function spriteHitboxesFile(options,files){
  if([...options.keys()].some(key=>!['--sprite-hitboxes','--hitbox-default','--hitbox-overrides',...sliceGridOptions].includes(key)))
    fail('--sprite-hitboxes is read-only; do not combine with output, conversion, audit or other processing modes.');
  if(files.length!==1)fail('--sprite-hitboxes requires exactly one local PNG.');
  const input=files[0];if(extname(input).toLowerCase()!=='.png')fail('Expected a local .png file: '+input);
  const grid=readSpriteGrid(options,'--sprite-hitboxes'),preset=enumValue(options,'--hitbox-default',['none','full-frame'],'none'),overrides=await readHitboxOverrides(options);
  const image=decodePNG(await readBounded(input,MAX_PNG_BYTES)),plan=planSpriteSheet(image.width,image.height,grid);
  const report=spriteHitboxManifest(plan,{preset,overrides});process.stdout.write(JSON.stringify(report,null,2)+'\n');
}
async function spriteDuplicateFile(options,files){
  if([...options.keys()].some(key=>!['--sprite-duplicates',...sliceGridOptions].includes(key)))
    fail('--sprite-duplicates is read-only; do not combine with output, conversion, audit or other processing modes.');
  if(files.length!==1)fail('--sprite-duplicates requires exactly one local PNG.');
  const input=files[0];if(extname(input).toLowerCase()!=='.png')fail('Expected a local .png file: '+input);
  const grid=readSpriteGrid(options,'--sprite-duplicates');
  const image=decodePNG(await readBounded(input,MAX_PNG_BYTES)),plan=planSpriteSheet(image.width,image.height,grid);
  const report=await reportSpriteDuplicates(plan,{sourceScope:'raw-decoded-rgba',readFrame:frame=>rawSpriteFrame(image,frame),digest:bytes=>createHash('sha256').update(bytes).digest('hex'),yieldControl:async()=>{}});
  process.stdout.write(JSON.stringify(report,null,2)+'\n');
}
async function sliceFiles(options,files){
  if([...options.keys()].some(key=>!['--slice','--output','--output-dir',...sliceGridOptions].includes(key)))
    fail('--slice is separate raw sprite extraction; do not combine it with dithering, format, palette, recolor, upscale or audit options.');
  if(!files.length)fail('Provide at least one local PNG for --slice.');
  const grid=readSpriteGrid(options,'--slice');
  const jobs=await prepareJobs(options,files,{suffix:'.sprites',extension:'.zip'});
  let failures=0;
  for(const {input,output} of jobs){
    try{
      const image=decodePNG(await readBounded(input,MAX_PNG_BYTES));
      const plan=planSpriteSheet(image.width,image.height,grid);
      const archive=await createRawSpriteArchive(image,plan,{encodePng:encodeRgbaPNG});
      const bytes=Buffer.from(await archive.arrayBuffer());
      await publishExclusive(output,bytes);
      console.log(input+' -> '+output+' ('+plan.count+' complete frames, '+plan.frameWidth+'x'+plan.frameHeight+', '+bytes.length+' bytes)');
    }catch(error){failures++;console.error('DitherRune: '+input+': '+error.message);}
  }
  if(failures)process.exitCode=1;
}
async function animateFiles(options,files){
  if([...options.keys()].some(key=>!['--animate','--animation-order','--output','--output-dir',...sliceGridOptions,...animationOptions].includes(key)))
    fail('--animate is a separate lossless APNG operation; do not combine it with other processing, format or output modes.');
  if(!files.length)fail('Provide at least one local PNG sprite sheet for --animate.');
  if(animationOptions.some(key=>!options.has(key)))fail('--animate requires explicit --start, --end, --fps and --plays.');
  if(!supportsAnimatedPNG())fail('Animated PNG encoding requires Node deflate CompressionStream support.');
  const grid=readSpriteGrid(options,'--animate');
  const start=numberValue(options,'--start',1,MAX_SPRITE_FRAMES,null,true),
    end=numberValue(options,'--end',1,MAX_SPRITE_FRAMES,null,true),
    fps=numberValue(options,'--fps',MIN_SPRITE_FPS,MAX_SPRITE_FPS,null,true),
    plays=numberValue(options,'--plays',0,MAX_APNG_PLAYS,null,true);
  const order=enumValue(options,'--animation-order',SPRITE_PLAYBACK_ORDERS,'forward');
  validateAnimationRange(MAX_SPRITE_FRAMES,{start,end,fps});
  const sequence=spritePlaybackSequence(MAX_SPRITE_FRAMES,{start,end,order});
  const settings=validateAnimatedPNG({width:grid.frameWidth,height:grid.frameHeight,frameCount:sequence.length,fps,plays});
  const jobs=await prepareJobs(options,files,{suffix:order==='forward'?'.animation':'.animation-'+order});
  let failures=0;
  for(const {input,output} of jobs){
    try{
      const image=decodePNG(await readBounded(input,MAX_PNG_BYTES)),plan=planSpriteSheet(image.width,image.height,grid);
      validateAnimationRange(plan.count,{start,end,fps});
      const blob=await encodeAnimatedPNG(settings,{readFrame:index=>rawSpriteFrame(image,plan.frames[sequence[index]-1])});
      const bytes=Buffer.from(await blob.arrayBuffer());
      await publishExclusive(output,bytes);
      console.log(input+' -> '+output+' ('+settings.frameCount+' frames, '+settings.width+'x'+settings.height+', '+fps+' fps, '+(plays===0?'forever':plays+' total plays')+', '+bytes.length+' bytes)');
    }catch(error){failures++;console.error('DitherRune: '+input+': '+error.message);}
  }
  if(failures)process.exitCode=1;
}
const atlasGridOptions=['--columns','--cell-width','--cell-height','--gap','--padding','--alignment'];
async function atlasFiles(options,files){
  if([...options.keys()].some(key=>!['--atlas','--output',...atlasGridOptions].includes(key)))
    fail('--atlas is one joint ZIP operation; use -o, not --output-dir or other processing options.');
  if(!files.length)fail('Provide at least one local PNG sprite for --atlas.');
  if(!options.has('--output'))fail('--atlas requires an explicit -o atlas.zip output path.');
  const output=localPath(options.get('--output'));
  if(extname(output).toLowerCase()!=='.zip')fail('Atlas output path must end in .zip.');
  await ensureAbsent(output);
  if(!(await stat(dirname(output))).isDirectory())fail('Output directory must exist: '+dirname(output));
  const grid={gap:numberValue(options,'--gap',0,128,0,true),padding:numberValue(options,'--padding',0,128,0,true),
    alignment:enumValue(options,'--alignment',['center','top-left'],'center')};
  if(options.has('--columns'))grid.columns=numberValue(options,'--columns',1,files.length,null,true);
  if(options.has('--cell-width'))grid.cellWidth=numberValue(options,'--cell-width',1,MAX_ATLAS_CELL_DIMENSION,null,true);
  if(options.has('--cell-height'))grid.cellHeight=numberValue(options,'--cell-height',1,MAX_ATLAS_CELL_DIMENSION,null,true);
  const entries=[];let inputBytes=0,inputPixels=0;
  for(const input of files){
    try{
      if(extname(input).toLowerCase()!=='.png')fail('Expected a local .png sprite: '+input);
      const bytes=await readBounded(input,MAX_ATLAS_FILE_BYTES);inputBytes+=bytes.length;
      if(inputBytes>MAX_ATLAS_INPUT_BYTES)fail('Atlas input exceeds 32 MiB total.');
      const metadata=await inspectAtlasPng(new Blob([bytes],{type:'image/png'}));
      inputPixels+=metadata.width*metadata.height;
      if(inputPixels>MAX_PNG_PIXELS)fail('Atlas decoded sprites exceed the CLI 4 MP total input limit.');
      const image=decodePNG(bytes);
      if(image.width!==metadata.width||image.height!==metadata.height)fail('Decoded sprite geometry differs from its header.');
      entries.push({...image,name:basename(input)});
    }catch(error){fail(input+': '+error.message);}
  }
  const settings=fitRawAtlasGrid(entries,grid,{maxPixels:MAX_PNG_PIXELS});
  const {image,manifest}=buildRawSpriteAtlas(entries,settings,{maxPixels:MAX_PNG_PIXELS});
  const png=new Blob([encodeRgbaPNG(image)],{type:'image/png'});
  const archive=await createSpriteAtlasZip(png,manifest);
  const bytes=Buffer.from(await archive.arrayBuffer());
  await publishExclusive(output,bytes);
  console.log(files.length+' local PNG sprites -> '+output+' ('+image.width+'x'+image.height+', '+manifest.grid.columns+'x'+manifest.grid.rows+' cells, '+bytes.length+' bytes)');
}
async function main(){
  const {options,files}=parseArgs(process.argv.slice(2));
  const informational=['--help','--list-algorithms','--list-palettes'].filter(k=>options.has(k));
  if(informational.length){
    if(options.size!==1||files.length)fail('Use help/list options on their own.');
    const key=informational[0];
    if(key==='--help')process.stdout.write(HELP);
    else if(key==='--list-algorithms')for(const item of ALGORITHMS)console.log(item.id+'\t'+item.name);
    else for(const item of listPalettes())console.log(item.id+'\t'+item.colorCount+' colors\t'+item.name);
    return;
  }
  if(options.has('--extract-channels'))return extractChannelFile(options,files);
  if(options.has('--invert-channels'))fail('--invert-channels requires --extract-channels.');
  if(options.has('--pack-rgb')||options.has('--pack-rgb-map'))return packRgbFile(options,files);
  if([...packValueOptions,...packInvertOptions].some(key=>options.has(key)))fail('Channel lane options require --pack-rgb or --pack-rgb-map.');
  if(options.has('--palette-order')||options.has('--palette-order-map'))return paletteOrderFile(options,files);
  if(options.has('--palette-texture')||options.has('--palette-texture-map'))return paletteTextureFile(options,files);
  if(paletteTextureOptions.some(key=>options.has(key)))fail('Texture geometry options require --palette-texture or --palette-texture-map.');
  if(options.has('--audit'))return auditFiles(options,files);
  if(options.has('--tile-audit'))return tileAuditFiles(options,files);
  if(options.has('--require-matching-edges'))fail('--require-matching-edges requires --tile-audit.');
  if(options.has('--require-indexed'))fail('--require-indexed requires --audit.');
  if(options.has('--upscale'))return upscaleFiles(options,files);
  if(options.has('--pad-texture'))return padTextureFiles(options,files);
  if(options.has('--pad-mode'))fail('--pad-mode requires --pad-texture.');
  if(options.has('--palette-swap')||options.has('--palette-swap-map'))return paletteSwapFile(options,files);
  if(options.has('--trim-alpha')||options.has('--trim-alpha-map'))return trimAlphaFile(options,files);
  if(options.has('--nine-slice')||options.has('--nine-slice-map'))return nineSliceFile(options,files);
  if(nineMarginOptions.some(key=>options.has(key)))fail('Nine-slice margin options require --nine-slice or --nine-slice-map.');
  if(options.has('--outline'))return outlineFiles(options,files);
  if(outlineOptions.some(key=>options.has(key)))fail('Outline color, shape and canvas options require --outline.');
  if(options.has('--recolor'))return recolorFiles(options,files);
  if(options.has('--replace-with'))fail('--replace-with requires --recolor.');
  if(options.has('--sprite-pivots'))return spritePivotsFile(options,files);
  if(options.has('--pivot-anchor')||options.has('--pivot-overrides'))fail('Pivot anchor and overrides require --sprite-pivots.');
  if(options.has('--sprite-hitboxes'))return spriteHitboxesFile(options,files);
  if(options.has('--hitbox-default')||options.has('--hitbox-overrides'))fail('Hitbox defaults and overrides require --sprite-hitboxes.');
  if(options.has('--sprite-duplicates'))return spriteDuplicateFile(options,files);
  if(options.has('--slice'))return sliceFiles(options,files);
  if(options.has('--animate'))return animateFiles(options,files);
  if(animationOptions.some(key=>options.has(key))||options.has('--animation-order'))fail('Animation range, FPS, plays and order require --animate.');
  if(sliceGridOptions.some(key=>options.has(key)))fail('Sprite grid offsets and spacing require --slice, --animate, --sprite-pivots, --sprite-hitboxes or --sprite-duplicates.');
  if(options.has('--atlas'))return atlasFiles(options,files);
  if(atlasGridOptions.some(key=>options.has(key)))fail('Atlas grid options require --atlas.');
  if(!files.length)fail('Provide at least one input PNG. See --help.');
  const palette=await loadPalette(options);
  const algorithm=enumValue(options,'--algorithm',ALGORITHMS.map(x=>x.id),'floyd-steinberg');
  const format=enumValue(options,'--format',['rgba','indexed'],'rgba');
  const alphaMode=enumValue(options,'--alpha',['preserve','composite'],'preserve');
  const method=enumValue(options,'--method',['rgb','linear-rgb','lab76'],'rgb');
  const background=options.get('--background')??'#FFFFFF';
  if(!/^#?(?:[\da-f]{3}|[\da-f]{6})$/i.test(background))fail('--background must be a 3- or 6-digit HEX color.');
  const matrixSize=numberValue(options,'--matrix-size',2,8,4,true);
  if(![2,4,8].includes(matrixSize))fail('--matrix-size must be 2, 4 or 8.');
  const settings={palette,algorithm,alphaMode,method,background,matrixSize,
    strength:numberValue(options,'--strength',0,1,1),
    orderedStrength:numberValue(options,'--ordered-strength',0,1,1),
    randomness:numberValue(options,'--randomness',0,1,1),
    seed:numberValue(options,'--seed',0,0xFFFFFFFF,1,true),serpentine:options.has('--serpentine')
  };
  const jobs=await prepareJobs(options,files);
  let failures=0;
  for(const {input,output} of jobs){
    try{
      const image=decodePNG(await readBounded(input,MAX_PNG_BYTES));
      if(image.width*image.height*palette.length>MAX_PALETTE_WORK)fail('Palette/image combination exceeds the per-image work limit. Reduce dimensions or palette size.');
      const result=processColorImage(image,settings);
      const bytes=format==='indexed'?Buffer.from(await (await encodeIndexedPNG(result)).arrayBuffer()):encodeRgbaPNG(result);
      await publishExclusive(output,bytes);
      console.log(input+' -> '+output+' ('+image.width+'x'+image.height+', '+bytes.length+' bytes)');
    }catch(error){failures++;console.error('DitherRune: '+input+': '+error.message);}
  }
  if(failures)process.exitCode=1;
}
main().catch(error=>{console.error('DitherRune: '+error.message);process.exitCode=1;});

