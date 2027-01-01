export const MAX_SWAP_RULES=16,MAX_SWAP_SIDE=8192,MAX_SWAP_PIXELS=4_000_000;
const hex=/^#[0-9a-f]{6}$/i;
const normalizeHex=value=>{
  if(typeof value!=='string'||!hex.test(value.trim()))throw new RangeError('Enter exact six-digit hex RGB colors, such as #C7F31B.');
  return value.trim().toUpperCase();
};
const key=(r,g,b)=>(r<<16)|(g<<8)|b;
const abort=signal=>{if(signal?.aborted)throw new DOMException('Palette swap cancelled.','AbortError');};
const yieldDefault=()=>new Promise(resolve=>setTimeout(resolve,0));
export function validatePaletteSwapDimensions(width,height){
  if(![width,height].every(v=>Number.isSafeInteger(v)&&v>=1&&v<=MAX_SWAP_SIDE)||width*height>MAX_SWAP_PIXELS)
    throw new RangeError('Palette swap requires full processed dimensions within 4 MP and 8,192 px per side.');
  return {width,height,pixels:width*height};
}
export function validatePaletteSwapRules(rules){
  if(!Array.isArray(rules)||rules.length<1||rules.length>MAX_SWAP_RULES)throw new RangeError('Enter 1–16 exact RGB replacement rules.');
  const seen=new Set();
  return rules.map(rule=>{
    if(!rule||typeof rule!=='object'||Array.isArray(rule)||Object.keys(rule).sort().join(',')!=='from,to')throw new RangeError('Each rule requires exactly an original and replacement RGB.');
    const from=normalizeHex(rule.from),to=normalizeHex(rule.to);
    if(from===to)throw new RangeError('Choose a different replacement for '+from+'.');
    if(seen.has(from))throw new RangeError('Duplicate source RGB '+from+'. Each original color can have only one rule.');
    seen.add(from);return {from,to};
  });
}
/** Simultaneous exact RGB substitution over the ORIGINAL source values.
 * Never use a replacement as input for another rule; fully transparent pixels
 * remain untouched, all alpha bytes are retained. */
export async function applyPaletteSwap(image,rules,{signal,onProgress=()=>{},yieldControl=yieldDefault}={}){
  abort(signal);const p=validatePaletteSwapDimensions(image?.width,image?.height),valid=validatePaletteSwapRules(rules),data=image?.data;
  if(!(data instanceof Uint8Array||data instanceof Uint8ClampedArray)||data.length!==p.pixels*4)throw new RangeError('Expected exact decoded RGBA source pixels.');
  const rows=valid.map(r=>({...r,count:0,partial:0})),map=new Map(rows.map(row=>{
    const k=parseInt(row.to.slice(1),16);return [parseInt(row.from.slice(1),16),{row,r:k>>>16,g:(k>>>8)&255,b:k&255}];
  }));
  const out=new Uint8ClampedArray(data),stride=p.width*4;
  let matched=0,partial=0;
  for(let y=0;y<p.height;y++){
    abort(signal);
    for(let i=y*stride;i<(y+1)*stride;i+=4){
      const a=data[i+3];if(a===0)continue;
      const entry=map.get(key(data[i],data[i+1],data[i+2]));if(!entry)continue;
      entry.row.count++;matched++;
      if(a<255){entry.row.partial++;partial++;}
      out[i]=entry.r;out[i+1]=entry.g;out[i+2]=entry.b;
    }
    if((y+1)%64===0||y+1===p.height){onProgress({completed:y+1,total:p.height});await yieldControl();}
  }
  abort(signal);return {image:{width:p.width,height:p.height,data:out},rules:rows,matched,partial};
}
export function paletteSwapManifest(result){
  const p=validatePaletteSwapDimensions(result?.image?.width,result?.image?.height);
  if(!Array.isArray(result?.rules))throw new RangeError('Invalid palette swap result.');
  const valid=validatePaletteSwapRules(result.rules.map(({from,to})=>({from,to})));
  let count=0,partial=0;
  const rules=valid.map((pair,i)=>{
    const r=result.rules[i];
    if(![r.count,r.partial].every(v=>Number.isSafeInteger(v)&&v>=0)||r.partial>r.count)throw new RangeError('Invalid palette swap counts.');
    count+=r.count;partial+=r.partial;return {...pair,count:r.count,partial:r.partial};
  });
  if(count!==result.matched||partial!==result.partial||count>p.pixels)throw new RangeError('Invalid palette swap totals.');
  return {schemaVersion:1,scope:'palette-swap-processed-rgba',dimensions:{width:p.width,height:p.height},mapping:'simultaneous exact original visible RGB; no cascading; alpha-zero pixels untouched',
    rules,matched:count,partial,unchanged:p.pixels-count,unmatchedRules:rules.filter(r=>r.count===0).length};
}

export const MAX_SWAP_PRESET_BYTES=64*1024;
/** A portable rules-only preset, identical in web and CLI. Match reports are
 * intentionally not accepted as presets: explicit review precedes loading. */
export function parsePaletteSwapPreset(text){
  if(typeof text!=='string'||new TextEncoder().encode(text).length>MAX_SWAP_PRESET_BYTES)
    throw new RangeError('Palette swap preset must be JSON text no larger than 64 KiB.');
  let value;try{value=JSON.parse(text);}catch{throw new Error('Palette swap preset must be valid JSON.');}
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).sort().join(',')!=='rules,schemaVersion'||value.schemaVersion!==1)
    throw new RangeError('Choose a rules-only palette swap preset with exactly schemaVersion 1 and rules, not a match report.');
  return validatePaletteSwapRules(value.rules);
}
export function serializePaletteSwapPreset(rules){
  return JSON.stringify({schemaVersion:1,rules:validatePaletteSwapRules(rules)},null,2)+'\n';
}
