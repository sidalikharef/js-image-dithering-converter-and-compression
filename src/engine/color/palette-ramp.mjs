import {hexToRGB,rgbToHex,rgbToLinearRGB,linearRGBToRGB,rgbToLab,labToLinearRGB} from './color-space.mjs';

export const MAX_RAMP_STEPS=32;
export const RAMP_METHODS=Object.freeze({
  srgb:'Interpolate gamma-encoded sRGB channels directly.',
  'linear-rgb':'Interpolate linear light, then convert back to sRGB.',
  lab:'Interpolate D65 CIELAB, then clip out-of-gamut channels to sRGB.'
});
const HEX=/^#[0-9A-F]{6}$/i;
// Ignore tiny matrix roundoff when a Lab conversion falls just outside a
// channel boundary. Actual RGB conversion still clamps all channels.
const GAMUT_EPSILON=1e-6;
function endpoint(value){
  if(typeof value!=='string'||!HEX.test(value.trim()))throw new RangeError('Use exact six-digit hex RGB endpoints, such as #C7F31B.');
  return value.trim().toUpperCase();
}
export function generatePaletteRamp({start,end,steps,method='srgb'}={}){
  start=endpoint(start);end=endpoint(end);
  if(!Number.isSafeInteger(steps)||steps<2||steps>MAX_RAMP_STEPS)
    throw new RangeError('Choose 2–32 requested swatches.');
  if(!Object.hasOwn(RAMP_METHODS,method))throw new RangeError('Choose sRGB, linear RGB or CIELAB interpolation.');
  const a=hexToRGB(start),b=hexToRGB(end);
  const vectors=method==='srgb'?[a,b]:method==='linear-rgb'?[rgbToLinearRGB(a),rgbToLinearRGB(b)]:[rgbToLab(a),rgbToLab(b)];
  const colors=[],samples=[],seen=new Set();
  let clippedCount=0;
  for(let i=0;i<steps;i++){
    const t=i/(steps-1);
    let hex,clipped=false;
    // Keep endpoints exactly as selected; no inverse-conversion roundoff.
    if(i===0)hex=start;
    else if(i===steps-1)hex=end;
    else{
      const value=vectors[0].map((channel,index)=>channel+(vectors[1][index]-channel)*t);
      if(method==='srgb')hex=rgbToHex(value);
      else if(method==='linear-rgb')hex=rgbToHex(linearRGBToRGB(value));
      else{
        const linear=labToLinearRGB(value);
        clipped=linear.some(channel=>channel< -GAMUT_EPSILON||channel>1+GAMUT_EPSILON);
        hex=rgbToHex(linearRGBToRGB(linear));
      }
    }
    if(clipped)clippedCount++;
    const duplicate=seen.has(hex);
    if(!duplicate){seen.add(hex);colors.push(hex);}
    samples.push({index:i+1,position:t,hex,duplicate,clipped});
  }
  return {method,start,end,requested:steps,colors,samples,duplicateCount:steps-colors.length,clippedCount};
}
