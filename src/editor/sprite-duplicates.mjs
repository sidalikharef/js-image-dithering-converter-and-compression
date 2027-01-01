import {planSpriteSheet,spriteManifest,MAX_SPRITE_FRAMES} from './sprite-sheet.mjs';
export const MAX_DUPLICATE_SCAN_PIXELS=4_000_000;
export const MAX_DUPLICATE_COMPARE_BYTES=64*1024*1024;
const abort=signal=>{if(signal?.aborted)throw new DOMException('Duplicate frame scan cancelled.','AbortError');};
const yieldDefault=()=>new Promise(resolve=>setTimeout(resolve,0));
export const supportsSpriteDuplicateHash=()=>typeof globalThis.crypto?.subtle?.digest==='function';
async function sha256(data){
  if(!supportsSpriteDuplicateHash())throw new Error('Exact duplicate report requires local SHA-256 support.');
  const digest=new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',data));
  return [...digest].map(v=>v.toString(16).padStart(2,'0')).join('');
}
export function validateSpriteDuplicatePlan(plan){
  const p=planSpriteSheet(plan?.width,plan?.height,plan),completePixels=p.count*p.frameWidth*p.frameHeight;
  if(p.count>MAX_SPRITE_FRAMES||completePixels>MAX_DUPLICATE_SCAN_PIXELS)
    throw new RangeError('Duplicate frame scan supports at most 512 complete frames and 4 MP total complete-frame pixels.');
  return {...p,completePixels};
}
function equalBytes(a,b){
  if(a.length!==b.length)return false;
  for(let i=0;i<a.length;i++)if(a[i]!==b[i])return false;
  return true;
}
/** Scan complete original frames in stable row-major order. Candidate hash
 * collisions are resolved by exact byte equality, never by hash alone.
 * Representatives retain at most 4 MP RGBA in total; no image is changed. */
export async function reportSpriteDuplicates(input,{readFrame,signal,onProgress=()=>{},yieldControl=yieldDefault,digest=sha256,sourceScope='browser-processed-rgba'}={}){
  abort(signal);if(!['browser-processed-rgba','raw-decoded-rgba'].includes(sourceScope))throw new RangeError('Unknown duplicate source scope.');const p=validateSpriteDuplicatePlan(input),base=spriteManifest(p);
  if(typeof readFrame!=='function'||typeof digest!=='function')throw new TypeError('A complete frame reader and hash function are required.');
  const groups=[],byHash=new Map(),frames=[];let comparisonBytes=0;
  const frameBytes=p.frameWidth*p.frameHeight*4;
  for(const [frameIndex,frame] of p.frames.entries()){
    abort(signal);const image=await readFrame(frame,frameIndex);abort(signal);
    if(image?.width!==frame.width||image?.height!==frame.height||!(image.data instanceof Uint8Array||image.data instanceof Uint8ClampedArray)||image.data.length!==frameBytes)
      throw new Error('Invalid complete-frame RGBA buffer.');
    const bytes=image.data,hash=await digest(bytes);abort(signal);
    if(typeof hash!=='string'||!/^[0-9a-f]{64}$/.test(hash))throw new Error('Invalid SHA-256 frame digest.');
    const candidates=byHash.get(hash)||[];let group=null;
    for(const candidate of candidates){
      comparisonBytes+=frameBytes;
      if(comparisonBytes>MAX_DUPLICATE_COMPARE_BYTES)throw new Error('Exact duplicate comparison work limit exceeded.');
      if(equalBytes(bytes,candidate.bytes)){group=candidate;break;}
    }
    if(!group){
      group={representativeIndex:frameIndex,representativeNumber:frame.index,sha256:hash,members:[],bytes:bytes.slice()};
      groups.push(group);candidates.push(group);byHash.set(hash,candidates);
    }
    group.members.push(frameIndex);
    frames.push({frameIndex,frameNumber:frame.index,filename:frame.filename,row:frame.row,column:frame.column,
      rect:{x:frame.x,y:frame.y,width:frame.width,height:frame.height},representativeIndex:group.representativeIndex,representativeNumber:group.representativeNumber,duplicate:frameIndex!==group.representativeIndex});
    onProgress({completed:frameIndex+1,total:p.count});await yieldControl();
  }
  abort(signal);const uniqueCount=groups.length,duplicateCount=p.count-uniqueCount;
  return {schemaVersion:1,scope:sourceScope==='raw-decoded-rgba'?'sprite-complete-frame-duplicates-raw-decoded-rgba':'sprite-complete-frame-duplicates',sourceScope,coordinateSystem:'zero-based integer top-left pixel edges; frameIndex zero-based, frameNumber one-based',
    equality:`exact complete-frame ${sourceScope==='raw-decoded-rgba'?'raw decoded':'browser-read'} RGBA bytes; SHA-256 candidates verified by byte equality; first row-major frame is representative`,
    sheet:base.sheet,grid:base.grid,frameCount:p.count,uniqueCount,duplicateCount,completePixels:p.completePixels,
    rawFrameBytes:frameBytes*p.count,uniqueRawBytes:frameBytes*uniqueCount,estimatedAvoidableRawBytes:frameBytes*duplicateCount,
    estimateScope:'uncompressed RGBA frame bytes only; not a PNG or ZIP compression estimate',
    groups:groups.map(({representativeIndex,representativeNumber,sha256,members})=>({representativeIndex,representativeNumber,sha256,members})),frames};
}
