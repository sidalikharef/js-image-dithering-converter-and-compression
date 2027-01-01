import {hexToRGB,rgbToHex} from './color-space.mjs';

const scheme=(name,offsets)=>Object.freeze({name,offsets:Object.freeze(offsets)});
export const HARMONY_SCHEMES=Object.freeze({
  analogous:scheme('Analogous',[0,-30,30]),
  complementary:scheme('Complementary',[0,180]),
  split:scheme('Split complementary',[0,150,210]),
  triadic:scheme('Triadic',[0,120,240]),
  tetradic:scheme('Rectangular tetrad',[0,60,180,240]),
  square:scheme('Square tetrad',[0,90,180,270])
});
const wrapHue=h=>((h%360)+360)%360;
function validBase(value){
  if(typeof value!=='string'||!/^#[a-f\d]{6}$/i.test(value.trim()))throw new RangeError('Use an opaque six-digit HEX base color, such as #C7F31B.');
  return value.trim().toUpperCase();
}
// HSL is gamma-encoded sRGB color geometry, not perceptually uniform.
// See https://www.w3.org/TR/css-color-4/#hsl-colors
export function rgbHexToHSL(value){
  const [r,g,b]=hexToRGB(validBase(value)),max=Math.max(r,g,b),min=Math.min(r,g,b),delta=max-min;
  const lightness=(max+min)/510;
  if(delta===0)return {hue:null,saturation:0,lightness};
  let h;
  if(max===r)h=(g-b)/delta;
  else if(max===g)h=(b-r)/delta+2;
  else h=(r-g)/delta+4;
  const saturation=delta/(255-Math.abs(max+min-255));
  return {hue:wrapHue(h*60),saturation,lightness};
}
function hslHex(hue,saturation,lightness){
  const sector=wrapHue(hue)/60,c=(1-Math.abs(2*lightness-1))*saturation,x=c*(1-Math.abs((sector%2)-1)),m=lightness-c/2;
  const rgb=sector<1?[c,x,0]:sector<2?[x,c,0]:sector<3?[0,c,x]:sector<4?[0,x,c]:sector<5?[x,0,c]:[c,0,x];
  // Small epsilon stabilizes mathematically half-byte ties after floating
  // arithmetic; all actual generated components are bounded eight-bit sRGB.
  return rgbToHex(rgb.map(v=>Math.max(0,Math.min(255,Math.round((v+m)*255+1e-10)))));
}
export function generatePaletteHarmony({base,scheme:kind='analogous'}={}){
  base=validBase(base);
  if(!Object.hasOwn(HARMONY_SCHEMES,kind))throw new RangeError('Choose a defined hue harmony scheme.');
  const definition=HARMONY_SCHEMES[kind],hsl=rgbHexToHSL(base),achromatic=hsl.hue===null;
  const colors=[],samples=[],seen=new Set();
  for(const [i,offset] of definition.offsets.entries()){
    const hue=achromatic?null:wrapHue(hsl.hue+offset);
    const hex=offset===0||achromatic?base:hslHex(hue,hsl.saturation,hsl.lightness);
    const duplicate=seen.has(hex);
    if(!duplicate){seen.add(hex);colors.push(hex);}
    samples.push({index:i+1,offset,hue,hex,duplicate});
  }
  return {base,scheme:kind,hsl,achromatic,requested:definition.offsets.length,colors,samples,duplicateCount:definition.offsets.length-colors.length};
}
