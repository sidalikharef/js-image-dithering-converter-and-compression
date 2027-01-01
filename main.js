import {validateSpriteHitbox,sharedSpriteHitbox,spriteHitboxFromCells,spriteHitboxNudge,spriteHitboxManifest} from './src/editor/sprite-hitboxes.mjs';
import {spritePivotPreset,validateSpritePivot,spritePivotFromPointer,spritePivotNudge,spritePivotGridKey,spritePivotManifest} from './src/editor/sprite-pivots.mjs';
import {buildMaskChannelExtraction,createMaskExtractZip} from './src/editor/mask-channel-extract.mjs';
import {buildMaskChannelPack,MASK_PACK_FILE_BYTES} from './src/editor/mask-channel-pack.mjs';
import {orderPalette,paletteOrderManifest} from './src/engine/color/palette-order.mjs';
import {TOOL_GROUPS,TOOL_ACTIONS,findToolActions} from './src/editor/tool-launcher.mjs';
import {outputDimensions, processingDimensions, formatBytes} from './core.mjs';
import {ALGORITHMS, getAlgorithm, processImage} from './src/engine/registry.mjs';
import {PRESETS, getPreset} from './src/engine/presets.mjs';
import {createHistory} from './src/engine/history.mjs';
import {
  processColorImage, BUILT_IN_PALETTES, PALETTE_CATEGORIES, getPalette, createCustomPalette,
  updateCustomPalette, loadPalettes, savePalettes, parsePaletteJSON, serializePaletteJSON,
  extractPalette, COLOR_PRESETS, getColorPreset, validatePaletteColors, hexToRGB, rgbToHex,
  DEFAULT_ADJUSTMENTS, validatePaletteName
} from './src/engine/index.mjs';
import {createImageProcessor} from './src/workers/worker-client.mjs';
import {generatePaletteRamp,RAMP_METHODS} from './src/engine/color/palette-ramp.mjs';
import {paletteTextContrast} from './src/engine/color/palette-contrast.mjs';
import {generatePaletteHarmony,HARMONY_SCHEMES} from './src/engine/color/palette-harmony.mjs';
import {JobScheduler} from './src/workers/job-scheduler.mjs';
import {applyPaletteSwap,paletteSwapManifest,validatePaletteSwapDimensions,validatePaletteSwapRules,MAX_SWAP_RULES,parsePaletteSwapPreset,serializePaletteSwapPreset,MAX_SWAP_PRESET_BYTES} from './src/export/palette-swap.mjs';
import {trimAlphaBounds,alphaTrimManifest,validateAlphaTrimDimensions} from './src/export/alpha-trim.mjs';
import {planNineSlice,buildNineSlicePixels,nineSliceManifest,NINE_SLICE_MAX_PIXELS} from './src/export/nine-slice.mjs';
import {encodeStaticRGBA,encodeAnimatedPNG,validateAnimatedPNG,supportsAnimatedPNG} from './src/export/animated-png.mjs';
import {planPixelUpscale,exportPixelUpscale} from './src/export/pixel-upscale.mjs';
import {planSpriteOutline,buildSpriteOutline} from './src/export/sprite-outline.mjs';
import {buildPaletteTexture,paletteTextureManifest,paintPaletteTexture,exportPaletteTexture} from './src/export/palette-texture.mjs';
import {planTexturePadding,buildTexturePadding} from './src/export/texture-padding.mjs';
import {buildBayerPattern,bayerPatternManifest,paintBayerPattern,paintBayerRepeats,exportBayerPattern} from './src/export/bayer-pattern.mjs';
import {validateIndexedRecolorAudit,planIndexedRecolor,recolorAuditedCanvas} from './src/export/indexed-recolor.mjs';
import {encodeIndexedPNG} from './src/export/indexed-png.mjs';
import {encodeCanvas, detectExportCapabilities, EXPORT_FORMATS} from './src/export/formats.mjs';
import {findClosestTargetSize, parseTargetBytes} from './src/export/target-size.mjs';
import {safeOutputFilename} from './src/export/filename.mjs';
import {BatchQueue} from './src/batch/batch-queue.mjs';
import {makeContactThumbnail,planBatchContactSheet,buildBatchContactSheet,contactSheetBasename} from './src/batch/contact-sheet.mjs';
import {createStoredZip} from './src/batch/zip-writer.mjs';
import {ResourceManager} from './src/utilities/resource-manager.mjs';
import {DEFAULT_GEOMETRY, applyGeometryOperation, geometryLabel, isIdentityGeometry, transformedDimensions, validateGeometry, cropBounds, cropFromPixels, centeredCrop} from './src/editor/transforms.mjs';
import {DEFAULT_SETTINGS, normalizeSettings} from './src/editor/state.mjs';
import {adjustmentsFromSettings} from './src/editor/adjustments.mjs';
import {createPresetStore} from './src/editor/presets.mjs';
import {createSessionStore} from './src/editor/session.mjs';
import {importPaletteText,exportPaletteText,detectPaletteFormat,PALETTE_TEXT_FORMATS,MAX_PALETTE_TEXT_BYTES} from './src/engine/palettes/interchange.mjs';
import {encodeProject,decodeProject} from './src/editor/project-file.mjs';
import {drawTiles,inspectTileSeams,seamMarks} from './src/editor/tile-inspector.mjs';
import {validateAnimationRange,spritePlaybackSequence,advancePlaybackPosition,animationPreviewSize} from './src/editor/sprite-animation.mjs';
import {animationSheetCapabilities,inspectAnimationFile,planAnimationSheet,chooseAnimationColumns,buildAnimationSheet,createAnimationSheetZip} from './src/editor/animation-sheet.mjs';
import {inspectAtlasFiles,atlasFitSettings,planSpriteAtlas,buildSpriteAtlas,createSpriteAtlasZip} from './src/editor/sprite-atlas.mjs';
import {planSpriteSheet,createSpriteArchive,spriteContentBounds} from './src/editor/sprite-sheet.mjs';
import {reportSpriteDuplicates,validateSpriteDuplicatePlan,supportsSpriteDuplicateHash} from './src/editor/sprite-duplicates.mjs';
import {auditPreviewPalette,auditFullResolutionPalette,validateFullAuditDimensions} from './src/editor/palette-audit.mjs';
import {previewPixelAt,describePreviewPixel} from './src/editor/pixel-inspector.mjs';

const $ = id => document.getElementById(id);
const controls = ['width', 'outputHeight', 'grain', 'threshold', 'contrast', 'strength', 'quality', 'algorithm', 'matrixSize', 'orderedStrength', 'seed', 'randomness', 'serpentine', 'preset', 'mode', 'paletteId', 'distanceMethod', 'alphaMode', 'background', 'brightness', 'adjustContrast', 'saturation', 'gamma', 'exposure', 'hue', 'temperature', 'tint', 'grayscale', 'invert'];
const MAX_OUTPUT_PIXELS=20_000_000;
const defaults = {...DEFAULT_SETTINGS, geometry:{...DEFAULT_GEOMETRY}};
const history = createHistory(defaults);
const presetStore = createPresetStore();
const sessionStore = createSessionStore();
let geometry = {...DEFAULT_GEOMETRY};
let applyingSettings = false;
let spacePressed = false;
let panState = null;
let holdingOriginal = false;
let inspectorEnabled = false;
let previewReady = false;
let inspectedPixel = null;
let activePalette = getPalette('black-white');
let customPalettes = loadPalettes();
let extractionDuration = 0;
let comparisonCache = new Map();
let sourceRevision = 0;
let source = null;
let sourceBlob = null;
let sourceName = 'image';
let sourceFileSize = 0;
let latestBlob = null;
let renderSerial = 0;
let debounceTimer;
let zoom = 1;
let pixelGridEnabled = false;
let fitZoom = true;
let processingDuration = 0;
let encodingDuration = 0;
let decodeDuration = 0;
let comparisonSerial = 0;
const resources = new ResourceManager();
let executionMode = '—';
let activePreviewJob = null;
let activeComparisonJobs = [];
let activeExportController = null;
let upscaleRun = null;
let exportStatusRevision = 0;
let activeExtractionJob=null;
let exportCapabilities = null;
const processor = createImageProcessor({onExecutionMode:mode=>{
  executionMode=mode==='worker'?'Web Worker':'Main-thread fallback';
  if($('executionMode'))$('executionMode').textContent=executionMode;
}});
const jobScheduler = new JobScheduler({concurrency:2});
let batchQueue = null;
const batchObjectUrls = new Map();
const batchContactThumbs = new Map();
let batchSheetRun=null,batchSheetResult=null,batchSheetSnapshot=[],batchSheetSelected=new Set();
let batchRetainedOutputBytes=0;
let batchZipBusy=false;
const batchOutputReservations=new Map();

function getSettings() {
  const settings = Object.fromEntries(controls.map(id => {
    const element = $(id);
    if (!element) return [id, defaults[id]];
    if (element.type === 'checkbox') return [id, element.checked];
    if (['algorithm','preset','mode','paletteId','distanceMethod','alphaMode','background'].includes(id)) return [id, element.value];
    if (id==='width' && (!element.value||!element.checkValidity())) return [id,history.current.width];
    return [id, Number(element.value)];
  }));
  settings.paletteName = activePalette.name;
  settings.paletteColors = activePalette.colors.slice();
  settings.geometry = {...geometry};
  return settings;
}

function drawSourceTransformed(context, image, value, width, height) {
  const transform = validateGeometry(value);
  const swapped = transform.rotation === 90 || transform.rotation === 270;
  const drawWidth = swapped ? height : width;
  const drawHeight = swapped ? width : height;
  context.save();
  context.translate(width / 2, height / 2);
  context.rotate(transform.rotation * Math.PI / 180);
  if (transform.mirrored) context.scale(-1, 1);
  const rect = cropBounds(image.width,image.height,transform);
  context.drawImage(image,rect.x,rect.y,rect.width,rect.height, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
  context.restore();
}

function scheduleSessionSave() {
  if (applyingSettings) return;
  sessionStore.schedule({
    settings: getSettings(),
    geometry,
    view: $('canvasStage').dataset.view || 'processed',
    theme: document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'
  });
}

function readSourcePixels(maxSide=512) {
  if(!source) throw new Error('Import an image before extracting colors.');
  const dimensions=transformedDimensions(source.width,source.height,geometry);
  const scale=Math.min(1,maxSide/dimensions.width,maxSide/dimensions.height);
  const width=Math.max(1,Math.round(dimensions.width*scale));
  const height=Math.max(1,Math.round(dimensions.height*scale));
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  const context=canvas.getContext('2d',{willReadFrequently:true});
  if(!context)throw new Error('Could not initialize the palette extraction canvas.');
  drawSourceTransformed(context,source,geometry,width,height);
  return context.getImageData(0,0,width,height);
}

function sameSettings(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function updateHistoryButtons() {
  $('undo').disabled = !history.canUndo;
  $('redo').disabled = !history.canRedo;
}

function commitSettings(options = {}) {
  if (applyingSettings) return;
  const current = getSettings();
  if (!history.push(current, options)) return;
  updateHistoryButtons();
  scheduleSessionSave();
}

function applySettings(settings) {
  applyingSettings = true;
  try {
    for (const id of controls) {
      const element = $(id);
      if (!element) continue;
      if (element.type === 'checkbox') element.checked = !!settings[id];
      else element.value = settings[id] ?? defaults[id];
    }
    if (settings.geometry) geometry = validateGeometry(settings.geometry);
    const paletteId = settings.paletteId ?? 'black-white';
    let paletteColors = settings.paletteColors;
    if (!Array.isArray(paletteColors) || paletteColors.length < 2) {
      try { paletteColors = getPalette(paletteId).colors.slice(); }
      catch { paletteColors = activePalette.colors.slice(); }
    }
    activePalette = {
      id:paletteId,
      name:settings.paletteName ?? 'Black and White',
      colors:paletteColors.slice(),
      category:'Custom',description:'Current processing palette.',colorCount:paletteColors.length,
      editable:true,builtIn:false
    };
    const builtin=BUILT_IN_PALETTES.find(item=>item.id===activePalette.id);
    if (builtin&&JSON.stringify(builtin.colors)===JSON.stringify(activePalette.colors)) activePalette=builtin;
    $('editorPreset').value = '';
    refreshPaletteSelector();
    renderPaletteEditor();
    updateLabels();
    updateHistoryButtons();
  } finally {
    applyingSettings = false;
  }
  scheduleRender();
  scheduleSessionSave();
}

function updateLabels() {
  $('widthValue').textContent = `${$('width').value} px`;
  syncResizeControls();
  updateCropLabel();
  $('grainValue').textContent = `${$('grain').value} × ${$('grain').value} px`;
  $('thresholdValue').textContent = $('threshold').value;
  $('contrastValue').textContent = `${Number($('contrast').value).toFixed(1)}×`;
  $('strengthValue').textContent = `${Math.round(Number($('strength').value)*100)}%`;
  $('qualityValue').textContent = `${Math.round(Number($('quality').value)*100)}%`;
  if ($('algorithm')) {
    $('algorithmValue').textContent = $('algorithm').value === 'floyd-steinberg' ? 'Floyd–Steinberg' : $('algorithm').options[$('algorithm').selectedIndex].text;
    const isBayer = $('algorithm').value === 'bayer';
    const isRandom = $('algorithm').value === 'random';
    $('matrixSizeWrap').hidden = !isBayer;
    $('orderedStrengthWrap').hidden = !isBayer;
    $('strengthWrap').hidden = isBayer || isRandom;
    $('randomWrap').hidden = !isRandom;
    $('seedWrap').hidden = !isRandom;
    $('serpentineWrap').hidden = $('algorithm').value === 'bayer' || $('algorithm').value === 'random';
    const algorithm = getAlgorithm($('algorithm').value);
    $('algorithmDescription').textContent = algorithm.description;
    $('algorithmCategory').textContent = algorithm.category;
    $('activeAlgorithmName').textContent = algorithm.name;
    $('activeAlgorithmCategory').textContent = algorithm.category;
    $('activeAlgorithmDescription').textContent = algorithm.description;
  }
  if ($('randomness')) $('randomnessValue').textContent = `${Math.round(Number($('randomness').value)*100)}%`;
  if ($('matrixSize')) $('matrixSizeValue').textContent = `${$('matrixSize').value}×${$('matrixSize').value}`;
  if ($('orderedStrength')) $('orderedStrengthValue').textContent = `${Math.round(Number($('orderedStrength').value)*100)}%`;
  if ($('seed')) $('seedValue').textContent = $('seed').value;
  if ($('mode')) {
    $('colorSettings').hidden = $('mode').value !== 'color';
    $('thresholdWrap').hidden = $('mode').value === 'color';
    $('monoContrastWrap').hidden = $('mode').value === 'color';
    $('backgroundWrap').hidden = $('alphaMode').value !== 'composite';
    $('metricMode').textContent = $('mode').value === 'color' ? 'Full color' : 'Monochrome';
    $('metricColorMethod').textContent = $('mode').value === 'color' ? `${$('distanceMethod').selectedOptions[0].textContent} · ${activePalette.colors.length}` : '—';
    $('paletteDescription').textContent = activePalette.description ?? 'Custom palette.';
    $('paletteCount').textContent = `${activePalette.colors.length} colors`;
  }
  if ($('brightness')) $('brightnessValue').textContent = $('brightness').value;
  if ($('adjustContrast')) $('adjustContrastValue').textContent = $('adjustContrast').value;
  if ($('saturation')) $('saturationValue').textContent = $('saturation').value;
  if ($('gamma')) $('gammaValue').textContent = Number($('gamma').value).toFixed(2);
  if ($('exposure')) $('exposureValue').textContent = `${Number($('exposure').value).toFixed(1)} EV`;
  if ($('hue')) $('hueValue').textContent = `${$('hue').value}°`;
  if ($('temperature')) $('temperatureValue').textContent = Number($('temperature').value).toFixed(2);
  if ($('tint')) $('tintValue').textContent = Number($('tint').value).toFixed(2);
  if ($('geometryLabel')) $('geometryLabel').textContent = geometryLabel(geometry);
}

function updateGeometryLabel() {
  if ($('geometryLabel')) $('geometryLabel').textContent = geometryLabel(geometry);
}

function presetName(id) {
  if(!id)return 'Custom';
  return PRESETS.find(item=>item.id===id)?.name ?? COLOR_PRESETS.find(item=>item.id===id)?.name ?? 'Custom';
}

function resolveAlgorithmSettings(settings) {
  return {
    threshold: settings.threshold,
    contrast: settings.contrast,
    strength: settings.strength,
    serpentine: !!settings.serpentine,
    matrixSize: Number(settings.matrixSize),
    orderedStrength: settings.orderedStrength,
    seed: Number(settings.seed),
    randomness: settings.randomness,
  };
}

function allPalettes() {
  const items = [...BUILT_IN_PALETTES, ...customPalettes].map(item=>item.id===activePalette.id?activePalette:item);
  if (!items.some(item => item.id === activePalette.id)) items.push(activePalette);
  return items;
}

function refreshPaletteSelector() {
  if (!$('paletteId')) return;
  const category = $('paletteCategory').value;
  const query = $('paletteSearch').value.trim().toLowerCase();
  const items = allPalettes().filter(item =>
    (!category || item.category === category)
    && (!query || `${item.name} ${item.description}`.toLowerCase().includes(query))
  );
  $('paletteId').replaceChildren(...items.map(item => new Option(`${item.name} · ${item.colorCount ?? item.colors.length}`, item.id)));
  if (!items.some(item => item.id === activePalette.id)) {
    $('paletteId').add(new Option(activePalette.name, activePalette.id));
  }
  $('paletteId').value = activePalette.id;
  for (const id of ['comparePaletteA','comparePaletteB']) {
    if (!$(`${id}`)) continue;
    const select = $(id);
    const selected = select.value;
    select.replaceChildren(...allPalettes().map(item => new Option(item.name, item.id)));
    select.value = allPalettes().some(item => item.id === selected) ? selected : activePalette.id;
  }
}

function updatePaletteSwatches() {
  const host = $('paletteSwatches');
  if (!host) return;
  host.replaceChildren(...activePalette.colors.map((hex,index) => {
    const swatch = document.createElement('span');
    swatch.className = 'palette-swatch';
    swatch.style.backgroundColor = hex;
    swatch.title = `${index + 1}: ${hex}`;
    swatch.setAttribute('aria-label', hex);
    return swatch;
  }));
}

function renderPaletteEditor() {
  if (!$('paletteSwatches')) return;
  updatePaletteSwatches();
  $('customPaletteName').value = activePalette.name;
  const host = $('paletteColorList');
  host.replaceChildren();
  activePalette.colors.forEach((hex,index) => {
    const row = document.createElement('div');
    row.className = 'palette-color-row';
    const picker = document.createElement('input');
    picker.type = 'color'; picker.value = hex; picker.setAttribute('aria-label',`Choose color ${index+1}`);
    picker.addEventListener('input', () => updatePaletteColor(index,picker.value,false));
    picker.addEventListener('change', () => commitSettings());
    const text = document.createElement('input');
    text.type='text'; text.value=hex; text.maxLength=7; text.setAttribute('aria-label',`Hex value for color ${index+1}`);
    text.addEventListener('change', () => {
      try { updatePaletteColor(index,rgbToHex(hexToRGB(text.value)),true); }
      catch(error) { showPaletteMessage(error.message); text.value=activePalette.colors[index]; }
    });
    const up=document.createElement('button');up.type='button';up.className='text-button';up.textContent='↑';up.disabled=index===0;up.setAttribute('aria-label',`Move color ${index+1} up`);
    up.addEventListener('click',()=>movePaletteColor(index,index-1));
    const down=document.createElement('button');down.type='button';down.className='text-button';down.textContent='↓';down.disabled=index===activePalette.colors.length-1;down.setAttribute('aria-label',`Move color ${index+1} down`);
    down.addEventListener('click',()=>movePaletteColor(index,index+1));
    const remove=document.createElement('button');remove.type='button';remove.className='text-button';remove.textContent='×';remove.disabled=activePalette.colors.length<=2;remove.setAttribute('aria-label',`Remove color ${index+1}`);
    remove.addEventListener('click',()=>removePaletteColor(index));
    row.append(picker,text,up,down,remove);
    host.append(row);
  });
  $('deletePalette').disabled=!customPalettes.some(item=>item.id===activePalette.id);
  $('resetPalette').disabled=!customPalettes.some(item=>item.id===activePalette.id);
  $('paletteCount').textContent=`${activePalette.colors.length} colors`;
  refreshPaletteSelector();
}

function showPaletteMessage(message) {
  $('paletteMessage').textContent=message;
}

function setActivePalette(palette,{historyEntry=true}={}) {
  $('preset').value='';
  activePalette={...palette,colors:palette.colors.slice(),colorCount:palette.colors.length};
  $('paletteId').value=activePalette.id;
  renderPaletteEditor();
  updateLabels();
  if(historyEntry) commitSettings();
  scheduleRender();
}

function updatePaletteColor(index,hex,renderList=true) {
  const colors=activePalette.colors.slice();
  colors[index]=hex;
  try { activePalette={...activePalette,colors:validatePaletteColors(colors),colorCount:colors.length}; }
  catch(error) {
    if(error instanceof RangeError && /duplicates/.test(error.message)) showPaletteMessage('Each palette color must be unique.');
    else throw error;
    renderPaletteEditor();
    return;
  }
  $('preset').value='';
  if(renderList) renderPaletteEditor(); else updatePaletteSwatches();
  updateLabels();
  scheduleRender();
  if(renderList)commitSettings();
}

function movePaletteColor(from,to) {
  $('preset').value='';
  const colors=activePalette.colors.slice();
  [colors[from],colors[to]]=[colors[to],colors[from]];
  activePalette={...activePalette,colors};
  renderPaletteEditor();commitSettings();scheduleRender();
}

function removePaletteColor(index) {
  if(activePalette.colors.length<=2)return;
  $('preset').value='';
  activePalette={...activePalette,colors:activePalette.colors.filter((_,position)=>position!==index)};
  renderPaletteEditor();commitSettings();scheduleRender();
}

function persistCustomPalettes() {
  const saved=savePalettes(customPalettes);
  if(!saved) {
    showPaletteMessage('Browser storage is full or unavailable. Export the palette JSON to keep a copy.');
    return false;
  }
  refreshPaletteSelector();
  renderPaletteEditor();
  return true;
}

function saveActivePalette() {
  try {
    $('preset').value='';
    const previousPalettes=customPalettes.slice();
    const existing=customPalettes.findIndex(item=>item.id===activePalette.id);
    const saved=existing>=0
      ? updateCustomPalette(customPalettes[existing],{name:$('customPaletteName').value,colors:activePalette.colors})
      : createCustomPalette($('customPaletteName').value,activePalette.colors);
    if(existing>=0) customPalettes[existing]=saved;
    else customPalettes.push(saved);
    const old=activePalette;
    activePalette=saved;
    $('paletteId').value=saved.id;
    if(!persistCustomPalettes()) {
      activePalette=old;
      customPalettes=previousPalettes;
      renderPaletteEditor();
    }
    else {showPaletteMessage('Palette saved on this device.');commitSettings();scheduleRender();}
  } catch(error) { showPaletteMessage(error.message); }
}

// Preset definitions use "method", but canonical editor/batch state uses
// distanceMethod. The six algorithm presets are expressly monochrome.
function mergeProcessingPreset(settings,preset) {
  const {method,extractionMethod,colorCount,...fields}=preset.settings;
  return {...settings,...fields,mode:fields.mode??'monochrome',preset:preset.id,
    ...(method?{distanceMethod:method}:{})};
}

function applyColorPreset(presetId) {
  const preset=getColorPreset(presetId);
  $('preset').value=preset.id;
  $('editorPreset').value='';
  const next=mergeProcessingPreset(getSettings(),preset);
  if(preset.settings.paletteId==='adaptive') {
    if(!source) {showPaletteMessage('Import an image before applying Adaptive 8-Color.');return;}
    const image=readSourcePixels(512);
    const result=extractPalette(image,{method:'median-cut',colorCount:8});
    if(result.colors.length<2) {showPaletteMessage('The source has fewer than two distinct visible colors.');return;}
    activePalette={id:'adaptive',name:'Adaptive 8-Color',colors:result.colors,category:'Custom',description:'Median Cut palette generated from this image.',colorCount:result.colors.length,editable:true,builtIn:false};
    next.paletteId=activePalette.id;next.paletteName=activePalette.name;next.paletteColors=activePalette.colors.slice();
    extractionDuration=result.durationMs;$('extractionTime').textContent=`${result.durationMs.toFixed(2)} ms`;
  }     else {
    activePalette=getPalette(preset.settings.paletteId);
    next.paletteId=activePalette.id;next.paletteName=activePalette.name;next.paletteColors=activePalette.colors.slice();
  }
  history.push(next);applySettings(next);
}

function populateSelectors() {
  const algorithmSelect = $('algorithm');
  algorithmSelect.replaceChildren();
  const categories = new Map();
  for (const algorithm of ALGORITHMS) {
    if (!categories.has(algorithm.category)) {
      const group = document.createElement('optgroup');
      group.label = algorithm.category;
      categories.set(algorithm.category, group);
      algorithmSelect.append(group);
    }
    const option = document.createElement('option');
    option.value = algorithm.id;
    option.textContent = algorithm.name;
    option.title = algorithm.description;
    categories.get(algorithm.category).append(option);
  }
  const presetSelect = $('preset');
  presetSelect.replaceChildren(new Option('Custom settings', ''));
  for (const preset of PRESETS) presetSelect.add(new Option(preset.name, preset.id));
  const colorGroup=document.createElement('optgroup');colorGroup.label='Color presets';
  for(const preset of COLOR_PRESETS)colorGroup.append(new Option(preset.name,preset.id));
  presetSelect.append(colorGroup);
  $('paletteCategory').replaceChildren(new Option('All categories',''));
  for(const category of PALETTE_CATEGORIES)$('paletteCategory').add(new Option(category,category));
  refreshPaletteSelector();
  renderPaletteEditor();
}

function applyPreset(presetId) {
  $('preset').value='';
  $('editorPreset').value='';
  if(COLOR_PRESETS.some(item=>item.id===presetId)) {
    applyColorPreset(presetId);
    return;
  }
  const preset = getPreset(presetId);
  const next = mergeProcessingPreset(getSettings(),preset);
  history.push(next);
  applySettings(next);
}

function populateEditorPresets() {
  const select = $('editorPreset');
  if (!select) return;
  const selected = select.value;
  const presets = presetStore.list();
  select.replaceChildren(new Option('Custom settings', ''));
  const builtInGroup = document.createElement('optgroup');
  builtInGroup.label = 'Built-in';
  const customGroup = document.createElement('optgroup');
  customGroup.label = 'Saved on this device';
  for (const preset of presets) {
    const group = preset.builtIn ? builtInGroup : customGroup;
    group.append(new Option(preset.name, preset.id));
  }
  select.append(builtInGroup, customGroup);
  select.value = presets.some(preset => preset.id === selected) ? selected : '';
  $('deleteEditorPreset').disabled = !presets.some(preset => preset.id === select.value && !preset.builtIn);
}

function updateEditorPresetButtons() {
  const preset = presetStore.get($('editorPreset').value);
  $('deleteEditorPreset').disabled = !preset || preset.builtIn;
}

function applyEditorPreset() {
  const id = $('editorPreset').value;
  updateEditorPresetButtons();
  if (!id) return;
  const preset = presetStore.get(id);
  if (!preset) return;
  const next = {...getSettings(), ...preset.settings, preset:''};
  next.geometry = { ...geometry };
  history.push(next);
  applySettings(next);
  $('editorPreset').value = id;
  updateEditorPresetButtons();
  $('editorPresetMessage').textContent = preset.builtIn
    ? `Applied built-in preset “${preset.name}”.`
    : `Applied saved preset “${preset.name}”.`;
}

function saveEditorPreset() {
  try {
    const name = $('editorPresetName').value.trim() || 'My preset';
    const {preset, saved} = presetStore.add(name, getSettings());
    populateEditorPresets();
    $('editorPreset').value = preset.id;
    $('editorPresetName').value = preset.name;
    updateEditorPresetButtons();
    $('editorPresetMessage').textContent = saved
      ? `Saved “${preset.name}” on this device.`
      : `“${preset.name}” is available for this session only; browser storage is unavailable.`;
  } catch (error) {
    $('editorPresetMessage').textContent = error.message;
  }
}

function deleteEditorPreset() {
  const id = $('editorPreset').value;
  const preset = presetStore.get(id);
  if (!preset || preset.builtIn) return;
  presetStore.remove(id);
  populateEditorPresets();
  $('editorPresetMessage').textContent = `Deleted “${preset.name}”.`;
}

function applyGeometry(operation) {
  const nextGeometry = applyGeometryOperation(geometry, operation);
  if (JSON.stringify(nextGeometry) === JSON.stringify(geometry)) return;
  geometry = nextGeometry;
  const next = {...getSettings(), geometry:{...geometry}};
  history.push(next);
  updateGeometryLabel();
  updateCropLabel();
  syncResizeControls();
  scheduleRender();
  scheduleSessionSave();
  updateHistoryButtons();
  $('editorPreset').value = '';
}

function populateComparisonSelectors() {
  for (const id of ['compareAlgorithmA', 'compareAlgorithmB']) {
    const select = $(id);
    select.replaceChildren();
    for (const algorithm of ALGORITHMS) select.add(new Option(algorithm.name, algorithm.id));
  }
  $('compareAlgorithmA').value = 'floyd-steinberg';
  $('compareAlgorithmB').value = 'atkinson';
  refreshPaletteSelector();
  $('comparePaletteA').value='game-boy-classic';
  $('comparePaletteB').value='pico-8';
}

async function renderAlgorithmComparison() {
  for(const job of activeComparisonJobs)job.cancel('Comparison superseded.');
  activeComparisonJobs=[];
  if (!source) {
    $('compareStatus').textContent = 'Import an image before comparing algorithms.';
    return;
  }
  const serial = ++comparisonSerial;
  const settings = getSettings();
  const algorithmA = $('compareAlgorithmA').value;
  const algorithmB = $('compareAlgorithmB').value;
  const paletteA=allPalettes().find(item=>item.id===$('comparePaletteA').value) ?? activePalette;
  const paletteB=allPalettes().find(item=>item.id===$('comparePaletteB').value) ?? activePalette;
  $('comparePaletteA').disabled=settings.mode!=='color';
  $('comparePaletteB').disabled=settings.mode!=='color';
  $('compareAlgorithmA').disabled=false;
  $('compareAlgorithmB').disabled=false;
  const transformed = transformedDimensions(source.width, source.height, geometry);
  const dimensions = outputDimensions(transformed.width, transformed.height, settings.width, settings.outputHeight);
  const scale = Math.min(1, 512 / dimensions.width, 512 / dimensions.height);
  const previewWidth = Math.max(1, Math.round(dimensions.width * scale));
  const previewHeight = Math.max(1, Math.round(dimensions.height * scale));
  const logical = processingDimensions(previewWidth, previewHeight, Math.max(1, Math.round(settings.grain * scale)));
  $('compareStatus').textContent = 'Rendering algorithm previews…';
  $('runAlgorithmCompare').disabled = true;

  try {
    const sample = document.createElement('canvas');
    sample.width = logical.width;
    sample.height = logical.height;
    const sampleContext = sample.getContext('2d', {willReadFrequently:true});
    if (!sampleContext) throw new Error('Could not initialize comparison processing canvas.');
    drawSourceTransformed(sampleContext, source, geometry, logical.width, logical.height);
    const pixels = sampleContext.getImageData(0, 0, logical.width, logical.height);
    const adjustments = adjustmentsFromSettings(settings);
    const colorSettings = {
      method:settings.distanceMethod,
      alphaMode:settings.alphaMode,
      background:settings.background,
      strength:settings.strength,
      matrixSize:settings.matrixSize,
      orderedStrength:settings.orderedStrength,
      seed:settings.seed,
      randomness:settings.randomness,
      serpentine:settings.serpentine,
      adjustments:DEFAULT_ADJUSTMENTS
    };
    const renderCandidate=async(algorithm,palette)=>{
      const key=JSON.stringify([sourceRevision,logical.width,logical.height,geometry,adjustments,algorithm,settings.mode,settings.mode==='color'?palette.colors:null,colorSettings]);
      if(comparisonCache.has(key))return comparisonCache.get(key);
      const options=settings.mode==='color'
        ? {...colorSettings,algorithm,palette:palette.colors}
        : resolveAlgorithmSettings(settings);
      const job=runImageJob('process-editor-image',pixels,{
        mode:settings.mode,algorithm,options,adjustments,
        palette:settings.mode==='color'?palette.colors:undefined,
        paletteMethod:settings.distanceMethod,
        alphaMode:settings.alphaMode,
        background:settings.background
      },{priority:'medium'});
      activeComparisonJobs.push(job);
      const result=await job.promise;
      const measured={output:{width:result.width,height:result.height,data:new Uint8ClampedArray(result.buffer)},durationMs:result.processingMs};
      if(comparisonCache.size>=8)comparisonCache.delete(comparisonCache.keys().next().value);
      comparisonCache.set(key,measured);
      return measured;
    };
    const [outputA,outputB] = await Promise.all([
      renderCandidate(algorithmA,paletteA),renderCandidate(algorithmB,paletteB)
    ]);

    for (const [canvasId, output, algorithmId, palette,labelId,durationMs] of [
      ['compareCanvasA', outputA.output, algorithmA,paletteA, 'compareLabelA',outputA.durationMs],
      ['compareCanvasB', outputB.output, algorithmB,paletteB, 'compareLabelB',outputB.durationMs]
    ]) {
      const canvas = $(canvasId);
      canvas.width = previewWidth;
      canvas.height = previewHeight;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Could not initialize a comparison preview canvas.');
      context.clearRect(0, 0, previewWidth, previewHeight);
      context.imageSmoothingEnabled = false;
      context.putImageData(new ImageData(output.data, output.width, output.height), 0, 0);
      if (output.width !== previewWidth || output.height !== previewHeight) {
        const small = document.createElement('canvas');
        small.width = output.width;
        small.height = output.height;
        const smallContext = small.getContext('2d');
        if (!smallContext) throw new Error('Could not scale a comparison preview.');
        smallContext.putImageData(new ImageData(output.data, output.width, output.height), 0, 0);
        context.drawImage(small, 0, 0, previewWidth, previewHeight);
      }
      $(labelId).textContent = settings.mode==='color'
        ? `${getAlgorithm(algorithmId).name} · ${palette.name} · ${palette.colors.length} colors · ${durationMs.toFixed(2)} ms`
        : `${getAlgorithm(algorithmId).name} · ${durationMs.toFixed(2)} ms`;
    }
    if (serial === comparisonSerial) {
      $('compareStatus').textContent = `Rendered ${previewWidth} × ${previewHeight} previews from the original image.`;
    }
  } catch (error) {
    if (serial === comparisonSerial) $('compareStatus').textContent = error instanceof Error ? error.message : 'Comparison rendering failed.';
  } finally {
    if (serial === comparisonSerial) {
      activeComparisonJobs=[];
      $('runAlgorithmCompare').disabled = false;
    }
  }
}

function applyComparisonResult(side) {
  const algorithm = $(side === 'a' ? 'compareAlgorithmA' : 'compareAlgorithmB').value;
  const paletteId=$(`comparePalette${side.toUpperCase()}`).value;
  const palette=allPalettes().find(item=>item.id===paletteId);
  const next = {...getSettings(), algorithm, preset:''};
  if(next.mode==='color'&&palette) {
    activePalette={...palette,colors:palette.colors.slice()};
    next.paletteId=palette.id;next.paletteName=palette.name;next.paletteColors=palette.colors.slice();
  }
  history.push(next);
  applySettings(next);
  $('preset').value = '';
  $('algorithmCompare').close();
}

function updateExportControls() {
  const format=$('exportFormat').value;
  const definition=EXPORT_FORMATS[format];
  $('qualityControl').hidden=!definition?.quality;
  $('jpegBackgroundControl').hidden=format!=='jpeg';
  $('qualityHelp').textContent=definition?.quality
    ? 'Adjusts lossy encoder quality, not resolution.'
    : 'PNG is lossless; the browser does not expose a PNG compression-quality slider.';
  const targetEnabled=$('targetSizeEnabled').checked&&!!definition?.quality;
  $('targetSize').disabled=!targetEnabled;
  $('targetSizeUnit').disabled=!targetEnabled;
  $('targetSizeHelp').textContent=definition?.quality
    ? 'Bounded search measures actual encoder output; the closest tested quality is used.'
    : 'Target-size quality search is unavailable for lossless PNG.';
  if(format==='avif'&&!exportCapabilities?.formats.avif)$('exportStatus').textContent='AVIF encoding is not supported by this browser.';
  if($('batchFormat'))$('batchQuality').disabled=!EXPORT_FORMATS[$('batchFormat').value]?.quality;
  $('formatNotice').textContent=format==='indexed-png'
    ?'Exact indexed PNG preserves colors and transparency. Output must have at most 256 distinct RGBA colors.'
    :format==='jpeg'
    ?'JPEG does not support transparency; transparent areas are composited onto the selected background.'
    :'Output dimensions follow the resize and crop settings.';
  if($('batchQuality'))$('batchQuality').closest('label').hidden=!EXPORT_FORMATS[$('batchFormat').value]?.quality;
  $('batchJpegBackground').closest('label').hidden=$('batchFormat').value!=='jpeg';
}

function downloadBlob(blob, filename) {
  const url=resources.createObjectURL(blob);
  const link=document.createElement('a');
  link.href=url;link.download=filename;
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>resources.revokeObjectURL(url),30_000);
}

// Both normal image export and sprite slicing use the exact same original-source,
// crop/resize, adjustment and dither pipeline; never slice the reduced preview.
async function renderExportCanvas(image,settings,{signal,priority='medium',onProcessing=()=>{},onJob=()=>{}}={}) {
  if(signal?.aborted)throw new DOMException('Export cancelled.','AbortError');
  let sample,low,output,success=false;
  try {
    const transformed=transformedDimensions(image.width,image.height,settings.geometry);
    const dimensions=outputDimensions(transformed.width,transformed.height,settings.width,settings.outputHeight);
    if(dimensions.width>32_767||dimensions.height>32_767||dimensions.width*dimensions.height>MAX_OUTPUT_PIXELS) {
      throw new Error('Export exceeds the 20-megapixel memory-safe output limit. Reduce the output width.');
    }
    const logical=processingDimensions(dimensions.width,dimensions.height,settings.grain);
    sample=document.createElement('canvas');
    sample.width=logical.width;sample.height=logical.height;
    const sampleContext=sample.getContext('2d',{willReadFrequently:true});
    if(!sampleContext)throw new Error('Could not allocate the full-resolution processing buffer.');
    const resizeStarted=performance.now();
    drawSourceTransformed(sampleContext,image,settings.geometry,logical.width,logical.height);
    const pixels=sampleContext.getImageData(0,0,logical.width,logical.height);
    sample.width=sample.height=1;
    const resizeMs=performance.now()-resizeStarted;
    onProcessing();
    const processStart=performance.now();
    const job=runImageJob('process-editor-image',pixels,{
      mode:settings.mode,algorithm:settings.algorithm,adjustments:adjustmentsFromSettings(settings),
      options:settings.mode==='color'?colorProcessingSettings(settings,settings.paletteColors):resolveAlgorithmSettings(settings),
      palette:settings.mode==='color'?settings.paletteColors:undefined,
      paletteMethod:settings.distanceMethod,alphaMode:settings.alphaMode,background:settings.background
    },{priority,signal});
    onJob(job);
    const result=await job.promise;
    const processMs=result.processingMs??(performance.now()-processStart);
    if(signal?.aborted)throw new DOMException('Export cancelled.','AbortError');

    low=document.createElement('canvas');
    low.width=logical.width;low.height=logical.height;
    const lowContext=low.getContext('2d');
    if(!lowContext)throw new Error('Could not initialize the export processing canvas.');
    lowContext.putImageData(new ImageData(new Uint8ClampedArray(result.buffer),logical.width,logical.height),0,0);
    output=document.createElement('canvas');
    output.width=dimensions.width;output.height=dimensions.height;
    const outputContext=output.getContext('2d');
    if(!outputContext)throw new Error('Could not allocate the output canvas.');
    outputContext.imageSmoothingEnabled=false;
    outputContext.drawImage(low,0,0,dimensions.width,dimensions.height);
    success=true;
    return {output,dimensions,resizeMs,processMs};
  } finally {
    if(sample)sample.width=sample.height=1;
    if(low)low.width=low.height=1;
    if(output&&!success)output.width=output.height=1;
  }
}
 
async function exportCurrentImage() {
  if(!source||activeExportController)return;
  ++exportStatusRevision;
  const controller=new AbortController();
  activeExportController=controller;
  const settings=getSettings(),image=source,exportGeometry=settings.geometry,name=sourceName;
  const format=$('exportFormat').value;
  const quality=Number($('quality').value);
  const jpegBackground=$('jpegBackground').value;
  // Capture the user's request before any asynchronous full-resolution processing.
  const targetRequested=$('targetSizeEnabled').checked;
  const targetInput=$('targetSize').value,targetUnit=$('targetSizeUnit').value;
  const totalStart=performance.now();
  let processMs=0;
  let resizeMs=0;
  let outputCanvas,baselineCanvas;
  $('download').disabled=true;
  $('cancelExport').hidden=false;
  $('exportProgress').hidden=false;
  $('exportProgress').removeAttribute('value');
  $('target').textContent='—';
  $('exportStatus').textContent='Preparing full-resolution export…';
  $('status').textContent='Processing full-resolution export…';
  try {
    if(format==='avif'&&!exportCapabilities?.formats.avif) {
      throw Object.assign(new Error('AVIF encoding is not supported by this browser. Choose PNG, JPEG, or WebP.'),{code:'UNSUPPORTED_ENCODER'});
    }
    const targetBytes=targetRequested&&EXPORT_FORMATS[format].quality?parseTargetBytes(targetInput,targetUnit):null;
    const rendered=await renderExportCanvas(image,settings,{signal:controller.signal,
      onProcessing:()=>{$('exportStatus').textContent='Processing original image at export resolution…';},
      onJob:job=>{controller.cancelProcessing=job.cancel;}});
    const {output,dimensions}=rendered;outputCanvas=output;
    processMs=rendered.processMs;resizeMs=rendered.resizeMs;

    $('exportStatus').textContent='Encoding output…';
    const encodingStart=performance.now();
    let blob,selectedQuality=quality,targetResult=null;
    const encodeAtQuality=value=>encodeCanvas(output,format,value,{background:jpegBackground});
    if(targetBytes!==null) {
      targetResult=await findClosestTargetSize(encodeAtQuality,{targetBytes,minQuality:.1,maxQuality:1,attempts:8,signal:controller.signal});
      blob=targetResult.blob;selectedQuality=targetResult.quality;
      $('target').textContent=targetResult.compliant
        ? `Within target at ${Math.round(selectedQuality*100)}%`
        : `Closest result exceeds target (${formatBytes(blob.size)})`;
      $('target').className=targetResult.compliant?'target-good':'';
    } else {
      if(targetRequested) {
        $('target').textContent='This format is lossless; target quality search unavailable.';
      }
      blob=await encodeAtQuality(quality);
    }
    if(controller.signal.aborted)throw new DOMException('Export cancelled.','AbortError');
    let reduction=null;
    try {
      // Size comparison is diagnostic only. A valid output must still download
      // when the independent resized-original encoder cannot produce a baseline.
      const baseline=document.createElement('canvas');baselineCanvas=baseline;
      baseline.width=dimensions.width;baseline.height=dimensions.height;
      const baselineContext=baseline.getContext('2d');
      if(!baselineContext)throw new Error('Could not allocate the comparison-size canvas.');
      drawSourceTransformed(baselineContext,image,exportGeometry,dimensions.width,dimensions.height);
      const baselineBlob=await encodeCanvas(baseline,format,selectedQuality,{background:jpegBackground});
      if(baselineBlob.size) reduction=((baselineBlob.size-blob.size)/baselineBlob.size)*100;
    }catch(error){
      if(controller.signal.aborted||error?.name==='AbortError')throw error;
    }
    if(controller.signal.aborted)throw new DOMException('Export cancelled.','AbortError');
    encodingDuration=performance.now()-encodingStart;
    latestBlob=blob;
    $('encodedFileSize').textContent=formatBytes(blob.size);
    $('exportReduction').textContent=reduction===null?'Comparison unavailable':`${Math.abs(reduction).toFixed(1)}% ${reduction>=0?'smaller':'larger'}`;
    $('processingTime').textContent=`${processMs.toFixed(2)} ms`;
    $('encodingTime').textContent=`${encodingDuration.toFixed(2)} ms`;
    $('resizeTime').textContent=`${resizeMs.toFixed(2)} ms`;
    $('decodeTime').textContent=`${decodeDuration.toFixed(2)} ms`;
    $('exportDimensions').textContent=`${dimensions.width} × ${dimensions.height}`;
    $('exportStatus').textContent=`Exported ${formatBytes(blob.size)} ${format.toUpperCase()} in ${(performance.now()-totalStart).toFixed(2)} ms`;
    $('exportTotalTime').textContent=`${(performance.now()-totalStart).toFixed(2)} ms`;
    $('target').textContent=targetResult
      ? `${targetResult.compliant?'Within target':'Closest measured'} · ${formatBytes(blob.size)} / ${formatBytes(targetBytes)}`
      : $('target').textContent==='—'?'—':$('target').textContent;
    downloadBlob(blob,safeOutputFilename(name,format,new Set(),{suffix:'-dithered'}));
    $('status').textContent=`Export complete · ${formatBytes(blob.size)} ${format.toUpperCase()}`;
    $('statusDot').className='ready';
  } catch(error) {
    const cancelled=error?.name==='AbortError'||controller.signal.aborted;
    $('exportStatus').textContent=cancelled?'Export cancelled':error.message||'Export failed.';
    $('status').textContent=cancelled?'Export cancelled':error.message||'Export failed.';
    $('statusDot').className=cancelled?'':'error';
  } finally {
    if(outputCanvas)outputCanvas.width=outputCanvas.height=1;
    if(baselineCanvas)baselineCanvas.width=baselineCanvas.height=1;
    if(activeExportController===controller)activeExportController=null;
    $('download').disabled=!source||!previewReady;
    $('cancelExport').hidden=true;
    $('exportProgress').hidden=true;
  }
}

async function loadImage(file) {
  if (!file || (!file.type.startsWith('image/') && !/\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.name))) throw new Error('Choose a supported image file.');
  if (file.size > 40 * 1024 * 1024) throw new Error('Image exceeds the 40 MiB input limit.');
  if (typeof createImageBitmap === 'function') return await createImageBitmap(file, {imageOrientation:'from-image'});
  const url = URL.createObjectURL(file);
  try {
    return await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Image could not be decoded.'));
      img.src = url;
    });
  } finally {URL.revokeObjectURL(url);}
}

function centerCanvasScroll() {
  const wrap = $('canvasWrap');
  wrap.scrollLeft = Math.max(0, (wrap.scrollWidth - wrap.clientWidth) / 2);
  wrap.scrollTop = Math.max(0, (wrap.scrollHeight - wrap.clientHeight) / 2);
}

function updateCanvasZoom() {
  if (!source) return;
  const wrap = $('canvasWrap');
  const stage = $('canvasStage');
  const view = stage.dataset.view || 'processed';
  const sideBySide = view === 'side-by-side';
  const gap = sideBySide ? 12 : 0;
  const canvas = $('outputCanvas');
  if (fitZoom) {
    const availableHeight = Math.max(100, wrap.clientHeight - 80);
    const availableWidth = sideBySide
      ? Math.max(100, (wrap.clientWidth - 64 - gap) / 2)
      : Math.max(100, wrap.clientWidth - 64);
    zoom = Math.min(1, availableWidth / canvas.width, availableHeight / canvas.height);
  }
  zoom = Math.min(8, Math.max(0.1, zoom));
  const width = Math.max(1, Math.round(canvas.width * zoom));
  const height = Math.max(1, Math.round(canvas.height * zoom));
  stage.style.width = `${sideBySide ? width * 2 + gap : width}px`;
  stage.style.height = `${height}px`;
  const original = $('originalCanvas');
  for (const element of [original, canvas]) {
    element.style.width = `${width}px`;
    element.style.height = `${height}px`;
    element.style.top = '0';
  }
  original.style.left = '0';
  canvas.style.left = sideBySide ? `${width + gap}px` : '0';
  $('zoomValue').textContent = fitZoom ? 'Fit' : `${Math.round(zoom * 100)}%`;
  $('zoomPreset').value=fitZoom?'fit':[1,2,4,8].includes(zoom)?String(zoom):'custom';
  $('zoomPreset').disabled=!previewReady;
  updatePreviewGrid();
  updatePixelMarkers();
  for (const id of ['zoomOut', 'zoomIn', 'zoomActual', 'zoomValue']) {
    if ($(id)) $(id).disabled = false;
  }
}

function resetZoomAndPan() {
  fitZoom = true;
  updateCanvasZoom();
  requestAnimationFrame(centerCanvasScroll);
}

function setZoom(nextZoom) {
  fitZoom = false;
  zoom = Math.min(8, Math.max(0.1, nextZoom));
  updateCanvasZoom();
}

function setView(mode) {
  const stage = $('canvasStage');
  stage.dataset.view = mode;
  setHoldingOriginal(false);
  for (const button of document.querySelectorAll('.view-tab')) {
    const active = button.dataset.view === mode;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  }
  const comparing = mode === 'compare';
  $('compareControl').hidden = !comparing;
  $('compareLine').hidden = !comparing;
  updateComparison();
  updateCanvasZoom();
  scheduleSessionSave();
}

function updateComparison() {
  const value = Number($('compare').value);
  const isComparing = $('canvasStage').dataset.view === 'compare';
  const slider = $('compare');
  if (slider) slider.value = String(value);
  // Clip both layers: transparent output must reveal the checkerboard, not the original.
  $('originalCanvas').style.clipPath = isComparing ? `inset(0 ${100-value}% 0 0)` : 'none';
  $('outputCanvas').style.clipPath = isComparing ? `inset(0 0 0 ${value}%)` : 'none';
  $('compareLine').style.left = `${value}%`;
  $('compareLine').setAttribute('aria-valuenow', String(Math.round(value)));
  $('compareValue').textContent = `${value}%`;
}

function colorProcessingSettings(settings, palette=activePalette.colors) {
  return {
    palette,
    method:settings.distanceMethod,
    algorithm:settings.algorithm,
    alphaMode:settings.alphaMode,
    background:settings.background,
    strength:settings.strength,
    matrixSize:settings.matrixSize,
    orderedStrength:settings.orderedStrength,
    seed:settings.seed,
    randomness:settings.randomness,
    serpentine:settings.serpentine,
    adjustments:DEFAULT_ADJUSTMENTS
  };
}

let processingJobSequence = 0;
function runImageJob(type, image, payload, {priority='high',signal}={}) {
  const id=`${type.replace(/[^a-z]/g,'')}-${++processingJobSequence}`;
  const buffer=image.data.slice().buffer;
  let task;
  const scheduled=jobScheduler.submit({
    id,priority,signal,
    run:({signal:jobSignal})=>new Promise((resolve,reject)=>{
      task=processor.submit(type,{...payload,width:image.width,height:image.height,buffer},{id});
      const cancel=()=>{task?.cancel(jobSignal.reason);reject(new DOMException('Processing cancelled.','AbortError'));};
      if(jobSignal.aborted){cancel();return;}
      jobSignal.addEventListener('abort',cancel,{once:true});
      task.promise.then(value=>{
        jobSignal.removeEventListener('abort',cancel);
        resolve(value);
      },error=>{
        jobSignal.removeEventListener('abort',cancel);
        reject(error);
      });
    })
  });
  const promise=scheduled.promise.then(result=>{
    if(result.state==='completed')return result.value;
    if(result.state==='failed')throw result.error;
    throw new DOMException('Processing cancelled.','AbortError');
  });
  return {promise,cancel:scheduled.cancel};
}

async function render() {
  const serial = ++renderSerial;
  const exportRevisionAtStart = exportStatusRevision;
  const previewMayReportExport = () => exportRevisionAtStart === exportStatusRevision && !activeExportController;
  activePreviewJob?.cancel('Superseded by a newer preview.');
  activePreviewJob=null;
  latestBlob = null;
  $('download').disabled = true;
  if (!source) return;
  syncResizeControls();
  const settings = getSettings();
  $('processingTime').textContent = '—';
  $('encodingTime').textContent = '—';
  $('metricAlgorithm').textContent = getAlgorithm(settings.algorithm).name;
  $('metricPreset').textContent = presetName(settings.preset);
  $('metricMode').textContent = settings.mode==='color' ? `Color · ${activePalette.name}` : 'Monochrome';
  $('metricColorMethod').textContent = settings.mode==='color' ? `${settings.distanceMethod} · ${activePalette.colors.length} colors` : '—';
  $('metricExtraction').textContent = extractionDuration ? `${extractionDuration.toFixed(2)} ms` : '—';
  $('tileInspectorOpen').disabled = true;
  $('spriteOpen').disabled = true;
  setPreviewReady(false);
  $('status').textContent = 'Rendering image…';
  $('statusDot').className = 'processing';
  try {
    const transformed = transformedDimensions(source.width, source.height, geometry);
    const dimensions = outputDimensions(transformed.width, transformed.height, settings.width, settings.outputHeight);
    if (dimensions.width > 32_767 || dimensions.height > 32_767 || dimensions.width * dimensions.height > MAX_OUTPUT_PIXELS) {
      throw new Error('Preview output exceeds the 20-megapixel memory-safe limit. Reduce the output width.');
    }
    const previewScale=Math.min(1,1024/dimensions.width,1024/dimensions.height);
    const previewDimensions={
      width:Math.max(1,Math.round(dimensions.width*previewScale)),
      height:Math.max(1,Math.round(dimensions.height*previewScale))
    };
    const logical = processingDimensions(previewDimensions.width, previewDimensions.height,
      Math.max(1,Math.round(settings.grain*previewScale)));
    const low = document.createElement('canvas');
    low.width = logical.width;
    low.height = logical.height;
    const lowContext = low.getContext('2d', {willReadFrequently:true});
    if (!lowContext) throw new Error('Could not initialize the processing canvas.');
    drawSourceTransformed(lowContext, source, geometry, logical.width, logical.height);
    const pixels = lowContext.getImageData(0, 0, logical.width, logical.height);
    const processStart = performance.now();
    const job=runImageJob('process-editor-image',pixels,{
      mode:settings.mode,algorithm:settings.algorithm,adjustments:adjustmentsFromSettings(settings),
      options:settings.mode==='color'?colorProcessingSettings(settings,settings.paletteColors):resolveAlgorithmSettings(settings),
      palette:settings.mode==='color'?settings.paletteColors:undefined,
      paletteMethod:settings.distanceMethod,alphaMode:settings.alphaMode,background:settings.background
    },{priority:'high'});
    activePreviewJob=job;
    const result=await job.promise;
    if (serial !== renderSerial) return;
    const dithered={...result,data:new Uint8ClampedArray(result.buffer)};
    processingDuration = result.processingMs ?? (performance.now() - processStart);
    lowContext.putImageData(new ImageData(dithered.data, logical.width, logical.height), 0, 0);

    const originalCanvas = $('originalCanvas');
    const outputCanvas = $('outputCanvas');
    originalCanvas.width = outputCanvas.width = previewDimensions.width;
    originalCanvas.height = outputCanvas.height = previewDimensions.height;
    const originalContext = originalCanvas.getContext('2d');
    const outputContext = outputCanvas.getContext('2d');
    if (!originalContext || !outputContext) throw new Error('Could not initialize the preview canvas.');
    originalContext.clearRect(0, 0, previewDimensions.width, previewDimensions.height);
    drawSourceTransformed(originalContext, source, geometry, previewDimensions.width, previewDimensions.height);
    outputContext.clearRect(0, 0, previewDimensions.width, previewDimensions.height);
    outputContext.imageSmoothingEnabled = false;
    outputContext.drawImage(low, 0, 0, previewDimensions.width, previewDimensions.height);

    const encodingStart = performance.now();
    let blob=null;
    try {blob=await encodeCanvas(outputCanvas,$('exportFormat').value,Number($('quality').value),{background:$('jpegBackground').value});}
    catch(error) {blob=null;if(serial===renderSerial&&previewMayReportExport()&&$('exportFormat').value==='indexed-png')$('exportStatus').textContent=error.message;}
    encodingDuration = performance.now() - encodingStart;
    if (serial !== renderSerial) return;
    if(blob&&previewMayReportExport()&&$('exportFormat').value==='indexed-png')$('exportStatus').textContent='Indexed PNG preview encoded; full export is checked independently.';
    latestBlob = blob;
    $('placeholder').hidden = true;
    $('canvasStage').hidden = false;
    $('dimensions').textContent = previewScale<1
      ? `${dimensions.width} × ${dimensions.height} export · ${previewDimensions.width} × ${previewDimensions.height} preview`
      : `${dimensions.width} × ${dimensions.height}`;
    $('exportDimensions').textContent=`${dimensions.width} × ${dimensions.height}`;
    $('inputMetrics').textContent=`${source.width} × ${source.height} · ${formatBytes(sourceFileSize)}`;
    $('decodeTime').textContent=`${decodeDuration.toFixed(2)} ms`;
    $('imageInfo').textContent = `${source.width} × ${source.height} px · ${formatBytes(sourceFileSize)}`;
    $('filesize').textContent = blob?formatBytes(blob.size):'Unavailable';
    $('processingTime').textContent = `${processingDuration.toFixed(2)} ms`;
    $('encodingTime').textContent = `${encodingDuration.toFixed(2)} ms`;
    $('metricAlgorithm').textContent = getAlgorithm(settings.algorithm).name;
    $('metricPreset').textContent = presetName(settings.preset);
    $('target').textContent = $('targetSizeEnabled').checked?'Not measured':'—';
    $('target').className = '';
    $('download').disabled = !!activeExportController;
    $('zoomOut').disabled = false;
    $('zoomValue').disabled = false;
    $('zoomIn').disabled = false;
    $('status').textContent = `Preview ready · ${previewDimensions.width} × ${previewDimensions.height}${previewScale<1?' (reduced resolution)':''}`;
    $('executionMode').textContent=executionMode;
    $('statusDot').className = 'ready';
    $('tileInspectorOpen').disabled = false;
    $('spriteOpen').disabled = false;
    setPreviewReady(true);
    updateCanvasZoom();
    setView($('canvasStage').dataset.view || 'processed');
  } catch(error) {
    if (serial !== renderSerial) return;
    $('status').textContent = error instanceof Error ? error.message : 'Rendering failed.';
    $('statusDot').className = 'error';
    $('dimensions').textContent = '—';
    $('filesize').textContent = '—';
    $('target').textContent = '—';
    $('target').className = '';
    $('placeholder').hidden = false;
    $('canvasStage').hidden = true;
    $('zoomOut').disabled = true;
    $('zoomValue').disabled = true;
    $('zoomIn').disabled = true;
  }
}

function scheduleRender() {
  // A debounced request invalidates the currently displayed pixels immediately.
  // During the delay the old canvas may remain visible, but it is not ready
  // for the newly selected settings and must not advertise readiness.
  if (source) {
    $('status').textContent = 'Preview updating…';
    $('statusDot').className = 'processing';
  }
  if ($('tileInspector').open) $('tileInspector').close();
  if ($('spriteDialog').open) closeSpriteDialog();
  $('tileInspectorOpen').disabled = true;
  $('spriteOpen').disabled = true;
  setPreviewReady(false);
  ++renderSerial;
  activePreviewJob?.cancel('Superseded by a newer preview.');
  activePreviewJob=null;
  latestBlob = null;
  $('download').disabled = true;
  $('processingTime').textContent = '—';
  $('encodingTime').textContent = '—';
  $('encodedFileSize').textContent='—';
  $('exportReduction').textContent='—';
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(render, 130);
  scheduleSessionSave();
}

function syncResizeControls() {
  const explicit=Number($('outputHeight').value);
  $('resizeLock').checked = explicit===0;
  $('resizeLock').disabled=!source;
  $('saveProject').disabled=!sourceBlob;
  $('resizeHeight').disabled = !source || explicit===0;
  let height=explicit;
  if (!height && source) {
    const rect=transformedDimensions(source.width,source.height,geometry);
    const width=Number($('width').value) || history.current.width;
    height=outputDimensions(rect.width,rect.height,width).height;
  }
  $('resizeHeight').value=height||'';
  $('heightValue').textContent=height?`${height} px`:'Auto';
}

function applyOutputSize(width,height=0) {
  if (!Number.isSafeInteger(width)||width<1||width>20000
      || !Number.isSafeInteger(height)||height<0||height>20000) {
    $('status').textContent='Output width and height must be between 1 and 20,000 pixels.';
    syncResizeControls();return;
  }
  $('width').value=width;
  $('outputHeight').value=height;
  $('preset').value='';$('editorPreset').value='';
  updateLabels();commitSettings();scheduleRender();
}

$('resizeLock').addEventListener('change',()=>{
  const height=Number($('resizeHeight').value);
  applyOutputSize(Number($('width').value),$('resizeLock').checked?0:height);
});
$('resizeHeight').addEventListener('change',()=>{
  const height=Number($('resizeHeight').value);
  if (!height) {syncResizeControls();return;}
  applyOutputSize(Number($('width').value),height);
});
$('resizePreset').addEventListener('change',()=>{
  const value=$('resizePreset').value;
  if(!value)return;
  if(value==='source') {
    if(!source){$('status').textContent='Import an image first.';}
    else {const rect=transformedDimensions(source.width,source.height,geometry);applyOutputSize(rect.width,0);}
  } else applyOutputSize(Number(value),0);
  $('resizePreset').value='';
});

function updateCropLabel() {
  $('cropOpen').disabled=!source;
  $('cropReset').disabled=!geometry.crop;
  if(!source) {$('cropLabel').textContent=geometry.crop?'Saved crop · import a source':'Full image · non-destructive';return;}
  const rect=cropBounds(source.width,source.height,geometry);
  $('cropLabel').textContent=geometry.crop?`${rect.width} × ${rect.height} px · source crop`:'Full image · non-destructive';
}

function applyCrop(crop) {
  const next={...geometry};
  if(crop)next.crop=crop;else delete next.crop;
  if(JSON.stringify(geometry)===JSON.stringify(next))return;
  geometry=validateGeometry(next);
  $('editorPreset').value='';
  updateLabels();commitSettings();scheduleRender();
}

let cropDrag=null;
let cropRevision=0;
const cropFields=['cropX','cropY','cropWidth','cropHeight'];
function cropRectFromFields() {
  if(!source)throw new Error('Import an image first.');
  if(cropFields.some(id=>!$(id).value.trim()))throw new Error('Set all four crop coordinates.');
  const [x,y,width,height]=cropFields.map(id=>Number($(id).value));
  const rect={x,y,width,height};
  cropFromPixels(rect,source.width,source.height);
  return rect;
}
function setCropFields(rect) {
  for(const [index,value] of Object.values(rect).entries())$(cropFields[index]).value=value;
  drawCropPreview();
}
function drawCropPreview() {
  if(!source)return;
  const canvas=$('cropCanvas'),ctx=canvas.getContext('2d');
  const sx=canvas.width/source.width,sy=canvas.height/source.height;
  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(source,0,0,canvas.width,canvas.height);
  try {
    const {x,y,width,height}=cropRectFromFields();
    const left=x*sx,top=y*sy,w=width*sx,h=height*sy;
    ctx.fillStyle='rgba(0,0,0,.66)';ctx.fillRect(0,0,canvas.width,top);
    ctx.fillRect(0,top,left,h);ctx.fillRect(left+w,top,canvas.width-left-w,h);
    ctx.fillRect(0,top+h,canvas.width,canvas.height-top-h);
    ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.strokeRect(left+1,top+1,Math.max(0,w-2),Math.max(0,h-2));
    ctx.strokeStyle='rgba(255,255,255,.65)';ctx.lineWidth=1;
    ctx.beginPath();for(let i=1;i<3;i++){ctx.moveTo(left+w*i/3,top);ctx.lineTo(left+w*i/3,top+h);ctx.moveTo(left,top+h*i/3);ctx.lineTo(left+w,top+h*i/3);}ctx.stroke();
    $('cropApply').disabled=false;
    $('cropStatus').textContent=`${width} × ${height} px · ${((width*height)/(source.width*source.height)*100).toFixed(1)}% of original retained`;
  }catch(error){$('cropApply').disabled=true;$('cropStatus').textContent=error.message;}
}
function openCrop() {
  if(!source)return;
  cropRevision=sourceRevision;
  const canvas=$('cropCanvas');
  const scale=Math.min(1,720/source.width,420/source.height);
  canvas.width=Math.max(1,Math.round(source.width*scale));canvas.height=Math.max(1,Math.round(source.height*scale));
  $('cropRatio').value='';
  $('cropX').max=source.width-1;$('cropY').max=source.height-1;
  $('cropWidth').max=source.width;$('cropHeight').max=source.height;
  setCropFields(cropBounds(source.width,source.height,geometry));
  $('cropDialog').showModal();
}
$('cropOpen').addEventListener('click',openCrop);
$('cropClose').addEventListener('click',()=>$('cropDialog').close());
$('cropReset').addEventListener('click',()=>applyCrop(undefined));
$('cropFull').addEventListener('click',()=>{$('cropRatio').value='';setCropFields({x:0,y:0,width:source.width,height:source.height});});
$('cropRatio').addEventListener('change',()=>{
  const ratio=Number($('cropRatio').value);
  if(ratio>0)setCropFields(centeredCrop(source.width,source.height,ratio));
});
for(const id of cropFields)$(id).addEventListener('input',()=>{$('cropRatio').value='';drawCropPreview();});
$('cropApply').addEventListener('click',()=>{
  if(!source||cropRevision!==sourceRevision){$('cropDialog').close();return;}
  try{applyCrop(cropFromPixels(cropRectFromFields(),source.width,source.height));$('cropDialog').close();}
  catch(error){$('cropStatus').textContent=error.message;}
});
function cropPointer(event) {
  const box=$('cropCanvas').getBoundingClientRect();
  return {x:Math.min(source.width,Math.max(0,Math.round((event.clientX-box.left)/box.width*source.width))),
    y:Math.min(source.height,Math.max(0,Math.round((event.clientY-box.top)/box.height*source.height)))};
}
$('cropCanvas').addEventListener('pointerdown',event=>{
  if(!source||event.button!==0)return;
  cropDrag=cropPointer(event);$('cropCanvas').setPointerCapture(event.pointerId);
});
$('cropCanvas').addEventListener('pointermove',event=>{
  if(!cropDrag||!source)return;
  const point=cropPointer(event);
  let width=Math.abs(point.x-cropDrag.x),height=Math.abs(point.y-cropDrag.y);
  const ratio=Number($('cropRatio').value);
  if(ratio>0){width=Math.min(width,height*ratio);height=width/ratio;}
  width=Math.max(1,Math.round(width));height=Math.max(1,Math.round(height));
  const x=Math.max(0,Math.min(source.width-width,point.x<cropDrag.x?cropDrag.x-width:cropDrag.x));
  const y=Math.max(0,Math.min(source.height-height,point.y<cropDrag.y?cropDrag.y-height:cropDrag.y));
  setCropFields({x,y,width,height});
});
for(const name of ['pointerup','pointercancel','lostpointercapture'])$('cropCanvas').addEventListener(name,()=>{cropDrag=null;});

function resetSettings() {
  const current = getSettings();
  if (sameSettings(current, defaults)) return;
  geometry = {...DEFAULT_GEOMETRY};
  const next = {...defaults, geometry:{...DEFAULT_GEOMETRY}};
  history.push(next);
  applySettings(next);
}

for (const id of controls) {
  const el = $(id);
  if (!el) continue;
  if (id === 'preset') {
    el.addEventListener('change', () => {
      if (el.value) applyPreset(el.value);
    });
    continue;
  }
  if(id==='paletteId') {
    el.addEventListener('change',()=>{
      const palette=allPalettes().find(item=>item.id===el.value);
      if($('preset').value)$('preset').value='';
      if(palette)setActivePalette(palette);
    });
    continue;
  }
  el.addEventListener('input', () => {
    if(id==='width' && (!el.value || !el.checkValidity())) return;
    if (id !== 'quality' && $('preset').value) $('preset').value = '';
    if ($('editorPreset')) $('editorPreset').value = '';
    updateLabels();
    scheduleRender();
    commitSettings({coalesceKey: id, coalesceMs: 600});
  });
  el.addEventListener('change', () => {
    if(id==='width' && (!el.value || !el.checkValidity())) {el.value=history.current.width;updateLabels();return;}
    commitSettings({coalesceKey: id, coalesceMs: 600});
  });
}
$('reset').addEventListener('click', resetSettings);
$('resetProperties').addEventListener('click', resetSettings);
$('resetAdjustments').addEventListener('click', () => {
  applyingSettings = true;
  try {
    $('brightness').value = 0;
    $('adjustContrast').value = 0;
    $('saturation').value = 0;
    $('exposure').value = 0;
    $('gamma').value = 1;
    $('hue').value = 0;
    $('temperature').value = 0;
    $('tint').value = 0;
    $('grayscale').checked = false;
    $('invert').checked = false;
  } finally {
    applyingSettings = false;
  }
  updateLabels();
  commitSettings();
});
for (const operation of ['rotate-ccw', 'rotate-cw', 'rotate-180', 'flip-h', 'flip-v', 'reset']) {
  const button = document.querySelector(`[data-geometry="${operation}"]`);
  if (!button) continue;
  button.addEventListener('click', () => applyGeometry(operation));
}
$('undo').addEventListener('click', () => {
  const previous = history.undo();
  if (!previous) return;
  applySettings(previous);
});
$('redo').addEventListener('click', () => {
  const next = history.redo();
  if (!next) return;
  applySettings(next);
});

async function chooseFile(file,{projectState=null}={}) {
  if (!file) return false;
  const hadReadyPreview=previewReady;
  if($('cropDialog').open)$('cropDialog').close();
  if($('spriteDialog').open)closeSpriteDialog();
  if($('tileInspector').open)$('tileInspector').close();
  setPreviewReady(false);
  activeExportController?.abort('Superseded by a new source image.');
  activeExportController?.cancelProcessing?.('Superseded by a new source image.');
  ++renderSerial;
  activePreviewJob?.cancel('Superseded by a new source image.');
  activePreviewJob=null;
  clearTimeout(debounceTimer);
  latestBlob = null;
  $('download').disabled = true;
  $('status').textContent = 'Decoding image…';
  $('statusDot').className = 'processing';
  const token = renderSerial;
  try {
    const decodeStarted=performance.now();
    const image = await loadImage(file);
    decodeDuration=performance.now()-decodeStarted;
    if (token !== renderSerial) {
      if (typeof image.close === 'function') image.close();
      return;
    }
    if (image.width * image.height > 50_000_000) {
      if (typeof image.close === 'function') image.close();
      throw new Error('Image exceeds the 50 megapixel input limit.');
    }
    if (source && typeof source.close === 'function') source.close();
    source = image;
    sourceBlob = file;
      sourceRevision++;
      comparisonCache.clear();
      extractionDuration = 0;
    sourceFileSize = file.size;
    sourceName = file.name;
    $('filename').textContent = file.name;
    $('sourceName').textContent = `${file.name} · ${formatBytes(file.size)}`;
    $('imageInfo').textContent = `${image.width} × ${image.height} px · ${formatBytes(file.size)}`;
    if(projectState) {
      applySettings({...projectState.settings,geometry:projectState.geometry});
      clearTimeout(debounceTimer);
      history.reset(getSettings());
      updateHistoryButtons();
      setView(projectState.view);
      applyTheme(projectState.theme);
    }
    syncResizeControls();updateCropLabel();
    await render();
    return true;
  } catch(error) {
    if (token !== renderSerial) return;
    $('status').textContent = error instanceof Error ? error.message : 'Failed to read image.';
    $('statusDot').className = 'error';
    $('download').disabled=true;
    if (hadReadyPreview && source && !$('canvasStage').hidden) setPreviewReady(true);
    return false;
  }
}

async function trySample() {
  const button = $('trySample');
  if (button.disabled) return;
  button.disabled = true;
  const initialSerial = renderSerial;
  try {
    const response = await fetch(new URL('./assets/sample-art.png', import.meta.url));
    if (!response.ok) throw new Error('Sample artwork could not be loaded.');
    const blob = await response.blob();
    if (initialSerial !== renderSerial) return;
    await chooseFile(new File([blob], 'sample-art.png', {type: 'image/png'}));
  } catch {
    if (initialSerial === renderSerial) $('status').textContent = 'Sample unavailable. Try importing your own image.';
  } finally {
    button.disabled = false;
  }
}
$('trySample').addEventListener('click', trySample);
$('openProject').addEventListener('click',()=>$('projectFile').click());
$('projectFile').addEventListener('change',async event=>{
  const file=event.target.files?.[0];event.target.value='';
  if(!file)return;
  const revision=sourceRevision;
  $('projectStatus').textContent='Validating project…';
  $('openProject').disabled=true;
  try {
    const decoded=await decodeProject(file);
    if(revision!==sourceRevision)throw new Error('Project open cancelled because the source changed.');
    const original=new File([decoded.source],decoded.filename,{type:decoded.source.type});
    const loaded=await chooseFile(original,{projectState:decoded.state});
    if(!loaded)throw new Error('Project image could not be opened.');
    $('projectStatus').textContent='Project opened · original source and settings restored.';
  }catch(error){$('projectStatus').textContent=error.message;}
  finally{$('openProject').disabled=false;}
});
$('saveProject').addEventListener('click',async()=>{
  if(!sourceBlob)return;
  $('saveProject').disabled=true;
  try {
    const file=sourceBlob,name=sourceName;
    const state={schemaVersion:1,settings:normalizeSettings(getSettings(),{strict:true}),geometry:validateGeometry(geometry),view:$('canvasStage').dataset.view||'processed',theme:document.documentElement.dataset.theme==='light'?'light':'dark'};
    const blob=await encodeProject({source:file,filename:name,state});
    const safe=safeOutputFilename(name,'png').replace(/\.png$/i,'.drune');
    downloadBlob(blob,safe);
    $('projectStatus').textContent='Project saved · source and all edit settings included. No upload.';
  }catch(error){$('projectStatus').textContent=error.message;}
  finally{$('saveProject').disabled=!sourceBlob;}
});

$('file').addEventListener('change', event => {
  chooseFile(event.target.files?.[0]);
  event.target.value = '';
});
for (const name of ['dragenter', 'dragover']) $('dropzone').addEventListener(name, event => {
  event.preventDefault();
  $('dropzone').classList.add('dragover');
});
for (const name of ['dragleave', 'drop']) $('dropzone').addEventListener(name, event => {
  event.preventDefault();
  $('dropzone').classList.remove('dragover');
});
$('dropzone').addEventListener('drop', event => chooseFile(event.dataTransfer?.files?.[0]));
function acceptsDrop(event) { return Array.from(event.dataTransfer?.types ?? []).includes('Files'); }
let canvasDragDepth=0;
$('canvasWrap').addEventListener('dragenter', event => {
  if (!acceptsDrop(event)) return;
  event.preventDefault();
  canvasDragDepth++;
  $('canvasWrap').classList.add('drop-target');
});
$('canvasWrap').addEventListener('dragover',event=>{if(acceptsDrop(event)){event.preventDefault();event.dataTransfer.dropEffect='copy';}});
$('canvasWrap').addEventListener('dragleave',()=>{canvasDragDepth=Math.max(0,canvasDragDepth-1);if(!canvasDragDepth)$('canvasWrap').classList.remove('drop-target');});
$('canvasWrap').addEventListener('drop',event=>{
  if(!acceptsDrop(event))return;
  event.preventDefault();canvasDragDepth=0;$('canvasWrap').classList.remove('drop-target');
  chooseFile(event.dataTransfer.files?.[0]);
});
// Never read the clipboard in the background or intercept paste into fields.
// Only a user's explicit OS paste event can supply an image file.
window.addEventListener('paste',event=>{
  if(event.defaultPrevented||isEditableKeyboardTarget(event.target)||document.querySelector('dialog[open]'))return;
  const file=Array.from(event.clipboardData?.files??[]).find(item=>item.type.startsWith('image/')) ??
    Array.from(event.clipboardData?.items??[]).find(item=>item.kind==='file'&&item.type.startsWith('image/'))?.getAsFile();
  if(!file)return;
  event.preventDefault();
  chooseFile(file);
});
$('download').addEventListener('click', () => {
  exportCurrentImage();
});
$('cancelExport').addEventListener('click',()=>{
  if(activeExportController){
    activeExportController.abort('Cancelled by user.');
    activeExportController.cancelProcessing?.('Cancelled by user.');
  }
});
$('exportFormat').addEventListener('change',()=>{updateExportControls();scheduleRender();});
$('jpegBackground').addEventListener('input',scheduleRender);
$('targetSizeEnabled').addEventListener('change',updateExportControls);

async function initializeExportCapabilities() {
  try{
    exportCapabilities=await detectExportCapabilities();
    const avif=$('exportFormat').querySelector('option[value="avif"]');
    avif.disabled=!exportCapabilities.formats.avif;
    avif.textContent=exportCapabilities.formats.avif?'AVIF':'AVIF · Unsupported by this browser';
    for(const format of ['png','indexed-png','jpeg','webp']) {
      const option=$('exportFormat').querySelector(`option[value="${format}"]`);
      option.disabled=!exportCapabilities.formats[format];
      $('batchFormat').querySelector(`option[value="${format}"]`).disabled=!exportCapabilities.formats[format];
    }
    const batchAvif=$('batchFormat').querySelector('option[value="avif"]');
    batchAvif.disabled=!exportCapabilities.formats.avif;
    batchAvif.textContent=exportCapabilities.formats.avif?'AVIF':'AVIF · Unsupported';
    if(!exportCapabilities.formats[$('exportFormat').value])$('exportFormat').value='png';
    updateExportControls();
  }catch(error){
    $('exportStatus').textContent=`Export capability detection failed: ${error.message}`;
  }
  try{
    const capabilityJob=processor.submit('get-capabilities',{});
    const capabilities=await capabilityJob.promise;
    if(capabilities.moduleWorkers)executionMode='Web Worker';
    else executionMode='Main-thread fallback';
    $('executionMode').textContent=executionMode;
  }catch{
    executionMode=processor.available?'Worker unavailable':'Main-thread fallback';
    $('executionMode').textContent=executionMode;
  }
}

function batchPresetSettings() {
  const settings=getSettings();
  const id=$('batchPreset').value;
  if(!id)return settings;
  const monochrome=PRESETS.find(preset=>preset.id===id);
  if(monochrome)return mergeProcessingPreset(settings,monochrome);
  const color=getColorPreset(id);
  if(color){
    Object.assign(settings,mergeProcessingPreset(settings,color));
    const palette=color.settings.paletteId==='adaptive'?null:getPalette(color.settings.paletteId);
    if(palette)Object.assign(settings,{paletteId:palette.id,paletteName:palette.name,paletteColors:palette.colors.slice()});
  }
  return settings;
}

function renderBatchQueue(items,summary) {
  const savings=summary.savedPercent===null
    ? 'Savings available after processing.'
    : summary.savedBytes>=0
      ? `saved ${formatBytes(summary.savedBytes)} (${summary.savedPercent.toFixed(1)}%)`
      : `output +${formatBytes(-summary.savedBytes)} (${Math.abs(summary.savedPercent).toFixed(1)}% larger)`;
  $('batchSummary').textContent=items.length
    ? `${summary.total} total · ${summary.queued} queued · ${summary.running} running · ${summary.completed} completed · ${summary.failed} failed · ${summary.cancelled} cancelled · source ${formatBytes(summary.inputBytes)} · completed ${formatBytes(summary.completedInputBytes)} → ${formatBytes(summary.outputBytes)} · ${savings}`
    : 'No images queued.';
  if(!batchZipBusy&&summary.total>0&&summary.queued===0&&summary.running===0){
    $('batchStatus').textContent=`Batch finished · ${summary.completed} completed · ${summary.failed} failed · ${summary.cancelled} cancelled.`;
  }
  $('batchDownloadZip').disabled=batchZipBusy||summary.completed===0;
  $('batchContactOpen').disabled=batchZipBusy||!!batchSheetRun||summary.completed===0;
  $('batchClearFinished').disabled=batchZipBusy||summary.completed+summary.failed+summary.cancelled===0;
  const list=$('batchList');
  const previousFocus=document.activeElement?.closest?.('[data-batch-action]');
  const focusedItem=previousFocus?.dataset.batchItem,focusedAction=previousFocus?.dataset.batchAction;
  list.replaceChildren();
  for(const item of items){
    const row=document.createElement('article');row.className='batch-item';row.dataset.batchItem=item.id;
    const url=batchObjectUrls.get(item.id);
    const thumb=document.createElement(url?'img':'span');thumb.className='batch-thumb';thumb.setAttribute('aria-hidden','true');
    if(url){thumb.alt='';thumb.src=url;thumb.loading='lazy';thumb.decoding='async';}
    else thumb.textContent='IMG';
    const info=document.createElement('div');info.className='batch-item-info';
    const name=document.createElement('strong');name.textContent=item.name;
    const dimensions=document.createElement('small');dimensions.textContent=
      `${item.dimensions?`${item.dimensions.width} × ${item.dimensions.height} px · `:''}${formatBytes(item.size)} · ${item.settings.format.toUpperCase()} · ${item.status}${item.output?` · ${formatBytes(item.output.blob.size)} · ${item.output.durationMs.toFixed(2)} ms`:''}`;
    info.append(name,dimensions);
    if(item.error){
      const error=document.createElement('small');error.className='batch-error';error.textContent=item.error.message;
      info.append(error);
    }
    const actions=document.createElement('div');actions.className='batch-item-actions';
    const state=document.createElement('strong');state.className='batch-state';state.dataset.state=item.status;
    state.textContent=item.status==='running'
      ? `${item.progress?.stage==='encoding'?'Encoding':item.progress?.stage==='preparing'?'Preparing':'Processing'}…`
      : item.status;
    actions.append(state);
    function button(action,label,handler,disabled=false) {
      const result=document.createElement('button');result.type='button';result.className='text-button';result.textContent=label;
      result.dataset.batchItem=item.id;result.dataset.batchAction=action;
      result.setAttribute('aria-label',`${label} ${item.name}`);result.disabled=disabled;
      result.addEventListener('click',handler);actions.append(result);
    }
    if(item.output){
      button('download','Download',()=>downloadBlob(item.output.blob,item.outputName));
    }else if(item.status==='failed'){
      button('retry','Retry',()=>batchQueue.retry(item.id));
    }else if(item.status==='queued'||item.status==='running'){
      button('cancel','Cancel item',()=>batchQueue.cancel(item.id));
    }
    if(['completed','failed','cancelled'].includes(item.status))button('remove','Remove',()=>{
      if(batchZipBusy)return;
      if(batchQueue.remove(item.id))$('batchStatus').textContent='Finished item removed; local queue space freed.';
    },batchZipBusy);
    row.append(thumb,info,actions);list.append(row);
  }
  // A status update should not make keyboard users lose their focused action.
  if(focusedItem&&focusedAction){
    const replacement=Array.from(list.querySelectorAll('[data-batch-action]'))
      .find(button=>button.dataset.batchItem===focusedItem&&button.dataset.batchAction===focusedAction);
    if(replacement&&!replacement.disabled)replacement.focus({preventScroll:true});
    else if(!document.activeElement||document.activeElement===document.body) $('batchAddImages').focus({preventScroll:true});
  }
}

async function makeBatchThumbnail(item,image,signal) {
  if(batchObjectUrls.has(item.id)||signal.aborted)return;
  try {
    const sourceThumb=await makeContactThumbnail(image,{signal});
    if(signal.aborted)return;
    batchContactThumbs.set(item.id,{source:sourceThumb});
    batchObjectUrls.set(item.id,resources.createObjectURL(sourceThumb.blob));
  }catch {
    // Optional thumbnail failure never invalidates an actual completed export.
  }
}
async function makeBatchProcessedThumbnail(item,canvas,signal){
  if(signal.aborted)return;
  const pair=batchContactThumbs.get(item.id);
  if(!pair?.source)return;
  try{
    const processed=await makeContactThumbnail(canvas,{signal,smoothing:false});
    if(!signal.aborted)batchContactThumbs.set(item.id,{source:pair.source,processed});
  }catch{ /* Thumbnail proof is optional. Keep the completed output. */ }
}

batchQueue=new BatchQueue({
  concurrency:2,maxItems:100,
  processItem:async(item,{signal,onProgress})=>{
    const started=performance.now();
    let image,outputCanvas,sourceCanvas;
    try {
      image=await loadImage(item.file);
      if(signal.aborted)throw new DOMException('Batch item cancelled.','AbortError');
      if(image.width*image.height>50_000_000)throw new Error('Image exceeds the 50-megapixel input limit.');
      item.dimensions={width:image.width,height:image.height};
      await makeBatchThumbnail(item,image,signal);
      if(signal.aborted)throw new DOMException('Batch item cancelled.','AbortError');
      onProgress({stage:'preparing'});
      let settings=item.settings;
      const batchGeometry=settings.geometry??DEFAULT_GEOMETRY;
      const transformed=transformedDimensions(image.width,image.height,batchGeometry);
      if(settings.mode==='color'&&settings.paletteId==='adaptive'){
        const scale=Math.min(1,512/transformed.width,512/transformed.height);
        sourceCanvas=document.createElement('canvas');sourceCanvas.width=Math.max(1,Math.round(transformed.width*scale));
        sourceCanvas.height=Math.max(1,Math.round(transformed.height*scale));
        const sourceContext=sourceCanvas.getContext('2d',{willReadFrequently:true});
        if(!sourceContext)throw new Error('Could not allocate palette extraction canvas.');
        drawSourceTransformed(sourceContext,image,batchGeometry,sourceCanvas.width,sourceCanvas.height);
        const pixels=sourceContext.getImageData(0,0,sourceCanvas.width,sourceCanvas.height);
        sourceCanvas.width=sourceCanvas.height=1;
        const extracted=await runImageJob('extract-palette',pixels,
          {options:{method:'median-cut',colorCount:8}},{priority:'low',signal}).promise;
        if(extracted.colors.length<2)throw new Error('Image has fewer than two visible colors for adaptive palette extraction.');
        settings={...settings,paletteColors:extracted.colors};
      }
      const rendered=await renderExportCanvas(image,{...settings,geometry:batchGeometry},{signal,priority:'low',
        onProcessing:()=>onProgress({stage:'processing'})});
      outputCanvas=rendered.output;
      onProgress({stage:'encoding'});
      const encodingStarted=performance.now();
      const blob=await encodeCanvas(outputCanvas,settings.format,settings.quality,{background:settings.jpegBackground});
      const encodingMs=performance.now()-encodingStarted;
      if(signal.aborted)throw new DOMException('Batch item cancelled.','AbortError');
      if(batchRetainedOutputBytes+blob.size>256*1024*1024)throw new Error('Batch output memory limit reached (256 MiB). Download and clear finished results before continuing.');
      // Use the existing rendered canvas, not a new full-file decode. This is
      // a processed preview before final file encoding/compositing, not a
      // proof of lossy compression. Reserve actual output only after the
      // optional small thumbnail has settled and cancellation is checked.
      await makeBatchProcessedThumbnail(item,outputCanvas,signal);
      if(signal.aborted)throw new DOMException('Batch item cancelled.','AbortError');
      if(batchRetainedOutputBytes+blob.size>256*1024*1024)throw new Error('Batch output memory limit reached (256 MiB). Download and clear finished results before continuing.');
      batchRetainedOutputBytes+=blob.size;
      batchOutputReservations.set(item.id,blob.size);
      return {blob,width:rendered.dimensions.width,height:rendered.dimensions.height,
        durationMs:performance.now()-started,encodingMs};
    }finally{
      image?.close?.();
      if(outputCanvas)outputCanvas.width=outputCanvas.height=1;
      if(sourceCanvas)sourceCanvas.width=sourceCanvas.height=1;
    }
  },
  onChange:(items,summary)=>{
    const current=new Map(items.map(item=>[item.id,item]));
    for(const [id,url] of batchObjectUrls)if(!current.has(id)){
      resources.revokeObjectURL(url);batchObjectUrls.delete(id);
    }
    for(const [id,pair] of batchContactThumbs){
      const item=current.get(id);
      if(!item)batchContactThumbs.delete(id);
      else if((item.status==='failed'||item.status==='cancelled')&&!item.output&&pair.processed)batchContactThumbs.set(id,{source:pair.source});
    }
    for(const [id,size] of batchOutputReservations){
      const item=current.get(id);
      if(!item||((item.status==='failed'||item.status==='cancelled')&&!item.output)){
        batchRetainedOutputBytes-=size;batchOutputReservations.delete(id);
      }
    }
    renderBatchQueue(items,summary);
  }
});
batchQueue.pause();

for(const preset of PRESETS)$('batchPreset').add(new Option(preset.name,preset.id));
const batchColorGroup=document.createElement('optgroup');batchColorGroup.label='Color presets';
for(const preset of COLOR_PRESETS)batchColorGroup.append(new Option(preset.name,preset.id));
$('batchPreset').append(batchColorGroup);

function addBatchFiles(files) {
  const images=[...files].filter(file=>file.type.startsWith('image/')||/\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.name));
  if(!images.length){$('batchStatus').textContent='Choose one or more browser-supported image files.';return;}
  try{
    const settings={...batchPresetSettings(),format:$('batchFormat').value,quality:Number($('batchQuality').value),
      jpegBackground:$('batchJpegBackground').value};
    // Source decode and small thumbnail generation happen only when a bounded
    // worker slot starts, rather than decoding every queued source at import.
    const items=batchQueue.add(images,settings);
    if(!batchZipBusy)$('batchStatus').textContent=`Queued ${items.length} image${items.length===1?'':'s'} for local processing.`;
  }catch(error){$('batchStatus').textContent=error.message;}
}

$('openBatch').addEventListener('click',()=>$('batchDialog').showModal());
$('batchClose').addEventListener('click',()=>$('batchDialog').close());
$('batchAddImages').addEventListener('click',()=>$('batchFiles').click());
$('batchFiles').addEventListener('change',event=>{addBatchFiles(event.target.files??[]);event.target.value='';});
$('batchFormat').addEventListener('change',updateExportControls);
$('batchStart').addEventListener('click',()=>{batchQueue.resume();$('batchStatus').textContent='Queued batch work is running.';});
$('batchPause').addEventListener('click',()=>{batchQueue.pause();$('batchStatus').textContent='Scheduling paused; active items will finish.';});
$('batchResume').addEventListener('click',()=>{batchQueue.resume();$('batchStatus').textContent='Batch scheduling resumed.';});
$('batchCancel').addEventListener('click',()=>{batchQueue.cancel();$('batchStatus').textContent='Batch cancelled; active worker jobs are being stopped.';});
$('batchClearFinished').addEventListener('click',()=>{
  if(batchZipBusy)return;
  const count=batchQueue.clearFinished();
  if(count)$('batchStatus').textContent=`Cleared ${count} finished item${count===1?'':'s'}; local queue space freed.`;
});
$('batchDownloadZip').addEventListener('click',async()=>{
  if(batchZipBusy)return;
  const results=batchQueue.items.filter(item=>item.status==='completed'&&item.output);
  if(!results.length)return;
  batchZipBusy=true;renderBatchQueue(batchQueue.items,batchQueue.summary());
  $('batchStatus').textContent='Creating ZIP archive…';
  try{
    const entries=results.map(item=>({name:item.outputName,data:item.output.blob}));
    const blob=await createStoredZip(entries,{maxBytes:256*1024*1024,onProgress:progress=>{
      $('batchStatus').textContent=`Creating ZIP archive · ${progress.completed}/${progress.total}`;
    }});
    downloadBlob(blob,'ditherrune-batch.zip');
    $('batchStatus').textContent=`ZIP ready · ${results.length} completed image${results.length===1?'':'s'} · ${formatBytes(blob.size)}.`;
  }catch(error){$('batchStatus').textContent=`ZIP export failed: ${error.message}`;}
  finally{
    const archiveStatus=$('batchStatus').textContent;
    batchZipBusy=false;renderBatchQueue(batchQueue.items,batchQueue.summary());
    $('batchStatus').textContent=archiveStatus;
  }
});
const batchSheetDialog=$('batchSheetDialog');
function clearBatchSheetResult(){
  batchSheetResult=null;$('batchSheetDownload').disabled=true;
  $('batchSheetPreview').width=$('batchSheetPreview').height=1;
  $('batchSheetFrame').hidden=true;$('batchSheetPlaceholder').hidden=false;
}
function updateBatchSheetPlan(){
  let selected=batchSheetSelected.size;
  $('batchSheetSelectionCount').textContent=`${selected} of ${batchSheetSnapshot.length} eligible thumbnail pairs selected.`;
  $('batchSheetColumns').disabled=!!batchSheetRun;
  $('batchSheetList').disabled=!!batchSheetRun;
  $('batchSheetSelectAll').disabled=!!batchSheetRun||!batchSheetSnapshot.length||selected===batchSheetSnapshot.length;
  $('batchSheetSelectNone').disabled=!!batchSheetRun||!selected;
  try{
    const plan=planBatchContactSheet(selected,Number($('batchSheetColumns').value));
    $('batchSheetDimensions').textContent=`${plan.width} × ${plan.height} px · ${plan.columns} column${plan.columns===1?'':'s'} · ${plan.rows} row${plan.rows===1?'':'s'}`;
    $('batchSheetBuild').disabled=!!batchSheetRun;
  }catch(error){$('batchSheetDimensions').textContent=selected?error.message:'Select at least one pair.';$('batchSheetBuild').disabled=true;}
}
function renderBatchSheetSelection(){
  const list=$('batchSheetItems');list.replaceChildren();
  for(const e of batchSheetSnapshot){
    const row=document.createElement('label');row.className='batch-sheet-choice';
    const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.checked=batchSheetSelected.has(e.id);
    checkbox.dataset.itemId=e.id;checkbox.setAttribute('aria-label','Include '+contactSheetBasename(e.name));
    const name=document.createElement('span');name.textContent=contactSheetBasename(e.name);
    const sizes=document.createElement('small');sizes.textContent=`${e.source.width}×${e.source.height} → ${e.processed.width}×${e.processed.height}`;
    row.append(checkbox,name,sizes);list.append(row);
    checkbox.addEventListener('change',()=>{
      if(checkbox.checked)batchSheetSelected.add(e.id);else batchSheetSelected.delete(e.id);
      clearBatchSheetResult();$('batchSheetStatus').textContent='Selection changed. Build a new sheet.';updateBatchSheetPlan();
    });
  }
}
function closeBatchSheet(){
  batchSheetRun?.abort('Contact sheet closed.');clearBatchSheetResult();batchSheetSnapshot=[];batchSheetSelected.clear();
  if(batchSheetDialog.open)batchSheetDialog.close();
}
$('batchContactOpen').addEventListener('click',()=>{
  if(batchZipBusy||batchSheetRun)return;
  const completed=batchQueue.items.filter(item=>item.status==='completed'&&item.output);
  batchSheetSnapshot=completed.flatMap(item=>{
    const pair=batchContactThumbs.get(item.id);
    return pair?.source&&pair?.processed?[{id:item.id,name:item.name,source:pair.source,processed:pair.processed}]:[];
  });
  batchSheetSelected=new Set(batchSheetSnapshot.map(e=>e.id));
  clearBatchSheetResult();renderBatchSheetSelection();
  $('batchSheetEligibility').textContent=`${completed.length} completed result${completed.length===1?'':'s'} at opening · ${batchSheetSnapshot.length} with both previews · ${completed.length-batchSheetSnapshot.length} skipped (missing thumbnail). Newly completed work is not added to this snapshot.`;
  $('batchSheetStatus').textContent=batchSheetSnapshot.length?'Select pairs and build a local preview sheet.':'No completed image has both thumbnails. Full output downloads are still available in Batch.';
  updateBatchSheetPlan();batchSheetDialog.showModal();
});
$('batchSheetClose').addEventListener('click',closeBatchSheet);
batchSheetDialog.addEventListener('cancel',event=>{event.preventDefault();closeBatchSheet();});
batchSheetDialog.addEventListener('close',()=>{if(!batchSheetDialog.open){batchSheetRun?.abort('Contact sheet closed.');clearBatchSheetResult();batchSheetSnapshot=[];batchSheetSelected.clear();}});
$('batchSheetSelectAll').addEventListener('click',()=>{
  batchSheetSelected=new Set(batchSheetSnapshot.map(e=>e.id));renderBatchSheetSelection();clearBatchSheetResult();$('batchSheetStatus').textContent='Selection changed. Build a new sheet.';updateBatchSheetPlan();
});
$('batchSheetSelectNone').addEventListener('click',()=>{
  batchSheetSelected.clear();renderBatchSheetSelection();clearBatchSheetResult();$('batchSheetStatus').textContent='Selection cleared.';updateBatchSheetPlan();
});
$('batchSheetColumns').addEventListener('change',()=>{clearBatchSheetResult();$('batchSheetStatus').textContent='Layout changed. Build a new sheet.';updateBatchSheetPlan();});
$('batchSheetCancel').addEventListener('click',()=>batchSheetRun?.abort('Cancelled by user.'));
$('batchSheetBuild').addEventListener('click',async()=>{
  if(batchSheetRun||!batchSheetDialog.open)return;
  const selected=batchSheetSnapshot.filter(e=>batchSheetSelected.has(e.id)),columns=Number($('batchSheetColumns').value);
  clearBatchSheetResult();
  const controller=new AbortController();batchSheetRun=controller;$('batchContactOpen').disabled=true;updateBatchSheetPlan();
  $('batchSheetCancel').hidden=false;$('batchSheetProgress').hidden=false;$('batchSheetProgress').value=0;
  try{
    const result=await buildBatchContactSheet(selected,columns,{signal:controller.signal,decodeImage:loadImage,onProgress:({stage,completed,total})=>{
      if(batchSheetRun!==controller||controller.signal.aborted)return;
      $('batchSheetProgress').value=stage==='draw'?completed/total*.9:.9+completed/total*.1;
      $('batchSheetStatus').textContent=stage==='draw'?`Drawing thumbnail pairs · ${completed}/${total}`:'Encoding contact sheet PNG…';
    },onPreview:(canvas,plan)=>{
      if(controller.signal.aborted||!batchSheetDialog.open)return;
      const ratio=Math.min(1,768/Math.max(plan.width,plan.height)),preview=$('batchSheetPreview');
      preview.width=Math.max(1,Math.round(plan.width*ratio));preview.height=Math.max(1,Math.round(plan.height*ratio));
      preview.getContext('2d').drawImage(canvas,0,0,preview.width,preview.height);
      $('batchSheetFrame').style.setProperty('--preview-width',`${preview.width}px`);
      $('batchSheetFrame').style.setProperty('--preview-ratio',preview.width/preview.height);
      $('batchSheetFrame').hidden=false;$('batchSheetPlaceholder').hidden=true;
    }});
    if(controller.signal.aborted||!batchSheetDialog.open)return;
    batchSheetResult=result;$('batchSheetDownload').disabled=false;
    $('batchSheetStatus').textContent=`Sheet ready · ${result.plan.count} pair${result.plan.count===1?'':'s'} · ${result.plan.width} × ${result.plan.height} PNG · ${formatBytes(result.blob.size)}. Download the separate proof sheet.`;
  }catch(error){
    clearBatchSheetResult();$('batchSheetStatus').textContent=controller.signal.aborted?'Contact sheet cancelled.':error.message||'Contact sheet failed.';
  }finally{
    if(batchSheetRun===controller)batchSheetRun=null;
    $('batchSheetCancel').hidden=true;$('batchSheetProgress').hidden=true;
    updateBatchSheetPlan();$('batchContactOpen').disabled=batchZipBusy||!!batchSheetRun||batchQueue.summary().completed===0;
  }
});
$('batchSheetDownload').addEventListener('click',()=>{
  if(!batchSheetResult||batchSheetRun||!batchSheetDialog.open)return;
  downloadBlob(batchSheetResult.blob,'ditherrune-batch-contact-sheet.png');
  $('batchSheetStatus').textContent=`Contact sheet downloaded · ${batchSheetResult.plan.count} pair${batchSheetResult.plan.count===1?'':'s'}. Other batch outputs stay unchanged.`;
});
$('batchDialog').addEventListener('dragover',event=>event.preventDefault());
$('batchDialog').addEventListener('drop',event=>{
  event.preventDefault();
  if(event.dataTransfer?.files?.length)addBatchFiles(event.dataTransfer.files);
});
window.addEventListener('pagehide',()=>{
  resources.clear();
  source?.close?.();
  processor.cancelAll('Page is closing.');
  jobScheduler.close();
  sessionStore.flush();
  sessionStore.dispose();
});

for (const button of document.querySelectorAll('.view-tab')) {
  button.addEventListener('click', () => setView(button.dataset.view));
}
$('compare').addEventListener('input', updateComparison);
const rampDialog=$('rampDialog');
let rampResult=null;
function updateRampActions(){
  const result=rampResult;let validName=true;
  try{validatePaletteName($('rampName').value);}catch{validName=false;}
  $('rampNameError').hidden=validName;$('rampNameError').textContent=validName?'':'Enter a palette name (1–64 characters).';
  $('rampName').setAttribute('aria-invalid',String(!validName));
  $('rampCopy').disabled=!result?.colors.length;
  $('rampExport').disabled=!validName||!result||result.colors.length<2;
  $('rampApply').disabled=!validName||!result||result.colors.length<2;
}
function updateRamp(){
  rampResult=null;$('rampBar').replaceChildren();$('rampSwatches').replaceChildren();
  const method=$('rampMethod').value;
  $('rampMethodHelp').textContent=RAMP_METHODS[method]||'Choose a color interpolation method.';
  $('rampStatus').textContent='Apply is undoable; reusable palettes are not saved automatically.';
  try{
    const result=generatePaletteRamp({start:$('rampStart').value,end:$('rampEnd').value,steps:Number($('rampSteps').value),method});
    rampResult=result;
    $('rampSummary').textContent=`${result.requested} requested · ${result.colors.length} unique · ${result.duplicateCount} duplicate${result.duplicateCount===1?'':'s'} removed · ${result.clippedCount} clipped sample${result.clippedCount===1?'':'s'}.`;
    for(const sample of result.samples){
      const block=document.createElement('i');block.style.backgroundColor=sample.hex;$('rampBar').append(block);
      const card=document.createElement('button');card.className='ramp-swatch';card.type='button';
      card.dataset.hex=sample.hex;card.dataset.duplicate=String(sample.duplicate);card.dataset.clipped=String(sample.clipped);
      card.setAttribute('aria-label',`Copy ${sample.hex}, sample ${sample.index}${sample.duplicate?', duplicate':''}${sample.clipped?', clipped':''}`);
      const color=document.createElement('i');color.style.backgroundColor=sample.hex;color.setAttribute('aria-hidden','true');
      const hex=document.createElement('code');hex.textContent=sample.hex;
      const hint=document.createElement('small');hint.textContent=[sample.duplicate?'Duplicate':'',sample.clipped?'Clipped':''].filter(Boolean).join(' · ')||`Step ${sample.index}`;
      card.append(color,hex,hint);
      card.addEventListener('click',async()=>{
        try{await navigator.clipboard.writeText(sample.hex);if(rampResult===result)$('rampStatus').textContent=sample.hex+' copied.';}
        catch{if(rampResult===result){const selection=window.getSelection(),range=document.createRange();range.selectNodeContents(hex);selection.removeAllRanges();selection.addRange(range);$('rampStatus').textContent='Color selected. Use your device copy command.';}}
      });
      $('rampSwatches').append(card);
    }
    if(result.colors.length<2)$('rampStatus').textContent='At least two unique colors are required to export or apply a palette. Choose different endpoints.';
  }catch(error){$('rampSummary').textContent=error.message;}
  updateRampActions();
}
for(const side of ['Start','End']){
  $('ramp'+side).addEventListener('input',()=>{
    const value=$('ramp'+side).value.trim();if(/^#[0-9A-F]{6}$/i.test(value))$('ramp'+side+'Picker').value=value.toLowerCase();
    updateRamp();
  });
  $('ramp'+side+'Picker').addEventListener('input',()=>{$('ramp'+side).value=$('ramp'+side+'Picker').value.toUpperCase();updateRamp();});
}
$('rampSteps').addEventListener('input',updateRamp);
$('rampMethod').addEventListener('change',updateRamp);
$('rampName').addEventListener('input',updateRampActions);
$('rampOpen').addEventListener('click',()=>{updateRamp();if(!rampDialog.open)rampDialog.showModal();});
$('rampClose').addEventListener('click',()=>rampDialog.close());
$('rampCopy').addEventListener('click',async()=>{
  const result=rampResult;if(!result?.colors.length)return;
  try{await navigator.clipboard.writeText(result.colors.join('\n')+'\n');if(rampResult===result)$('rampStatus').textContent=`${result.colors.length} unique HEX colors copied.`;}
  catch{if(rampResult===result)$('rampStatus').textContent='Clipboard unavailable. Export the HEX palette to copy the colors.';}
});
$('rampExport').addEventListener('click',()=>{
  if(!rampResult||rampResult.colors.length<2)return;
  try{
    const format=$('rampExportFormat').value,palette={name:validatePaletteName($('rampName').value),colors:rampResult.colors};
    const definition=format==='json'?{extension:'json',mime:'application/json'}:PALETTE_TEXT_FORMATS[format];
    const text=format==='json'?serializePaletteJSON(palette):exportPaletteText(palette,format);
    const stem=palette.name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'palette-ramp';
    downloadBlob(new Blob([text],{type:definition.mime}),`${stem}.${definition.extension}`);
    $('rampStatus').textContent=`Exported ${palette.colors.length} unique colors as ${format.toUpperCase()}.`;
  }catch(error){$('rampStatus').textContent=error.message;}
});
$('rampApply').addEventListener('click',()=>{
  if(!rampResult||rampResult.colors.length<2)return;
  try{
    const palette=createCustomPalette($('rampName').value,rampResult.colors);
    const next={...getSettings(),mode:'color',preset:'',paletteId:palette.id,paletteName:palette.name,paletteColors:palette.colors};
    rampDialog.close();history.push(next);applySettings(next);
    showPaletteMessage('Ramp applied. Undo to restore the previous palette; save locally to keep it as a reusable palette.');
  }catch(error){$('rampStatus').textContent=error.message;}
});
const bayerPatternDialog=$('bayerPatternDialog');
let patternPaletteColors=[],patternPlan=null,patternRun=null,patternLastSize=4;
function patternOptions(){
  return {matrixSize:Number($('bayerPatternMatrix').value),foregroundCells:Number($('bayerPatternCoverage').value),
    phaseX:Number($('bayerPatternPhaseX').value),phaseY:Number($('bayerPatternPhaseY').value),scale:Number($('bayerPatternScale').value),
    foreground:$('bayerPatternForeground').value,backgroundMode:$('bayerPatternBackgroundMode').value,background:$('bayerPatternBackground').value};
}
function populatePatternPhases(size){
  for(const axis of ['X','Y']){
    const select=$('bayerPatternPhase'+axis),previous=Number(select.value)||0;
    select.replaceChildren(...Array.from({length:size},(_,i)=>new Option(String(i),String(i))));
    select.value=String(Math.min(previous,size-1));
  }
  $('bayerPatternCoverage').max=String(size*size);$('bayerPatternCoverageSlider').max=String(size*size);
}
function updatePattern(){
  patternPlan=null;const opts=patternOptions(),tile=$('bayerPatternTile'),repeat=$('bayerPatternRepeat');
  tile.width=tile.height=1;repeat.width=repeat.height=1;
  $('bayerPatternBackgroundControl').hidden=opts.backgroundMode==='transparent';
  $('bayerPatternPNG').disabled=true;$('bayerPatternJSON').disabled=true;
  const validCoverage=$('bayerPatternCoverage').value.length>0&&Number.isInteger(opts.foregroundCells)&&opts.foregroundCells>=0&&opts.foregroundCells<=opts.matrixSize*opts.matrixSize;
  const validScale=$('bayerPatternScale').value.length>0&&Number.isInteger(opts.scale)&&opts.scale>=1&&opts.scale<=16;
  $('bayerPatternCoverage').setAttribute('aria-invalid',String(!validCoverage));$('bayerPatternScale').setAttribute('aria-invalid',String(!validScale));
  $('bayerPatternCoverageLabel').textContent=`${validCoverage?opts.foregroundCells:'—'} / ${opts.matrixSize*opts.matrixSize}`;
  $('bayerPatternStatus').textContent='Download the single tile PNG and/or its exact reconstruction JSON separately.';
  for(const [side,value] of [['Foreground',opts.foreground],['Background',opts.background]]){
    const valid=/^#[a-f\d]{6}$/i.test(value);$('bayerPattern'+side).setAttribute('aria-invalid',String(!valid&&!(side==='Background'&&opts.backgroundMode==='transparent')));
    if(valid)$('bayerPattern'+side+'Picker').value=value;
    $('bayerPattern'+side+'Palette').value=patternPaletteColors.includes(value.toUpperCase())?value.toUpperCase():'';
  }
  try{
    if(!$('bayerPatternCoverage').value.length||!$('bayerPatternScale').value.length)throw new Error('Enter an exact foreground count and cell size.');
    const result=buildBayerPattern(opts);patternPlan=result.plan;
    paintBayerPattern(tile,result.image);paintBayerRepeats(repeat,tile,4);
    const p=result.plan;
    $('bayerPatternCoverageSlider').value=String(p.foregroundCells);
    $('bayerPatternDimensions').textContent=`${p.width} × ${p.height} px`;
    $('bayerPatternPercent').textContent=`${(p.coverage*100).toFixed(2)}%`;
    $('bayerPatternPlan').textContent=`${p.foregroundCells} foreground cells · ${p.totalCells-p.foregroundCells} background cells · ${p.scale}px per cell · phase ${p.phaseX}, ${p.phaseY}`;
    if(p.backgroundMode==='opaque'&&p.foreground===p.background)$('bayerPatternStatus').textContent='Both RGB colors match, so the tile is uniformly colored even though rank selection is exact.';
    $('bayerPatternPNG').disabled=!!patternRun;$('bayerPatternJSON').disabled=!!patternRun;
  }catch(error){
    patternPlan=null;$('bayerPatternDimensions').textContent='Unavailable';$('bayerPatternPercent').textContent='—';$('bayerPatternPlan').textContent=error.message;
  }
}
function closePattern(){
  patternRun?.abort('Ordered pattern closed.');patternPlan=null;
  $('bayerPatternTile').width=$('bayerPatternTile').height=1;$('bayerPatternRepeat').width=$('bayerPatternRepeat').height=1;
  if(bayerPatternDialog.open)bayerPatternDialog.close();
}
$('bayerPatternOpen').addEventListener('click',()=>{
  if(patternRun)return;
  patternPaletteColors=activePalette.colors.map(c=>c.toUpperCase());
  for(const side of ['Foreground','Background']){
    const select=$('bayerPattern'+side+'Palette');select.replaceChildren(new Option('Custom color',''));
    for(const hex of patternPaletteColors)select.append(new Option(hex,hex));
  }
  patternLastSize=Number($('bayerPatternMatrix').value);populatePatternPhases(patternLastSize);updatePattern();bayerPatternDialog.showModal();
});
$('bayerPatternClose').addEventListener('click',closePattern);
bayerPatternDialog.addEventListener('cancel',event=>{event.preventDefault();closePattern();});
bayerPatternDialog.addEventListener('close',()=>{if(!bayerPatternDialog.open){patternRun?.abort('Ordered pattern closed.');patternPlan=null;$('bayerPatternTile').width=$('bayerPatternTile').height=1;$('bayerPatternRepeat').width=$('bayerPatternRepeat').height=1;}});
$('bayerPatternMatrix').addEventListener('change',()=>{
  const size=Number($('bayerPatternMatrix').value),previous=Number($('bayerPatternCoverage').value);
  const fraction=$('bayerPatternCoverage').value.length&&Number.isFinite(previous)?Math.min(1,Math.max(0,previous/(patternLastSize*patternLastSize))):.5;
  const count=Math.round(fraction*size*size);
  patternLastSize=size;populatePatternPhases(size);$('bayerPatternCoverage').value=String(count);$('bayerPatternCoverageSlider').value=String(count);updatePattern();
});
$('bayerPatternCoverageSlider').addEventListener('input',()=>{$('bayerPatternCoverage').value=$('bayerPatternCoverageSlider').value;updatePattern();});
for(const id of ['bayerPatternCoverage','bayerPatternScale'])$(id).addEventListener('input',updatePattern);
for(const id of ['bayerPatternPhaseX','bayerPatternPhaseY','bayerPatternBackgroundMode'])$(id).addEventListener('change',updatePattern);
for(const side of ['Foreground','Background']){
  $('bayerPattern'+side).addEventListener('input',updatePattern);
  $('bayerPattern'+side+'Picker').addEventListener('input',()=>{$('bayerPattern'+side).value=$('bayerPattern'+side+'Picker').value.toUpperCase();updatePattern();});
  $('bayerPattern'+side+'Palette').addEventListener('change',()=>{const value=$('bayerPattern'+side+'Palette').value;if(value){$('bayerPattern'+side).value=value;updatePattern();}});
}
function patternStem(p){return `ditherrune-bayer-${p.matrixSize}x${p.matrixSize}-${p.foregroundCells}of${p.totalCells}-p${p.phaseX}-${p.phaseY}-s${p.scale}`;}
$('bayerPatternCancel').addEventListener('click',()=>patternRun?.abort('Cancelled by user.'));
$('bayerPatternPNG').addEventListener('click',async()=>{
  if(patternRun||!patternPlan||!bayerPatternDialog.open)return;
  const opts=patternOptions(),controller=new AbortController();patternRun=controller;
  $('bayerPatternOpen').disabled=true;$('bayerPatternControls').disabled=true;$('bayerPatternPNG').disabled=true;$('bayerPatternJSON').disabled=true;
  $('bayerPatternCancel').hidden=false;$('bayerPatternStatus').textContent='Encoding exact ordered tile PNG…';
  try{
    const result=await exportBayerPattern(opts,{signal:controller.signal});
    if(controller.signal.aborted||!bayerPatternDialog.open)return;
    downloadBlob(result.blob,patternStem(result.plan)+'.png');
    $('bayerPatternStatus').textContent=`Downloaded ${result.plan.width} × ${result.plan.height} tile PNG.`;
  }catch(error){$('bayerPatternStatus').textContent=controller.signal.aborted?'Ordered tile cancelled.':error.message||'Pattern export failed.';}
  finally{
    if(patternRun===controller)patternRun=null;
    $('bayerPatternOpen').disabled=false;$('bayerPatternControls').disabled=false;$('bayerPatternCancel').hidden=true;
    if(bayerPatternDialog.open&&patternPlan){$('bayerPatternPNG').disabled=false;$('bayerPatternJSON').disabled=false;}
  }
});
$('bayerPatternJSON').addEventListener('click',()=>{
  if(patternRun||!patternPlan)return;
  try{
    const manifest=bayerPatternManifest(patternOptions());
    downloadBlob(new Blob([JSON.stringify(manifest,null,2)+'\n'],{type:'application/json'}),patternStem(patternPlan)+'.json');
    $('bayerPatternStatus').textContent='Exported the exact matrix, colors, coverage, phase and scale.';
  }catch(error){$('bayerPatternStatus').textContent=error.message;}
});
const paletteTextureDialog=$('paletteTextureDialog');
let textureSnapshot=null,texturePlan=null,textureRun=null;
function paletteTextureOptions(){
  const layout=$('paletteTextureLayout').value;
  return {layout,cellSize:Number($('paletteTextureCell').value),columns:layout==='grid'?Number($('paletteTextureColumns').value):4};
}
function removeTexturePreview(){
  texturePlan=null;$('paletteTexturePreview').width=$('paletteTexturePreview').height=1;
  $('paletteTextureFrame').hidden=true;$('paletteTexturePlaceholder').hidden=false;
  $('paletteTexturePNG').disabled=true;$('paletteTextureJSON').disabled=true;
}
function renderPaletteTexture(){
  removeTexturePreview();
  const options=paletteTextureOptions();
  $('paletteTextureColumnsControl').hidden=options.layout!=='grid';
  $('paletteTextureCell').setAttribute('aria-invalid',String(!Number.isInteger(options.cellSize)||options.cellSize<1||options.cellSize>32));
  $('paletteTextureColumns').setAttribute('aria-invalid',String(options.layout==='grid'&&(!Number.isInteger(options.columns)||options.columns<2||options.columns>16)));
  $('paletteTextureControls').disabled=!!textureRun;
  try{
    if(!textureSnapshot)throw new Error('Open a selected palette first.');
    const {plan,image}=buildPaletteTexture(textureSnapshot.colors,options);
    texturePlan=plan;paintPaletteTexture($('paletteTexturePreview'),image);
    const preferred=Math.max(1,(options.layout==='grid'?32:12)/plan.cellSize,120/Math.max(plan.width,plan.height));
    const scale=Math.min(preferred,2048/Math.max(plan.width,plan.height));
    $('paletteTextureFrame').style.setProperty('--texture-display-width',`${Math.max(1,Math.round(plan.width*scale))}px`);
    $('paletteTextureFrame').hidden=false;$('paletteTexturePlaceholder').hidden=true;
    $('paletteTextureDimensions').textContent=`${plan.width} × ${plan.height} px`;
    $('paletteTextureGrid').textContent=`${plan.columns} × ${plan.rows} cells`;
    $('paletteTexturePlan').textContent=`${plan.colors.length} opaque swatches · ${plan.unusedCells} transparent unused cell${plan.unusedCells===1?'':'s'} · ${plan.pixels.toLocaleString('en-US')} pixels`;
    $('paletteTexturePreviewInfo').textContent=`${plan.cellSize} × ${plan.cellSize} px per color · display only (scroll to inspect longer strips).`;
    $('paletteTexturePNG').disabled=!!textureRun;$('paletteTextureJSON').disabled=!!textureRun;
  }catch(error){
    $('paletteTextureDimensions').textContent='Unavailable';$('paletteTextureGrid').textContent='—';$('paletteTexturePlan').textContent=error.message;
  }
}
function textureFilename(name,plan){
  const stem=name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'palette';
  return safeOutputFilename(stem+'.png','png',new Set(),{suffix:`-texture-${plan.layout}-${plan.cellSize}px`});
}
function closePaletteTexture(){
  textureRun?.abort('Palette texture closed.');textureSnapshot=null;removeTexturePreview();
  if(paletteTextureDialog.open)paletteTextureDialog.close();
}
$('paletteTextureOpen').addEventListener('click',()=>{
  if(textureRun)return;
  textureSnapshot={name:activePalette.name,colors:activePalette.colors.slice()};
  $('paletteTextureName').textContent=textureSnapshot.name;$('paletteTextureColorCount').textContent=String(textureSnapshot.colors.length);
  $('paletteTextureStatus').textContent='Choose the layout, then download PNG and/or JSON separately.';
  renderPaletteTexture();paletteTextureDialog.showModal();
});
$('paletteTextureClose').addEventListener('click',closePaletteTexture);
paletteTextureDialog.addEventListener('cancel',event=>{event.preventDefault();closePaletteTexture();});
paletteTextureDialog.addEventListener('close',()=>{if(!paletteTextureDialog.open){textureRun?.abort('Palette texture closed.');textureSnapshot=null;removeTexturePreview();}});
for(const id of ['paletteTextureLayout','paletteTextureCell','paletteTextureColumns'])$(id).addEventListener(id==='paletteTextureLayout'?'change':'input',()=>{
  $('paletteTextureStatus').textContent='Geometry updated. Download the exact PNG and/or coordinates.';
  renderPaletteTexture();
});
$('paletteTextureCancel').addEventListener('click',()=>textureRun?.abort('Cancelled by user.'));
$('paletteTexturePNG').addEventListener('click',async()=>{
  if(textureRun||!textureSnapshot||!texturePlan||!paletteTextureDialog.open)return;
  const snapshot=textureSnapshot,options=paletteTextureOptions(),controller=new AbortController();textureRun=controller;
  $('paletteTextureOpen').disabled=true;$('paletteTextureControls').disabled=true;$('paletteTexturePNG').disabled=true;$('paletteTextureJSON').disabled=true;
  $('paletteTextureCancel').hidden=false;$('paletteTextureStatus').textContent='Encoding exact palette texture…';
  try{
    const result=await exportPaletteTexture(snapshot.colors,options,{signal:controller.signal});
    if(controller.signal.aborted||!paletteTextureDialog.open)return;
    downloadBlob(result.blob,textureFilename(snapshot.name,result.plan));
    $('paletteTextureStatus').textContent=`Downloaded ${result.plan.width} × ${result.plan.height} PNG · ${formatBytes(result.blob.size)}.`;
  }catch(error){
    $('paletteTextureStatus').textContent=controller.signal.aborted?'Palette texture cancelled.':error.message||'Palette texture failed.';
  }finally{
    if(textureRun===controller)textureRun=null;
    $('paletteTextureOpen').disabled=false;$('paletteTextureCancel').hidden=true;$('paletteTextureControls').disabled=false;
    if(paletteTextureDialog.open&&texturePlan){$('paletteTexturePNG').disabled=false;$('paletteTextureJSON').disabled=false;}
  }
});
$('paletteTextureJSON').addEventListener('click',()=>{
  if(textureRun||!textureSnapshot||!texturePlan)return;
  try{
    const manifest=paletteTextureManifest(textureSnapshot.colors,paletteTextureOptions(),textureSnapshot.name);
    downloadBlob(new Blob([JSON.stringify(manifest,null,2)+'\n'],{type:'application/json'}),textureFilename(textureSnapshot.name,texturePlan).replace(/\.png$/,'.json'));
    $('paletteTextureStatus').textContent=`Exported ${manifest.entries.length} exact zero-based swatch coordinates.`;
  }catch(error){$('paletteTextureStatus').textContent=error.message;}
});
const harmonyDialog=$('harmonyDialog');
let harmonyResult=null,harmonyPaletteColors=[];
const offsetLabel=n=>n===0?'Base · 0°':`${n>0?'+':''}${n}°`;
function updateHarmonyActions(){
  let validName=true;
  try{validatePaletteName($('harmonyName').value);}catch{validName=false;}
  $('harmonyNameError').hidden=validName;$('harmonyNameError').textContent=validName?'':'Enter a palette name (1–64 characters).';
  $('harmonyName').setAttribute('aria-invalid',String(!validName));
  $('harmonyCopy').disabled=!harmonyResult?.colors.length;
  $('harmonyExport').disabled=!validName||!harmonyResult||harmonyResult.colors.length<2;
  $('harmonyApply').disabled=!validName||!harmonyResult||harmonyResult.colors.length<2;
}
function updateHarmony(){
  harmonyResult=null;$('harmonyBar').replaceChildren();$('harmonySwatches').replaceChildren();$('harmonyMarkers').replaceChildren();
  $('harmonyWheelCenter').textContent='Enter a base color';delete $('harmonyWheel').dataset.achromatic;
  $('harmonyBaseInfo').textContent='';$('harmonyOffsets').textContent='';
  $('harmonySchemeName').textContent=HARMONY_SCHEMES[$('harmonyScheme').value]?.name||'Hue relationship';
  $('harmonyStatus').textContent='Apply is undoable; reusable palettes are not saved automatically.';
  const value=$('harmonyBase').value.trim();$('harmonyBasePalette').value=harmonyPaletteColors.includes(value.toUpperCase())?value.toUpperCase():'';
  try{
    const result=generatePaletteHarmony({base:value,scheme:$('harmonyScheme').value});harmonyResult=result;
    $('harmonyBase').setAttribute('aria-invalid','false');$('harmonyBasePicker').value=result.base;
    $('harmonyWheel').dataset.achromatic=String(result.achromatic);
    $('harmonyWheelCenter').textContent=result.achromatic?'Hue undefined':`${result.hsl.hue.toFixed(1)}° base hue`;
    $('harmonyBaseInfo').textContent=`H: ${result.achromatic?'undefined':result.hsl.hue.toFixed(2)+'°'} · S: ${(result.hsl.saturation*100).toFixed(2)}% · L: ${(result.hsl.lightness*100).toFixed(2)}%`;
    $('harmonyOffsets').textContent=result.samples.map(s=>offsetLabel(s.offset)).join(' / ');
    $('harmonySummary').textContent=`${result.requested} requested · ${result.colors.length} unique · ${result.duplicateCount} duplicate${result.duplicateCount===1?'':'s'} removed.`;
    for(const sample of result.samples){
      const block=document.createElement('i');block.style.backgroundColor=sample.hex;$('harmonyBar').append(block);
      if(sample.hue!==null){
        const angle=sample.hue*Math.PI/180,marker=document.createElement('i');marker.className='harmony-marker';
        marker.dataset.base=String(sample.offset===0);marker.textContent=String(sample.index);
        marker.style.left=(50+41*Math.sin(angle))+'%';marker.style.top=(50-41*Math.cos(angle))+'%';
        $('harmonyMarkers').append(marker);
      }
      const card=document.createElement('button');card.className='ramp-swatch';card.type='button';
      card.dataset.hex=sample.hex;card.dataset.duplicate=String(sample.duplicate);card.dataset.offset=String(sample.offset);
      card.setAttribute('aria-label',`Copy ${sample.hex}, ${offsetLabel(sample.offset)}${sample.duplicate?', duplicate':''}`);
      const color=document.createElement('i');color.style.backgroundColor=sample.hex;color.setAttribute('aria-hidden','true');
      const hex=document.createElement('code');hex.textContent=sample.hex;
      const hint=document.createElement('small');hint.textContent=`${sample.index} · ${offsetLabel(sample.offset)}${sample.duplicate?' · Duplicate':''}`;
      card.append(color,hex,hint);card.addEventListener('click',async()=>{
        try{await navigator.clipboard.writeText(sample.hex);if(harmonyResult===result)$('harmonyStatus').textContent=sample.hex+' copied.';}
        catch{if(harmonyResult===result)$('harmonyStatus').textContent='Clipboard unavailable. Copy or export the unique HEX colors instead.';}
      });$('harmonySwatches').append(card);
    }
    if(result.achromatic)$('harmonyStatus').textContent='Gray has no defined hue. Choose a chromatic base to create a reusable harmony.';
    else if(result.colors.length<2)$('harmonyStatus').textContent='All rotations round to the same RGB. Choose a different base or scheme to export or apply.';
  }catch(error){
    $('harmonyBase').setAttribute('aria-invalid','true');$('harmonySummary').textContent=error.message;
  }
  updateHarmonyActions();
}
$('harmonyOpen').addEventListener('click',()=>{
  harmonyPaletteColors=activePalette.colors.map(hex=>hex.toUpperCase());
  const select=$('harmonyBasePalette');select.replaceChildren(new Option('Custom color',''));
  for(const hex of harmonyPaletteColors)select.append(new Option(hex,hex));
  updateHarmony();harmonyDialog.showModal();
});
$('harmonyClose').addEventListener('click',()=>harmonyDialog.close());
$('harmonyBase').addEventListener('input',updateHarmony);
$('harmonyBasePicker').addEventListener('input',()=>{$('harmonyBase').value=$('harmonyBasePicker').value.toUpperCase();updateHarmony();});
$('harmonyBasePalette').addEventListener('change',()=>{const value=$('harmonyBasePalette').value;if(value){$('harmonyBase').value=value;updateHarmony();}});
$('harmonyScheme').addEventListener('change',updateHarmony);
$('harmonyName').addEventListener('input',updateHarmonyActions);
$('harmonyCopy').addEventListener('click',async()=>{
  const result=harmonyResult;if(!result?.colors.length)return;
  try{await navigator.clipboard.writeText(result.colors.join('\n')+'\n');if(harmonyResult===result)$('harmonyStatus').textContent=`${result.colors.length} unique HEX colors copied.`;}
  catch{if(harmonyResult===result)$('harmonyStatus').textContent='Clipboard unavailable. Export a HEX palette when at least two unique colors exist.';}
});
$('harmonyExport').addEventListener('click',()=>{
  if(!harmonyResult||harmonyResult.colors.length<2)return;
  try{
    const format=$('harmonyExportFormat').value,palette={name:validatePaletteName($('harmonyName').value),colors:harmonyResult.colors};
    const definition=format==='json'?{extension:'json',mime:'application/json'}:PALETTE_TEXT_FORMATS[format];
    const text=format==='json'?serializePaletteJSON(palette):exportPaletteText(palette,format);
    const stem=palette.name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'palette-harmony';
    downloadBlob(new Blob([text],{type:definition.mime}),`${stem}.${definition.extension}`);
    $('harmonyStatus').textContent=`Exported ${palette.colors.length} unique colors as ${format.toUpperCase()}.`;
  }catch(error){$('harmonyStatus').textContent=error.message;}
});
$('harmonyApply').addEventListener('click',()=>{
  if(!harmonyResult||harmonyResult.colors.length<2)return;
  try{
    const palette=createCustomPalette($('harmonyName').value,harmonyResult.colors);
    const next={...getSettings(),mode:'color',preset:'',paletteId:palette.id,paletteName:palette.name,paletteColors:palette.colors};
    harmonyDialog.close();history.push(next);applySettings(next);
    showPaletteMessage('Harmony applied. Undo to restore the previous palette; save locally to keep it as a reusable palette.');
  }catch(error){$('harmonyStatus').textContent=error.message;}
});
const paletteOrderDialog=$('paletteOrderDialog');
let paletteOrderSources=[],paletteOrderResult=null;
const paletteOrderHelp={
  'luminance-asc':'Sort by exact sRGB relative luminance, darkest first. Equal luminance retains original index order.',
  'luminance-desc':'Sort by exact sRGB relative luminance, lightest first. Equal luminance retains original index order.',
  hue:'Neutral colors first, dark to light; then chromatic colors by HSL hue from red, saturation, and relative luminance. Remaining ties retain original order.',
  rgb:'Sort uppercase #RRGGBB values lexicographically (red, then green, then blue).',
  reverse:'Reverse the original index order without changing any RGB value.'
};
function paletteOrderSource(){return paletteOrderSources.find(p=>p.id===$('paletteOrderSource').value);}
function paletteOrderName(){const name=validatePaletteName($('paletteOrderName').value);if(!paletteOrderSource())throw new RangeError('Choose a source palette.');return name;}
function paletteOrderFilename(name){return name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'palette-order';}
function validatePaletteOrderActions(){
  let error='';try{paletteOrderName();}catch(e){error=e.message;}
  $('paletteOrderError').textContent=error;
  for(const id of ['paletteOrderExport','paletteOrderMapExport','paletteOrderApply'])$(id).disabled=!!error||!paletteOrderResult;
}
function paintPaletteOrderSwatches(host,colors){
  host.replaceChildren(...colors.map((hex,index)=>{const swatch=document.createElement('span');swatch.className='palette-order-swatch';swatch.dataset.hex=hex;swatch.dataset.index=String(index);swatch.style.backgroundColor=hex;swatch.title=`${index}: ${hex}`;swatch.setAttribute('aria-label',`${index}: ${hex}`);return swatch;}));
}
function updatePaletteOrder(resetName=false){
  const source=paletteOrderSource(),method=$('paletteOrderMethod').value;
  paletteOrderResult=null;$('paletteOrderMethodInfo').textContent=paletteOrderHelp[method]||'';
  if(resetName===true&&source)$('paletteOrderName').value=source.name.slice(0,54)+' Ordered';
  try{
    const result=orderPalette(source?.colors,method);paletteOrderResult=result;
    paintPaletteOrderSwatches($('paletteOrderOriginal'),result.original);paintPaletteOrderSwatches($('paletteOrderResult'),result.colors);
    $('paletteOrderSummary').textContent=`${result.colors.length} exact colors · ${result.moved} indices moved · ${result.colors.length-result.moved} unchanged`;
    $('paletteOrderMap').replaceChildren(...result.mapping.map(entry=>{
      const row=document.createElement('tr');row.dataset.oldIndex=String(entry.oldIndex);row.dataset.newIndex=String(entry.newIndex);row.dataset.hex=entry.hex;
      const old=document.createElement('td');old.textContent=String(entry.oldIndex);
      const color=document.createElement('td'),swatch=document.createElement('i');swatch.style.backgroundColor=entry.hex;swatch.setAttribute('aria-hidden','true');
      const hex=document.createElement('code');hex.textContent=entry.hex;color.append(swatch,hex);
      const next=document.createElement('td');next.textContent=String(entry.newIndex);if(entry.oldIndex!==entry.newIndex)next.className='palette-order-moved';row.append(old,color,next);return row;
    }));
    $('paletteOrderStatus').textContent='Preview only. Export either file or explicitly apply a new unsaved palette.';
  }catch(e){$('paletteOrderOriginal').replaceChildren();$('paletteOrderResult').replaceChildren();$('paletteOrderMap').replaceChildren();$('paletteOrderSummary').textContent=e.message;}
  validatePaletteOrderActions();
}
$('paletteOrderOpen').addEventListener('click',()=>{
  paletteOrderSources=allPalettes().map(p=>({id:p.id,name:p.name,colors:p.colors.slice()}));
  const select=$('paletteOrderSource');select.replaceChildren(...paletteOrderSources.map(p=>new Option((p.id===activePalette.id?'Current · ':'')+p.name,p.id)));select.value=activePalette.id;
  updatePaletteOrder(true);paletteOrderDialog.showModal();
});
$('paletteOrderClose').addEventListener('click',()=>paletteOrderDialog.close());
$('paletteOrderSource').addEventListener('change',()=>updatePaletteOrder(true));
$('paletteOrderMethod').addEventListener('change',()=>updatePaletteOrder());
$('paletteOrderName').addEventListener('input',validatePaletteOrderActions);
$('paletteOrderExport').addEventListener('click',()=>{
  if(!paletteOrderResult)return;try{
    const name=paletteOrderName(),format=$('paletteOrderFormat').value,palette={name,colors:paletteOrderResult.colors};
    const definition=format==='json'?{extension:'json',mime:'application/json'}:PALETTE_TEXT_FORMATS[format];
    const content=format==='json'?serializePaletteJSON(palette):exportPaletteText(palette,format);
    downloadBlob(new Blob([content],{type:definition.mime}),`${paletteOrderFilename(name)}.${definition.extension}`);
    $('paletteOrderStatus').textContent=`Exported ${palette.colors.length} ordered exact colors as ${format.toUpperCase()}.`;
  }catch(e){$('paletteOrderStatus').textContent=e.message;}
});
$('paletteOrderMapExport').addEventListener('click',()=>{
  if(!paletteOrderResult)return;try{
    const source=paletteOrderSource(),name=paletteOrderName(),report=paletteOrderManifest(source.name,name,source.colors,paletteOrderResult.method);
    downloadBlob(new Blob([JSON.stringify(report,null,2)+'\n'],{type:'application/json'}),`${paletteOrderFilename(name)}-index-map.json`);
    $('paletteOrderStatus').textContent='Exported exact original-to-new zero-based index map.';
  }catch(e){$('paletteOrderStatus').textContent=e.message;}
});
$('paletteOrderApply').addEventListener('click',()=>{
  if(!paletteOrderResult)return;try{
    const palette=createCustomPalette(paletteOrderName(),paletteOrderResult.colors);
    const next={...getSettings(),mode:'color',preset:'',paletteId:palette.id,paletteName:palette.name,paletteColors:palette.colors};
    paletteOrderDialog.close();history.push(next);applySettings(next);
    showPaletteMessage('Ordered palette applied. Undo restores the previous palette; save locally only to keep it.');
  }catch(e){$('paletteOrderStatus').textContent=e.message;}
});
const maskPackDialog=$('maskPackDialog'),maskPackLanes=['R','G','B'];
const maskPackFiles={R:null,G:null,B:null};let maskPackRun=null,maskPackResult=null;
function maskPackLane(suffix){
  const mode=$('maskPack'+suffix+'Mode').value,invert=$('maskPack'+suffix+'Invert').checked;
  return mode==='constant'?{mode,invert,value:$('maskPack'+suffix+'Value').value===''?NaN:Number($('maskPack'+suffix+'Value').value)}:{mode,invert,sourceChannel:$('maskPack'+suffix+'Channel').value,file:maskPackFiles[suffix]};
}
function clearMaskPackResult(){
  maskPackResult=null;$('maskPackRGBPreview').hidden=true;$('maskPackChannels').hidden=true;$('maskPackEmpty').hidden=false;
  $('maskPackDimensions').textContent='No packed texture yet';
  for(const id of ['maskPackRGBPreview','maskPackRedPreview','maskPackGreenPreview','maskPackBluePreview']){$(id).width=1;$(id).height=1;}
}
function refreshMaskPackUI(){
  const busy=!!maskPackRun;
  for(const suffix of maskPackLanes){
    const image=$('maskPack'+suffix+'Mode').value==='image';
    $('maskPack'+suffix+'ImageField').hidden=!image;$('maskPack'+suffix+'ConstantField').hidden=image;
    for(const field of ['Mode','Value','Channel','Choose','File','Invert'])$('maskPack'+suffix+field).disabled=busy;
    const file=maskPackFiles[suffix];$('maskPack'+suffix+'Filename').textContent=file?file.name:'No PNG selected.';
  }
  const lanes=maskPackLanes.map(maskPackLane),valid=lanes.some(l=>l.mode==='image')&&lanes.every(l=>l.mode==='image'?l.file instanceof Blob&&l.file.size>=33&&l.file.size<=MASK_PACK_FILE_BYTES:Number.isInteger(l.value)&&l.value>=0&&l.value<=255);
  $('maskPackBuild').disabled=busy||!valid;$('maskPackCancel').hidden=!busy;
  $('maskPackDownload').disabled=busy||!maskPackResult;$('maskPackMap').disabled=busy||!maskPackResult;
}
function maskPackChanged(){clearMaskPackResult();$('maskPackStatus').textContent='Set valid lanes and build a new local RGB texture.';refreshMaskPackUI();}
function paintMaskPackPreviews(previews){
  const ids={rgb:'maskPackRGBPreview',red:'maskPackRedPreview',green:'maskPackGreenPreview',blue:'maskPackBluePreview'};
  for(const [name,preview] of Object.entries(previews)){
    const canvas=$(ids[name]);canvas.width=preview.width;canvas.height=preview.height;
    const ctx=canvas.getContext('2d'),pixels=ctx.createImageData(preview.width,preview.height);pixels.data.set(preview.data);ctx.putImageData(pixels,0,0);
  }
  $('maskPackRGBPreview').hidden=false;$('maskPackEmpty').hidden=true;$('maskPackChannels').hidden=false;
}
$('maskPackOpen').addEventListener('click',()=>{if(maskPackDialog.open)return;refreshMaskPackUI();maskPackDialog.showModal();});
function closeMaskPack(){if(maskPackRun)maskPackRun.abort();maskPackDialog.close();}
$('maskPackClose').addEventListener('click',closeMaskPack);
maskPackDialog.addEventListener('cancel',event=>{event.preventDefault();closeMaskPack();});
maskPackDialog.addEventListener('close',()=>{
  if(maskPackRun)maskPackRun.abort();clearMaskPackResult();
  for(const [i,suffix] of maskPackLanes.entries()){
    maskPackFiles[suffix]=null;$('maskPack'+suffix+'File').value='';$('maskPack'+suffix+'Mode').value='constant';$('maskPack'+suffix+'Value').value=i===2?'0':'255';$('maskPack'+suffix+'Channel').value='red';$('maskPack'+suffix+'Invert').checked=false;
  }
  $('maskPackStatus').textContent='Choose a local static PNG to start.';refreshMaskPackUI();
});
for(const suffix of maskPackLanes){
  for(const name of ['Mode','Channel','Invert'])$('maskPack'+suffix+name).addEventListener('change',maskPackChanged);
  $('maskPack'+suffix+'Value').addEventListener('input',maskPackChanged);
  $('maskPack'+suffix+'Choose').addEventListener('click',()=>$('maskPack'+suffix+'File').click());
  $('maskPack'+suffix+'File').addEventListener('change',event=>{
    const file=event.target.files?.[0];event.target.value='';if(!file)return;
    maskPackFiles[suffix]=file;maskPackChanged();
    if(file.size<33||file.size>MASK_PACK_FILE_BYTES)$('maskPackStatus').textContent='Choose a nonempty static PNG no larger than 8 MiB.';
  });
}
$('maskPackBuild').addEventListener('click',async()=>{
  if(maskPackRun||$('maskPackBuild').disabled)return;
  clearMaskPackResult();const controller=new AbortController();maskPackRun=controller;refreshMaskPackUI();$('maskPackStatus').textContent='Inspecting local source PNGs…';
  try{
    const result=await buildMaskChannelPack(maskPackLanes.map(maskPackLane),{signal:controller.signal,
      onProgress:progress=>{if(maskPackRun!==controller||!maskPackDialog.open)return;$('maskPackStatus').textContent=progress.stage==='inspect'?`Inspecting ${progress.channel} source PNG…`:progress.stage==='pack'?`Packing ${progress.channel} channel…`:'Encoding opaque lossless PNG…';},
      onPreview:previews=>{if(maskPackRun===controller&&maskPackDialog.open&&!controller.signal.aborted)paintMaskPackPreviews(previews);}});
    if(controller.signal.aborted||maskPackRun!==controller||!maskPackDialog.open)return;
    maskPackResult=result;$('maskPackDimensions').textContent=`${result.plan.width} × ${result.plan.height} px`;$('maskPackStatus').textContent='Built exact opaque RGB texture locally. Download the PNG and/or channel map JSON.';
  }catch(error){if(maskPackRun===controller&&maskPackDialog.open){clearMaskPackResult();$('maskPackStatus').textContent=controller.signal.aborted?'Channel pack cancelled.':error.message;}}
  finally{if(maskPackRun===controller){maskPackRun=null;refreshMaskPackUI();}}
});
$('maskPackCancel').addEventListener('click',()=>maskPackRun?.abort());
$('maskPackDownload').addEventListener('click',()=>{if(maskPackResult){downloadBlob(maskPackResult.blob,'ditherrune-packed-rgb.png');$('maskPackStatus').textContent='Packed RGB PNG downloaded.';}});
$('maskPackMap').addEventListener('click',()=>{if(maskPackResult){downloadBlob(new Blob([JSON.stringify(maskPackResult.plan,null,2)+'\n'],{type:'application/json'}),'ditherrune-packed-rgb.json');$('maskPackStatus').textContent='Channel map JSON downloaded.';}});
const maskExtractDialog=$('maskExtractDialog'),maskExtractChoices=[['R','red'],['G','green'],['B','blue'],['A','alpha']];
let maskExtractFile=null,maskExtractResult=null,maskExtractRun=null;
function maskExtractSelections(){return maskExtractChoices.filter(([id])=>$('maskExtract'+id).checked).map(([id,channel])=>({channel,invert:$('maskExtract'+id+'Invert').checked}));}
function clearMaskExtractResult(){maskExtractResult=null;$('maskExtractPreviews').replaceChildren();$('maskExtractEmpty').hidden=false;$('maskExtractDimensions').textContent='No masks yet';}
function refreshMaskExtractUI(){
  const busy=!!maskExtractRun,valid=maskExtractFile instanceof Blob&&maskExtractFile.size>=33&&maskExtractFile.size<=MASK_PACK_FILE_BYTES&&maskExtractSelections().length>0;
  $('maskExtractFilename').textContent=maskExtractFile?.name||'No PNG selected.';$('maskExtractChoose').disabled=busy;$('maskExtractFile').disabled=busy;
  for(const [id] of maskExtractChoices){$('maskExtract'+id).disabled=busy;$('maskExtract'+id+'Invert').disabled=busy||!$('maskExtract'+id).checked;}
  $('maskExtractBuild').disabled=busy||!valid;$('maskExtractCancel').hidden=!busy;$('maskExtractMap').disabled=busy||!maskExtractResult;$('maskExtractZip').disabled=busy||!maskExtractResult;
  for(const button of $('maskExtractPreviews').querySelectorAll('button'))button.disabled=busy;
}
function maskExtractChanged(){clearMaskExtractResult();$('maskExtractStatus').textContent='Select the desired channels and build a new set of masks.';refreshMaskExtractUI();}
function renderMaskExtractOutputs(result){
  $('maskExtractPreviews').replaceChildren(...result.outputs.map(output=>{
    const card=document.createElement('figure');card.className='mask-extract-preview';card.dataset.channel=output.sourceChannel;
    const canvas=document.createElement('canvas');canvas.width=output.preview.width;canvas.height=output.preview.height;canvas.setAttribute('aria-label',`Actual ${output.sourceChannel} grayscale preview`);
    const ctx=canvas.getContext('2d'),pixels=ctx.createImageData(canvas.width,canvas.height);pixels.data.set(output.preview.data);ctx.putImageData(pixels,0,0);
    const caption=document.createElement('figcaption'),label=document.createElement('strong'),name=document.createElement('small');label.textContent=output.sourceChannel.toUpperCase()+(output.invert?' · inverted':'');name.textContent=output.filename;
    const button=document.createElement('button');button.type='button';button.className='text-button';button.dataset.channelDownload=output.sourceChannel;button.textContent='↓ PNG';button.setAttribute('aria-label',`Download ${output.sourceChannel} mask PNG`);
    button.addEventListener('click',()=>{if(maskExtractResult===result&&!maskExtractRun){downloadBlob(output.blob,output.filename);$('maskExtractStatus').textContent=`${output.sourceChannel} grayscale PNG downloaded.`;}});
    caption.append(label,name,button);card.append(canvas,caption);return card;
  }));
  $('maskExtractDimensions').textContent=`${result.plan.width} × ${result.plan.height} px`;$('maskExtractEmpty').hidden=true;
}
$('maskExtractOpen').addEventListener('click',()=>{if(!maskExtractDialog.open){refreshMaskExtractUI();maskExtractDialog.showModal();}});
function closeMaskExtract(){maskExtractRun?.abort();maskExtractDialog.close();}
$('maskExtractClose').addEventListener('click',closeMaskExtract);
maskExtractDialog.addEventListener('cancel',event=>{event.preventDefault();closeMaskExtract();});
maskExtractDialog.addEventListener('close',()=>{
  maskExtractRun?.abort();clearMaskExtractResult();maskExtractFile=null;$('maskExtractFile').value='';
  for(const [id] of maskExtractChoices){$('maskExtract'+id).checked=id!=='A';$('maskExtract'+id+'Invert').checked=false;}
  $('maskExtractStatus').textContent='Choose a local static PNG to start.';refreshMaskExtractUI();
});
$('maskExtractChoose').addEventListener('click',()=>$('maskExtractFile').click());
$('maskExtractFile').addEventListener('change',event=>{const file=event.target.files?.[0];event.target.value='';if(file){maskExtractFile=file;maskExtractChanged();if(file.size<33||file.size>MASK_PACK_FILE_BYTES)$('maskExtractStatus').textContent='Choose a nonempty static PNG no larger than 8 MiB.';}});
for(const [id] of maskExtractChoices){$('maskExtract'+id).addEventListener('change',maskExtractChanged);$('maskExtract'+id+'Invert').addEventListener('change',maskExtractChanged);}
$('maskExtractBuild').addEventListener('click',async()=>{
  if(maskExtractRun||$('maskExtractBuild').disabled)return;clearMaskExtractResult();
  const controller=new AbortController();maskExtractRun=controller;refreshMaskExtractUI();$('maskExtractStatus').textContent='Inspecting local static PNG…';
  try{
    const result=await buildMaskChannelExtraction(maskExtractFile,maskExtractSelections(),{signal:controller.signal,onProgress:p=>{
      if(maskExtractRun!==controller||!maskExtractDialog.open)return;$('maskExtractStatus').textContent=p.stage==='inspect'?'Inspecting local static PNG…':p.stage==='decode'?'Decoding one local PNG…':p.stage==='validate'?'Checking source alpha before extraction…':`Building ${p.channel} grayscale PNG…`;
    }});
    if(controller.signal.aborted||maskExtractRun!==controller||!maskExtractDialog.open)return;
    maskExtractResult=result;renderMaskExtractOutputs(result);$('maskExtractStatus').textContent=`Built ${result.outputs.length} exact opaque grayscale ${result.outputs.length===1?'mask':'masks'}. Choose individual downloads, map or ZIP.`;
  }catch(error){if(maskExtractRun===controller&&maskExtractDialog.open){clearMaskExtractResult();$('maskExtractStatus').textContent=controller.signal.aborted?'Channel extraction cancelled.':error.message;}}
  finally{if(maskExtractRun===controller){maskExtractRun=null;refreshMaskExtractUI();}}
});
$('maskExtractCancel').addEventListener('click',()=>maskExtractRun?.abort());
$('maskExtractMap').addEventListener('click',()=>{if(maskExtractResult&&!maskExtractRun){downloadBlob(new Blob([JSON.stringify(maskExtractResult.plan,null,2)+'\n'],{type:'application/json'}),'ditherrune-extracted-channels.json');$('maskExtractStatus').textContent='Channel map JSON downloaded.';}});
$('maskExtractZip').addEventListener('click',async()=>{
  if(!maskExtractResult||maskExtractRun)return;const result=maskExtractResult,controller=new AbortController();maskExtractRun=controller;refreshMaskExtractUI();$('maskExtractStatus').textContent='Preparing selected PNGs ZIP…';
  try{const zip=await createMaskExtractZip(result,{signal:controller.signal});if(maskExtractRun===controller&&maskExtractDialog.open&&!controller.signal.aborted){downloadBlob(zip,'ditherrune-extracted-channels.zip');$('maskExtractStatus').textContent='Selected PNGs and channels.json downloaded as ZIP.';}}
  catch(error){if(maskExtractRun===controller&&maskExtractDialog.open)$('maskExtractStatus').textContent=controller.signal.aborted?'ZIP cancelled. Individual masks remain ready.':error.message;}
  finally{if(maskExtractRun===controller){maskExtractRun=null;refreshMaskExtractUI();}}
});
const contrastDialog=$('contrastDialog');
let contrastReport=null,contrastPalette={name:'',colors:[]};
const contrastFields={aaNormal:'contrastAaNormal',aaLarge:'contrastAaLarge',aaaNormal:'contrastAaaNormal',aaaLarge:'contrastAaaLarge'};
function setContrastValue(side,value){
  $('contrast'+side).value=value.toUpperCase();
  $('contrast'+side+'Picker').value=value;
}
function fillContrastPalette(){
  for(const side of ['Foreground','Background']){
    const select=$('contrast'+side+'Palette');select.replaceChildren(new Option('Custom color',''));
    for(const hex of contrastPalette.colors)select.append(new Option(hex,hex));
  }
  $('contrastPaletteName').textContent=contrastPalette.name;
}
function contrastRatioLabel(ratio){return ratio.toFixed(4)+' : 1';}
function renderContrastCandidates(report,preserveScroll=false){
  const filter=$('contrastFilter').value;
  const candidates=report.candidates.filter(c=>filter==='all'||c.passes[filter]);
  const wrapper=$('contrastCandidates'),previousScroll=wrapper.scrollTop;wrapper.replaceChildren();
  $('contrastCandidateSummary').textContent=`${candidates.length} of ${report.candidates.length} colors · ranked against ${report.pair.background}. Select a candidate to preview only.`;
  for(const c of candidates){
    const button=document.createElement('button');button.type='button';button.className='contrast-candidate';
    button.dataset.hex=c.foreground;button.setAttribute('aria-pressed',String(c.foreground===report.pair.foreground));
    button.setAttribute('aria-label',`Preview ${c.foreground}, ratio ${contrastRatioLabel(c.ratio)}, ${c.passes.aaNormal?'passes':'fails'} AA normal text`);
    const swatch=document.createElement('i');swatch.textContent='Aa';swatch.setAttribute('aria-hidden','true');swatch.style.color=c.foreground;swatch.style.backgroundColor=c.background;
    const hex=document.createElement('code');hex.textContent=c.foreground;
    const label=document.createElement('small');label.textContent=contrastRatioLabel(c.ratio)+' · '+(c.passes.aaaNormal?'AAA normal':c.passes.aaNormal?'AA normal':c.passes.aaLarge?'AA large only':'Below AA text');
    button.append(swatch,hex,label);
    button.addEventListener('click',()=>{
      setContrastValue('Foreground',c.foreground);updateContrast(true);
      // Keep keyboard focus on the selected candidate after refreshing the list.
      wrapper.querySelector(`[data-hex="${c.foreground}"]`)?.focus({preventScroll:true});
    });
    wrapper.append(button);
  }
  wrapper.scrollTop=preserveScroll?previousScroll:0;
}
function updateContrast(preserveScroll=false){
  contrastReport=null;$('contrastError').textContent='';$('contrastStatus').textContent='Report only · no palette changes.';
  const foreground=$('contrastForeground').value,background=$('contrastBackground').value;
  for(const [side,value] of [['Foreground',foreground],['Background',background]]){
    const valid=/^#[a-f\d]{6}$/i.test(value);$('contrast'+side).setAttribute('aria-invalid',String(!valid));
    $('contrast'+side+'Palette').value=contrastPalette.colors.includes(value.toUpperCase())?value.toUpperCase():'';
    if(valid)$('contrast'+side+'Picker').value=value;
  }
  try{
    const result=paletteTextContrast(foreground,background,contrastPalette.colors);contrastReport=result;
    const {pair}=result;
    $('contrastSample').hidden=false;$('contrastSample').style.color=pair.foreground;$('contrastSample').style.backgroundColor=pair.background;
    $('contrastRatio').textContent=contrastRatioLabel(pair.ratio);
    for(const [key,id] of Object.entries(contrastFields)){
      $(id).textContent=pair.passes[key]?'Pass':'Fail';$(id).dataset.pass=String(pair.passes[key]);
    }
    renderContrastCandidates(result,preserveScroll===true);
  }catch(error){
    $('contrastError').textContent=error.message;$('contrastSample').hidden=true;$('contrastRatio').textContent='—';
    for(const id of Object.values(contrastFields)){$(id).textContent='—';delete $(id).dataset.pass;}
    $('contrastCandidates').replaceChildren();$('contrastCandidateSummary').textContent='Enter a valid color pair to compare palette candidates.';
  }
  $('contrastCopy').disabled=!contrastReport;$('contrastExport').disabled=!contrastReport;$('contrastSwap').disabled=!contrastReport;
}
for(const side of ['Foreground','Background']){
  $('contrast'+side).addEventListener('input',updateContrast);
  $('contrast'+side+'Picker').addEventListener('input',()=>{setContrastValue(side,$('contrast'+side+'Picker').value);updateContrast();});
  $('contrast'+side+'Palette').addEventListener('change',()=>{
    const value=$('contrast'+side+'Palette').value;if(value){setContrastValue(side,value);updateContrast();}
  });
}
$('contrastSwap').addEventListener('click',()=>{
  if(!contrastReport)return;
  const {foreground,background}=contrastReport.pair;setContrastValue('Foreground',background);setContrastValue('Background',foreground);updateContrast();
});
$('contrastFilter').addEventListener('change',()=>{if(contrastReport)renderContrastCandidates(contrastReport);});
$('contrastOpen').addEventListener('click',()=>{
  contrastPalette={name:activePalette.name,colors:activePalette.colors.map(c=>c.toUpperCase())};
  fillContrastPalette();updateContrast();contrastDialog.showModal();
});
$('contrastClose').addEventListener('click',()=>contrastDialog.close());
$('contrastCopy').addEventListener('click',async()=>{
  const report=contrastReport;if(!report)return;
  const {pair}=report;
  const summary=`WCAG 2.2 opaque text contrast only\nText: ${pair.foreground}\nBackground: ${pair.background}\nRatio: ${pair.ratio}:1\nAA normal: ${pair.passes.aaNormal?'Pass':'Fail'}; AA large: ${pair.passes.aaLarge?'Pass':'Fail'}\nAAA normal: ${pair.passes.aaaNormal?'Pass':'Fail'}; AAA large: ${pair.passes.aaaLarge?'Pass':'Fail'}\nNot a full accessibility assessment.`;
  try{await navigator.clipboard.writeText(summary);if(contrastReport===report)$('contrastStatus').textContent='Pair report copied.';}
  catch{if(contrastReport===report)$('contrastStatus').textContent='Clipboard unavailable. Download the JSON report instead.';}
});
$('contrastExport').addEventListener('click',()=>{
  if(!contrastReport)return;
  const {pair,candidates,...metadata}=contrastReport;
  const payload={...metadata,paletteName:contrastPalette.name,pair,candidates};
  downloadBlob(new Blob([JSON.stringify(payload,null,2)+'\n'],{type:'application/json'}),'palette-text-contrast.json');
  $('contrastStatus').textContent=`Exported exact pair and all ${candidates.length} ranked palette candidates.`;
});
const upscaleDialog=$('upscaleDialog');
function currentUpscalePlan(settings=getSettings()){
  if(!source||!previewReady)throw new Error('Wait for a valid image preview.');
  const transformed=transformedDimensions(source.width,source.height,settings.geometry);
  const {width,height}=outputDimensions(transformed.width,transformed.height,settings.width,settings.outputHeight);
  $('upscaleBase').textContent=`${width} × ${height} px`;
  return planPixelUpscale(width,height,Number($('upscaleFactor').value));
}
function updateUpscalePlan(){
  const factor=Number($('upscaleFactor').value);
  $('upscaleReplication').textContent=`One pixel → ${factor} × ${factor} identical pixels`;
  $('upscaleBlock').style.setProperty('--upscale-factor',factor);
  try{
    const p=currentUpscalePlan();
    $('upscaleDimensions').textContent=`${p.outputWidth} × ${p.outputHeight} px`;
    $('upscalePlan').textContent=`${p.factor}× · ${(p.pixels/1_000_000).toFixed(2)} MP · ${p.factor*p.factor} output pixels for each processed pixel.`;
    $('upscaleExport').disabled=!!activeExportController;
  }catch(error){
    $('upscaleDimensions').textContent='Outside limits';
    $('upscalePlan').textContent=error.message;
    $('upscaleExport').disabled=true;
  }
  $('upscaleControls').disabled=!!upscaleRun;
}
function closeUpscaleDialog(){
  upscaleRun?.abort('Upscale dialog closed.');
  if(upscaleDialog.open)upscaleDialog.close();
}
$('upscaleOpen').addEventListener('click',()=>{
  if(!source||!previewReady)return;
  if(activeExportController){$('status').textContent='Finish the current export before opening pixel-perfect upscale.';return;}
  $('upscaleStatus').textContent='Ready to download a separate PNG.';
  updateUpscalePlan();
  upscaleDialog.showModal();
});
$('upscaleClose').addEventListener('click',closeUpscaleDialog);
upscaleDialog.addEventListener('cancel',event=>{event.preventDefault();closeUpscaleDialog();});
upscaleDialog.addEventListener('close',()=>{if(!upscaleDialog.open)upscaleRun?.abort('Upscale dialog closed.');});
$('upscaleFactor').addEventListener('change',()=>{$('upscaleStatus').textContent='Ready to download a separate PNG.';updateUpscalePlan();});
$('upscaleCancel').addEventListener('click',()=>{upscaleRun?.abort('Cancelled by user.');});
$('upscaleExport').addEventListener('click',async()=>{
  if(activeExportController||!upscaleDialog.open)return;
  const settings=getSettings(),image=source,name=sourceName;
  let plan;
  try{plan=currentUpscalePlan(settings);}catch(error){$('upscaleStatus').textContent=error.message;return;}
  const controller=new AbortController();activeExportController=upscaleRun=controller;++exportStatusRevision;
  $('download').disabled=true;updateUpscalePlan();
  $('upscaleCancel').hidden=false;$('upscaleProgress').hidden=false;$('upscaleProgress').removeAttribute('value');
  $('upscaleStatus').textContent='Rendering the full-resolution processed base…';
  let base;
  try{
    const rendered=await renderExportCanvas(image,settings,{signal:controller.signal,onJob:job=>{controller.cancelProcessing=job.cancel;}});
    base=rendered.output;
    if(base.width!==plan.width||base.height!==plan.height)throw new Error('Processed dimensions changed. Reopen the upscale tool.');
    const result=await exportPixelUpscale(base,plan.factor,{signal:controller.signal,onProgress:({stage,completed,total})=>{
      if(upscaleRun!==controller||controller.signal.aborted)return;
      $('upscaleProgress').value=stage==='scale'?completed/total*.9:.9+completed/total*.1;
      $('upscaleStatus').textContent=stage==='scale'?`Replicating exact pixels · ${completed}/${total} base rows`:'Encoding lossless PNG…';
    }});
    if(controller.signal.aborted||!upscaleDialog.open)return;
    downloadBlob(result.blob,safeOutputFilename(name,'png',new Set(),{suffix:`-upscaled-${plan.factor}x`}));
    $('upscaleStatus').textContent=`Exported ${plan.outputWidth} × ${plan.outputHeight} PNG · ${formatBytes(result.blob.size)}.`;
  }catch(error){
    if(upscaleRun===controller)$('upscaleStatus').textContent=controller.signal.aborted?'Upscale cancelled.':error.message||'Upscale failed.';
  }finally{
    if(base)base.width=base.height=1;
    if(activeExportController===controller)activeExportController=null;
    if(upscaleRun===controller)upscaleRun=null;
    $('upscaleCancel').hidden=true;$('upscaleProgress').hidden=true;
    $('download').disabled=!source||!previewReady||!!activeExportController;
    updateUpscalePlan();
  }
});
const outlineDialog=$('outlineDialog');
let outlineRun=null,outlineResult=null;
function clearOutlineResult(){
  outlineResult=null;$('outlineExport').disabled=true;
  $('outlinePreview').width=$('outlinePreview').height=1;
  $('outlineFrame').hidden=true;$('outlinePlaceholder').hidden=false;
  $('outlineResultInfo').textContent='No outline generated yet.';
}
function currentOutlinePlan(settings=getSettings()){
  if(!source||!previewReady)throw new Error('Wait for a valid image preview.');
  const transformed=transformedDimensions(source.width,source.height,settings.geometry);
  const {width,height}=outputDimensions(transformed.width,transformed.height,settings.width,settings.outputHeight);
  $('outlineBase').textContent=`${width} × ${height} px`;
  return planSpriteOutline(width,height,{thickness:Number($('outlineThickness').value),shape:$('outlineShape').value,
    padded:$('outlineCanvasMode').value==='pad',color:$('outlineColor').value});
}
function updateOutlinePlan(){
  try{
    const p=currentOutlinePlan();
    $('outlineDimensions').textContent=`${p.outputWidth} × ${p.outputHeight} px`;
    $('outlinePlan').textContent=`${p.thickness} px · ${p.shape} · ${p.padded?'padded':'same-size'} · ${p.pixels.toLocaleString('en-US')} pixels`;
    $('outlineBuild').disabled=!!activeExportController;
  }catch(error){
    $('outlineDimensions').textContent='Unavailable';$('outlinePlan').textContent=error.message;$('outlineBuild').disabled=true;
  }
  $('outlineControls').disabled=!!outlineRun;
}
function cancelOutline(message){
  outlineRun?.abort(message);outlineRun?.cancelProcessing?.(message);
}
function closeOutlineDialog(){
  cancelOutline('Outline dialog closed.');clearOutlineResult();
  if(outlineDialog.open)outlineDialog.close();
}
$('outlineOpen').addEventListener('click',()=>{
  if(!source||!previewReady)return;
  if(activeExportController){$('status').textContent='Finish the current export before opening sprite outline.';return;}
  clearOutlineResult();$('outlineStatus').textContent='Choose geometry and build a preview.';
  updateOutlinePlan();outlineDialog.showModal();
});
$('outlineClose').addEventListener('click',closeOutlineDialog);
outlineDialog.addEventListener('cancel',event=>{event.preventDefault();closeOutlineDialog();});
outlineDialog.addEventListener('close',()=>{if(!outlineDialog.open){cancelOutline('Outline dialog closed.');clearOutlineResult();}});
function outlineChanged(){
  clearOutlineResult();$('outlineStatus').textContent='Settings changed. Build a new preview.';updateOutlinePlan();
}
for(const id of ['outlineThickness','outlineShape','outlineCanvasMode'])$(id).addEventListener('change',outlineChanged);
$('outlineColor').addEventListener('input',()=>{
  if(/^#[a-f\d]{6}$/i.test($('outlineColor').value))$('outlineColorPicker').value=$('outlineColor').value;
  outlineChanged();
});
$('outlineColorPicker').addEventListener('input',()=>{$('outlineColor').value=$('outlineColorPicker').value.toUpperCase();outlineChanged();});
$('outlineCancel').addEventListener('click',()=>cancelOutline('Cancelled by user.'));
$('outlineBuild').addEventListener('click',async()=>{
  if(activeExportController||!outlineDialog.open)return;
  const settings=getSettings(),image=source,name=sourceName;
  let plan;
  try{plan=currentOutlinePlan(settings);}catch(error){$('outlineStatus').textContent=error.message;return;}
  clearOutlineResult();
  const controller=new AbortController();activeExportController=outlineRun=controller;++exportStatusRevision;
  $('download').disabled=true;updateOutlinePlan();
  $('outlineCancel').hidden=false;$('outlineProgress').hidden=false;$('outlineProgress').removeAttribute('value');
  $('outlineStatus').textContent='Rendering the full-resolution processed base…';
  let base;
  try{
    const rendered=await renderExportCanvas(image,settings,{signal:controller.signal,onJob:job=>{controller.cancelProcessing=job.cancel;}});
    base=rendered.output;
    if(base.width!==plan.width||base.height!==plan.height)throw new Error('Processed dimensions changed. Reopen the outline tool.');
    const stages={scan:[0,.15,'Reading alpha'],forward:[.15,.25,'Measuring silhouette'],backward:[.4,.25,'Measuring silhouette'],paint:[.65,.25,'Painting transparent pixels'],encode:[.9,.1,'Encoding lossless PNG']};
    const result=await buildSpriteOutline(base,plan,{signal:controller.signal,onProgress:({stage,completed,total})=>{
      if(outlineRun!==controller||controller.signal.aborted)return;
      const [from,span,label]=stages[stage];$('outlineProgress').value=from+span*completed/total;
      $('outlineStatus').textContent=`${label} · ${completed}/${total}`;
    },onPreview:(canvas,p)=>{
      if(controller.signal.aborted||!outlineDialog.open)return;
      const ratio=Math.min(1,512/Math.max(p.outputWidth,p.outputHeight)),preview=$('outlinePreview');
      preview.width=Math.max(1,Math.round(p.outputWidth*ratio));preview.height=Math.max(1,Math.round(p.outputHeight*ratio));
      const ctx=preview.getContext('2d');ctx.imageSmoothingEnabled=false;ctx.drawImage(canvas,0,0,preview.width,preview.height);
      $('outlineFrame').style.setProperty('--preview-width',`${Math.max(216,preview.width)}px`);
      $('outlineFrame').style.setProperty('--preview-ratio',preview.width/preview.height);
      $('outlineFrame').hidden=false;$('outlinePlaceholder').hidden=true;
    }});
    if(controller.signal.aborted||!outlineDialog.open)return;
    outlineResult={...result,name};
    $('outlineExport').disabled=false;
    $('outlineResultInfo').textContent=`${plan.outputWidth} × ${plan.outputHeight} px · ${result.outlinePixels.toLocaleString('en-US')} new outline pixels · ${formatBytes(result.blob.size)}. Preview scaled for display only.`;
    $('outlineStatus').textContent=result.outlinePixels?'Outline ready. Download the separate PNG when you want.':'No outline pixels available. The original silhouette is unchanged.';
  }catch(error){
    if(outlineRun===controller){clearOutlineResult();$('outlineStatus').textContent=controller.signal.aborted?'Outline cancelled.':error.message||'Outline failed.';}
  }finally{
    if(base)base.width=base.height=1;
    if(activeExportController===controller)activeExportController=null;
    if(outlineRun===controller)outlineRun=null;
    $('outlineCancel').hidden=true;$('outlineProgress').hidden=true;
    $('download').disabled=!source||!previewReady||!!activeExportController;
    updateOutlinePlan();
  }
});
$('outlineExport').addEventListener('click',()=>{
  if(!outlineResult||outlineRun||!outlineDialog.open)return;
  const {blob,plan,name}=outlineResult;
  downloadBlob(blob,safeOutputFilename(name,'png',new Set(),{suffix:`-outline-${plan.thickness}px-${plan.shape}-${plan.padded?'pad':'in'}`}));
  $('outlineStatus').textContent=`Downloaded ${plan.outputWidth} × ${plan.outputHeight} outline PNG.`;
});
const texturePaddingDialog=$('texturePaddingDialog');
let texturePaddingRun=null,texturePaddingResult=null;
function clearTexturePadding(){
  texturePaddingResult=null;$('texturePaddingExport').disabled=true;
  $('texturePaddingPreview').width=$('texturePaddingPreview').height=1;
  $('texturePaddingFrame').hidden=true;$('texturePaddingPlaceholder').hidden=false;
  $('texturePaddingResultInfo').textContent='No padded output generated.';
}
function currentTexturePaddingPlan(settings=getSettings()){
  if(!source||!previewReady)throw new Error('Wait for a valid image preview.');
  const transformed=transformedDimensions(source.width,source.height,settings.geometry);
  const {width,height}=outputDimensions(transformed.width,transformed.height,settings.width,settings.outputHeight);
  $('texturePaddingBase').textContent=`${width} × ${height} px`;
  return planTexturePadding(width,height,{padding:Number($('texturePaddingSize').value),mode:$('texturePaddingMode').value});
}
function updateTexturePaddingPlan(){
  $('texturePaddingModeHelp').textContent=$('texturePaddingMode').value==='clamp'?'Repeat the nearest source edge pixel, including all corners.':'Repeat source pixels periodically, including images smaller than the padding.';
  try{
    const p=currentTexturePaddingPlan();$('texturePaddingDimensions').textContent=`${p.outputWidth} × ${p.outputHeight} px`;
    $('texturePaddingPlan').textContent=`${p.padding} px per edge · ${p.paddingPixels.toLocaleString('en-US')} copied border pixels · ${p.pixels.toLocaleString('en-US')} total pixels`;
    $('texturePaddingBuild').disabled=!!activeExportController;
  }catch(error){$('texturePaddingDimensions').textContent='Unavailable';$('texturePaddingPlan').textContent=error.message;$('texturePaddingBuild').disabled=true;}
  $('texturePaddingControls').disabled=!!texturePaddingRun;
}
function cancelTexturePadding(message){
  texturePaddingRun?.abort(message);texturePaddingRun?.cancelProcessing?.(message);
}
function closeTexturePadding(){
  cancelTexturePadding('Texture padding closed.');clearTexturePadding();
  if(texturePaddingDialog.open)texturePaddingDialog.close();
}
$('texturePaddingOpen').addEventListener('click',()=>{
  if(!source||!previewReady)return;
  if(activeExportController){$('status').textContent='Finish the current export before opening texture padding.';return;}
  clearTexturePadding();$('texturePaddingStatus').textContent='Choose padding and build the preview.';
  updateTexturePaddingPlan();texturePaddingDialog.showModal();
});
$('texturePaddingClose').addEventListener('click',closeTexturePadding);
texturePaddingDialog.addEventListener('cancel',event=>{event.preventDefault();closeTexturePadding();});
texturePaddingDialog.addEventListener('close',()=>{if(!texturePaddingDialog.open){cancelTexturePadding('Texture padding closed.');clearTexturePadding();}});
for(const id of ['texturePaddingSize','texturePaddingMode'])$(id).addEventListener('change',()=>{
  clearTexturePadding();$('texturePaddingStatus').textContent='Settings changed. Build a new padded preview.';updateTexturePaddingPlan();
});
$('texturePaddingGuideToggle').addEventListener('change',()=>$('texturePaddingGuide').hidden=!$('texturePaddingGuideToggle').checked);
$('texturePaddingCancel').addEventListener('click',()=>cancelTexturePadding('Cancelled by user.'));
$('texturePaddingBuild').addEventListener('click',async()=>{
  if(activeExportController||!texturePaddingDialog.open)return;
  const settings=getSettings(),image=source,name=sourceName;let plan;
  try{plan=currentTexturePaddingPlan(settings);}catch(error){$('texturePaddingStatus').textContent=error.message;return;}
  clearTexturePadding();
  const controller=new AbortController();activeExportController=texturePaddingRun=controller;++exportStatusRevision;
  $('download').disabled=true;updateTexturePaddingPlan();
  $('texturePaddingCancel').hidden=false;$('texturePaddingProgress').hidden=false;$('texturePaddingProgress').removeAttribute('value');
  $('texturePaddingStatus').textContent='Rendering the full-resolution processed base…';
  let base;
  try{
    const rendered=await renderExportCanvas(image,settings,{signal:controller.signal,onJob:job=>{controller.cancelProcessing=job.cancel;}});
    base=rendered.output;
    if(base.width!==plan.width||base.height!==plan.height)throw new Error('Processed dimensions changed. Reopen texture padding.');
    const result=await buildTexturePadding(base,plan,{signal:controller.signal,onProgress:({stage,completed,total})=>{
      if(texturePaddingRun!==controller||controller.signal.aborted)return;
      $('texturePaddingProgress').value=stage==='copy'?completed/total*.9:.9+completed/total*.1;
      $('texturePaddingStatus').textContent=stage==='copy'?`Copying exact regions · ${completed}/${total}`:'Encoding lossless PNG…';
    },onPreview:(canvas,p)=>{
      if(controller.signal.aborted||!texturePaddingDialog.open)return;
      const ratio=Math.min(1,512/Math.max(p.outputWidth,p.outputHeight)),preview=$('texturePaddingPreview');
      preview.width=Math.max(1,Math.round(p.outputWidth*ratio));preview.height=Math.max(1,Math.round(p.outputHeight*ratio));
      const ctx=preview.getContext('2d');ctx.imageSmoothingEnabled=false;ctx.drawImage(canvas,0,0,preview.width,preview.height);
      const frame=$('texturePaddingFrame');
      frame.style.setProperty('--preview-width',`${Math.max(216,preview.width)}px`);
      frame.style.setProperty('--preview-ratio',preview.width/preview.height);
      frame.style.setProperty('--padding-top',p.padding/p.outputHeight*100+'%');frame.style.setProperty('--padding-left',p.padding/p.outputWidth*100+'%');
      $('texturePaddingGuide').hidden=!$('texturePaddingGuideToggle').checked;
      frame.hidden=false;$('texturePaddingPlaceholder').hidden=true;
    }});
    if(controller.signal.aborted||!texturePaddingDialog.open)return;
    texturePaddingResult={...result,name};$('texturePaddingExport').disabled=false;
    $('texturePaddingResultInfo').textContent=`${plan.outputWidth} × ${plan.outputHeight} px · ${plan.paddingPixels.toLocaleString('en-US')} copied border pixels · ${formatBytes(result.blob.size)}. Guide and display scale are not exported.`;
    $('texturePaddingStatus').textContent='Padded texture ready. Download the separate PNG when you want.';
  }catch(error){
    if(texturePaddingRun===controller){clearTexturePadding();$('texturePaddingStatus').textContent=controller.signal.aborted?'Texture padding cancelled.':error.message||'Texture padding failed.';}
  }finally{
    if(base)base.width=base.height=1;
    if(activeExportController===controller)activeExportController=null;
    if(texturePaddingRun===controller)texturePaddingRun=null;
    $('texturePaddingCancel').hidden=true;$('texturePaddingProgress').hidden=true;
    $('download').disabled=!source||!previewReady||!!activeExportController;updateTexturePaddingPlan();
  }
});
$('texturePaddingExport').addEventListener('click',()=>{
  if(!texturePaddingResult||texturePaddingRun||!texturePaddingDialog.open)return;
  const {blob,plan,name}=texturePaddingResult;
  downloadBlob(blob,safeOutputFilename(name,'png',new Set(),{suffix:`-pad-${plan.padding}px-${plan.mode}`}));
  $('texturePaddingStatus').textContent=`Downloaded ${plan.outputWidth} × ${plan.outputHeight} padded PNG.`;
});
const paletteSwapDialog=$('paletteSwapDialog');
let paletteSwapRun=null,paletteSwapResult=null,paletteSwapRowSerial=0,paletteSwapPresetEpoch=0,pendingPaletteSwapPreset=null;
const swapRows=()=>[...$('paletteSwapRules').querySelectorAll('.palette-swap-rule')];
function clearPaletteSwap(){
  paletteSwapResult=null;$('paletteSwapExport').disabled=$('paletteSwapJSON').disabled=true;
  for(const id of ['paletteSwapSourcePreview','paletteSwapOutputPreview'])$(id).width=$(id).height=1;
  for(const id of ['paletteSwapMatched','paletteSwapPartial','paletteSwapUnmatched'])$(id).textContent='—';
  $('paletteSwapPreviews').hidden=true;$('paletteSwapPlaceholder').hidden=false;$('paletteSwapResultInfo').textContent='No separate result generated.';
  for(const row of swapRows())row.querySelector('.palette-swap-rule-count').textContent='Not measured.';
}
function currentPaletteSwapPlan(settings=getSettings()){
  if(!source||!previewReady)throw new Error('Wait for a valid image preview.');
  const t=transformedDimensions(source.width,source.height,settings.geometry),{width,height}=outputDimensions(t.width,t.height,settings.width,settings.outputHeight);
  $('paletteSwapBase').textContent=width+' × '+height+' px';
  return {...validatePaletteSwapDimensions(width,height),rules:validatePaletteSwapRules(swapRows().map(row=>({from:row.querySelector('[data-swap-from]').value,to:row.querySelector('[data-swap-to]').value})))};
}
function updatePaletteSwapPlan(){
  const rows=swapRows();
  $('paletteSwapControls').disabled=!!paletteSwapRun;
  $('paletteSwapAdd').disabled=rows.length>=MAX_SWAP_RULES||!!paletteSwapRun;
  for(const row of rows)row.querySelector('.palette-swap-remove').disabled=rows.length<=1||!!paletteSwapRun;
  try{
    const p=currentPaletteSwapPlan();
    $('paletteSwapPlan').textContent=p.rules.length+' unique '+(p.rules.length===1?'rule':'rules')+' · '+p.pixels.toLocaleString('en-US')+' full processed pixels to measure.'+(supportsAnimatedPNG()?'':' Exact PNG unavailable; match report remains available.');
    $('paletteSwapBuild').disabled=!!activeExportController;$('paletteSwapPresetExport').disabled=false;
  }catch(error){$('paletteSwapPlan').textContent=error.message;$('paletteSwapBuild').disabled=true;$('paletteSwapPresetExport').disabled=true;}
}
function invalidatePaletteSwap(){
  if(paletteSwapRun){paletteSwapRun.abort('Palette swap rules changed.');paletteSwapRun.cancelProcessing?.('Palette swap rules changed.');}
  clearPaletteSwap();$('paletteSwapStatus').textContent='Rules changed. Build a new preview.';updatePaletteSwapPlan();
}
function addPaletteSwapRule({focus=false,rule=null}={}){
  if(swapRows().length>=MAX_SWAP_RULES||paletteSwapRun)return;
  const serial=++paletteSwapRowSerial,row=document.createElement('div');row.className='palette-swap-rule';
  const fields={};
  for(const type of ['from','to']){
    const control=document.createElement('div');control.className='control';const text=document.createElement('input'),picker=document.createElement('input'),label=document.createElement('label'),box=document.createElement('div');
    label.textContent=type==='from'?'Original RGB':'Replacement RGB';text.id='paletteSwap-'+type+'-'+serial;text.type='text';text.maxLength=7;text.placeholder=type==='from'?'#123456':'#C7F31B';text.autocomplete='off';text.spellcheck=false;text.setAttribute('data-swap-'+type,'');label.htmlFor=text.id;
    if(type==='from')text.setAttribute('list','paletteSwapCandidates');
    picker.type='color';picker.value=type==='from'?'#000000':'#c7f31b';picker.setAttribute('aria-label',label.textContent+' color picker');
    if(rule){text.value=rule[type];picker.value=rule[type].toLowerCase();}
    text.addEventListener('input',()=>{if(/^#[0-9a-f]{6}$/i.test(text.value))picker.value=text.value.toLowerCase();invalidatePaletteSwap();});
    picker.addEventListener('input',()=>{text.value=picker.value.toUpperCase();invalidatePaletteSwap();});
    box.className='palette-swap-color-entry';box.append(text,picker);control.append(label,box);row.append(control);fields[type]=text;
  }
  const remove=document.createElement('button');remove.type='button';remove.className='text-button palette-swap-remove';remove.textContent='Remove';remove.setAttribute('aria-label','Remove this RGB rule');
  remove.addEventListener('click',()=>{if(swapRows().length>1&&!paletteSwapRun){row.remove();invalidatePaletteSwap();}});
  const count=document.createElement('small');count.className='palette-swap-rule-count';count.textContent='Not measured.';
  row.append(remove,count);$('paletteSwapRules').append(row);invalidatePaletteSwap();if(focus)fields.from.focus();
}
function resetPaletteSwapRules(){
  if(paletteSwapRun)return;
  clearPaletteSwapPresetReview();$('paletteSwapRules').replaceChildren();paletteSwapRowSerial=0;addPaletteSwapRule();
}
$('paletteSwapAdd').addEventListener('click',()=>addPaletteSwapRule({focus:true}));
$('paletteSwapReset').addEventListener('click',resetPaletteSwapRules);
function clearPaletteSwapPresetReview(){
  ++paletteSwapPresetEpoch;pendingPaletteSwapPreset=null;$('paletteSwapPresetReview').hidden=true;
  $('paletteSwapPresetList').replaceChildren();$('paletteSwapPresetInfo').textContent='';
}
$('paletteSwapPresetImport').addEventListener('click',()=>{if(!paletteSwapRun&&paletteSwapDialog.open)$('paletteSwapPresetFile').click();});
$('paletteSwapPresetFile').addEventListener('change',async()=>{
  const file=$('paletteSwapPresetFile').files?.[0];$('paletteSwapPresetFile').value='';
  if(!file||paletteSwapRun||!paletteSwapDialog.open)return;
  clearPaletteSwapPresetReview();const epoch=paletteSwapPresetEpoch;
  try{
    if(!/\.json$/i.test(file.name)||file.size>MAX_SWAP_PRESET_BYTES)throw new Error('Choose a local rules-only .json preset no larger than 64 KiB.');
    const buffer=await file.arrayBuffer();if(epoch!==paletteSwapPresetEpoch||!paletteSwapDialog.open)return;
    if(buffer.byteLength>MAX_SWAP_PRESET_BYTES)throw new Error('Palette swap preset exceeds 64 KiB.');
    let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(buffer);}catch{throw new Error('Palette swap preset must be valid UTF-8.');}
    const rules=parsePaletteSwapPreset(text);pendingPaletteSwapPreset=rules;
    $('paletteSwapPresetInfo').textContent=file.name+' · '+rules.length+' exact '+(rules.length===1?'rule':'rules')+'. Review before replacing the current table. No preview is built automatically.';
    const rows=rules.map(rule=>{
      const li=document.createElement('li');
      for(const [i,color] of [rule.from,rule.to].entries()){
        if(i){const arrow=document.createElement('span');arrow.textContent='→';arrow.setAttribute('aria-hidden','true');li.append(arrow);}
        const swatch=document.createElement('i');swatch.style.backgroundColor=color;swatch.setAttribute('aria-hidden','true');
        const label=document.createElement('code');label.textContent=color;li.append(swatch,label);
      }
      return li;
    });
    $('paletteSwapPresetList').replaceChildren(...rows);$('paletteSwapPresetReview').hidden=false;
    $('paletteSwapStatus').textContent='Preset ready for review. Current rules and result are unchanged.';
  }catch(error){if(epoch===paletteSwapPresetEpoch&&paletteSwapDialog.open){clearPaletteSwapPresetReview();$('paletteSwapStatus').textContent=error.message||'Could not import swap preset.';}}
});
$('paletteSwapPresetCancel').addEventListener('click',()=>{
  clearPaletteSwapPresetReview();$('paletteSwapStatus').textContent='Preset import dismissed. Current rules and result are unchanged.';
});
$('paletteSwapPresetLoad').addEventListener('click',()=>{
  if(!pendingPaletteSwapPreset||paletteSwapRun||!paletteSwapDialog.open)return;
  const rules=pendingPaletteSwapPreset;clearPaletteSwapPresetReview();$('paletteSwapRules').replaceChildren();paletteSwapRowSerial=0;
  for(const rule of rules)addPaletteSwapRule({rule});
  $('paletteSwapStatus').textContent='Loaded '+rules.length+' exact '+(rules.length===1?'rule':'rules')+'. Build a preview when ready.';
});
$('paletteSwapPresetExport').addEventListener('click',()=>{
  if(paletteSwapRun||!paletteSwapDialog.open)return;
  try{
    const {rules}=currentPaletteSwapPlan();
    downloadBlob(new Blob([serializePaletteSwapPreset(rules)],{type:'application/json'}),'palette-swap-rules.json');
    $('paletteSwapStatus').textContent='Downloaded portable rules-only JSON. Compatible with the local CLI.';
  }catch(error){$('paletteSwapStatus').textContent=error.message;}
});
function cancelPaletteSwap(message){paletteSwapRun?.abort(message);paletteSwapRun?.cancelProcessing?.(message);}
function closePaletteSwap(){cancelPaletteSwap('Palette swap closed.');clearPaletteSwapPresetReview();clearPaletteSwap();if(paletteSwapDialog.open)paletteSwapDialog.close();}
$('paletteSwapOpen').addEventListener('click',()=>{
  if(!source||!previewReady)return;
  if(activeExportController){$('status').textContent='Finish the current export before opening palette swap.';return;}
  const settings=getSettings(),candidates=settings.mode==='monochrome'?['#000000','#FFFFFF']:(settings.paletteColors||[]);
  $('paletteSwapCandidates').replaceChildren(...candidates.slice(0,256).map(hex=>new Option(hex,hex)));
  resetPaletteSwapRules();$('paletteSwapStatus').textContent='Add exact RGB rules, then build a preview.';updatePaletteSwapPlan();paletteSwapDialog.showModal();
});
$('paletteSwapClose').addEventListener('click',closePaletteSwap);paletteSwapDialog.addEventListener('cancel',event=>{event.preventDefault();closePaletteSwap();});
paletteSwapDialog.addEventListener('close',()=>{if(!paletteSwapDialog.open){cancelPaletteSwap('Palette swap closed.');clearPaletteSwapPresetReview();clearPaletteSwap();}});
$('paletteSwapCancel').addEventListener('click',()=>cancelPaletteSwap('Cancelled by user.'));
$('paletteSwapBuild').addEventListener('click',async()=>{
  if(activeExportController||!paletteSwapDialog.open)return;
  const settings=getSettings(),image=source,name=sourceName;let plan;
  try{plan=currentPaletteSwapPlan(settings);}catch(error){$('paletteSwapStatus').textContent=error.message;return;}
  clearPaletteSwap();const controller=new AbortController();activeExportController=paletteSwapRun=controller;++exportStatusRevision;
  $('download').disabled=true;updatePaletteSwapPlan();$('paletteSwapCancel').hidden=false;$('paletteSwapProgress').hidden=false;$('paletteSwapProgress').removeAttribute('value');
  $('paletteSwapStatus').textContent='Rendering full-resolution processed base…';let base;
  try{
    const rendered=await renderExportCanvas(image,settings,{signal:controller.signal,onJob:job=>{controller.cancelProcessing=job.cancel;}});
    base=rendered.output;if(base.width!==plan.width||base.height!==plan.height)throw new Error('Processed dimensions changed. Reopen palette swap.');
    const original=base.getContext('2d').getImageData(0,0,base.width,base.height);base.width=base.height=1;base=null;
    const result=await applyPaletteSwap(original,plan.rules,{signal:controller.signal,onProgress:({completed,total})=>{
      if(paletteSwapRun!==controller||controller.signal.aborted)return;
      $('paletteSwapProgress').value=.9*completed/total;$('paletteSwapStatus').textContent='Matching original visible RGB rows · '+completed+'/'+total;
    }});
    let blob=null;
    if(result.matched&&supportsAnimatedPNG()){$('paletteSwapStatus').textContent='Encoding exact lossless RGBA PNG…';blob=await encodeStaticRGBA(result.image,{signal:controller.signal});}
    if(controller.signal.aborted||!paletteSwapDialog.open)return;
    const manifest=paletteSwapManifest(result);
    drawBoundedAssetPreview($('paletteSwapSourcePreview'),original);drawBoundedAssetPreview($('paletteSwapOutputPreview'),result.image);
    $('paletteSwapSourceLabel').textContent=plan.width+' × '+plan.height+' px';$('paletteSwapOutputLabel').textContent=plan.width+' × '+plan.height+' px';
    $('paletteSwapMatched').textContent=manifest.matched.toLocaleString('en-US');$('paletteSwapPartial').textContent=manifest.partial.toLocaleString('en-US');$('paletteSwapUnmatched').textContent=manifest.unmatchedRules+' / '+manifest.rules.length;
    for(const [i,row] of swapRows().entries()){const r=manifest.rules[i];row.querySelector('.palette-swap-rule-count').textContent=r.count.toLocaleString('en-US')+' matches · '+r.partial.toLocaleString('en-US')+' partial alpha';}
    $('paletteSwapPlaceholder').hidden=true;$('paletteSwapPreviews').hidden=false;paletteSwapResult={blob,manifest,name};$('paletteSwapJSON').disabled=false;$('paletteSwapExport').disabled=!blob;
    $('paletteSwapResultInfo').textContent=manifest.unchanged.toLocaleString('en-US')+' unchanged pixels.'+(blob?' '+formatBytes(blob.size)+' exact RGBA PNG.':' No replacement PNG generated.')+' Display scale is not exported.';
    $('paletteSwapStatus').textContent=!manifest.matched?'No exact visible RGB matches. No replacement PNG generated; match report available.':!blob?'Exact matches measured. PNG requires local deflate support; match report available.':'Palette swap ready. Download PNG or match report separately.';
  }catch(error){if(paletteSwapRun===controller){clearPaletteSwap();$('paletteSwapStatus').textContent=controller.signal.aborted?'Palette swap cancelled.':error.message||'Palette swap failed.';}}
  finally{
    if(base)base.width=base.height=1;if(activeExportController===controller)activeExportController=null;if(paletteSwapRun===controller)paletteSwapRun=null;
    $('paletteSwapCancel').hidden=true;$('paletteSwapProgress').hidden=true;$('download').disabled=!source||!previewReady||!!activeExportController;updatePaletteSwapPlan();
  }
});
$('paletteSwapExport').addEventListener('click',()=>{
  if(!paletteSwapResult?.blob||paletteSwapRun||!paletteSwapDialog.open)return;
  downloadBlob(paletteSwapResult.blob,safeOutputFilename(paletteSwapResult.name,'png',new Set(),{suffix:'-palette-swap'}));$('paletteSwapStatus').textContent='Downloaded separate palette swap PNG.';
});
$('paletteSwapJSON').addEventListener('click',()=>{
  if(!paletteSwapResult||paletteSwapRun||!paletteSwapDialog.open)return;
  downloadBlob(new Blob([JSON.stringify(paletteSwapResult.manifest,null,2)+'\n'],{type:'application/json'}),safeOutputFilename(paletteSwapResult.name,'png',new Set(),{suffix:'-palette-swap'}).replace(/\.png$/,'.json'));$('paletteSwapStatus').textContent='Downloaded separate exact match report JSON.';
});
const alphaTrimDialog=$('alphaTrimDialog');
let alphaTrimRun=null,alphaTrimResult=null;
function clearAlphaTrim(){
  alphaTrimResult=null;$('alphaTrimExport').disabled=$('alphaTrimJSON').disabled=true;
  for(const id of ['alphaTrimSourcePreview','alphaTrimOutputPreview'])$(id).width=$(id).height=1;
  $('alphaTrimGuide').hidden=true;$('alphaTrimPreviews').hidden=true;$('alphaTrimPlaceholder').hidden=false;
  for(const id of ['alphaTrimDimensions','alphaTrimOrigin','alphaTrimRemoved'])$(id).textContent='—';
  $('alphaTrimResultInfo').textContent='No separate result generated.';
}
function currentAlphaTrimPlan(settings=getSettings()){
  if(!source||!previewReady)throw new Error('Wait for a valid image preview.');
  const t=transformedDimensions(source.width,source.height,settings.geometry),{width,height}=outputDimensions(t.width,t.height,settings.width,settings.outputHeight);
  $('alphaTrimBase').textContent=width+' × '+height+' px';return validateAlphaTrimDimensions(width,height);
}
function updateAlphaTrimPlan(){
  try{
    const p=currentAlphaTrimPlan();
    $('alphaTrimPlan').textContent=p.pixels.toLocaleString('en-US')+' full processed pixels to scan. All nonzero alpha is retained.';
    $('alphaTrimBuild').disabled=!!activeExportController||!supportsAnimatedPNG();
    if(!supportsAnimatedPNG())$('alphaTrimPlan').textContent+=' Local deflate support is unavailable; exact export is disabled.';
  }catch(error){$('alphaTrimPlan').textContent=error.message;$('alphaTrimBuild').disabled=true;}
}
function cancelAlphaTrim(message){alphaTrimRun?.abort(message);alphaTrimRun?.cancelProcessing?.(message);}
function closeAlphaTrim(){cancelAlphaTrim('Alpha trim closed.');clearAlphaTrim();if(alphaTrimDialog.open)alphaTrimDialog.close();}
$('alphaTrimOpen').addEventListener('click',()=>{
  if(!source||!previewReady)return;
  if(activeExportController){$('status').textContent='Finish the current export before opening alpha trim.';return;}
  clearAlphaTrim();$('alphaTrimStatus').textContent='Build a preview to measure the exact alpha bounds.';updateAlphaTrimPlan();alphaTrimDialog.showModal();
});
$('alphaTrimClose').addEventListener('click',closeAlphaTrim);
alphaTrimDialog.addEventListener('cancel',event=>{event.preventDefault();closeAlphaTrim();});
alphaTrimDialog.addEventListener('close',()=>{if(!alphaTrimDialog.open){cancelAlphaTrim('Alpha trim closed.');clearAlphaTrim();}});
$('alphaTrimGuideToggle').addEventListener('change',()=>{$('alphaTrimGuide').hidden=!$('alphaTrimGuideToggle').checked||!alphaTrimResult?.contentRect;});
$('alphaTrimCancel').addEventListener('click',()=>cancelAlphaTrim('Cancelled by user.'));
function drawBoundedAssetPreview(canvas,image){
  const ratio=Math.min(1,384/Math.max(image.width,image.height)),w=Math.max(1,Math.round(image.width*ratio)),h=Math.max(1,Math.round(image.height*ratio)),pixels=new Uint8ClampedArray(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const sy=Math.min(image.height-1,Math.floor((y+.5)*image.height/h)),sx=Math.min(image.width-1,Math.floor((x+.5)*image.width/w)),i=(sy*image.width+sx)*4;
    pixels.set(image.data.subarray(i,i+4),(y*w+x)*4);
  }
  canvas.width=w;canvas.height=h;canvas.getContext('2d').putImageData(new ImageData(pixels,w,h),0,0);
  const frame=canvas.parentElement;
  frame.style.setProperty('--nine-ratio',String(image.width/image.height));
  frame.style.setProperty('--nine-frame-width',Math.max(1,420*Math.min(1,image.width/image.height))+'px');
}
$('alphaTrimBuild').addEventListener('click',async()=>{
  if(activeExportController||!alphaTrimDialog.open)return;
  const settings=getSettings(),image=source,name=sourceName;let plan;
  try{plan=currentAlphaTrimPlan(settings);}catch(error){$('alphaTrimStatus').textContent=error.message;return;}
  clearAlphaTrim();const controller=new AbortController();activeExportController=alphaTrimRun=controller;++exportStatusRevision;
  $('download').disabled=true;updateAlphaTrimPlan();$('alphaTrimCancel').hidden=false;$('alphaTrimProgress').hidden=false;$('alphaTrimProgress').removeAttribute('value');
  $('alphaTrimStatus').textContent='Rendering full-resolution processed base…';let base;
  try{
    const rendered=await renderExportCanvas(image,settings,{signal:controller.signal,onJob:job=>{controller.cancelProcessing=job.cancel;}});
    base=rendered.output;if(base.width!==plan.width||base.height!==plan.height)throw new Error('Processed dimensions changed. Reopen alpha trim.');
    const original=base.getContext('2d').getImageData(0,0,base.width,base.height);base.width=base.height=1;base=null;
    const result=await trimAlphaBounds(original,{signal:controller.signal,onProgress:({stage,completed,total})=>{
      if(alphaTrimRun!==controller||controller.signal.aborted)return;
      $('alphaTrimProgress').value=stage==='scan'?.5*completed/total:.5+.35*completed/total;
      $('alphaTrimStatus').textContent=(stage==='scan'?'Scanning alpha rows':'Copying exact crop rows')+' · '+completed+'/'+total;
    }});
    $('alphaTrimStatus').textContent='Encoding exact lossless RGBA PNG…';
    const blob=await encodeStaticRGBA(result.image,{signal:controller.signal});
    if(controller.signal.aborted||!alphaTrimDialog.open)return;
    const {contentRect,empty}=result,{width,height}=result.image,guide=$('alphaTrimGuide');
    drawBoundedAssetPreview($('alphaTrimSourcePreview'),original);drawBoundedAssetPreview($('alphaTrimOutputPreview'),result.image);
    if(contentRect){guide.style.left=contentRect.x/plan.width*100+'%';guide.style.top=contentRect.y/plan.height*100+'%';guide.style.width=contentRect.width/plan.width*100+'%';guide.style.height=contentRect.height/plan.height*100+'%';}
    guide.hidden=empty||!$('alphaTrimGuideToggle').checked;
    $('alphaTrimSourceLabel').textContent=plan.width+' × '+plan.height+' px';$('alphaTrimOutputLabel').textContent=width+' × '+height+' px';
    $('alphaTrimDimensions').textContent=width+' × '+height+' px';$('alphaTrimOrigin').textContent=empty?'No content':contentRect.x+', '+contentRect.y+' px';
    $('alphaTrimRemoved').textContent=(empty?plan.pixels:plan.pixels-width*height).toLocaleString('en-US')+' px';
    $('alphaTrimPlaceholder').hidden=true;$('alphaTrimPreviews').hidden=false;
    alphaTrimResult={blob,name,manifest:alphaTrimManifest(result),contentRect};$('alphaTrimExport').disabled=$('alphaTrimJSON').disabled=false;
    $('alphaTrimResultInfo').textContent=(empty?'All source alpha is zero. Canonical transparent 1 × 1 PNG.':width+' × '+height+' px exact RGBA crop.')+' '+formatBytes(blob.size)+' · Guides and display scale are not exported.';
    $('alphaTrimStatus').textContent='Alpha trim ready. Download PNG or bounds JSON separately.';
  }catch(error){if(alphaTrimRun===controller){clearAlphaTrim();$('alphaTrimStatus').textContent=controller.signal.aborted?'Alpha trim cancelled.':error.message||'Alpha trim failed.';}}
  finally{
    if(base)base.width=base.height=1;if(activeExportController===controller)activeExportController=null;if(alphaTrimRun===controller)alphaTrimRun=null;
    $('alphaTrimCancel').hidden=true;$('alphaTrimProgress').hidden=true;$('download').disabled=!source||!previewReady||!!activeExportController;updateAlphaTrimPlan();
  }
});
$('alphaTrimExport').addEventListener('click',()=>{
  if(!alphaTrimResult||alphaTrimRun||!alphaTrimDialog.open)return;
  downloadBlob(alphaTrimResult.blob,safeOutputFilename(alphaTrimResult.name,'png',new Set(),{suffix:'-alpha-trim'}));$('alphaTrimStatus').textContent='Downloaded separate trimmed PNG.';
});
$('alphaTrimJSON').addEventListener('click',()=>{
  if(!alphaTrimResult||alphaTrimRun||!alphaTrimDialog.open)return;
  downloadBlob(new Blob([JSON.stringify(alphaTrimResult.manifest,null,2)+'\n'],{type:'application/json'}),safeOutputFilename(alphaTrimResult.name,'png',new Set(),{suffix:'-alpha-trim'}).replace(/\.png$/,'.json'));$('alphaTrimStatus').textContent='Downloaded separate reconstruction bounds JSON.';
});
const nineSliceDialog=$('nineSliceDialog'),nineSliceInputs=['nineSliceLeft','nineSliceRight','nineSliceTop','nineSliceBottom','nineSliceWidth','nineSliceHeight'];
let nineSliceRun=null,nineSliceResult=null;
function clearNineSlice(){
  nineSliceResult=null;$('nineSliceExport').disabled=$('nineSliceJSON').disabled=true;
  for(const id of ['nineSliceSourcePreview','nineSliceOutputPreview'])$(id).width=$(id).height=1;
  $('nineSlicePreviews').hidden=true;$('nineSlicePlaceholder').hidden=false;$('nineSliceResultInfo').textContent='No separate result generated.';
}
function nineSliceBaseDimensions(settings=getSettings()){
  if(!source||!previewReady)throw new Error('Wait for a valid image preview.');
  const t=transformedDimensions(source.width,source.height,settings.geometry);
  return outputDimensions(t.width,t.height,settings.width,settings.outputHeight);
}
function currentNineSlicePlan(settings=getSettings()){
  const {width,height}=nineSliceBaseDimensions(settings);$('nineSliceBase').textContent=width+' × '+height+' px';
  const [left,right,top,bottom,targetWidth,targetHeight]=nineSliceInputs.map(id=>$(id).valueAsNumber);
  return planNineSlice(width,height,{left,right,top,bottom,targetWidth,targetHeight});
}
function updateNineSlicePlan(){
  try{
    const p=currentNineSlicePlan();$('nineSliceDimensions').textContent=p.targetWidth+' × '+p.targetHeight+' px';
    $('nineSlicePlan').textContent='Fixed corners · center '+(p.width-p.left-p.right)+' × '+(p.height-p.top-p.bottom)+' → '+(p.targetWidth-p.left-p.right)+' × '+(p.targetHeight-p.top-p.bottom)+' px · '+p.pixels.toLocaleString('en-US')+' target pixels.';
    $('nineSliceBuild').disabled=!!activeExportController||!supportsAnimatedPNG();
    if(!supportsAnimatedPNG())$('nineSlicePlan').textContent+=' Local deflate support is unavailable; exact export is disabled.';
  }catch(error){$('nineSliceDimensions').textContent='Unavailable';$('nineSlicePlan').textContent=error.message;$('nineSliceBuild').disabled=true;}
  $('nineSliceControls').disabled=!!nineSliceRun;
}
function cancelNineSlice(message){nineSliceRun?.abort(message);nineSliceRun?.cancelProcessing?.(message);}
function closeNineSlice(){cancelNineSlice('Nine-slice closed.');clearNineSlice();if(nineSliceDialog.open)nineSliceDialog.close();}
$('nineSliceOpen').addEventListener('click',()=>{
  if(!source||!previewReady)return;
  if(activeExportController){$('status').textContent='Finish the current export before opening nine-slice.';return;}
  clearNineSlice();const {width,height}=nineSliceBaseDimensions();
  $('nineSliceLeft').value=$('nineSliceRight').value=String(Math.min(4,Math.floor((width-1)/2)));
  $('nineSliceTop').value=$('nineSliceBottom').value=String(Math.min(4,Math.floor((height-1)/2)));
  $('nineSliceWidth').value=String(Math.min(width*2,8192));$('nineSliceHeight').value=String(Math.min(height*2,8192));
  if(Number($('nineSliceWidth').value)*Number($('nineSliceHeight').value)>NINE_SLICE_MAX_PIXELS){$('nineSliceWidth').value=String(width);$('nineSliceHeight').value=String(height);}
  $('nineSliceStatus').textContent='Choose geometry and build the preview.';updateNineSlicePlan();nineSliceDialog.showModal();
});
$('nineSliceClose').addEventListener('click',closeNineSlice);nineSliceDialog.addEventListener('cancel',event=>{event.preventDefault();closeNineSlice();});
nineSliceDialog.addEventListener('close',()=>{if(!nineSliceDialog.open){cancelNineSlice('Nine-slice closed.');clearNineSlice();}});
for(const id of nineSliceInputs)$(id).addEventListener('input',()=>{clearNineSlice();$('nineSliceStatus').textContent='Geometry changed. Build a new preview.';updateNineSlicePlan();});
$('nineSliceGuides').addEventListener('change',()=>$('nineSlicePreviews').classList.toggle('hide-slice-guides',!$('nineSliceGuides').checked));
$('nineSliceCancel').addEventListener('click',()=>cancelNineSlice('Cancelled by user.'));
function drawNineSlicePreview(canvas,image,p){
  const ratio=Math.min(1,384/Math.max(image.width,image.height)),w=Math.max(1,Math.round(image.width*ratio)),h=Math.max(1,Math.round(image.height*ratio)),pixels=new Uint8ClampedArray(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const sy=Math.min(image.height-1,Math.floor((y+.5)*image.height/h)),sx=Math.min(image.width-1,Math.floor((x+.5)*image.width/w)),i=(sy*image.width+sx)*4;
    pixels.set(image.data.subarray(i,i+4),(y*w+x)*4);
  }
  canvas.width=w;canvas.height=h;canvas.getContext('2d').putImageData(new ImageData(pixels,w,h),0,0);
  const frame=canvas.parentElement;
  frame.style.setProperty('--nine-ratio',String(image.width/image.height));
  frame.style.setProperty('--nine-frame-width',Math.max(1,420*Math.min(1,image.width/image.height))+'px');
  frame.style.setProperty('--slice-left',p.left/image.width*100+'%');frame.style.setProperty('--slice-right',p.right/image.width*100+'%');
  frame.style.setProperty('--slice-top',p.top/image.height*100+'%');frame.style.setProperty('--slice-bottom',p.bottom/image.height*100+'%');
}
$('nineSliceBuild').addEventListener('click',async()=>{
  if(activeExportController||!nineSliceDialog.open)return;
  const settings=getSettings(),image=source,name=sourceName;let plan;
  try{plan=currentNineSlicePlan(settings);}catch(error){$('nineSliceStatus').textContent=error.message;return;}
  clearNineSlice();const controller=new AbortController();activeExportController=nineSliceRun=controller;++exportStatusRevision;
  $('download').disabled=true;updateNineSlicePlan();$('nineSliceCancel').hidden=false;$('nineSliceProgress').hidden=false;$('nineSliceProgress').removeAttribute('value');
  $('nineSliceStatus').textContent='Rendering the full-resolution processed base…';let base;
  try{
    const rendered=await renderExportCanvas(image,settings,{signal:controller.signal,onJob:job=>{controller.cancelProcessing=job.cancel;}});
    base=rendered.output;
    if(base.width!==plan.width||base.height!==plan.height)throw new Error('Processed dimensions changed. Reopen nine-slice.');
    const original=base.getContext('2d').getImageData(0,0,base.width,base.height);
    base.width=base.height=1;base=null;
    const result=await buildNineSlicePixels(original,plan,{signal:controller.signal,onProgress:({completed,total})=>{
      if(nineSliceRun!==controller||controller.signal.aborted)return;
      $('nineSliceProgress').value=.85*completed/total;$('nineSliceStatus').textContent='Mapping exact RGBA pixel rows · '+completed+'/'+total;
    }});
    $('nineSliceStatus').textContent='Encoding exact lossless RGBA PNG…';
    const blob=await encodeStaticRGBA(result.image,{signal:controller.signal});
    if(controller.signal.aborted||!nineSliceDialog.open)return;
    drawNineSlicePreview($('nineSliceSourcePreview'),original,plan);drawNineSlicePreview($('nineSliceOutputPreview'),result.image,plan);
    $('nineSliceSourceLabel').textContent=plan.width+' × '+plan.height+' px';$('nineSliceOutputLabel').textContent=plan.targetWidth+' × '+plan.targetHeight+' px';
    $('nineSlicePreviews').classList.toggle('hide-slice-guides',!$('nineSliceGuides').checked);$('nineSlicePreviews').hidden=false;$('nineSlicePlaceholder').hidden=true;
    nineSliceResult={blob,plan,name,manifest:nineSliceManifest(plan)};$('nineSliceExport').disabled=$('nineSliceJSON').disabled=false;
    $('nineSliceResultInfo').textContent=plan.targetWidth+' × '+plan.targetHeight+' px · '+formatBytes(blob.size)+' exact RGBA PNG. Display scale and guides are not exported.';
    $('nineSliceStatus').textContent='Nine-slice result ready. Download PNG or geometry JSON separately.';
  }catch(error){if(nineSliceRun===controller){clearNineSlice();$('nineSliceStatus').textContent=controller.signal.aborted?'Nine-slice cancelled.':error.message||'Nine-slice failed.';}}
  finally{
    if(base)base.width=base.height=1;if(activeExportController===controller)activeExportController=null;if(nineSliceRun===controller)nineSliceRun=null;
    $('nineSliceCancel').hidden=true;$('nineSliceProgress').hidden=true;$('download').disabled=!source||!previewReady||!!activeExportController;updateNineSlicePlan();
  }
});
$('nineSliceExport').addEventListener('click',()=>{
  if(!nineSliceResult||nineSliceRun||!nineSliceDialog.open)return;
  const {blob,plan,name}=nineSliceResult;
  downloadBlob(blob,safeOutputFilename(name,'png',new Set(),{suffix:'-nine-slice-'+plan.targetWidth+'x'+plan.targetHeight}));
  $('nineSliceStatus').textContent='Downloaded separate nine-slice PNG.';
});
$('nineSliceJSON').addEventListener('click',()=>{
  if(!nineSliceResult||nineSliceRun||!nineSliceDialog.open)return;
  const {manifest,plan,name}=nineSliceResult;
  downloadBlob(new Blob([JSON.stringify(manifest,null,2)+'\n'],{type:'application/json'}),safeOutputFilename(name,'png',new Set(),{suffix:'-nine-slice-'+plan.targetWidth+'x'+plan.targetHeight}).replace(/\.png$/,'.json'));
  $('nineSliceStatus').textContent='Downloaded separate nine-slice geometry JSON.';
});
const spriteDialog=$('spriteDialog');
const spriteInputIds=['spriteWidth','spriteHeight','spriteOffsetX','spriteOffsetY','spriteSpacingX','spriteSpacingY'];
let spriteSheet=null,spritePlan=null,spriteName='image',spriteRun=null;

let spritePivotKey=null,spritePivotIndex=0,spritePivotOverrides=new Map(),spritePivotInputValid=true;
function currentSpritePivot(){return spritePivotOverrides.get(spritePivotIndex)||spritePivotPreset(spritePlan.frameWidth,spritePlan.frameHeight,$('spritePivotPreset').value);}
function updateSpritePivotAvailability(){
  const valid=!!spritePlan&&!!spriteSheet&&!!spritePivotKey&&!spriteRun;
  $('spritePivotControls').disabled=!valid;
  $('spritePivotExport').disabled=!valid||!spritePivotInputValid;
  $('spritePivotPrevious').disabled=!valid||spritePivotIndex<=0;
  $('spritePivotNext').disabled=!valid||spritePivotIndex>=spritePlan.count-1;
  $('spritePivotShared').disabled=!valid||!spritePivotOverrides.has(spritePivotIndex);
  $('spritePivotReset').disabled=!valid||spritePivotOverrides.size===0;
}
function updateSpritePivotMarker(){
  if(!spritePlan||!spritePivotKey)return;
  const point=currentSpritePivot(),marker=$('spritePivotMarker'),frame=spritePlan.frames[spritePivotIndex];
  marker.style.left=((point.x+.5)/frame.width*100)+'%';marker.style.top=((point.y+.5)/frame.height*100)+'%';marker.hidden=!spritePivotInputValid;
  $('spritePivotPosition').textContent=`Frame ${frame.index} / ${spritePlan.count} · ${frame.width} × ${frame.height} px · pivot (${point.x}, ${point.y}) · sheet (${frame.x+point.x}, ${frame.y+point.y})`;
  $('spritePivotSummary').textContent=`${spritePlan.count} complete frames · ${spritePivotOverrides.size} individual ${spritePivotOverrides.size===1?'override':'overrides'} · ${spritePlan.count-spritePivotOverrides.size} using shared ${$('spritePivotPreset').selectedOptions[0].textContent.toLowerCase()} anchor`;
  $('spritePivotCanvas').setAttribute('aria-label',`Frame ${frame.index} pivot ${point.x}, ${point.y}; click, tap or use arrow keys`);
  updateSpritePivotAvailability();
}
function renderSpritePivotFrame({resetInputs=true}={}){
  if(!spritePlan||!spriteSheet||!spritePivotKey){updateSpritePivotAvailability();return;}
  const frame=spritePlan.frames[spritePivotIndex];if(!frame)return;
  if(resetInputs){const point=currentSpritePivot();$('spritePivotX').max=frame.width-1;$('spritePivotY').max=frame.height-1;$('spritePivotX').value=point.x;$('spritePivotY').value=point.y;$('spritePivotFrameSelect').value=String(spritePivotIndex);spritePivotInputValid=true;$('spritePivotError').textContent='';}
  if($('spritePivotPanel').open){
    const canvas=$('spritePivotCanvas'),size=animationPreviewSize(frame.width,frame.height);
    canvas.width=size.width;canvas.height=size.height;
    const context=canvas.getContext('2d');context.imageSmoothingEnabled=false;context.clearRect(0,0,canvas.width,canvas.height);
    context.drawImage(spriteSheet,frame.x,frame.y,frame.width,frame.height,0,0,canvas.width,canvas.height);
    const displayWidth=Math.max(1,Math.round(frame.width*256/Math.max(frame.width,frame.height)));
    $('spritePivotFrame').style.width=`min(100%, ${displayWidth}px)`;
  }
  updateSpritePivotMarker();
}
function syncSpritePivotGrid(plan,{close=false}={}){
  const key=plan?spritePivotGridKey(plan):null,changed=key!==spritePivotKey;
  if(changed||close){
    const hadOverrides=spritePivotOverrides.size>0;spritePivotOverrides.clear();spritePivotIndex=0;spritePivotKey=key;spritePivotInputValid=true;
    $('spritePivotError').textContent='';$('spritePivotMarker').hidden=true;
    $('spritePivotFrameSelect').replaceChildren(...(plan?plan.frames.map((frame,i)=>new Option(`Frame ${frame.index} · row ${frame.row+1}, col ${frame.column+1}`,String(i))):[]));
    if(hadOverrides&&!close)$('spritePivotStatus').textContent='Frame grid changed; old individual pivot overrides were cleared.';
    else if(close||!key)$('spritePivotStatus').textContent='Pivot edits stay only in this sprite tool. Changing the grid clears old overrides.';
  }
  if(close){$('spritePivotPanel').open=false;$('spritePivotPreset').value='center';$('spritePivotCanvas').width=$('spritePivotCanvas').height=1;}
  if(plan)renderSpritePivotFrame();
  else{$('spritePivotPosition').textContent='Choose a valid frame grid.';$('spritePivotSummary').textContent='Choose a valid complete-frame grid.';$('spritePivotCanvas').width=$('spritePivotCanvas').height=1;updateSpritePivotAvailability();}
}
function setSpritePivotPoint(point,{syncInputs=true}={}){
  if(!spritePlan||!spritePivotKey||spriteRun)return;
  try{
    const validated=validateSpritePivot(spritePlan.frameWidth,spritePlan.frameHeight,point);spritePivotOverrides.set(spritePivotIndex,validated);spritePivotInputValid=true;$('spritePivotError').textContent='';
    if(syncInputs){$('spritePivotX').value=validated.x;$('spritePivotY').value=validated.y;}
    $('spritePivotStatus').textContent='Individual pivot updated. Export separate JSON when ready.';updateSpritePivotMarker();
  }catch(error){spritePivotInputValid=false;$('spritePivotError').textContent=error.message;updateSpritePivotMarker();}
}
function selectSpritePivotFrame(index){
  if(!spritePlan||!Number.isInteger(index)||index<0||index>=spritePlan.count||spriteRun)return;
  spritePivotIndex=index;renderSpritePivotFrame();
}
$('spritePivotPanel').addEventListener('toggle',()=>{if($('spritePivotPanel').open){stopSpriteAnimation('Preview paused for frame pivots.');renderSpritePivotFrame();}});
$('spritePivotPreset').addEventListener('change',()=>{if(spritePlan&&!spriteRun){$('spritePivotStatus').textContent='Shared anchor updated; individual frame overrides stay unchanged.';renderSpritePivotFrame();}});
$('spritePivotFrameSelect').addEventListener('change',()=>selectSpritePivotFrame(Number($('spritePivotFrameSelect').value)));
$('spritePivotPrevious').addEventListener('click',()=>selectSpritePivotFrame(spritePivotIndex-1));
$('spritePivotNext').addEventListener('click',()=>selectSpritePivotFrame(spritePivotIndex+1));
for(const id of ['spritePivotX','spritePivotY'])$(id).addEventListener('input',()=>setSpritePivotPoint({x:$('spritePivotX').value===''?NaN:Number($('spritePivotX').value),y:$('spritePivotY').value===''?NaN:Number($('spritePivotY').value)},{syncInputs:false}));
$('spritePivotShared').addEventListener('click',()=>{if(spritePlan&&!spriteRun){spritePivotOverrides.delete(spritePivotIndex);$('spritePivotStatus').textContent='Selected frame now uses the shared anchor.';renderSpritePivotFrame();}});
$('spritePivotReset').addEventListener('click',()=>{if(spritePlan&&!spriteRun){spritePivotOverrides.clear();$('spritePivotStatus').textContent='All individual overrides cleared; every frame uses the shared anchor.';renderSpritePivotFrame();}});
$('spritePivotCanvas').addEventListener('pointerdown',event=>{
  if(!spritePlan||spriteRun||event.button!==0)return;
  event.preventDefault();$('spritePivotCanvas').focus({preventScroll:true});
  setSpritePivotPoint(spritePivotFromPointer(spritePlan.frameWidth,spritePlan.frameHeight,event.clientX,event.clientY,$('spritePivotCanvas').getBoundingClientRect()));
});
$('spritePivotCanvas').addEventListener('keydown',event=>{
  const offsets={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
  if(!spritePlan||spriteRun||!offsets[event.key])return;event.preventDefault();setSpritePivotPoint(spritePivotNudge(spritePlan.frameWidth,spritePlan.frameHeight,currentSpritePivot(),...offsets[event.key]));
});
$('spritePivotExport').addEventListener('click',()=>{
  if(!spritePlan||!spritePivotKey||spriteRun||!spritePivotInputValid)return;
  try{
    const report=spritePivotManifest(spritePlan,{preset:$('spritePivotPreset').value,overrides:[...spritePivotOverrides].map(([frameIndex,point])=>({frameIndex,...point}))});
    const filename=safeOutputFilename(spriteName,'png').replace(/\.png$/i,'-sprite-pivots.json');
    downloadBlob(new Blob([JSON.stringify(report,null,2)+'\n'],{type:'application/json'}),filename);
    $('spritePivotStatus').textContent=`Exported separate pivots JSON for ${report.frames.length} complete frames. ZIP/APNG settings unchanged.`;
  }catch(error){$('spritePivotStatus').textContent=error.message;}
});
let spriteHitboxKey=null,spriteHitboxIndex=0,spriteHitboxOverrides=new Map(),spriteHitboxInputValid=true,spriteHitboxDrag=null;
function currentSpriteHitbox(){return spriteHitboxOverrides.has(spriteHitboxIndex)?spriteHitboxOverrides.get(spriteHitboxIndex):sharedSpriteHitbox(spritePlan.frameWidth,spritePlan.frameHeight,$('spriteHitboxPreset').value);}
function updateSpriteHitboxAvailability(){
  const valid=!!spritePlan&&!!spriteSheet&&!!spriteHitboxKey&&!spriteRun;
  $('spriteHitboxControls').disabled=!valid;$('spriteHitboxExport').disabled=!valid||!spriteHitboxInputValid||!!spriteHitboxDrag;
  $('spriteHitboxPrevious').disabled=!valid||spriteHitboxIndex<=0;$('spriteHitboxNext').disabled=!valid||spriteHitboxIndex>=spritePlan.count-1;
  $('spriteHitboxShared').disabled=!valid||(!spriteHitboxOverrides.has(spriteHitboxIndex)&&spriteHitboxInputValid);$('spriteHitboxReset').disabled=!valid||spriteHitboxOverrides.size===0;
}
function updateSpriteHitboxOverlay(){
  if(!spritePlan||!spriteHitboxKey)return;
  const box=currentSpriteHitbox(),overlay=$('spriteHitboxOverlay'),frame=spritePlan.frames[spriteHitboxIndex];
  overlay.hidden=!spriteHitboxInputValid||!box;
  if(box){overlay.style.left=(box.x/frame.width*100)+'%';overlay.style.top=(box.y/frame.height*100)+'%';overlay.style.width=(box.width/frame.width*100)+'%';overlay.style.height=(box.height/frame.height*100)+'%';}
  $('spriteHitboxPosition').textContent=`Frame ${frame.index} / ${spritePlan.count} · ${frame.width} × ${frame.height} px · ${box?`box (${box.x}, ${box.y}) ${box.width} × ${box.height} px · sheet (${frame.x+box.x}, ${frame.y+box.y})`:'no hitbox'}`;
  const manuallyNone=[...spriteHitboxOverrides.values()].filter(v=>v===null).length,manualRects=spriteHitboxOverrides.size-manuallyNone;
  $('spriteHitboxSummary').textContent=`${spritePlan.count} complete frames · ${manualRects} individual ${manualRects===1?'rectangle':'rectangles'} · ${manuallyNone} explicit no-hitbox · ${spritePlan.count-spriteHitboxOverrides.size} using shared ${$('spriteHitboxPreset').selectedOptions[0].textContent.toLowerCase()} default`;
  $('spriteHitboxCanvas').setAttribute('aria-label',`Frame ${frame.index}, ${box?`hitbox x ${box.x}, y ${box.y}, width ${box.width}, height ${box.height}`:'no hitbox'}; drag, tap or use keyboard`);
  updateSpriteHitboxAvailability();
}
function renderSpriteHitboxFrame({resetInputs=true}={}){
  if(!spritePlan||!spriteSheet||!spriteHitboxKey){updateSpriteHitboxAvailability();return;}
  const frame=spritePlan.frames[spriteHitboxIndex];if(!frame)return;
  if(resetInputs){const box=currentSpriteHitbox()||{x:0,y:0,width:1,height:1};for(const [id,value,max] of [['X',box.x,frame.width-1],['Y',box.y,frame.height-1],['Width',box.width,frame.width],['Height',box.height,frame.height]]){$('spriteHitbox'+id).max=max;$('spriteHitbox'+id).value=value;}
    $('spriteHitboxFrameSelect').value=String(spriteHitboxIndex);spriteHitboxInputValid=true;$('spriteHitboxError').textContent='';}
  if($('spriteHitboxPanel').open){
    const canvas=$('spriteHitboxCanvas'),size=animationPreviewSize(frame.width,frame.height);canvas.width=size.width;canvas.height=size.height;
    const ctx=canvas.getContext('2d');ctx.imageSmoothingEnabled=false;ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(spriteSheet,frame.x,frame.y,frame.width,frame.height,0,0,canvas.width,canvas.height);
    const displayWidth=Math.max(1,Math.round(frame.width*256/Math.max(frame.width,frame.height)));$('spriteHitboxFrame').style.width=`min(100%, ${displayWidth}px)`;
  }
  updateSpriteHitboxOverlay();
}
function syncSpriteHitboxGrid(plan,{close=false}={}){
  const key=plan?spritePivotGridKey(plan):null,changed=key!==spriteHitboxKey;
  if(changed||close){
    const had=spriteHitboxOverrides.size>0;spriteHitboxOverrides.clear();spriteHitboxIndex=0;spriteHitboxKey=key;spriteHitboxInputValid=true;spriteHitboxDrag=null;
    $('spriteHitboxError').textContent='';$('spriteHitboxOverlay').hidden=true;
    $('spriteHitboxFrameSelect').replaceChildren(...(plan?plan.frames.map((frame,i)=>new Option(`Frame ${frame.index} · row ${frame.row+1}, col ${frame.column+1}`,String(i))):[]));
    if(had&&!close)$('spriteHitboxStatus').textContent='Frame grid changed; old individual hitbox overrides were cleared.';
    else if(close||!key)$('spriteHitboxStatus').textContent='Manual hitboxes are local to this sprite tool. Grid changes clear old overrides.';
  }
  if(close){$('spriteHitboxPanel').open=false;$('spriteHitboxPreset').value='none';$('spriteHitboxCanvas').width=$('spriteHitboxCanvas').height=1;}
  if(plan)renderSpriteHitboxFrame();else{$('spriteHitboxPosition').textContent='Choose a valid frame grid.';$('spriteHitboxSummary').textContent='Choose a valid complete-frame grid.';$('spriteHitboxCanvas').width=$('spriteHitboxCanvas').height=1;updateSpriteHitboxAvailability();}
}
function setSpriteHitbox(rect,{syncInputs=true}={}){
  if(!spritePlan||!spriteHitboxKey||spriteRun)return;
  try{
    const valid=validateSpriteHitbox(spritePlan.frameWidth,spritePlan.frameHeight,rect);spriteHitboxOverrides.set(spriteHitboxIndex,valid);spriteHitboxInputValid=true;$('spriteHitboxError').textContent='';
    if(syncInputs){const box=valid||{x:0,y:0,width:1,height:1};for(const [id,value] of [['X',box.x],['Y',box.y],['Width',box.width],['Height',box.height]])$('spriteHitbox'+id).value=value;}
    $('spriteHitboxStatus').textContent=valid?'Individual rectangle updated. Export separate JSON when ready.':'Selected frame explicitly has no hitbox.';updateSpriteHitboxOverlay();
  }catch(error){spriteHitboxInputValid=false;$('spriteHitboxError').textContent=error.message;updateSpriteHitboxOverlay();}
}
function selectSpriteHitboxFrame(index){if(spritePlan&&Number.isInteger(index)&&index>=0&&index<spritePlan.count&&!spriteRun&&!spriteHitboxDrag){spriteHitboxIndex=index;renderSpriteHitboxFrame();}}
$('spriteHitboxPanel').addEventListener('toggle',()=>{if($('spriteHitboxPanel').open){stopSpriteAnimation('Preview paused for frame hitboxes.');renderSpriteHitboxFrame();}});
$('spriteHitboxPreset').addEventListener('change',()=>{if(spritePlan&&!spriteRun){$('spriteHitboxStatus').textContent='Shared default updated; individual rectangle and no-hitbox overrides remain unchanged.';renderSpriteHitboxFrame();}});
$('spriteHitboxFrameSelect').addEventListener('change',()=>selectSpriteHitboxFrame(Number($('spriteHitboxFrameSelect').value)));
$('spriteHitboxPrevious').addEventListener('click',()=>selectSpriteHitboxFrame(spriteHitboxIndex-1));$('spriteHitboxNext').addEventListener('click',()=>selectSpriteHitboxFrame(spriteHitboxIndex+1));
for(const id of ['X','Y','Width','Height'])$('spriteHitbox'+id).addEventListener('input',()=>{
  const number=id=>$('spriteHitbox'+id).value===''?NaN:Number($('spriteHitbox'+id).value);
  setSpriteHitbox({x:number('X'),y:number('Y'),width:number('Width'),height:number('Height')},{syncInputs:false});
});
$('spriteHitboxFull').addEventListener('click',()=>{if(spritePlan)setSpriteHitbox({x:0,y:0,width:spritePlan.frameWidth,height:spritePlan.frameHeight});});
$('spriteHitboxNone').addEventListener('click',()=>setSpriteHitbox(null));
$('spriteHitboxShared').addEventListener('click',()=>{if(spritePlan&&!spriteRun){spriteHitboxOverrides.delete(spriteHitboxIndex);$('spriteHitboxStatus').textContent='Selected frame now uses the shared default.';renderSpriteHitboxFrame();}});
$('spriteHitboxReset').addEventListener('click',()=>{if(spritePlan&&!spriteRun){spriteHitboxOverrides.clear();$('spriteHitboxStatus').textContent='All individual hitbox overrides cleared.';renderSpriteHitboxFrame();}});
function hitboxPointerCell(event){return spritePivotFromPointer(spritePlan.frameWidth,spritePlan.frameHeight,event.clientX,event.clientY,$('spriteHitboxCanvas').getBoundingClientRect());}
$('spriteHitboxCanvas').addEventListener('pointerdown',event=>{
  if(!spritePlan||spriteRun||event.button!==0||spriteHitboxDrag)return;
  event.preventDefault();const canvas=$('spriteHitboxCanvas');canvas.focus({preventScroll:true});
  const start=hitboxPointerCell(event);spriteHitboxDrag={pointerId:event.pointerId,start,frameIndex:spriteHitboxIndex,had:spriteHitboxOverrides.has(spriteHitboxIndex),previous:spriteHitboxOverrides.get(spriteHitboxIndex)};
  canvas.setPointerCapture(event.pointerId);setSpriteHitbox(spriteHitboxFromCells(spritePlan.frameWidth,spritePlan.frameHeight,start,start));
});
$('spriteHitboxCanvas').addEventListener('pointermove',event=>{
  if(!spritePlan||spriteRun||spriteHitboxDrag?.pointerId!==event.pointerId)return;
  event.preventDefault();setSpriteHitbox(spriteHitboxFromCells(spritePlan.frameWidth,spritePlan.frameHeight,spriteHitboxDrag.start,hitboxPointerCell(event)));
});
$('spriteHitboxCanvas').addEventListener('pointerup',event=>{
  if(!spritePlan||spriteHitboxDrag?.pointerId!==event.pointerId)return;
  const start=spriteHitboxDrag.start;spriteHitboxDrag=null;setSpriteHitbox(spriteHitboxFromCells(spritePlan.frameWidth,spritePlan.frameHeight,start,hitboxPointerCell(event)));
  const canvas=$('spriteHitboxCanvas');if(canvas.hasPointerCapture(event.pointerId))canvas.releasePointerCapture(event.pointerId);
});
function cancelSpriteHitboxDrag(event){
  if(spriteHitboxDrag?.pointerId!==event.pointerId)return;const drag=spriteHitboxDrag;spriteHitboxDrag=null;
  if(drag.had)spriteHitboxOverrides.set(drag.frameIndex,drag.previous);else spriteHitboxOverrides.delete(drag.frameIndex);
  $('spriteHitboxStatus').textContent='Rectangle drag cancelled; previous state restored.';renderSpriteHitboxFrame();
}
$('spriteHitboxCanvas').addEventListener('pointercancel',cancelSpriteHitboxDrag);$('spriteHitboxCanvas').addEventListener('lostpointercapture',cancelSpriteHitboxDrag);
$('spriteHitboxCanvas').addEventListener('keydown',event=>{
  const offsets={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
  if(!spritePlan||spriteRun||!offsets[event.key]||!currentSpriteHitbox())return;
  event.preventDefault();setSpriteHitbox(spriteHitboxNudge(spritePlan.frameWidth,spritePlan.frameHeight,currentSpriteHitbox(),...offsets[event.key],event.shiftKey?'resize':'move'));
});
$('spriteHitboxExport').addEventListener('click',()=>{
  if(!spritePlan||!spriteHitboxKey||spriteRun||!spriteHitboxInputValid)return;
  try{const report=spriteHitboxManifest(spritePlan,{preset:$('spriteHitboxPreset').value,overrides:[...spriteHitboxOverrides].map(([frameIndex,hitbox])=>({frameIndex,hitbox}))});
    const filename=safeOutputFilename(spriteName,'png').replace(/\.png$/i,'-sprite-hitboxes.json');downloadBlob(new Blob([JSON.stringify(report,null,2)+'\n'],{type:'application/json'}),filename);
    $('spriteHitboxStatus').textContent=`Exported separate hitboxes JSON for ${report.frames.length} complete frames. Sprite images and pivots unchanged.`;
  }catch(error){$('spriteHitboxStatus').textContent=error.message;}
});
let animationRange=null,animationFrame=1,animationRaf=null,animationTime=null,animationSequence=[],animationSequenceIndex=0;
const animatedPngSupported=supportsAnimatedPNG();
function getApngSettings(){
  if(!animatedPngSupported)throw new Error('Animated PNG export is unavailable in this browser. Use PNG frames + JSON instead.');
  if(!spritePlan||!animationRange||!spriteSheet)throw new Error('Choose a valid sprite grid and frame range.');
  const plays=$('apngPlays').value.trim();
  if(!plays)throw new Error('Enter 0 for forever or 1–99 plays.');
  return validateAnimatedPNG({width:spritePlan.frameWidth,height:spritePlan.frameHeight,
    frameCount:animationSequence.length,fps:animationRange.fps,plays:Number(plays)});
}
function updateApngControls(){
  let message,enabled=false;
  try{
    const settings=getApngSettings();
    message=`Frames ${animationRange.start}–${animationRange.end} · ${animationRange.order==='forward'?'':animationRange.order+' · ' }${settings.frameCount} frames · ${settings.width} × ${settings.height} px · ${settings.fps} fps · ${settings.plays===0?'plays forever':settings.plays+' play'+(settings.plays===1?'':'s')}.`;
    enabled=!spriteRun;
  }catch(error){message=error.message;}
  if($('apngSummary').textContent!==message)$('apngSummary').textContent=message;
  $('apngExport').disabled=!enabled;
}
$('apngPlays').addEventListener('input',updateApngControls);
$('apngExport').addEventListener('click',async()=>{
  if(spriteRun)return;
  let settings;
  try{settings=getApngSettings();}catch(error){$('apngStatus').textContent=error.message;return;}
  const sheet=spriteSheet,plan=spritePlan,sequence=[...animationSequence],order=animationRange.order,controller=new AbortController();
  stopSpriteAnimation('Preview paused for animated PNG export.');
  spriteRun=controller;
  $('spriteControls').disabled=true;$('spriteAnimationControls').disabled=true;$('spriteExport').disabled=true;
  updateAnimationButtons();
  $('spriteCancel').hidden=false;$('spriteProgress').hidden=false;$('spriteProgress').value=0;
  $('apngStatus').textContent='';
  $('spriteStatus').textContent='Encoding animated PNG…';
  try{
    const context=sheet.getContext('2d');
    if(!context)throw new Error('Could not read full-resolution sprite pixels.');
    const blob=await encodeAnimatedPNG(settings,{signal:controller.signal,readFrame:index=>{
      const frame=plan.frames[sequence[index]-1];
      return context.getImageData(frame.x,frame.y,frame.width,frame.height);
    },onProgress:({completed,total})=>{
      if(spriteRun!==controller||controller.signal.aborted)return;
      $('spriteProgress').value=completed/total;
      $('spriteStatus').textContent=`Encoding animated PNG · ${completed}/${total}`;
    }});
    if(spriteRun!==controller||controller.signal.aborted)return;
    downloadBlob(blob,safeOutputFilename(spriteName,'png',new Set(),{suffix:order==='forward'?'-animation':'-animation-'+order}));
    $('apngStatus').textContent=`Last APNG export: ${settings.frameCount} frames · ${settings.fps} fps · ${formatBytes(blob.size)}.`;
    $('spriteStatus').textContent='Animated PNG exported.';
  }catch(error){
    if(spriteRun===controller){
      $('apngStatus').textContent=controller.signal.aborted?'Animated PNG export cancelled.':error.message;
      $('spriteStatus').textContent=$('apngStatus').textContent;
    }
  }finally{
    if(spriteRun===controller){
      spriteRun=null;$('spriteControls').disabled=false;$('spriteAnimationControls').disabled=!spritePlan;
      $('spriteCancel').hidden=true;$('spriteProgress').hidden=true;$('spriteExport').disabled=!spritePlan;
      updateAnimationButtons();
    }
  }
});

function clearSpriteTrimInfo(){
  delete $('spriteTrimInfo').dataset.frame;
  $('spriteTrimInfo').textContent='Select a frame to measure its retained content.';
}
function updateSpriteTrimChoice(){
  const trim=$('spriteTrim').checked;
  $('spriteTrimHint').textContent=trim?'Trim v2 retains every nonzero-alpha pixel and records its offset inside the original frame. Empty cells become a 1 × 1 transparent PNG. Grid and animation stay at original size.':'Default v1 exports complete frames, including transparent padding. Trim is optional.';
  $('spriteExport').textContent=trim?'↓ Trim PNG frames + JSON':'↓ PNG frames + JSON';
}
$('spriteTrim').addEventListener('change',updateSpriteTrimChoice);
$('spriteTrimInspect').addEventListener('click',()=>{
  if(!spritePlan||!spriteSheet||!animationRange||spriteRun)return;
  stopSpriteAnimation('Preview paused for measurement.');
  const frame=spritePlan.frames[animationFrame-1];
  if(!frame)return;
  try{
    const bounds=spriteContentBounds(spriteSheet.getContext('2d'),frame);
    $('spriteTrimInfo').dataset.frame=String(animationFrame);
    $('spriteTrimInfo').textContent=bounds?`Frame ${animationFrame}: ${frame.width} × ${frame.height} → ${bounds.width} × ${bounds.height} px · offset (${bounds.x}, ${bounds.y}).`:`Frame ${animationFrame}: fully transparent · 1 × 1 PNG placeholder.`;
  }catch(error){clearSpriteTrimInfo();$('spriteTrimInfo').textContent=error.message;}
});

const animationInputIds=['animationStart','animationEnd','animationFps','animationLoop','animationOrder'];

let spriteDuplicateReport=null,spriteDuplicateRun=null,spriteDuplicateKey=null,spriteDuplicateGridError='Choose a valid complete-frame grid.';
function updateSpriteDuplicateAvailability(){
  let reason='';
  if(!spritePlan||!spriteSheet)reason='Choose a valid complete-frame grid.';
  else if(!supportsSpriteDuplicateHash())reason='Local SHA-256 is unavailable; use a supported secure HTTPS or localhost browser.';
  else reason=spriteDuplicateGridError;
  $('spriteDuplicateScan').disabled=!!reason||!!spriteRun;
  $('spriteDuplicateExport').disabled=!spriteDuplicateReport||!!spriteRun;
  if(reason&&!spriteDuplicateRun&&!spriteDuplicateReport)$('spriteDuplicateStatus').textContent=reason;
}
function clearSpriteDuplicateReport(){
  spriteDuplicateReport=null;$('spriteDuplicateResults').hidden=true;$('spriteDuplicateGroups').replaceChildren();$('spriteDuplicateExport').disabled=true;
}
function syncSpriteDuplicateGrid(plan,{close=false}={}){
  const key=plan?spritePivotGridKey(plan):null;
  if(close||key!==spriteDuplicateKey){
    const had=!!spriteDuplicateReport||!!spriteDuplicateRun;
    spriteDuplicateRun?.abort('Frame grid changed.');clearSpriteDuplicateReport();spriteDuplicateKey=key;
    spriteDuplicateGridError='';if(plan){try{validateSpriteDuplicatePlan(plan);}catch(error){spriteDuplicateGridError=error.message;}}
    $('spriteDuplicateStatus').textContent=key?(had?'Frame grid changed; old report cleared. Scan the new grid.':'Scan the complete original frames when ready.'):'Choose a valid complete-frame grid.';
  }
  if(close){spriteDuplicateRun=null;$('spriteDuplicatePanel').open=false;$('spriteDuplicateCancel').hidden=true;$('spriteDuplicateProgress').hidden=true;}
  updateSpriteDuplicateAvailability();
}
function showSpriteDuplicateReport(report){
  $('spriteDuplicateUnique').textContent=String(report.uniqueCount);$('spriteDuplicateCount').textContent=String(report.duplicateCount);$('spriteDuplicateBytes').textContent=formatBytes(report.estimatedAvoidableRawBytes);
  const groups=report.groups.filter(g=>g.members.length>1),items=groups.slice(0,64).map(group=>{
    const row=document.createElement('li'),label=document.createElement('strong'),members=document.createElement('span'),thumb=document.createElement('canvas'),copy=document.createElement('div');
    const frame=report.frames[group.representativeIndex].rect,scale=Math.min(8,48/Math.max(frame.width,frame.height));
    thumb.width=Math.max(1,Math.round(frame.width*scale));thumb.height=Math.max(1,Math.round(frame.height*scale));thumb.setAttribute('aria-hidden','true');
    const context=thumb.getContext('2d');if(context&&spriteSheet){context.imageSmoothingEnabled=false;context.drawImage(spriteSheet,frame.x,frame.y,frame.width,frame.height,0,0,thumb.width,thumb.height);}
    label.textContent=`Frame ${group.representativeNumber} · ${group.members.length} identical cells`;
    members.textContent=group.members.slice(0,16).map(i=>i+1).join(', ')+(group.members.length>16?` · ${group.members.length-16} more in JSON`:'' );copy.append(label,members);row.classList.add('sprite-duplicate-group');row.append(thumb,copy);return row;
  });
  if(!groups.length){const row=document.createElement('li');row.textContent='No identical complete frames.';items.push(row);}
  else if(groups.length>64){const row=document.createElement('li');row.textContent=`${groups.length-64} more duplicate groups in JSON.`;items.push(row);}
  $('spriteDuplicateGroups').replaceChildren(...items);$('spriteDuplicateResults').hidden=false;
}
$('spriteDuplicatePanel').addEventListener('toggle',()=>{if($('spriteDuplicatePanel').open){stopSpriteAnimation('Preview paused for duplicate frame analysis.');updateSpriteDuplicateAvailability();}else spriteDuplicateRun?.abort('Duplicate scan panel closed.');});
$('spriteDuplicateCancel').addEventListener('click',()=>spriteDuplicateRun?.abort('Cancelled by user.'));
$('spriteDuplicateScan').addEventListener('click',async()=>{
  if(spriteRun||!spritePlan||!spriteSheet)return;
  const plan=spritePlan,sheet=spriteSheet,key=spriteDuplicateKey,controller=new AbortController();
  try{validateSpriteDuplicatePlan(plan);if(!supportsSpriteDuplicateHash())throw new Error('Local SHA-256 is unavailable.');}catch(error){$('spriteDuplicateStatus').textContent=error.message;return;}
  stopSpriteAnimation('Preview paused for duplicate frame analysis.');clearSpriteDuplicateReport();spriteRun=spriteDuplicateRun=controller;
  $('spriteControls').disabled=true;$('spriteAnimationControls').disabled=true;$('spriteExport').disabled=true;
  $('spriteDuplicateCancel').hidden=false;$('spriteDuplicateProgress').hidden=false;$('spriteDuplicateProgress').value=0;$('spriteDuplicateStatus').textContent='Scanning exact complete-frame pixels…';updateAnimationButtons();
  try{
    const context=sheet.getContext('2d');if(!context)throw new Error('Could not read full-resolution complete frames.');
    const report=await reportSpriteDuplicates(plan,{signal:controller.signal,readFrame:frame=>context.getImageData(frame.x,frame.y,frame.width,frame.height),onProgress:({completed,total})=>{
      if(spriteDuplicateRun!==controller||controller.signal.aborted)return;
      $('spriteDuplicateProgress').value=completed/total;$('spriteDuplicateStatus').textContent=`Scanning complete frames · ${completed}/${total}`;
    }});
    if(spriteDuplicateRun!==controller||controller.signal.aborted||key!==spriteDuplicateKey)return;
    spriteDuplicateReport=report;showSpriteDuplicateReport(report);$('spriteDuplicateStatus').textContent=`Scanned ${report.frameCount} complete frames · ${report.uniqueCount} unique · ${report.duplicateCount} duplicates. No archive changes.`;
  }catch(error){if(spriteDuplicateRun===controller&&key===spriteDuplicateKey)$('spriteDuplicateStatus').textContent=controller.signal.aborted?'Duplicate frame scan cancelled.':error.message;}
  finally{if(spriteRun===controller){spriteRun=null;spriteDuplicateRun=null;$('spriteControls').disabled=false;$('spriteAnimationControls').disabled=!spritePlan;$('spriteExport').disabled=!spritePlan;$('spriteDuplicateCancel').hidden=true;$('spriteDuplicateProgress').hidden=true;updateAnimationButtons();}}
});
$('spriteDuplicateExport').addEventListener('click',()=>{
  if(spriteRun||!spriteDuplicateReport)return;
  downloadBlob(new Blob([JSON.stringify(spriteDuplicateReport,null,2)+'\n'],{type:'application/json'}),safeOutputFilename(spriteName,'png',new Set(),{suffix:'-sprite-duplicates'}).replace(/\.png$/i,'.json'));
  $('spriteDuplicateStatus').textContent=`Exported separate exact duplicate report for ${spriteDuplicateReport.frameCount} complete frames. No archive changes.`;
});

function updateAnimationButtons() {
  const playing=animationRaf!==null,ready=!!animationRange&&animationSequence.length>0&&!!spritePlan&&!!spriteSheet&&!spriteRun;
  $('animationPlay').textContent=playing?'Ⅱ Pause':'▶ Play';
  $('animationPlay').setAttribute('aria-pressed',String(playing));
  $('animationPlay').disabled=!ready||animationSequence.length<=1;
  $('animationPrevious').disabled=!ready||animationSequenceIndex<=0;
  $('animationNext').disabled=!ready||animationSequenceIndex>=animationSequence.length-1;
  $('animationSeek').disabled=!ready||animationSequence.length<=1;
  $('spriteTrimInspect').disabled=!ready;
  updateApngControls();
  updateSpritePivotAvailability();
  updateSpriteHitboxAvailability();
  updateSpriteDuplicateAvailability();
}
function stopSpriteAnimation(message) {
  if(animationRaf!==null)cancelAnimationFrame(animationRaf);
  animationRaf=null;animationTime=null;
  updateAnimationButtons();
  if(message)$('animationStatus').textContent=message;
}
function resetSpriteAnimation() {
  stopSpriteAnimation();
  animationRange=null;animationFrame=1;animationSequence=[];animationSequenceIndex=0;clearSpriteTrimInfo();
  $('spriteAnimationControls').disabled=true;
  $('animationCanvas').width=$('animationCanvas').height=1;
  $('animationPosition').textContent='Frame —';
  $('animationDimensions').textContent='';
  $('animationStatus').textContent='Choose a valid frame grid to preview.';
  updateAnimationButtons();
}
function drawAnimationFrame() {
  if(!spritePlan||!spriteSheet||!animationRange||!animationSequence.length)return;
  animationFrame=animationSequence[animationSequenceIndex];
  const frame=spritePlan.frames[animationFrame-1];
  if(!frame)return;
  const canvas=$('animationCanvas'),size=animationPreviewSize(frame.width,frame.height);
  if(canvas.width!==size.width||canvas.height!==size.height){canvas.width=size.width;canvas.height=size.height;}
  const context=canvas.getContext('2d');
  if(!context)return;
  context.imageSmoothingEnabled=false;
  context.clearRect(0,0,canvas.width,canvas.height);
  context.drawImage(spriteSheet,frame.x,frame.y,frame.width,frame.height,0,0,canvas.width,canvas.height);
  $('animationPosition').textContent=`Frame ${animationFrame} / ${spritePlan.count} · row ${frame.row+1}, column ${frame.column+1}${animationRange.order==='forward'?'':' · sequence '+(animationSequenceIndex+1)+'/'+animationSequence.length}`;
  $('animationDimensions').textContent=`${frame.width} × ${frame.height} px${size.reduced?' · reduced for preview':''}`;
  $('animationSeek').value=animationRange.order==='forward'?animationFrame:animationSequenceIndex+1;
  if($('spriteTrimInfo').dataset.frame&&Number($('spriteTrimInfo').dataset.frame)!==animationFrame)clearSpriteTrimInfo();
  $('animationCanvas').setAttribute('aria-label',`Sprite frame ${animationFrame} of ${spritePlan.count}`);
  updateAnimationButtons();
}
function readSpriteAnimationRange({reset=false,resetOrder=false}={}) {
  stopSpriteAnimation();
  if(!spritePlan||!spriteSheet){resetSpriteAnimation();return;}
  const count=spritePlan.count;
  if(reset){
    $('animationStart').value=1;$('animationEnd').value=count;
    for(const id of ['animationStart','animationEnd','animationSeek'])$(id).max=count;
    animationFrame=1;animationSequenceIndex=0;
  }
  $('spriteAnimationControls').disabled=!!spriteRun;
  $('animationFpsLabel').textContent=$('animationFps').value+' fps';
  try {
    const previous=animationSequence,previousIndex=animationSequenceIndex,previousFrame=animationFrame;
    animationRange={...validateAnimationRange(count,{
      start:Number($('animationStart').value),end:Number($('animationEnd').value),
      fps:Number($('animationFps').value),loop:$('animationLoop').checked
    }),order:$('animationOrder').value};
    animationSequence=spritePlaybackSequence(count,animationRange);
    if(reset||resetOrder)animationSequenceIndex=0;
    else if(previous.length===animationSequence.length&&previous.every((v,i)=>v===animationSequence[i]))animationSequenceIndex=Math.min(previousIndex,animationSequence.length-1);
    else if(animationSequence.includes(previousFrame))animationSequenceIndex=animationSequence.indexOf(previousFrame);
    else animationSequenceIndex=animationRange.order==='forward'?Math.max(0,Math.min(animationSequence.length-1,previousFrame-animationRange.start)):0;
    const forward=animationRange.order==='forward';
    $('animationSeekLabel').textContent=forward?'Frame position':'Sequence position';
    $('animationSeek').min=forward?animationRange.start:1;$('animationSeek').max=forward?animationRange.end:animationSequence.length;
    $('animationStatus').textContent=animationSequence.length===1?'Single frame selected.':animationRange.order==='ping-pong'?'Ready. Play forward then backward through interior frames; endpoints occur once per cycle.':'Ready. Play a silent preview or step through frames.';
    drawAnimationFrame();
  }catch(error){
    animationRange=null;animationSequence=[];animationSequenceIndex=0;clearSpriteTrimInfo();
    $('animationCanvas').width=$('animationCanvas').height=1;
    $('animationPosition').textContent='Frame —';$('animationDimensions').textContent='';
    $('animationStatus').textContent=error.message;updateAnimationButtons();
  }
}
function stepSpriteAnimation(timestamp) {
  if(animationRaf===null||!animationRange||!spriteDialog.open||!spritePlan||!spriteSheet||spriteRun||document.hidden){
    stopSpriteAnimation('Preview paused.');return;
  }
  if(animationTime===null)animationTime=timestamp;
  const interval=1000/animationRange.fps;
  const steps=Math.floor((timestamp-animationTime)/interval);
  if(steps>0){
    animationTime+=steps*interval;
    const next=advancePlaybackPosition(animationSequenceIndex,animationSequence.length,animationRange.loop,steps);
    animationSequenceIndex=next.position;drawAnimationFrame();
    if(next.finished){stopSpriteAnimation('Playback finished.');return;}
  }
  animationRaf=requestAnimationFrame(stepSpriteAnimation);
}
$('animationPlay').addEventListener('click',()=>{
  if(animationRaf!==null){stopSpriteAnimation('Preview paused.');return;}
  if(!animationRange||!spritePlan||!spriteSheet||spriteRun||animationSequence.length<=1)return;
  if(!animationRange.loop&&animationSequenceIndex===animationSequence.length-1)animationSequenceIndex=0;
  animationTime=null;animationRaf=requestAnimationFrame(stepSpriteAnimation);
  $('animationStatus').textContent='Playing silent preview.';drawAnimationFrame();
});
function seekSpriteAnimation(position) {
  if(!animationRange||spriteRun)return;
  stopSpriteAnimation('Preview paused.');
  animationSequenceIndex=Math.max(0,Math.min(animationSequence.length-1,position));drawAnimationFrame();
}
$('animationPrevious').addEventListener('click',()=>seekSpriteAnimation(animationSequenceIndex-1));
$('animationNext').addEventListener('click',()=>seekSpriteAnimation(animationSequenceIndex+1));
$('animationSeek').addEventListener('input',()=>{if(animationRange)seekSpriteAnimation(Number($('animationSeek').value)-(animationRange.order==='forward'?animationRange.start:1));});
for(const id of animationInputIds)$(id).addEventListener('input',()=>readSpriteAnimationRange({resetOrder:id==='animationOrder'}));
document.addEventListener('visibilitychange',()=>{if(document.hidden&&animationRaf!==null)stopSpriteAnimation('Preview paused.');});
window.addEventListener('pagehide',()=>stopSpriteAnimation());


function resetSpritePreview() {
  resetSpriteAnimation();
  if(spriteSheet){spriteSheet.width=spriteSheet.height=1;spriteSheet=null;}
  $('spriteCanvas').width=$('spriteCanvas').height=1;
  spritePlan=null;syncSpritePivotGrid(null,{close:true});syncSpriteHitboxGrid(null,{close:true});syncSpriteDuplicateGrid(null,{close:true});$('spriteExport').disabled=true;$('spriteControls').disabled=true;
  $('spriteProgress').hidden=true;$('spriteCancel').hidden=true;
}
function closeSpriteDialog() {
  spriteRun?.abort('Sprite sheet closed.');spriteRun=null;
  resetSpritePreview();
  if(spriteDialog.open)spriteDialog.close();
}
function refreshSpriteGrid() {
  if(!spriteSheet)return;
  const canvas=$('spriteCanvas'),context=canvas.getContext('2d');
  const scale=Math.min(8,800/spriteSheet.width,410/spriteSheet.height);
  canvas.width=Math.max(1,Math.round(spriteSheet.width*scale));
  canvas.height=Math.max(1,Math.round(spriteSheet.height*scale));
  context.imageSmoothingEnabled=false;
  context.drawImage(spriteSheet,0,0,canvas.width,canvas.height);
  spritePlan=null;$('spriteExport').disabled=true;resetSpriteAnimation();
  try {
    if(spriteInputIds.some(id=>!$(id).value.trim()))throw new Error('Enter all six grid values.');
    const [frameWidth,frameHeight,offsetX,offsetY,spacingX,spacingY]=spriteInputIds.map(id=>Number($(id).value));
    spritePlan=planSpriteSheet(spriteSheet.width,spriteSheet.height,{frameWidth,frameHeight,offsetX,offsetY,spacingX,spacingY});
    const sx=canvas.width/spriteSheet.width,sy=canvas.height/spriteSheet.height;
    // Dim everything outside complete frames; guides are preview-only.
    context.save();context.fillStyle='rgba(0,0,0,.55)';context.fillRect(0,0,canvas.width,canvas.height);
    for(const frame of spritePlan.frames) {
      const x=frame.x*sx,y=frame.y*sy,w=frame.width*sx,h=frame.height*sy;
      context.clearRect(x,y,w,h);
      context.drawImage(spriteSheet,frame.x,frame.y,frame.width,frame.height,x,y,w,h);
      context.strokeStyle='rgba(0,0,0,.85)';context.lineWidth=2;context.strokeRect(x+.5,y+.5,Math.max(0,w-1),Math.max(0,h-1));
      context.strokeStyle='rgba(199,243,27,.98)';context.lineWidth=1;context.strokeRect(x+.5,y+.5,Math.max(0,w-1),Math.max(0,h-1));
    }
    context.restore();
    const p=spritePlan;
    $('spriteSummary').textContent=`${p.width} × ${p.height} sheet · ${p.columns} × ${p.rows} grid · ${p.count} frames of ${p.frameWidth} × ${p.frameHeight} px`;
    $('spriteStatus').textContent=`Trailing incomplete margins: ${p.remainderRight} px right, ${p.remainderBottom} px bottom. Only complete frames are exported.`;
    $('spriteExport').disabled=!!spriteRun;
    readSpriteAnimationRange({reset:true});syncSpritePivotGrid(spritePlan);syncSpriteHitboxGrid(spritePlan);syncSpriteDuplicateGrid(spritePlan);
  } catch(error) {
    syncSpritePivotGrid(null);syncSpriteHitboxGrid(null);syncSpriteDuplicateGrid(null);
    $('spriteSummary').textContent=`${spriteSheet.width} × ${spriteSheet.height} sheet · invalid grid`;
    $('spriteStatus').textContent=error.message;
  }
}

$('spriteOpen').addEventListener('click',async()=>{
  if(!source||spriteDialog.open||spriteRun)return;
  if(activeExportController){$('status').textContent='Finish the current image export before opening the sprite sheet.';return;}
  resetSpritePreview();
  $('animationFps').value=8;$('animationFpsLabel').textContent='8 fps';$('animationLoop').checked=true;$('animationOrder').value='forward';
  $('spriteTrim').checked=false;updateSpriteTrimChoice();
  $('apngPlays').value=1;$('apngStatus').textContent='';updateApngControls();
  spriteName=sourceName;
  $('spriteSummary').textContent='Preparing full-resolution output…';
  $('spriteStatus').textContent='Rendering your original with the current edit settings.';
  spriteDialog.showModal();
  const controller=new AbortController();spriteRun=controller;
  try {
    const {output}=await renderExportCanvas(source,getSettings(),{signal:controller.signal});
    if(spriteRun!==controller||!spriteDialog.open||controller.signal.aborted){output.width=output.height=1;return;}
    spriteSheet=output;spriteRun=null;
    // Useful defaults produce at most a few hundred cells even on a large sheet.
    $('spriteWidth').value=Math.min(output.width,Math.max(64,Math.ceil(output.width/16)));
    $('spriteHeight').value=Math.min(output.height,Math.max(64,Math.ceil(output.height/16)));
    for(const id of spriteInputIds.slice(2))$(id).value=0;
    $('spriteWidth').max=output.width;$('spriteHeight').max=output.height;
    $('spriteOffsetX').max=output.width-1;$('spriteOffsetY').max=output.height-1;
    $('spriteSpacingX').max=output.width;$('spriteSpacingY').max=output.height;
    $('spriteControls').disabled=false;refreshSpriteGrid();
  } catch(error) {
    if(spriteRun===controller&&!controller.signal.aborted) {
      spriteRun=null;$('spriteStatus').textContent=error.message||'Could not render the sprite sheet.';
    }
  }
});
$('spriteClose').addEventListener('click',closeSpriteDialog);
spriteDialog.addEventListener('cancel',event=>{event.preventDefault();closeSpriteDialog();});
spriteDialog.addEventListener('close',()=>{if(!spriteDialog.open&&(spriteSheet||spriteRun))closeSpriteDialog();});
for(const id of spriteInputIds)$(id).addEventListener('input',refreshSpriteGrid);
$('spriteCancel').addEventListener('click',()=>spriteRun?.abort('Cancelled by user.'));
$('spriteExport').addEventListener('click',async()=>{
  if(!spritePlan||!spriteSheet||spriteRun)return;
  const controller=new AbortController(),sheet=spriteSheet,plan=spritePlan,trimTransparent=$('spriteTrim').checked;
  stopSpriteAnimation('Preview paused for export.');
  spriteRun=controller;
  $('spriteAnimationControls').disabled=true;updateAnimationButtons();
  $('spriteExport').disabled=true;$('spriteControls').disabled=true;
  $('spriteCancel').hidden=false;$('spriteProgress').hidden=false;$('spriteProgress').value=0;
  try {
    const blob=await createSpriteArchive(sheet,plan,{signal:controller.signal,trimTransparent,onProgress:({stage,completed,total})=>{
      if(spriteRun!==controller||controller.signal.aborted)return;
      $('spriteProgress').value=completed/total;
      $('spriteStatus').textContent=`${stage==='encoding'?'Encoding PNG frames':'Writing ZIP'} · ${completed}/${total}`;
    }});
    if(spriteRun!==controller||controller.signal.aborted)return;
    const filename=safeOutputFilename(spriteName,'png').replace(/\.png$/i,trimTransparent?'-sprites-trimmed.zip':'-sprites.zip');
    downloadBlob(blob,filename);
    $('spriteStatus').textContent=`Exported ${plan.count} PNG frames and frames.json${trimTransparent?' (trim v2)':''} · ${formatBytes(blob.size)}.`;
  }catch(error){
    if(spriteRun===controller)$('spriteStatus').textContent=controller.signal.aborted?'Sprite export cancelled.':error.message;
  }finally {
    if(spriteRun===controller){
      spriteRun=null;$('spriteControls').disabled=false;$('spriteCancel').hidden=true;
      $('spriteAnimationControls').disabled=!spritePlan;updateAnimationButtons();
      $('spriteProgress').hidden=true;$('spriteExport').disabled=!spritePlan;
    }
  }
});

const animationImportDialog=$('animationImportDialog');
let animationImportCapability=null,animationImportInput=null,animationImportPlan=null,animationImportResult=null,animationImportRun=null;
function clearAnimationImportResult(){
  animationImportResult=null;$('animationImportCanvas').width=$('animationImportCanvas').height=1;
  $('animationImportPreviewFrame').hidden=true;$('animationImportPlaceholder').hidden=false;$('animationImportTiming').textContent='';
}
function animationLoopLabel(loop){
  if(!loop?.loopKnown)return 'repeat count unknown';
  if(loop.infinite)return 'loops forever';
  return loop.plays+' total play'+(loop.plays===1?'':'s');
}
function refreshAnimationImportUI(){
  const busy=!!animationImportRun,input=animationImportInput,capability=animationImportCapability;
  $('animationImportCapability').textContent=capability?
    capability.apng||capability.gif?`Browser decoder available: ${[capability.apng?'PNG/APNG':null,capability.gif?'GIF':null].filter(Boolean).join(' and ')}. Animation confirmed for each file.`:'This browser does not support APNG/GIF ImageDecoder conversion. Normal image import and other tools remain available.':
    'Checking browser ImageDecoder support…';
  $('animationImportAdd').disabled=busy||!capability||(!capability.apng&&!capability.gif);
  $('animationImportClear').disabled=busy||!input;$('animationImportControls').disabled=busy||!input;
  $('animationImportCancel').hidden=!busy;$('animationImportProgress').hidden=!busy;
  $('animationImportSource').textContent=input?`${input.filename} · ${input.format} · ${input.width} × ${input.height} px · ${input.frameCount} frames · ${animationLoopLabel(input.loop)} · ${formatBytes(input.size)}.`:'No animation selected.';
  animationImportPlan=null;
  if(input){
    try{
      animationImportPlan=planAnimationSheet(input,Number($('animationImportColumns').value));
      const p=animationImportPlan;
      $('animationImportLayout').textContent=`${p.sheet.width} × ${p.sheet.height} px sheet · ${p.grid.columns} × ${p.grid.rows} cells · ${p.frames.length} frames · ${p.grid.unusedCells} unused cell${p.grid.unusedCells===1?'':'s'}.`;
    }catch(error){$('animationImportLayout').textContent=error.message;}
  }else $('animationImportLayout').textContent='Choose an animation to plan the sheet.';
  $('animationImportBuild').disabled=busy||!animationImportPlan;
  $('animationImportDownload').disabled=busy||!animationImportResult;$('animationImportZip').disabled=busy||!animationImportResult;
}
$('animationImportOpen').addEventListener('click',async()=>{
  if(animationImportDialog.open)return;
  refreshAnimationImportUI();animationImportDialog.showModal();
  if(!animationImportCapability){animationImportCapability=await animationSheetCapabilities();refreshAnimationImportUI();}
});
$('animationImportClose').addEventListener('click',()=>animationImportDialog.close());
animationImportDialog.addEventListener('close',()=>{
  if(animationImportDialog.open)return;
  if(animationImportRun){animationImportRun.abort('Animation converter closed.');animationImportRun=null;$('animationImportStatus').textContent='Work cancelled. Previously accepted animation retained.';refreshAnimationImportUI();}
});
$('animationImportAdd').addEventListener('click',()=>$('animationImportFile').click());
$('animationImportClear').addEventListener('click',()=>{
  if(animationImportRun)return;animationImportInput=null;clearAnimationImportResult();
  $('animationImportStatus').textContent='Local animation and sheet result cleared.';refreshAnimationImportUI();
});
$('animationImportFile').addEventListener('change',async event=>{
  const file=event.target.files[0];event.target.value='';if(!file||animationImportRun)return;
  const controller=new AbortController();animationImportRun=controller;
  $('animationImportProgress').value=0;$('animationImportStatus').textContent='Checking local animation structure and browser frame metadata…';refreshAnimationImportUI();
  try{
    const input=await inspectAnimationFile(file,{signal:controller.signal});
    const columns=chooseAnimationColumns(input);
    if(animationImportRun!==controller||controller.signal.aborted)return;
    animationImportInput=input;clearAnimationImportResult();$('animationImportColumns').value=columns;$('animationImportColumns').max=input.frameCount;
    $('animationImportStatus').textContent=`${input.format} animation confirmed. Build the sheet to extract every frame.`;
  }catch(error){if(animationImportRun===controller)$('animationImportStatus').textContent=controller.signal.aborted?'Animation check cancelled.':error.message;}
  finally{if(animationImportRun===controller){animationImportRun=null;refreshAnimationImportUI();}}
});
$('animationImportColumns').addEventListener('input',()=>{if(!animationImportRun){clearAnimationImportResult();refreshAnimationImportUI();$('animationImportStatus').textContent='Layout updated. Build the sheet to preview it.';}});
$('animationImportFit').addEventListener('click',()=>{
  if(animationImportRun||!animationImportInput)return;
  $('animationImportColumns').value=chooseAnimationColumns(animationImportInput);clearAnimationImportResult();refreshAnimationImportUI();
});
$('animationImportCancel').addEventListener('click',()=>animationImportRun?.abort('Cancelled by user.'));
$('animationImportBuild').addEventListener('click',async()=>{
  if(animationImportRun||!animationImportPlan||!animationImportInput)return;
  const input=animationImportInput,columns=animationImportPlan.grid.columns,controller=new AbortController();animationImportRun=controller;
  clearAnimationImportResult();$('animationImportProgress').value=0;$('animationImportStatus').textContent='Decoding the animation frames locally…';refreshAnimationImportUI();
  let built;
  try{
    built=await buildAnimationSheet(input,columns,{signal:controller.signal,onProgress:({stage,completed,total})=>{
      if(animationImportRun!==controller||controller.signal.aborted)return;
      $('animationImportProgress').value=completed/total;
      $('animationImportStatus').textContent=stage==='drawing'?`Extracting full frame ${completed} / ${total}…`:'Encoding transparent PNG sheet…';
    }});
    if(animationImportRun!==controller||controller.signal.aborted)return;
    const preview=$('animationImportCanvas'),scale=Math.min(16,512/built.canvas.width,512/built.canvas.height);
    preview.width=Math.max(1,Math.round(built.canvas.width*scale));preview.height=Math.max(1,Math.round(built.canvas.height*scale));
    const context=preview.getContext('2d');context.imageSmoothingEnabled=false;context.drawImage(built.canvas,0,0,preview.width,preview.height);
    $('animationImportPreviewFrame').style.setProperty('--preview-width',preview.width+'px');
    $('animationImportPreviewFrame').style.setProperty('--preview-ratio',String(preview.width/preview.height));
    $('animationImportPreviewFrame').hidden=false;$('animationImportPlaceholder').hidden=true;
    animationImportResult={blob:built.blob,manifest:built.manifest};
    const durations=built.manifest.frames.map(frame=>frame.durationMicroseconds),known=durations.filter(v=>v!==null);
    const millis=value=>new Intl.NumberFormat('en-US',{maximumFractionDigits:3}).format(value/1000)+' ms';
    $('animationImportTiming').textContent=known.length===durations.length?`Browser timing: ${millis(Math.min(...known))}–${millis(Math.max(...known))} per frame · ${millis(known.reduce((sum,v)=>sum+v,0))} total · ${animationLoopLabel(built.manifest.timing)}.`:
      `Browser timing: ${known.length}/${durations.length} frame durations reported; missing durations are null in JSON · ${animationLoopLabel(built.manifest.timing)}.`;
    $('animationImportStatus').textContent=`Sheet ready · ${formatBytes(built.blob.size)} PNG · exact full-frame placement.`;
  }catch(error){if(animationImportRun===controller)$('animationImportStatus').textContent=controller.signal.aborted?'Animation sheet cancelled.':error.message;}
  finally{if(built?.canvas)built.canvas.width=built.canvas.height=1;if(animationImportRun===controller){animationImportRun=null;refreshAnimationImportUI();}}
});
$('animationImportDownload').addEventListener('click',()=>{if(!animationImportRun&&animationImportResult)downloadBlob(animationImportResult.blob,'animation-sheet.png');});
$('animationImportZip').addEventListener('click',async()=>{
  if(animationImportRun||!animationImportResult)return;
  const result=animationImportResult,controller=new AbortController();animationImportRun=controller;
  $('animationImportProgress').value=0;$('animationImportStatus').textContent='Creating animation sheet ZIP…';refreshAnimationImportUI();
  try{
    const zip=await createAnimationSheetZip(result.blob,result.manifest,{signal:controller.signal,onProgress:({completed,total})=>{
      if(animationImportRun===controller&&!controller.signal.aborted)$('animationImportProgress').value=completed/total;
    }});
    if(animationImportRun!==controller||controller.signal.aborted)return;
    downloadBlob(zip,'ditherrune-animation-sheet.zip');$('animationImportStatus').textContent=`Animation ZIP ready · ${formatBytes(zip.size)} · animation-sheet.png + animation.json.`;
  }catch(error){if(animationImportRun===controller)$('animationImportStatus').textContent=controller.signal.aborted?'Animation ZIP cancelled. PNG remains ready.':error.message;}
  finally{if(animationImportRun===controller){animationImportRun=null;refreshAnimationImportUI();}}
});
window.addEventListener('pagehide',()=>{animationImportRun?.abort('Page closing.');animationImportRun=null;animationImportInput=null;clearAnimationImportResult();});

const atlasDialog=$('atlasDialog');
const atlasInputIds=['atlasCellWidth','atlasCellHeight','atlasColumns','atlasGap','atlasPadding','atlasAlignment'];
let atlasEntries=[],atlasPlan=null,atlasResult=null,atlasRun=null;
function clearAtlasResult(){
  atlasResult=null;$('atlasCanvas').width=$('atlasCanvas').height=1;
  $('atlasGuides').width=$('atlasGuides').height=1;$('atlasGuides').hidden=true;
  $('atlasPreviewFrame').hidden=true;$('atlasPlaceholder').hidden=false;
}
function paintAtlasCellGuides(){
  const guides=$('atlasGuides'),preview=$('atlasCanvas');
  guides.hidden=!atlasResult||!$('atlasGuideToggle').checked;
  if(guides.hidden){guides.width=guides.height=1;return;}
  const {atlas,grid,sprites}=atlasResult.manifest;
  guides.width=preview.width;guides.height=preview.height;
  const ctx=guides.getContext('2d'),sx=guides.width/atlas.width,sy=guides.height/atlas.height;
  if(!ctx)return;
  for(let row=0;row<grid.rows;row++)for(let column=0;column<grid.columns;column++){
    const x=(grid.padding+column*(grid.cellWidth+grid.gap))*sx,y=(grid.padding+row*(grid.cellHeight+grid.gap))*sy;
    const w=grid.cellWidth*sx,h=grid.cellHeight*sy;
    ctx.setLineDash(row*grid.columns+column<sprites.length?[]:[4,3]);
    ctx.strokeStyle='#111315';ctx.lineWidth=3;ctx.strokeRect(x+.5,y+.5,Math.max(0,w-1),Math.max(0,h-1));
    ctx.strokeStyle='#C7F31B';ctx.lineWidth=1;ctx.strokeRect(x+.5,y+.5,Math.max(0,w-1),Math.max(0,h-1));
  }
}
$('atlasGuideToggle').addEventListener('change',paintAtlasCellGuides);
function atlasSettings(){
  if(atlasInputIds.some(id=>!$(id).value.trim()))throw new Error('Enter every fixed-grid value.');
  return {cellWidth:Number($('atlasCellWidth').value),cellHeight:Number($('atlasCellHeight').value),columns:Number($('atlasColumns').value),
    gap:Number($('atlasGap').value),padding:Number($('atlasPadding').value),alignment:$('atlasAlignment').value};
}
function fitAtlas(){
  const settings=atlasFitSettings(atlasEntries);
  $('atlasCellWidth').value=settings.cellWidth;$('atlasCellHeight').value=settings.cellHeight;$('atlasColumns').value=settings.columns;
}
function renderAtlasList(){
  const host=$('atlasList'),usedNames=new Set();
  host.replaceChildren(...atlasEntries.map((entry,index)=>{
    const row=document.createElement('div');row.className='atlas-list-row';row.setAttribute('role','listitem');row.tabIndex=-1;row.dataset.index=index;
    const info=document.createElement('div'),name=document.createElement('strong'),details=document.createElement('small');
    name.textContent=(index+1)+' · '+safeOutputFilename(entry.name,'png',usedNames);
    details.textContent=`${entry.width} × ${entry.height} px · ${formatBytes(entry.size)}`;
    info.append(name,details);
    const actions=document.createElement('div');actions.className='atlas-row-actions';
    for(const [action,text,label,disabled] of [['up','↑','Move sprite '+(index+1)+' up',index===0],['down','↓','Move sprite '+(index+1)+' down',index===atlasEntries.length-1],['remove','Remove','Remove sprite '+(index+1),false]]){
      const button=document.createElement('button');button.className='text-button';button.type='button';button.textContent=text;
      button.setAttribute('aria-label',label);button.dataset.action=action;button.disabled=!!atlasRun||disabled;
      button.addEventListener('click',()=>changeAtlasEntry(index,action));actions.append(button);
    }
    row.append(info,actions);return row;
  }));
}
function refreshAtlasUI(){
  const busy=!!atlasRun,count=atlasEntries.length;
  $('atlasInputSummary').textContent=count?`${count} / 64 PNGs · ${formatBytes(atlasEntries.reduce((sum,e)=>sum+e.size,0))} · ${atlasEntries.reduce((sum,e)=>sum+e.width*e.height,0).toLocaleString('en-US')} input pixels.`:'No sprites added. Maximum 64 PNGs, 8 MiB each / 32 MiB total, 16 MP input pixels.';
  $('atlasAdd').disabled=busy||count>=64;$('atlasClear').disabled=busy||!count;
  $('atlasControls').disabled=busy||!count;$('atlasColumns').max=Math.max(1,count);
  $('atlasCancel').hidden=!busy;$('atlasProgress').hidden=!busy;
  atlasPlan=null;
  if(count){
    try{
      atlasPlan=planSpriteAtlas(atlasEntries,atlasSettings());
      const p=atlasPlan;
      $('atlasLayout').textContent=`${p.atlas.width} × ${p.atlas.height} px sheet · ${p.grid.columns} × ${p.grid.rows} cells · ${p.sprites.length} sprites · ${p.grid.unusedCells} unused cell${p.grid.unusedCells===1?'':'s'}.`;
    }catch(error){$('atlasLayout').textContent=error.message;}
  }else $('atlasLayout').textContent='Add static PNG images to plan a sheet.';
  $('atlasBuild').disabled=busy||!atlasPlan;
  $('atlasDownload').disabled=busy||!atlasResult;$('atlasZip').disabled=busy||!atlasResult;
  renderAtlasList();
}
function changeAtlasEntry(index,action){
  if(atlasRun)return;
  const next=index+(action==='up'?-1:1);
  if(action==='remove'){
    atlasEntries.splice(index,1);
    if(Number($('atlasColumns').value)>atlasEntries.length)$('atlasColumns').value=Math.max(1,atlasEntries.length);
  }else if(next>=0&&next<atlasEntries.length)[atlasEntries[index],atlasEntries[next]]=[atlasEntries[next],atlasEntries[index]];
  clearAtlasResult();refreshAtlasUI();
  $('atlasStatus').textContent='List updated. Build again to assemble the current order.';
  const target=$('atlasList').querySelector(`[data-index="${Math.max(0,Math.min(action==='remove'?index:next,atlasEntries.length-1))}"]`);
  const button=target?.querySelector(`[data-action="${action}"]:not(:disabled)`);
  (button||target||$('atlasAdd')).focus({preventScroll:true});
}
async function addAtlasFiles(files){
  if(atlasRun||!files?.length)return;
  const controller=new AbortController(),wasEmpty=!atlasEntries.length;atlasRun=controller;
  $('atlasProgress').value=0;$('atlasStatus').textContent='Checking local PNG headers before decoding…';refreshAtlasUI();
  try{
    const added=await inspectAtlasFiles(Array.from(files),{existing:atlasEntries,signal:controller.signal});
    if(atlasRun!==controller||controller.signal.aborted)return;
    atlasEntries.push(...added);clearAtlasResult();if(wasEmpty)fitAtlas();
    $('atlasStatus').textContent=`Added ${added.length} static PNG sprite${added.length===1?'':'s'}. No bitmap decoded yet.`;
  }catch(error){
    if(atlasRun===controller)$('atlasStatus').textContent=controller.signal.aborted?'PNG check cancelled. Existing list retained.':`Files not added: ${error.message}`;
  }finally{if(atlasRun===controller){atlasRun=null;refreshAtlasUI();}}
}
$('atlasOpen').addEventListener('click',()=>{if(!atlasDialog.open){refreshAtlasUI();atlasDialog.showModal();}});
$('atlasClose').addEventListener('click',()=>atlasDialog.close());
atlasDialog.addEventListener('close',()=>{
  if(atlasDialog.open)return;
  if(atlasRun){atlasRun.abort('Atlas dialog closed.');atlasRun=null;$('atlasStatus').textContent='Work cancelled. Previously accepted files retained.';refreshAtlasUI();}
});
$('atlasAdd').addEventListener('click',()=>$('atlasFiles').click());
$('atlasFiles').addEventListener('change',event=>{const files=Array.from(event.target.files);event.target.value='';addAtlasFiles(files);});
atlasDialog.addEventListener('dragover',event=>event.preventDefault());
atlasDialog.addEventListener('drop',event=>{event.preventDefault();if(event.dataTransfer?.files?.length)addAtlasFiles(event.dataTransfer.files);});
$('atlasClear').addEventListener('click',()=>{
  if(atlasRun)return;atlasEntries=[];clearAtlasResult();fitAtlas();refreshAtlasUI();
  $('atlasStatus').textContent='List and local atlas result cleared.';
});
$('atlasFit').addEventListener('click',()=>{if(!atlasRun){fitAtlas();clearAtlasResult();refreshAtlasUI();$('atlasStatus').textContent='Cells fitted to largest sprite. No rescaling.';}});
for(const id of atlasInputIds)$(id).addEventListener('input',()=>{if(!atlasRun){clearAtlasResult();refreshAtlasUI();$('atlasStatus').textContent='Grid updated. Build to preview the atlas.';}});
$('atlasCancel').addEventListener('click',()=>atlasRun?.abort('Cancelled by user.'));
$('atlasBuild').addEventListener('click',async()=>{
  if(atlasRun||!atlasPlan)return;
  const entries=atlasEntries.slice(),settings=atlasSettings(),controller=new AbortController();atlasRun=controller;
  clearAtlasResult();$('atlasProgress').value=0;$('atlasStatus').textContent='Building the transparent atlas…';refreshAtlasUI();
  let built;
  try{
    built=await buildSpriteAtlas(entries,settings,{signal:controller.signal,decodeImage:file=>typeof createImageBitmap==='function'?createImageBitmap(file,{imageOrientation:'none'}):loadImage(file),
      onProgress:({stage,completed,total})=>{
        if(atlasRun!==controller||controller.signal.aborted)return;
        $('atlasProgress').value=completed/total;
        $('atlasStatus').textContent=stage==='drawing'?`Placing sprite ${completed} / ${total}…`:'Encoding transparent PNG…';
      }});
    if(atlasRun!==controller||controller.signal.aborted)return;
    const preview=$('atlasCanvas'),scale=Math.min(16,512/built.canvas.width,512/built.canvas.height);
    preview.width=Math.max(1,Math.round(built.canvas.width*scale));preview.height=Math.max(1,Math.round(built.canvas.height*scale));
    const context=preview.getContext('2d');context.imageSmoothingEnabled=false;context.drawImage(built.canvas,0,0,preview.width,preview.height);
    $('atlasPreviewFrame').style.setProperty('--preview-width',preview.width+'px');
    $('atlasPreviewFrame').style.setProperty('--preview-ratio',String(preview.width/preview.height));
    $('atlasPreviewFrame').hidden=false;$('atlasPlaceholder').hidden=true;
    atlasResult={blob:built.blob,manifest:built.manifest};paintAtlasCellGuides();
    $('atlasStatus').textContent=`Atlas ready · ${formatBytes(built.blob.size)} PNG · ${scale<1?'reduced display preview':'exact pixel placement'}.`;
  }catch(error){
    if(atlasRun===controller)$('atlasStatus').textContent=controller.signal.aborted?'Atlas build cancelled.':error.message;
  }finally{
    if(built?.canvas)built.canvas.width=built.canvas.height=1;
    if(atlasRun===controller){atlasRun=null;refreshAtlasUI();}
  }
});
$('atlasDownload').addEventListener('click',()=>{if(!atlasRun&&atlasResult)downloadBlob(atlasResult.blob,'atlas.png');});
$('atlasZip').addEventListener('click',async()=>{
  if(atlasRun||!atlasResult)return;
  const result=atlasResult,controller=new AbortController();atlasRun=controller;
  $('atlasProgress').value=0;$('atlasStatus').textContent='Creating atlas ZIP…';refreshAtlasUI();
  try{
    const zip=await createSpriteAtlasZip(result.blob,result.manifest,{signal:controller.signal,onProgress:({completed,total})=>{
      if(atlasRun===controller&&!controller.signal.aborted)$('atlasProgress').value=completed/total;
    }});
    if(atlasRun!==controller||controller.signal.aborted)return;
    downloadBlob(zip,'ditherrune-atlas.zip');$('atlasStatus').textContent=`Atlas ZIP ready · ${formatBytes(zip.size)} · atlas.png + atlas.json.`;
  }catch(error){if(atlasRun===controller)$('atlasStatus').textContent=controller.signal.aborted?'Atlas ZIP cancelled. PNG remains ready.':error.message;}
  finally{if(atlasRun===controller){atlasRun=null;refreshAtlasUI();}}
});
window.addEventListener('pagehide',()=>{atlasRun?.abort('Page closing.');atlasRun=null;atlasEntries=[];clearAtlasResult();});

const paletteAudit=$('paletteAudit');
let paletteAuditResult=null,fullAuditRun=null,fullAuditSnapshot=null,recolorRun=null;
function verifiedRecolorAudit(){
  const audit=validateIndexedRecolorAudit(paletteAuditResult);
  if(!fullAuditSnapshot||fullAuditSnapshot.image!==source||fullAuditSnapshot.revision!==sourceRevision||
    fullAuditSnapshot.settings!==JSON.stringify(getSettings())||!previewReady)
    throw new Error('Current source or settings changed. Measure full output again.');
  if(typeof CompressionStream!=='function'||exportCapabilities?.formats['indexed-png']===false)
    throw new Error('Exact indexed PNG encoding is unavailable in this browser.');
  return audit;
}
function refreshRecolorPlan({preserveStatus=false}={}){
  if(!preserveStatus)$('recolorStatus').textContent='';
  const from=$('recolorFrom').value,to=$('recolorTo').value.trim().toUpperCase();
  $('recolorFromLabel').textContent=from||'—';$('recolorToLabel').textContent=/^#[0-9A-F]{6}$/.test(to)?to:'—';
  $('recolorFromSwatch').style.backgroundColor=from||'transparent';
  $('recolorToSwatch').style.backgroundColor=/^#[0-9A-F]{6}$/.test(to)?to:'transparent';
  try{
    const audit=verifiedRecolorAudit();
    $('recolorEligibility').textContent='Verified full output · original ≤256 RGBA entries and ≤4 MP. Separate lossless indexed PNG only.';
    $('recolorControls').disabled=!!recolorRun;
    if(!from||!to){$('recolorCount').textContent='Choose both exact RGB colors.';$('recolorExport').disabled=true;return;}
    const p=planIndexedRecolor(audit,from,to),fmt=new Intl.NumberFormat('en-US');
    $('recolorCount').textContent=`${fmt.format(p.count)} exact matching pixels · ${fmt.format(p.partial)} partial-alpha pixels · ${new Intl.NumberFormat('en-US',{style:'percent',maximumFractionDigits:2}).format(p.count/audit.total)} of full output.`;
    $('recolorExport').disabled=!!activeExportController;
  }catch(error){
    let eligible=true;try{verifiedRecolorAudit();}catch{eligible=false;}
    $('recolorControls').disabled=!eligible||!!recolorRun;
    if(!eligible)$('recolorEligibility').textContent=error.message;
    $('recolorCount').textContent=eligible?error.message:'Exact recolor is unavailable for this report.';
    $('recolorExport').disabled=true;
  }
}
function setupRecolorPanel(audit){
  const full=audit.scope==='processed-full-resolution';
  $('auditRecolorPanel').hidden=!full;$('auditRecolorPanel').open=false;
  $('recolorFrom').replaceChildren(new Option('Choose measured RGB…',''));
  $('recolorTo').value='';$('recolorPicker').value='#c7f31b';
  if(full&&audit.colors)for(const color of audit.colors)$('recolorFrom').add(new Option(color.hex+' · '+color.count.toLocaleString('en-US')+' px',color.hex));
  refreshRecolorPlan();
}
function getPreviewAudit(){
  const canvas=$('outputCanvas');
  return auditPreviewPalette(canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height));
}
function renderPaletteAudit(audit){
  paletteAuditResult=audit;
  const full=audit.scope==='processed-full-resolution';
  if(!full)fullAuditSnapshot=null;
  $('paletteAuditEyebrow').textContent=full?'PIXEL TOOLS · EXACT FULL OUTPUT':'PIXEL TOOLS · EXACT PREVIEW';
  $('auditPreviewMode').setAttribute('aria-pressed',String(!full));$('auditFullMode').setAttribute('aria-pressed',String(full));
  $('auditPreviewMode').disabled=!full;$('auditFullMode').disabled=full;
  $('auditDownload').disabled=false;
  const fmt=new Intl.NumberFormat('en-US');
  const count=value=>value===null?'>256':fmt.format(value);
  const pct=value=>new Intl.NumberFormat('en-US',{style:'percent',maximumFractionDigits:2}).format(value);
  $('paletteAuditScope').textContent=full?`${audit.width} × ${audit.height} full-resolution processed output · ${count(audit.total)} pixels. Exact current export-pipeline RGBA before encoding.`:`${audit.width} × ${audit.height} rendered preview · ${count(audit.total)} pixels. Full-resolution exports may differ.`;
  $('auditRGB').textContent=count(audit.visibleColorCount);
  $('auditRGBA').textContent=count(audit.rgbaCount);
  for(const [id,value] of [['auditOpaque',audit.opaque],['auditPartial',audit.partial],['auditTransparent',audit.transparent]])
    $(id).textContent=`${count(value)} · ${pct(value/audit.total)}`;
  $('auditIndexed').textContent=audit.rgbaCount===null?(full?'Indexed PNG: this full output exceeds 256 distinct RGBA entries and cannot be exported losslessly as indexed PNG.':'Indexed PNG: this preview exceeds 256 distinct RGBA entries. Reduce colors or alpha variation, or use regular PNG.'):(full?'Indexed PNG: this full output fits the 256 RGBA-entry limit. Encoding capability and limits are still checked on export.':'Indexed PNG: this preview fits the 256 RGBA-entry limit; full-resolution export is checked independently.');
  $('auditColorList').replaceChildren();
  if(audit.colors){
    const rows=audit.colors.map(color=>{
      const row=document.createElement('div');row.className='audit-color-row';row.setAttribute('role','listitem');
      const swatch=document.createElement('span');swatch.className='audit-swatch';swatch.style.backgroundColor=color.hex;swatch.setAttribute('aria-hidden','true');
      const detail=document.createElement('div'),hex=document.createElement('code'),sub=document.createElement('small');
      hex.textContent=color.hex;sub.textContent=`${count(color.count)} px · ${count(color.partial)} partial alpha`;
      detail.append(hex,sub);
      const share=document.createElement('div');share.className='audit-share';
      const label=document.createElement('strong');label.textContent=pct(color.share);
      const bar=document.createElement('span');bar.className='audit-share-track';bar.setAttribute('aria-hidden','true');
      const fill=document.createElement('i');fill.style.width=(color.share*100)+'%';bar.append(fill);share.append(label,bar);
      const copy=document.createElement('button');copy.className='text-button';copy.type='button';copy.textContent='Copy';copy.setAttribute('aria-label','Copy '+color.hex);
      copy.addEventListener('click',async()=>{
        try{await navigator.clipboard.writeText(color.hex);if(paletteAuditResult===audit)$('auditStatus').textContent=color.hex+' copied.';}
        catch{if(paletteAuditResult===audit){const selection=window.getSelection(),range=document.createRange();range.selectNodeContents(hex);selection.removeAllRanges();selection.addRange(range);$('auditStatus').textContent='Color selected. Use your device copy command.';}}
      });
      row.append(swatch,detail,share,copy);return row;
    });
    $('auditColorList').append(...rows);
  }
  $('auditUseColors').disabled=!audit.colors||audit.colors.length<2;
  setupRecolorPanel(audit);
  $('auditStatus').textContent=!audit.colors?'More than 256 visible RGB colors. Exact rankings are intentionally omitted; the transparency totals are still exact.':audit.colors.length===0?(full?'This full output has no visible pixels.':'This preview has no visible pixels.'):audit.colors.length===1?'One visible RGB color. A reusable palette requires at least two colors.':'Sorted by pixel count, then RGB value.';
}
function showPaletteAudit(){
  if(!previewReady||fullAuditRun||recolorRun)return;
  renderPaletteAudit(getPreviewAudit());
  if(!paletteAudit.open)paletteAudit.showModal();
}
function closePaletteAudit(){
  fullAuditRun?.abort('Palette audit closed.');
  recolorRun?.abort('Palette audit closed.');
  if(paletteAudit.open)paletteAudit.close();
}
$('paletteAuditOpen').addEventListener('click',showPaletteAudit);
$('auditPreviewMode').addEventListener('click',()=>{if(!fullAuditRun&&!recolorRun&&previewReady)renderPaletteAudit(getPreviewAudit());});
$('paletteAuditClose').addEventListener('click',closePaletteAudit);
$('auditCancel').addEventListener('click',()=>fullAuditRun?.abort('Cancelled by user.'));
paletteAudit.addEventListener('cancel',event=>{event.preventDefault();closePaletteAudit();});
paletteAudit.addEventListener('close',()=>{
  if(!paletteAudit.open){fullAuditRun?.abort('Palette audit closed.');recolorRun?.abort('Palette audit closed.');fullAuditSnapshot=null;paletteAuditResult=null;$('auditColorList').replaceChildren();}
});
$('auditFullMode').addEventListener('click',async()=>{
  if(fullAuditRun||!previewReady||!source||!paletteAudit.open)return;
  if(activeExportController){$('auditStatus').textContent='Finish the current export before measuring full output.';return;}
  const settings=getSettings(),image=source;
  let dimensions;
  try{
    const transformed=transformedDimensions(image.width,image.height,settings.geometry);
    const {width,height}=outputDimensions(transformed.width,transformed.height,settings.width,settings.outputHeight);
    dimensions=validateFullAuditDimensions(width,height);
  }catch(error){$('auditStatus').textContent=error.message;return;}
  const controller=new AbortController();activeExportController=fullAuditRun=controller;++exportStatusRevision;
  $('download').disabled=true;
  paletteAuditResult=null;fullAuditSnapshot=null;$('auditRecolorPanel').hidden=true;$('auditColorList').replaceChildren();
  for(const id of ['auditRGB','auditRGBA','auditOpaque','auditPartial','auditTransparent'])$(id).textContent='—';
  $('auditPreviewMode').disabled=true;$('auditFullMode').disabled=true;
  $('auditPreviewMode').setAttribute('aria-pressed','false');$('auditFullMode').setAttribute('aria-pressed','true');
  $('auditDownload').disabled=true;$('auditUseColors').disabled=true;
  $('auditCancel').hidden=false;$('auditProgress').hidden=false;$('auditProgress').removeAttribute('value');
  $('paletteAuditEyebrow').textContent='PIXEL TOOLS · FULL OUTPUT SCAN';
  $('paletteAuditScope').textContent=`Preparing ${dimensions.width} × ${dimensions.height} full-resolution processed output…`;
  $('auditIndexed').textContent='Indexed PNG eligibility will be measured after the full scan.';
  $('auditStatus').textContent='Rendering the full-resolution processed image…';
  let canvas;
  try{
    const rendered=await renderExportCanvas(image,settings,{signal:controller.signal,onJob:job=>{controller.cancelProcessing=job.cancel;}});
    canvas=rendered.output;
    if(canvas.width!==dimensions.width||canvas.height!==dimensions.height)throw new Error('Processed dimensions changed. Reopen the audit.');
    const audit=await auditFullResolutionPalette(canvas,{signal:controller.signal,onProgress:({completed,total})=>{
      if(fullAuditRun!==controller||controller.signal.aborted)return;
      $('auditProgress').value=completed/total;$('auditStatus').textContent=`Scanning exact full-resolution pixels · ${completed}/${total} rows`;
    }});
    if(!controller.signal.aborted&&paletteAudit.open){
      fullAuditSnapshot={image,revision:sourceRevision,settings:JSON.stringify(settings)};
      renderPaletteAudit(audit);
    }
  }catch(error){
    if(paletteAudit.open&&previewReady){
      renderPaletteAudit(getPreviewAudit());
      $('auditStatus').textContent=controller.signal.aborted?'Full-resolution audit cancelled. Preview report restored.':`Full-resolution audit failed: ${error.message}. Preview report restored.`;
    }
  }finally{
    if(canvas)canvas.width=canvas.height=1;
    if(activeExportController===controller)activeExportController=null;
    if(fullAuditRun===controller)fullAuditRun=null;
    $('auditCancel').hidden=true;$('auditProgress').hidden=true;
    $('download').disabled=!source||!previewReady||!!activeExportController;
    if(paletteAudit.open&&paletteAuditResult?.scope==='processed-full-resolution')refreshRecolorPlan({preserveStatus:true});
  }
});
$('auditDownload').addEventListener('click',()=>{
  if(!paletteAuditResult||!previewReady)return;
  const blob=new Blob([JSON.stringify(paletteAuditResult,null,2)+'\n'],{type:'application/json'});
  downloadBlob(blob,safeOutputFilename(sourceName,'png',new Set(),{suffix:paletteAuditResult.scope==='processed-full-resolution'?'-full-output-palette':'-preview-palette'}).replace(/\.png$/,'.json'));
});
$('auditUseColors').addEventListener('click',()=>{
  const audit=paletteAuditResult;
  if(!previewReady||!audit?.colors||audit.colors.length<2)return;
  const palette=createCustomPalette(audit.scope==='processed-full-resolution'?'Full output colors':'Preview colors',audit.colors.map(color=>color.hex));
  const next={...getSettings(),mode:'color',preset:'',paletteId:palette.id,paletteName:palette.name,paletteColors:palette.colors};
  paletteAudit.close();
  history.push(next);applySettings(next);
});
$('recolorFrom').addEventListener('change',()=>refreshRecolorPlan());
$('recolorTo').addEventListener('input',()=>{
  const value=$('recolorTo').value.trim();
  if(/^#[0-9A-F]{6}$/i.test(value))$('recolorPicker').value=value.toLowerCase();
  refreshRecolorPlan();
});
$('recolorPicker').addEventListener('input',()=>{$('recolorTo').value=$('recolorPicker').value.toUpperCase();refreshRecolorPlan();});
$('recolorCancel').addEventListener('click',()=>recolorRun?.abort('Cancelled by user.'));
$('recolorExport').addEventListener('click',async()=>{
  if(activeExportController||!paletteAudit.open)return;
  let audit,plan;
  try{audit=verifiedRecolorAudit();plan=planIndexedRecolor(audit,$('recolorFrom').value,$('recolorTo').value);}
  catch(error){$('recolorStatus').textContent=error.message;return;}
  const settings=getSettings(),image=source,name=sourceName,snapshot=fullAuditSnapshot;
  const controller=new AbortController();activeExportController=recolorRun=controller;++exportStatusRevision;
  $('download').disabled=true;$('auditDownload').disabled=true;$('auditUseColors').disabled=true;$('auditPreviewMode').disabled=true;
  $('recolorControls').disabled=true;$('recolorExport').disabled=true;$('recolorCancel').hidden=false;$('recolorProgress').hidden=false;$('recolorProgress').removeAttribute('value');
  $('recolorStatus').textContent='Rendering the verified full-resolution processed output…';
  let canvas;
  try{
    const rendered=await renderExportCanvas(image,settings,{signal:controller.signal,onJob:job=>{controller.cancelProcessing=job.cancel;}});
    canvas=rendered.output;
    if(fullAuditSnapshot!==snapshot||paletteAuditResult!==audit)throw new Error('Full-output audit changed. Measure again.');
    const result=await recolorAuditedCanvas(canvas,audit,plan.from,plan.to,{signal:controller.signal,onProgress:({completed,total})=>{
      if(recolorRun!==controller||controller.signal.aborted)return;
      $('recolorProgress').value=.9*completed/total;
      $('recolorStatus').textContent=`Checking original pixels and replacing exact matches · ${completed}/${total} rows`;
    }});
    canvas.width=canvas.height=1;canvas=null;
    if(controller.signal.aborted)throw new DOMException('Color replacement cancelled.','AbortError');
    $('recolorStatus').textContent='Encoding exact lossless indexed PNG…';
    const blob=await encodeIndexedPNG(result.image);
    if(controller.signal.aborted||!paletteAudit.open||fullAuditSnapshot!==snapshot||paletteAuditResult!==audit)return;
    downloadBlob(blob,safeOutputFilename(name,'png',new Set(),{suffix:`-rgb-${plan.from.slice(1)}-to-${plan.to.slice(1)}`}));
    $('recolorStatus').textContent=`Exported indexed PNG · ${plan.count.toLocaleString('en-US')} exact matches · ${formatBytes(blob.size)}.`;
  }catch(error){
    if(recolorRun===controller)$('recolorStatus').textContent=controller.signal.aborted?'Color replacement cancelled.':error.message||'Color replacement failed.';
  }finally{
    if(canvas)canvas.width=canvas.height=1;
    if(activeExportController===controller)activeExportController=null;
    if(recolorRun===controller)recolorRun=null;
    $('recolorCancel').hidden=true;$('recolorProgress').hidden=true;
    $('download').disabled=!source||!previewReady||!!activeExportController;
    if(paletteAudit.open&&paletteAuditResult===audit){
      $('auditDownload').disabled=false;$('auditPreviewMode').disabled=false;$('auditUseColors').disabled=!audit.colors||audit.colors.length<2;
      if(controller.signal.aborted)$('recolorStatus').textContent='Color replacement cancelled.';
      refreshRecolorPlan({preserveStatus:true});
    }
  }
});
const tileInspector=$('tileInspector');
let tileSeamReport=null,tileRepeatPlan=null,tileMismatchIndex=0;
const displayRGBA=rgba=>'#'+rgba.map(n=>n.toString(16).padStart(2,'0')).join('').toUpperCase();
function paintTileMismatchOverlay(){
  const overlay=$('tileMismatchOverlay');
  overlay.hidden=!$('tileMismatches').checked||!tileSeamReport||!tileRepeatPlan;
  if(overlay.hidden){overlay.width=overlay.height=1;return;}
  overlay.width=tileRepeatPlan.width;overlay.height=tileRepeatPlan.height;
  const context=overlay.getContext('2d'),axis=$('tileMismatchAxis').value;
  if(!context)return;
  const selected=tileSeamReport[axis].mismatches[tileMismatchIndex];
  const marks=seamMarks(tileSeamReport,tileRepeatPlan,{axis,coordinate:selected?.coordinate});
  function stroke(mark,width,color){
    context.fillStyle=color;
    if(mark.axis==='horizontal')context.fillRect(mark.x-Math.floor(width/2),mark.y,width,mark.length);
    else context.fillRect(mark.x,mark.y-Math.floor(width/2),mark.length,width);
  }
  for(const mark of marks)if(!mark.selected){stroke(mark,3,'#111315');stroke(mark,1,'#FF626C');}
  for(const mark of marks)if(mark.selected){stroke(mark,5,'#111315');stroke(mark,3,'#C7F31B');}
}
function refreshMismatchNavigator(){
  if(!tileSeamReport)return;
  const axis=$('tileMismatchAxis').value,matches=tileSeamReport[axis].mismatches;
  tileMismatchIndex=Math.max(0,Math.min(Math.max(0,matches.length-1),tileMismatchIndex));
  const pair=matches[tileMismatchIndex],horizontal=axis==='horizontal';
  $('tileMismatchPrevious').disabled=!pair||tileMismatchIndex===0;
  $('tileMismatchNext').disabled=!pair||tileMismatchIndex===matches.length-1;
  $('tileMismatchDownload').disabled=false;
  $('tileMismatchFirstLabel').textContent=horizontal?'Left (x = 0)':'Top (y = 0)';
  $('tileMismatchSecondLabel').textContent=horizontal?`Right (x = ${tileSeamReport.width-1})`:`Bottom (y = ${tileSeamReport.height-1})`;
  $('tileMismatchPosition').textContent=pair?`Mismatch ${tileMismatchIndex+1} / ${matches.length} · ${horizontal?'y':'x'} = ${pair.coordinate}`:'No mismatches on these opposite edges.';
  for(const [kind,rgba] of [['First',pair?.first],['Second',pair?.second]]){
    $('tileMismatch'+kind).textContent=rgba?displayRGBA(rgba):'—';
    $('tileMismatch'+kind+'Swatch').style.backgroundColor=rgba?displayRGBA(rgba):'transparent';
  }
  const difference=pair?.difference;
  $('tileMismatchDifference').textContent=pair?`Difference: ${difference==='rgb'?'RGB':difference==='alpha'?'alpha':'RGB and alpha'}. Values are RGBA hex (#RRGGBBAA).`:'All pairs match under the alpha rule.';
  paintTileMismatchOverlay();
}
function refreshTileInspector() {
  const preview=$('outputCanvas'),repeats=Number($('tileRepeats').value);
  tileRepeatPlan=drawTiles($('tileCanvas'),preview,repeats);
  tileSeamReport=inspectTileSeams(preview.getContext('2d').getImageData(0,0,preview.width,preview.height));
  function count(edge){return Math.round(100*edge.matching/edge.total)+'% · '+edge.matching+'/'+edge.total;}
  $('tileHorizontal').textContent=count(tileSeamReport.horizontal);
  $('tileVertical').textContent=count(tileSeamReport.vertical);
  $('tileSurface').style.setProperty('--tile-step',(100/repeats)+'%');
  $('tileGrid').hidden=!$('tileGuides').checked;
  $('tileInfo').textContent=preview.width+' × '+preview.height+' px preview · '+repeats+' × '+repeats+' repeat'+(tileRepeatPlan.scaled?' · reduced for inspection':'');
  refreshMismatchNavigator();
}
$('tileInspectorOpen').addEventListener('click',()=>{
  if($('tileInspectorOpen').disabled || $('canvasStage').hidden)return;
  tileMismatchIndex=0;
  $('tileMismatchAxis').value='horizontal';
  refreshTileInspector();
  if(!tileSeamReport.horizontal.mismatches.length&&tileSeamReport.vertical.mismatches.length){
    $('tileMismatchAxis').value='vertical';refreshMismatchNavigator();
  }
  tileInspector.showModal();
});
$('tileInspectorClose').addEventListener('click',()=>tileInspector.close());
$('tileRepeats').addEventListener('change',refreshTileInspector);
$('tileGuides').addEventListener('change',()=>{$('tileGrid').hidden=!$('tileGuides').checked;});
$('tileMismatches').addEventListener('change',paintTileMismatchOverlay);
$('tileMismatchAxis').addEventListener('change',()=>{tileMismatchIndex=0;refreshMismatchNavigator();});
$('tileMismatchPrevious').addEventListener('click',()=>{tileMismatchIndex--;refreshMismatchNavigator();});
$('tileMismatchNext').addEventListener('click',()=>{tileMismatchIndex++;refreshMismatchNavigator();});
$('tileMismatchDownload').addEventListener('click',()=>{
  if(!tileSeamReport||!previewReady)return;
  const blob=new Blob([JSON.stringify(tileSeamReport,null,2)+'\n'],{type:'application/json'});
  downloadBlob(blob,safeOutputFilename(sourceName,'png',new Set(),{suffix:'-tile-seams'}).replace(/\.png$/,'.json'));
});
tileInspector.addEventListener('close',()=>{
  if(!tileInspector.open){
    $('tileCanvas').width=$('tileCanvas').height=1;
    $('tileMismatchOverlay').width=$('tileMismatchOverlay').height=1;
    tileSeamReport=null;tileRepeatPlan=null;tileMismatchIndex=0;$('tileMismatchDownload').disabled=true;
  }
});

$('algorithmCompareOpen').addEventListener('click', () => {
  $('algorithmCompare').showModal();
  renderAlgorithmComparison();
});
$('algorithmCompareClose').addEventListener('click', () => $('algorithmCompare').close());
$('runAlgorithmCompare').addEventListener('click', renderAlgorithmComparison);
for (const button of document.querySelectorAll('.apply-compare')) {
  button.addEventListener('click', () => applyComparisonResult(button.dataset.apply));
}
$('compareAlgorithmA').addEventListener('change', renderAlgorithmComparison);
$('compareAlgorithmB').addEventListener('change', renderAlgorithmComparison);
$('paletteCategory').addEventListener('change',refreshPaletteSelector);
$('paletteSearch').addEventListener('input',refreshPaletteSelector);
$('newPalette').addEventListener('click',()=>{
  try {
    const palette=createCustomPalette('My Palette',activePalette.colors.slice(0,Math.max(2,Math.min(activePalette.colors.length,8))));
    setActivePalette(palette);
    $('customPaletteName').value=palette.name;
    showPaletteMessage('New unsaved palette created. Edit colors, then save locally.');
  } catch(error) {showPaletteMessage(error.message);}
});
$('duplicatePalette').addEventListener('click',()=>{
  try {
    const palette=createCustomPalette(`${activePalette.name} Copy`,activePalette.colors);
    setActivePalette(palette);
    $('customPaletteName').value=palette.name;
    showPaletteMessage('Palette duplicated. Save locally to keep it after reload.');
  } catch(error) {showPaletteMessage(error.message);}
});
$('addPaletteColor').addEventListener('click',()=>{
  if(activePalette.colors.length>=256){showPaletteMessage('A palette can contain at most 256 colors.');return;}
  const candidates=['#B6F36B','#FF6B6B','#4ECDC4','#FFE66D','#7B61FF'];
  const color=candidates.find(item=>!activePalette.colors.includes(item)) ?? rgbToHex([Math.floor(Math.random()*256),Math.floor(Math.random()*256),Math.floor(Math.random()*256)]);
  if(activePalette.colors.includes(color)){showPaletteMessage('Choose a unique color before adding another.');return;}
  $('preset').value='';
  activePalette={...activePalette,colors:[...activePalette.colors,color]};
  renderPaletteEditor();commitSettings();scheduleRender();
});
$('customPaletteName').addEventListener('change',()=>{
  try {
    $('preset').value='';
    activePalette=updateCustomPalette({...activePalette,builtIn:false},{name:$('customPaletteName').value});
    renderPaletteEditor();commitSettings();scheduleRender();showPaletteMessage('Palette name updated. Save locally to persist it.');
  }catch(error){showPaletteMessage(error.message);$('customPaletteName').value=activePalette.name;}
});
$('savePalette').addEventListener('click',saveActivePalette);
$('deletePalette').addEventListener('click',()=>{
  const index=customPalettes.findIndex(item=>item.id===activePalette.id);
  if(index<0)return;
  const previous=customPalettes.slice();
  customPalettes.splice(index,1);
  if(!persistCustomPalettes()){customPalettes=previous;return;}
  setActivePalette(getPalette('black-white'));
  showPaletteMessage('Saved palette deleted.');
});
$('resetPalette').addEventListener('click',()=>{
  const builtIn=BUILT_IN_PALETTES.find(item=>item.id===activePalette.id);
  const saved=customPalettes.find(item=>item.id===activePalette.id);
  if(builtIn)setActivePalette(builtIn);
  else if(saved)setActivePalette(saved);
  else showPaletteMessage('This unsaved palette has no saved version to restore.');
});
$('importPalette').addEventListener('click',()=>$('paletteFile').click());
$('paletteFile').addEventListener('change',async event=>{
  const file=event.target.files?.[0];event.target.value='';
  if(!file)return;
  try {
    const isJSON=/\.json$/i.test(file.name);
    const format=detectPaletteFormat(file.name);
    if(!isJSON&&!format)throw new Error('Choose a JSON, GPL, HEX/TXT or CSS palette.');
    if(file.size>(isJSON?64*1024:MAX_PALETTE_TEXT_BYTES))throw new RangeError('Palette file exceeds the allowed size.');
    const imported=isJSON?parsePaletteJSON(await file.text()):importPaletteText(await file.text(),format);
    const palette=createCustomPalette(imported.name,imported.colors);
    setActivePalette(palette);
    $('customPaletteName').value=palette.name;
    showPaletteMessage('Palette imported. Save locally to keep it after reload.');
  }catch(error){showPaletteMessage(error.message);}
});
$('exportPalette').addEventListener('click',()=>{
  try {
    const format=$('paletteExportFormat').value;
    const palette={name:activePalette.name,colors:activePalette.colors};
    const definition=format==='json'?{extension:'json',mime:'application/json'}:PALETTE_TEXT_FORMATS[format];
    const text=format==='json'?serializePaletteJSON(palette):exportPaletteText(palette,format);
    const blob=new Blob([text],{type:definition.mime});
    const stem=activePalette.name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'palette';
    downloadBlob(blob,`${stem}.${definition.extension}`);
    showPaletteMessage(`Palette ${format.toUpperCase()} exported.`);
  }catch(error){showPaletteMessage(error.message);}
});
$('extractPalette').addEventListener('click',async()=>{
  try {
    if(!source)throw new Error('Import an image before extracting a palette.');
    const job=runImageJob('extract-palette',readSourcePixels(512),{
      options:{method:$('extractionMethod').value,colorCount:Number($('colorCount').value),seed:Number($('seed').value)}
    },{priority:'medium'});
    activeExtractionJob=job;
    $('extractPalette').disabled=true;
    $('cancelExtraction').hidden=false;
    const result=await job.promise;
    extractionDuration=result.durationMs;
    $('extractionTime').textContent=`${result.durationMs.toFixed(2)} ms · ${result.colors.length} colors`;
    if(result.colors.length<2)throw new Error('The image has fewer than two distinct visible colors; it cannot form a dither palette.');
    const palette=createCustomPalette(`Extracted ${result.colors.length}-Color`,result.colors);
    setActivePalette(palette);
    $('mode').value='color';updateLabels();commitSettings();
    showPaletteMessage(`${result.method==='k-means'?'K-Means':'Median Cut'} generated ${result.colors.length} colors in ${result.durationMs.toFixed(2)} ms. Save locally to reuse it.`);
  }catch(error){showPaletteMessage(error.message);}
  finally{
    activeExtractionJob=null;
    $('extractPalette').disabled=false;
    $('cancelExtraction').hidden=true;
  }
});
$('cancelExtraction').addEventListener('click',()=>activeExtractionJob?.cancel('Palette extraction cancelled.'));
for(const id of ['comparePaletteA','comparePaletteB'])$(id).addEventListener('change',renderAlgorithmComparison);
$('editorPreset').addEventListener('change', () => {
  if ($('editorPreset').value) applyEditorPreset();
});
$('saveEditorPreset').addEventListener('click', saveEditorPreset);
$('deleteEditorPreset').addEventListener('click', deleteEditorPreset);
$('importEditorPreset').addEventListener('click', () => $('editorPresetFile').click());
$('exportEditorPresets').addEventListener('click', async () => {
  try {
    const blob=new Blob([presetStore.exportJSON()],{type:'application/json'});
    const url=URL.createObjectURL(blob);
    const link=document.createElement('a');
    link.href=url;link.download='ditherrune-editor-presets.json';
    document.body.append(link);link.click();link.remove();
    setTimeout(()=>resources.revokeObjectURL(url),30_000);
    $('editorPresetMessage').textContent='Editor presets exported.';
  } catch (error) {
    $('editorPresetMessage').textContent=error.message;
  }
});
$('editorPresetFile').addEventListener('change', async event => {
  const file=event.target.files?.[0];
  event.target.value='';
  if (!file) return;
  try {
    const text=await file.text();
    const added=presetStore.importJSON(text);
    populateEditorPresets();
    $('editorPresetMessage').textContent=`Imported ${added.length} editor preset${added.length===1?'':'s'}.`;
  } catch (error) {
    $('editorPresetMessage').textContent=error.message;
  }
});
function restoreSession() {
  const saved = sessionStore.load();
  if (!saved) return;
  applySettings({...saved.settings,geometry:saved.geometry});
  history.reset(getSettings());updateHistoryButtons();
  geometry = validateGeometry(saved.geometry);
  if ($('geometryLabel')) $('geometryLabel').textContent = geometryLabel(geometry);
  setView(saved.view);
  applyTheme(saved.theme);
}

// This is a CSS-only layer in preview display coordinates, never a canvas draw.
function updatePreviewGrid() {
  const stage=$('canvasStage'),mode=stage.dataset.view??'processed';
  const output=$('outputCanvas'),original=$('originalCanvas');
  const sx=output.clientWidth/output.width,sy=output.clientHeight/output.height;
  const active=Boolean(pixelGridEnabled&&previewReady&&sx>=4&&sy>=4);
  stage.dataset.pixelGrid=active?'active':'inactive';
  $('pixelGridStatus').hidden=!pixelGridEnabled;
  $('pixelGridStatus').textContent=!pixelGridEnabled?'Grid off. Toggle it to show preview pixel boundaries at 400% or higher.':!previewReady?'Grid: waiting for preview.':active?'Grid: one cell per rendered preview pixel.':'Grid enabled · zoom to 400% or higher.';
  // For a split comparison both canvases share identical geometry, so a
  // single full overlay is correct. In side-by-side, each has its own layer.
  for(const [id,canvas,visible] of [
    ['pixelGridOriginal',original,holdingOriginal||mode==='original'||mode==='side-by-side'],
    ['pixelGridOutput',output,!holdingOriginal&&mode!=='original']
  ]){
    const grid=$(id);grid.hidden=!active||!visible;
    if(grid.hidden)continue;
    grid.style.left=`${canvas.offsetLeft}px`;grid.style.top=`${canvas.offsetTop}px`;
    grid.style.width=`${canvas.clientWidth}px`;grid.style.height=`${canvas.clientHeight}px`;
    grid.style.setProperty('--pixel-step-x',`${canvas.clientWidth/canvas.width}px`);
    grid.style.setProperty('--pixel-step-y',`${canvas.clientHeight/canvas.height}px`);
  }
}
function togglePreviewGrid(){
  if(!previewReady)return;
  pixelGridEnabled=!pixelGridEnabled;
  $('pixelGridToggle').setAttribute('aria-pressed',String(pixelGridEnabled));
  updatePreviewGrid();updatePixelMarkers();
  if(fitZoom)requestAnimationFrame(updateCanvasZoom);
}
$('pixelGridToggle').addEventListener('click',togglePreviewGrid);
function updatePixelMarkers() {
  const stage=$('canvasStage'), mode=stage.dataset.view ?? 'processed';
  const active=inspectorEnabled&&previewReady&&inspectedPixel;
  for(const [id,canvasId,visible] of [
    ['pixelMarkerOriginal','originalCanvas',mode==='side-by-side'||mode==='original'||holdingOriginal],
    ['pixelMarkerOutput','outputCanvas',!holdingOriginal&&mode!=='original']
  ]){
    const marker=$(id), canvas=$(canvasId);
    marker.hidden=!active||!visible;
    if(!marker.hidden){
      const zoomX=canvas.clientWidth/canvas.width,zoomY=canvas.clientHeight/canvas.height;
      const pixelGridActive=stage.dataset.pixelGrid==='active';
      marker.style.width=pixelGridActive?`${zoomX}px`:'';marker.style.height=pixelGridActive?`${zoomY}px`:'';
      marker.style.left=`${canvas.offsetLeft+(inspectedPixel.x+.5)*zoomX}px`;
      marker.style.top=`${canvas.offsetTop+(inspectedPixel.y+.5)*zoomY}px`;
    }
  }
}
function clearPixelReadout(message='Choose a pixel') {
  inspectedPixel=null;
  $('pixelPosition').textContent=message;
  $('pixelCopyStatus').textContent='';
  for(const kind of ['Original','Output']){
    $('pixel'+kind).textContent='—';
    $('pixel'+kind+'Alpha').textContent='—';
    $('pixel'+kind+'Swatch').style.backgroundColor='transparent';
    $('pixelCopy'+kind).disabled=true;
  }
  updatePixelMarkers();
}
function setPreviewReady(value) {
  previewReady=value;
  $('paletteAuditOpen').disabled=!value;
  $('upscaleOpen').disabled=!value;
  $('outlineOpen').disabled=!value;
  $('texturePaddingOpen').disabled=!value;
  $('nineSliceOpen').disabled=!value;
  $('alphaTrimOpen').disabled=!value;
  $('paletteSwapOpen').disabled=!value;
  if(!value&&$('texturePaddingDialog').open)closeTexturePadding();
  if(!value&&$('nineSliceDialog').open)closeNineSlice();
  if(!value&&$('alphaTrimDialog').open)closeAlphaTrim();
  if(!value&&$('paletteSwapDialog').open)closePaletteSwap();
  if(!value&&$('outlineDialog').open)closeOutlineDialog();
  if(!value&&$('upscaleDialog').open)closeUpscaleDialog();
  if(!value&&$('paletteAudit').open)closePaletteAudit();
  $('pixelInspect').disabled=!value;
  $('pixelGridToggle').disabled=!value;
  $('zoomPreset').disabled=!value;
  updatePreviewGrid();
  $('holdOriginal').disabled=!value;
  $('download').disabled=!value||!!activeExportController;
  if(!value){
    clearPixelReadout('Preview updating…');
    setHoldingOriginal(false);
  }else if(inspectorEnabled&&!inspectedPixel)clearPixelReadout();
}
function samplePreviewPixel(x,y) {
  if(!inspectorEnabled||!previewReady)return;
  const canvas=$('outputCanvas');
  x=Math.max(0,Math.min(canvas.width-1,x));y=Math.max(0,Math.min(canvas.height-1,y));
  inspectedPixel={x,y};
  $('pixelPosition').textContent=`X ${x} · Y ${y} / ${canvas.width} × ${canvas.height}`;
  $('pixelCopyStatus').textContent='';
  for(const [kind,id] of [['Original','originalCanvas'],['Output','outputCanvas']]){
    const data=$(id).getContext('2d').getImageData(x,y,1,1).data;
    const value=describePreviewPixel(data);
    $('pixel'+kind).textContent=value.hex;
    $('pixel'+kind+'Alpha').textContent=`Alpha ${value.alpha}%`;
    $('pixel'+kind+'Swatch').style.backgroundColor=value.rgba;
    $('pixelCopy'+kind).disabled=false;
  }
  updatePixelMarkers();
}
$('pixelInspect').addEventListener('click',()=>{
  if(!previewReady)return;
  inspectorEnabled=!inspectorEnabled;
  $('pixelInspect').setAttribute('aria-pressed',String(inspectorEnabled));
  $('pixelInspector').hidden=!inspectorEnabled;
  $('canvasStage').classList.toggle('inspecting',inspectorEnabled);
  $('canvasStage').tabIndex=inspectorEnabled?0:-1;
  clearPixelReadout();
  if(inspectorEnabled)$('canvasStage').focus({preventScroll:true});
  if(fitZoom)requestAnimationFrame(updateCanvasZoom);
});
$('canvasStage').addEventListener('click',event=>{
  if(!inspectorEnabled||!previewReady||spacePressed||event.button!==0)return;
  for(const canvas of [$('outputCanvas'),$('originalCanvas')]){
    const point=previewPixelAt(event.clientX,event.clientY,canvas.getBoundingClientRect(),canvas.width,canvas.height);
    if(point){samplePreviewPixel(point.x,point.y);$('canvasStage').focus({preventScroll:true});break;}
  }
});
$('canvasStage').addEventListener('keydown',event=>{
  if(!inspectorEnabled||!previewReady||event.target!==$('canvasStage'))return;
  const steps={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
  if(!steps[event.key])return;
  event.preventDefault();
  const base=inspectedPixel??{x:0,y:0}, [dx,dy]=steps[event.key];
  const step=event.shiftKey?10:1;
  samplePreviewPixel(base.x+dx*step,base.y+dy*step);
});
for(const kind of ['Original','Output'])$('pixelCopy'+kind).addEventListener('click',async()=>{
  const hex=$('pixel'+kind).textContent;
  try{await navigator.clipboard.writeText(hex);$('pixelCopyStatus').textContent=kind+' pixel color copied.';}
  catch{
    const selection=window.getSelection(),range=document.createRange();
    range.selectNodeContents($('pixel'+kind));selection.removeAllRanges();selection.addRange(range);
    $('pixelCopyStatus').textContent='Color selected. Use your device copy command.';
  }
});
function setHoldingOriginal(value) {
  holdingOriginal = Boolean(value&&previewReady);
  $('canvasStage').classList.toggle('holding-original', holdingOriginal);
  $('holdOriginal').setAttribute('aria-pressed', String(holdingOriginal));
  updatePreviewGrid();
  updatePixelMarkers();
}
$('holdOriginal').addEventListener('pointerdown', event => {
  if(event.button!==0)return;
  event.preventDefault();
  setHoldingOriginal(true);
  try { $('holdOriginal').setPointerCapture?.(event.pointerId); } catch {}
});
$('holdOriginal').addEventListener('pointerup', event => {
  event.preventDefault();
  setHoldingOriginal(false);
  try { $('holdOriginal').releasePointerCapture?.(event.pointerId); } catch {}
});
$('holdOriginal').addEventListener('pointercancel', () => setHoldingOriginal(false));
$('holdOriginal').addEventListener('lostpointercapture', () => setHoldingOriginal(false));
$('holdOriginal').addEventListener('keydown',event=>{if([' ','Enter'].includes(event.key)){event.preventDefault();event.stopPropagation();setHoldingOriginal(true);}});
$('holdOriginal').addEventListener('keyup',event=>{if([' ','Enter'].includes(event.key)){event.preventDefault();setHoldingOriginal(false);}});
$('holdOriginal').addEventListener('blur',()=>setHoldingOriginal(false));

$('zoomIn').addEventListener('click', () => setZoom(zoom * 1.25));
$('zoomOut').addEventListener('click', () => setZoom(zoom / 1.25));
$('zoomValue').addEventListener('click', resetZoomAndPan);
$('zoomActual').addEventListener('click', () => setZoom(1));
$('zoomPreset').addEventListener('change',event=>{const value=event.target.value;if(value==='fit')resetZoomAndPan();else if(['1','2','4','8'].includes(value))setZoom(Number(value));});
function applyTheme(theme) {
  const next = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  $('brandLogo').src = next === 'light' ? 'assets/dither-orbit-lockup-light.svg' : 'assets/dither-orbit-lockup-dark.svg';
  document.querySelector('meta[name="theme-color"]').content = next === 'light' ? '#ECE9E0' : '#111315';
  $('theme').setAttribute('aria-label', next === 'light' ? 'Switch to dark theme' : 'Switch to light theme');
  scheduleSessionSave();
}
$('theme').addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  applyTheme(next);
});
const canvasWrap = $('canvasWrap');
canvasWrap.addEventListener('pointerdown', event => {
  if (!spacePressed && event.button !== 1) return;
  event.preventDefault();
  try { canvasWrap.setPointerCapture?.(event.pointerId); } catch {}
  panState = {
    x: event.clientX,
    y: event.clientY,
    scrollLeft: canvasWrap.scrollLeft,
    scrollTop: canvasWrap.scrollTop
  };
});
canvasWrap.addEventListener('lostpointercapture', () => {panState = null;});
canvasWrap.addEventListener('pointermove', event => {
  if (!panState) return;
  event.preventDefault();
  canvasWrap.scrollLeft = Math.max(0, panState.scrollLeft - (event.clientX - panState.x));
  canvasWrap.scrollTop = Math.max(0, panState.scrollTop - (event.clientY - panState.y));
});
canvasWrap.addEventListener('pointerup', event => {
  if (!panState) return;
  event.preventDefault();
  panState = null;
});
canvasWrap.addEventListener('pointercancel', () => {panState = null;});
window.addEventListener('resize', () => {if (fitZoom) updateCanvasZoom();});
function isEditableKeyboardTarget(target) {
  if (!(target instanceof Element)) return false;
  const tag = target.tagName?.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable;
}
const toolLauncher=$('toolLauncherDialog');
const launcherSearch=$('toolLauncherSearch');
const launcherList=$('toolLauncherList');
function launcherUnavailable(action){
  const target=$(action.id);
  if(!target||target.closest('[hidden]'))return 'Not available in this workspace.';
  if(action.requires!=='none'&&!source)return 'Import an image first.';
  if(['preview','idle-preview'].includes(action.requires)&&!previewReady)return 'Wait for the preview.';
  if(action.requires==='idle-preview'&&activeExportController)return 'Finish the current export.';
  if(target.disabled||target.getAttribute('aria-disabled')==='true')return 'Unavailable while the current task completes.';
  return '';
}
function activateLauncherAction(action){
  if(launcherUnavailable(action)){renderToolLauncher();return;}
  toolLauncher.close();
  $(action.id).click();
}
function renderToolLauncher(){
  const focused=document.activeElement?.dataset?.toolId;
  const scroll=launcherList.scrollTop;
  const actions=findToolActions(launcherSearch.value);
  let ready=0;
  const fragment=document.createDocumentFragment();
  for(const group of TOOL_GROUPS){
    const items=actions.filter(action=>action.group===group);
    if(!items.length)continue;
    const section=document.createElement('section');section.className='tool-launcher-group';
    const heading=document.createElement('h3');heading.textContent=group;section.append(heading);
    for(const action of items){
      const reason=launcherUnavailable(action);
      if(!reason)ready++;
      const button=document.createElement('button');button.type='button';button.className='tool-launcher-row';button.dataset.toolId=action.id;button.disabled=!!reason;
      const copy=document.createElement('span');copy.className='tool-launcher-copy';
      const label=document.createElement('strong');label.textContent=action.label;
      const description=document.createElement('small');description.textContent=action.description;
      copy.append(label,description);
      const badge=document.createElement('span');badge.className='tool-launcher-badge';
      const pressed=$(action.id)?.getAttribute('aria-pressed');
      badge.textContent=reason|| (pressed===null||pressed===undefined?'Ready':pressed==='true'?'On':'Off');
      button.append(copy,badge);button.addEventListener('click',()=>activateLauncherAction(action));section.append(button);
    }
    fragment.append(section);
  }
  if(!actions.length){const empty=document.createElement('p');empty.className='tool-launcher-empty';empty.textContent='No tools match. Try sprite, palette or export.';fragment.append(empty);}
  launcherList.replaceChildren(fragment);
  $('toolLauncherSummary').textContent=`${actions.length} ${actions.length===1?'tool':'tools'} · ${ready} ready`;
  launcherList.scrollTop=scroll;
  if(focused){const row=Array.from(launcherList.querySelectorAll('button:not(:disabled)')).find(item=>item.dataset.toolId===focused);(row||launcherSearch).focus({preventScroll:true});}
}
function openToolLauncher(){
  if(toolLauncher.open)return;
  launcherSearch.value='';renderToolLauncher();launcherList.scrollTop=0;toolLauncher.showModal();launcherSearch.focus();
}
$('toolLauncherOpen').addEventListener('click',openToolLauncher);
$('toolLauncherClose').addEventListener('click',()=>toolLauncher.close());
launcherSearch.addEventListener('input',()=>{renderToolLauncher();launcherList.scrollTop=0;});
toolLauncher.addEventListener('keydown',event=>{
  if(event.key==='Escape'){event.preventDefault();toolLauncher.close();return;}
  const rows=[...launcherList.querySelectorAll('button:not(:disabled)')];
  const index=rows.indexOf(document.activeElement);
  if(event.key==='Enter'&&event.target===launcherSearch){event.preventDefault();rows[0]?.click();return;}
  if(!rows.length)return;
  let next=-1;
  if(event.key==='ArrowDown')next=(index+1)%rows.length;
  else if(event.key==='ArrowUp')next=index<0?rows.length-1:(index+rows.length-1)%rows.length;
  else if(index>=0&&event.key==='Home')next=0;
  else if(index>=0&&event.key==='End')next=rows.length-1;
  if(next>=0){event.preventDefault();rows[next].focus();}
});
const launcherAvailabilityObserver=new MutationObserver(()=>{if(toolLauncher.open)renderToolLauncher();});
for(const action of TOOL_ACTIONS){const target=$(action.id);if(target)launcherAvailabilityObserver.observe(target,{attributes:true,attributeFilter:['disabled','aria-disabled','aria-pressed','hidden']});}
function openShortcutsDialog() {
  $('shortcutsDialog').showModal();
}
function closeShortcutsDialog() {
  if ($('shortcutsDialog').open) $('shortcutsDialog').close();
}
$('compareLine').addEventListener('keydown', event => {
  const current = Number($('compare').value);
  const minimum = Number($('compare').getAttribute('aria-valuemin') ?? 0);
  const maximum = Number($('compare').getAttribute('aria-valuemax') ?? 100);
  const step = event.shiftKey ? 10 : 1;
  let value = current;
  if (event.key === 'ArrowLeft') value = Math.max(minimum, current - step);
  else if (event.key === 'ArrowRight') value = Math.min(maximum, current + step);
  else if (event.key === 'Home') value = minimum;
  else if (event.key === 'End') value = maximum;
  if (value !== current) {
    event.preventDefault();
    $('compare').value = String(value);
    updateComparison();
  }
});
window.addEventListener('keydown', event => {
  if (event.defaultPrevented || document.querySelector('dialog[open]') || isEditableKeyboardTarget(event.target)) return;
  const modifier = event.ctrlKey || event.metaKey;
  const key = event.key?.toLowerCase?.() ?? '';
  if (modifier) {
    if (key === 'k' && !event.altKey) {event.preventDefault();openToolLauncher();return;}
    if (key === 'z') {
      event.preventDefault();
      (event.shiftKey ? $('redo') : $('undo')).click();
      return;
    }
    if (key === 'y') {
      event.preventDefault();
      $('redo').click();
      return;
    }
    if (key === 'o') {
      event.preventDefault();
      $('file').click();
      return;
    }
    if (key === 's') {
      event.preventDefault();
      $('download').click();
      return;
    }
    if (key === 'r') {
      event.preventDefault();
      resetSettings();
      return;
    }
    if (key === 'e') {
      event.preventDefault();
      $('download').click();
      return;
    }
  }
  if (isEditableKeyboardTarget(event.target)) return;
  if (key === ' ') {
    if(event.target instanceof Element && event.target.closest('button,a,[role=button],[role=slider]'))return;
    event.preventDefault();
    spacePressed = true;
    return;
  }
  if (key === '?') {
    event.preventDefault();
    openShortcutsDialog();
    return;
  }
  if (modifier) return;
  if (key === '+') { event.preventDefault(); setZoom(zoom * 1.25); return; }
  if (key === '-') { event.preventDefault(); setZoom(zoom / 1.25); return; }
  if (key === '0') { event.preventDefault(); resetZoomAndPan(); return; }
  if (['1','2','4','8'].includes(key)) { event.preventDefault(); setZoom(Number(key)); return; }
  if (key === 'g' && !event.repeat) { event.preventDefault(); togglePreviewGrid(); return; }
});
window.addEventListener('blur',()=>{spacePressed=false;panState=null;setHoldingOriginal(false);});
window.addEventListener('keyup', event => {
  const key = event.key?.toLowerCase?.() ?? '';
  if (key === ' ') spacePressed = false;
});
$('shortcutsOpen').addEventListener('click', openShortcutsDialog);
$('shortcutsClose').addEventListener('click', closeShortcutsDialog);
$('clearSession').addEventListener('click', () => {
  sessionStore.clear();
  $('editorPresetMessage').textContent='Saved session cleared.';
});

updateLabels();
populateSelectors();
populateComparisonSelectors();
populateEditorPresets();
updateLabels();
updateHistoryButtons();
updateExportControls();
initializeExportCapabilities();
restoreSession();

if (new URLSearchParams(location.search).get('sample') === '1') trySample();
