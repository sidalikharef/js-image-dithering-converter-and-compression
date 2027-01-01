import {hexToRGB,relativeLuminance} from './color-space.mjs';
import {validatePaletteColors,validatePaletteName} from './palette-validation.mjs';
import {rgbHexToHSL} from './palette-harmony.mjs';

export const PALETTE_ORDER_METHODS=Object.freeze({
  'luminance-asc':'Relative luminance · dark to light',
  'luminance-desc':'Relative luminance · light to dark',
  hue:'HSL hue · neutrals first',
  rgb:'RGB · lexicographic',
  reverse:'Reverse original order'
});

/** Reorder only. No color synthesis, deduplication, interpolation or mutation. */
export function orderPalette(colors,method='luminance-asc'){
  const original=validatePaletteColors(colors);
  if(!Object.hasOwn(PALETTE_ORDER_METHODS,method))throw new RangeError('Choose a defined palette order.');
  const entries=original.map((hex,oldIndex)=>({hex,oldIndex,luminance:relativeLuminance(hexToRGB(hex)),...rgbHexToHSL(hex)}));
  const stable=(a,b)=>a.oldIndex-b.oldIndex;
  if(method==='reverse')entries.reverse();
  else if(method==='rgb')entries.sort((a,b)=>(a.hex<b.hex?-1:a.hex>b.hex?1:0)||stable(a,b));
  else if(method==='hue')entries.sort((a,b)=>{
    if(a.hue===null&&b.hue===null)return a.luminance-b.luminance||stable(a,b);
    if(a.hue===null)return -1;if(b.hue===null)return 1;
    return a.hue-b.hue||a.saturation-b.saturation||a.luminance-b.luminance||stable(a,b);
  });
  else entries.sort((a,b)=>(method==='luminance-desc'?-1:1)*(a.luminance-b.luminance)||stable(a,b));
  const mapping=entries.map((entry,newIndex)=>({oldIndex:entry.oldIndex,newIndex,hex:entry.hex})).sort((a,b)=>a.oldIndex-b.oldIndex);
  return {method,original,colors:entries.map(e=>e.hex),mapping,moved:mapping.filter(e=>e.oldIndex!==e.newIndex).length};
}
export function paletteOrderManifest(sourceName,outputName,colors,method){
  const result=orderPalette(colors,method);
  return {schemaVersion:1,scope:'palette-color-order-only',indexBase:0,sourceName:validatePaletteName(sourceName),outputName:validatePaletteName(outputName),method:result.method,originalColors:result.original,orderedColors:result.colors,moved:result.moved,mapping:result.mapping};
}
