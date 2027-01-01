import {planSpriteSheet,spriteManifest,MAX_SPRITE_FRAMES} from './sprite-sheet.mjs';
import {validateSpritePivot} from './sprite-pivots.mjs';
const dimension=value=>Number.isSafeInteger(value)&&value>0;
const bounded=(value,min,max)=>Math.max(min,Math.min(max,value));

export function validateSpriteHitbox(width,height,rect){
  if(!dimension(width)||!dimension(height))throw new RangeError('Choose a valid complete frame.');
  if(rect===null)return null;
  if(!rect||![rect.x,rect.y,rect.width,rect.height].every(Number.isSafeInteger)||rect.x<0||rect.y<0||rect.width<1||rect.height<1||rect.x+rect.width>width||rect.y+rect.height>height)
    throw new RangeError('Enter a positive integer rectangle fully inside the original complete frame.');
  return {x:rect.x,y:rect.y,width:rect.width,height:rect.height};
}
export function sharedSpriteHitbox(width,height,preset='none'){
  if(!['none','full-frame'].includes(preset))throw new RangeError('Choose no shared hitbox or full-frame shared rectangle.');
  return validateSpriteHitbox(width,height,preset==='none'?null:{x:0,y:0,width,height});
}
/** Endpoint cells inclusive; resulting rectangle edges use exclusive right and
 * bottom, so a click/tap is an exact 1×1 rectangle. */
export function spriteHitboxFromCells(width,height,start,end){
  start=validateSpritePivot(width,height,start);end=validateSpritePivot(width,height,end);
  return {x:Math.min(start.x,end.x),y:Math.min(start.y,end.y),width:Math.abs(start.x-end.x)+1,height:Math.abs(start.y-end.y)+1};
}
export function spriteHitboxNudge(width,height,rect,dx,dy,mode='move'){
  const valid=validateSpriteHitbox(width,height,rect);
  if(!valid||!['move','resize'].includes(mode)||![dx,dy].every(v=>Number.isSafeInteger(v)&&Math.abs(v)<=1))throw new RangeError('Choose a rectangle to move or resize one pixel.');
  if(mode==='move')return {...valid,x:bounded(valid.x+dx,0,width-valid.width),y:bounded(valid.y+dy,0,height-valid.height)};
  return {...valid,width:bounded(valid.width+dx,1,width-valid.x),height:bounded(valid.height+dy,1,height-valid.y)};
}
export function spriteHitboxManifest(plan,{preset='none',overrides=[]}={}){
  const valid=planSpriteSheet(plan?.width,plan?.height,plan),base=spriteManifest(valid),shared=sharedSpriteHitbox(valid.frameWidth,valid.frameHeight,preset);
  if(!Array.isArray(overrides)||overrides.length>MAX_SPRITE_FRAMES)throw new RangeError('At most 512 frame overrides are supported.');
  const map=new Map();
  for(const entry of overrides){
    if(!Number.isSafeInteger(entry?.frameIndex)||entry.frameIndex<0||entry.frameIndex>=valid.count||map.has(entry.frameIndex))throw new RangeError('Invalid or duplicate zero-based frame hitbox override index.');
    map.set(entry.frameIndex,validateSpriteHitbox(valid.frameWidth,valid.frameHeight,entry.hitbox));
  }
  const frames=valid.frames.map((frame,frameIndex)=>{
    const overridden=map.has(frameIndex),hitbox=overridden?map.get(frameIndex):shared;
    return {frameIndex,frameNumber:frame.index,filename:frame.filename,row:frame.row,column:frame.column,rect:{x:frame.x,y:frame.y,width:frame.width,height:frame.height},
      hitbox:hitbox?{...hitbox}:null,sheetHitbox:hitbox?{x:frame.x+hitbox.x,y:frame.y+hitbox.y,width:hitbox.width,height:hitbox.height}:null,overridden};
  });
  return {schemaVersion:1,scope:'sprite-complete-frame-hitboxes',coordinateSystem:'zero-based integer pixel edges; top-left origin; original untrimmed complete frames; right and bottom exclusive',order:'row-major; frameIndex zero-based, frameNumber one-based',sheet:base.sheet,grid:base.grid,sharedPreset:preset,sharedHitbox:shared,overrideCount:map.size,frames};
}
