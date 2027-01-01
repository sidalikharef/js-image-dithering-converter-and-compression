import {relativeLuminance,hexToRGB} from './color-space.mjs';

// WCAG 2.2 SC 1.4.3 and 1.4.6; the four tests compare the unrounded ratio.
// Formula and sRGB transfer function: https://www.w3.org/TR/WCAG22/#dfn-relative-luminance
export const TEXT_CONTRAST_THRESHOLDS=Object.freeze({aaNormal:4.5,aaLarge:3,aaaNormal:7,aaaLarge:4.5});
function exactHex(value){
  if(typeof value!=='string'||!/^#[a-f\d]{6}$/i.test(value))throw new TypeError('Enter an opaque six-digit HEX color (#RRGGBB).');
  return value.toUpperCase();
}
export function textContrast(foreground,background){
  foreground=exactHex(foreground);background=exactHex(background);
  const foregroundLuminance=relativeLuminance(hexToRGB(foreground)),backgroundLuminance=relativeLuminance(hexToRGB(background));
  const ratio=(Math.max(foregroundLuminance,backgroundLuminance)+.05)/(Math.min(foregroundLuminance,backgroundLuminance)+.05);
  const passes=Object.fromEntries(Object.entries(TEXT_CONTRAST_THRESHOLDS).map(([key,threshold])=>[key,ratio>=threshold]));
  return {foreground,background,foregroundLuminance,backgroundLuminance,ratio,passes};
}
export function paletteTextContrast(foreground,background,colors){
  if(!Array.isArray(colors)||colors.length>256)throw new RangeError('Choose at most 256 opaque palette colors.');
  const pair=textContrast(foreground,background);
  const candidates=[...new Set(colors.map(exactHex))].map(color=>textContrast(color,pair.background));
  candidates.sort((a,b)=>b.ratio-a.ratio||(a.foreground<b.foreground?-1:a.foreground>b.foreground?1:0));
  return {schemaVersion:1,standard:'WCAG 2.2',scope:'opaque-srgb-text-contrast-only',thresholds:{...TEXT_CONTRAST_THRESHOLDS},pair,candidates};
}
