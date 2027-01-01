// Exact selective RGB replacement on a verified full-output palette audit.
// No canvas compositing of the replacement: preserve straight RGBA bytes
// even at very low alpha before handing them to the existing indexed encoder.
import {MAX_AUDIT_STRIPE_PIXELS,auditDecodedLocalPNG} from '../editor/palette-audit.mjs';

export const MAX_RECOLOR_PIXELS=4_000_000;
const RGB_LIMIT=256;
const hexPattern=/^#[0-9A-F]{6}$/i;
const cancelled=signal=>{if(signal?.aborted)throw new DOMException('Color replacement cancelled.','AbortError');};
const normalizeHex=value=>{
  if(typeof value!=='string'||!hexPattern.test(value.trim()))throw new RangeError('Enter an exact six-digit hex RGB color, such as #C7F31B.');
  return value.trim().toUpperCase();
};
const colorKey=(r,g,b)=>(r<<16)|(g<<8)|b;

function validateRecolorAudit(audit,scope){
  if(audit?.scope!==scope)throw new Error('An exact audit of the requested input is required. Preview counts cannot authorize exact replacement.');
  const {width,height,total,rgbaCount,colors}=audit;
  if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||width>32767||height>32767||
    width*height!==total||total>MAX_RECOLOR_PIXELS)
    throw new RangeError('Exact indexed recolor supports full outputs up to 4 MP.');
  if(!Number.isInteger(rgbaCount)||rgbaCount<1||rgbaCount>RGB_LIMIT)
    throw new RangeError('Exact indexed recolor requires an original full output with at most 256 distinct RGBA entries.');
  if(!Array.isArray(colors)||!colors.length||colors.length>RGB_LIMIT||audit.visibleColorCount!==colors.length)
    throw new RangeError('At least one exact visible RGB color is required.');
  if(![audit.opaque,audit.partial,audit.transparent].every(n=>Number.isSafeInteger(n)&&n>=0)||
    audit.opaque+audit.partial+audit.transparent!==total)
    throw new Error('Full-output audit is incomplete.');
  const seen=new Set();let colorTotal=0,partialTotal=0;
  for(const row of colors){
    const hex=normalizeHex(row.hex);
    if(seen.has(hex)||!Number.isSafeInteger(row.count)||row.count<1||!Number.isSafeInteger(row.partial)||row.partial<0||row.partial>row.count)
      throw new Error('Full-output audit color counts are invalid.');
    seen.add(hex);colorTotal+=row.count;partialTotal+=row.partial;
  }
  if(colorTotal!==audit.opaque+audit.partial||partialTotal!==audit.partial)throw new Error('Full-output audit color totals do not match.');
  return audit;
}
export function validateIndexedRecolorAudit(audit){
  return validateRecolorAudit(audit,'processed-full-resolution');
}
export function validateRecolorPair(from,to){
  const source=normalizeHex(from),replacement=normalizeHex(to);
  if(source===replacement)throw new Error('Choose a different replacement RGB color.');
  return {from:source,to:replacement};
}
function planForScope(audit,from,to,scope){
  validateRecolorAudit(audit,scope);
  const pair=validateRecolorPair(from,to);
  const row=audit.colors.find(c=>normalizeHex(c.hex)===pair.from);
  if(!row)throw new Error('Select an exact RGB color from the audited visible colors.');
  return {width:audit.width,height:audit.height,...pair,count:row.count,partial:row.partial};
}
export function planIndexedRecolor(audit,from,to){
  return planForScope(audit,from,to,'processed-full-resolution');
}

// Revalidate original counts, visible RGB groups and RGBA eligibility against
// the just-rendered snapshot. Copy read stripes into one bounded raw buffer;
// modify the copy only, never draw or write to the source canvas.
export async function recolorAuditedCanvas(canvas,audit,from,to,{signal,onProgress=()=>{},yieldControl=()=>new Promise(resolve=>setTimeout(resolve,0))}={}){
  cancelled(signal);
  const plan=planIndexedRecolor(audit,from,to);
  const {width,height}=plan;
  if(canvas?.width!==width||canvas?.height!==height)throw new Error('Full processed dimensions changed. Measure full output again.');
  const context=canvas.getContext('2d');
  if(!context)throw new Error('Could not read full-resolution processed pixels.');
  return recolorRows((x,y,w,h)=>context.getImageData(x,y,w,h),audit,plan,{signal,onProgress,yieldControl});
}

// CLI input is a raw decoded local PNG, not a browser processed image.
// Audit it independently, then feed bounded copies of its row stripes through
// the identical exact-match verifier. The input typed buffer is never mutated.
export async function recolorDecodedLocalPNG(image,from,to,{signal,onProgress=()=>{},yieldControl=async()=>{}}={}){
  cancelled(signal);
  const audit=auditDecodedLocalPNG(image),plan=planForScope(audit,from,to,'decoded-local-png');
  return recolorRows((_x,y,w,h)=>({width:w,height:h,data:image.data.slice(y*w*4,(y+h)*w*4)}),audit,plan,{signal,onProgress,yieldControl});
}
async function recolorRows(readStripe,audit,plan,{signal,onProgress,yieldControl}){
  cancelled(signal);
  const {width,height}=plan;
  const data=new Uint8Array(width*height*4),originalRGBA=new Set(),visible=new Map();
  const sourceKey=parseInt(plan.from.slice(1),16),replacementKey=parseInt(plan.to.slice(1),16);
  const replacement=[replacementKey>>>16,(replacementKey>>>8)&255,replacementKey&255];
  let matches=0,partialMatches=0,opaque=0,partial=0,transparent=0;
  const rows=Math.max(1,Math.floor(MAX_AUDIT_STRIPE_PIXELS/width));
  for(let y=0;y<height;y+=rows){
    cancelled(signal);
    const h=Math.min(rows,height-y),stripe=readStripe(0,y,width,h);
    if(stripe?.width!==width||stripe?.height!==h||!(stripe.data instanceof Uint8ClampedArray)||stripe.data.length!==width*h*4)
      throw new Error('Malformed full-resolution recolor stripe.');
    for(let i=0;i<stripe.data.length;i+=4){
      const alpha=stripe.data[i+3],key=colorKey(stripe.data[i],stripe.data[i+1],stripe.data[i+2]);
      originalRGBA.add((key*256+alpha)>>>0);
      if(originalRGBA.size>RGB_LIMIT)throw new Error('Original full output now exceeds 256 RGBA entries. Measure full output again.');
      if(alpha===0){transparent++;continue;}
      if(alpha===255)opaque++;else partial++;
      const bucket=visible.get(key)||{count:0,partial:0};bucket.count++;if(alpha!==255)bucket.partial++;visible.set(key,bucket);
      if(key!==sourceKey)continue;
      matches++;if(alpha!==255)partialMatches++;
      stripe.data[i]=replacement[0];stripe.data[i+1]=replacement[1];stripe.data[i+2]=replacement[2];
    }
    data.set(stripe.data,y*width*4);
    onProgress({completed:y+h,total:height});
    await yieldControl();
  }
  cancelled(signal);
  if(matches!==plan.count||partialMatches!==plan.partial||originalRGBA.size!==audit.rgbaCount||
    opaque!==audit.opaque||partial!==audit.partial||transparent!==audit.transparent||visible.size!==audit.colors.length||
    audit.colors.some(row=>{const found=visible.get(parseInt(row.hex.slice(1),16));return found?.count!==row.count||found?.partial!==row.partial;}))
    throw new Error('Full output no longer matches the audit. Measure full output again.');
  return {image:{width,height,data},plan};
}
