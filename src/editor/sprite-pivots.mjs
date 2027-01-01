import {planSpriteSheet,spriteManifest,MAX_SPRITE_FRAMES} from './sprite-sheet.mjs';

export const SPRITE_PIVOT_PRESETS=Object.freeze({
  'top-left':'Top left','top-center':'Top center','top-right':'Top right',
  'center-left':'Center left',center:'Center','center-right':'Center right',
  'bottom-left':'Bottom left','bottom-center':'Bottom center','bottom-right':'Bottom right'
});
function dimension(value){return Number.isSafeInteger(value)&&value>0;}
export function validateSpritePivot(width,height,point){
  if(!dimension(width)||!dimension(height)||!Number.isSafeInteger(point?.x)||!Number.isSafeInteger(point?.y)||point.x<0||point.y<0||point.x>=width||point.y>=height)
    throw new RangeError('Choose integer pixel indices inside the original complete frame.');
  return {x:point.x,y:point.y};
}
export function spritePivotPreset(width,height,preset='center'){
  if(!dimension(width)||!dimension(height)||!Object.hasOwn(SPRITE_PIVOT_PRESETS,preset))throw new RangeError('Choose a valid frame and shared anchor preset.');
  const cx=Math.floor((width-1)/2),cy=Math.floor((height-1)/2);
  return {x:preset.endsWith('left')?0:preset.endsWith('right')?width-1:cx,y:preset.startsWith('top')?0:preset.startsWith('bottom')?height-1:cy};
}
/** Map a visible canvas pointer to a source cell pixel, independently of the
 * canvas backing resolution, browser zoom and device pixel ratio. */
export function spritePivotFromPointer(width,height,clientX,clientY,rect){
  if(!dimension(width)||!dimension(height)||![clientX,clientY,rect?.left,rect?.top,rect?.width,rect?.height].every(Number.isFinite)||rect.width<=0||rect.height<=0)
    throw new RangeError('Invalid pivot preview coordinates.');
  return {x:Math.max(0,Math.min(width-1,Math.floor((clientX-rect.left)*width/rect.width))),y:Math.max(0,Math.min(height-1,Math.floor((clientY-rect.top)*height/rect.height)))};
}
export function spritePivotNudge(width,height,point,dx,dy){
  const valid=validateSpritePivot(width,height,point);
  if(!Number.isSafeInteger(dx)||!Number.isSafeInteger(dy)||Math.abs(dx)>1||Math.abs(dy)>1)throw new RangeError('Nudge by at most one pixel.');
  return {x:Math.max(0,Math.min(width-1,valid.x+dx)),y:Math.max(0,Math.min(height-1,valid.y+dy))};
}
export function spritePivotGridKey(plan){
  const validated=planSpriteSheet(plan?.width,plan?.height,plan);
  return JSON.stringify([validated.width,validated.height,validated.frameWidth,validated.frameHeight,validated.offsetX,validated.offsetY,validated.spacingX,validated.spacingY]);
}
/** Engine-neutral metadata, separate from existing v1/v2 PNG ZIP and APNG.
 * Integer x/y are zero-based pixel-center indices in each original untrimmed
 * cell, with corresponding integer sheet pixel indices. Frames are row-major. */
export function spritePivotManifest(plan,{preset='center',overrides=[]}={}){
  const valid=planSpriteSheet(plan?.width,plan?.height,plan),base=spriteManifest(valid);
  const defaultPoint=spritePivotPreset(valid.frameWidth,valid.frameHeight,preset);
  if(!Array.isArray(overrides)||overrides.length>MAX_SPRITE_FRAMES)throw new RangeError('At most 512 frame overrides are supported.');
  const overrideMap=new Map();
  for(const entry of overrides){
    if(!Number.isSafeInteger(entry?.frameIndex)||entry.frameIndex<0||entry.frameIndex>=valid.count||overrideMap.has(entry.frameIndex))throw new RangeError('Invalid or duplicate zero-based frame override index.');
    overrideMap.set(entry.frameIndex,validateSpritePivot(valid.frameWidth,valid.frameHeight,entry));
  }
  const frames=valid.frames.map((frame,frameIndex)=>{
    const overridden=overrideMap.has(frameIndex),pivot=overrideMap.get(frameIndex)||defaultPoint;
    return {frameIndex,frameNumber:frame.index,filename:frame.filename,row:frame.row,column:frame.column,rect:{x:frame.x,y:frame.y,width:frame.width,height:frame.height},
      pivot:{...pivot},sheetPivot:{x:frame.x+pivot.x,y:frame.y+pivot.y},overridden};
  });
  return {schemaVersion:1,scope:'sprite-complete-frame-pivots',coordinateSystem:'zero-based integer pixel-center indices; top-left origin; original untrimmed complete frames',order:'row-major; frameIndex zero-based, frameNumber one-based',sheet:base.sheet,grid:base.grid,sharedPreset:preset,sharedPivot:defaultPoint,overrideCount:overrideMap.size,frames};
}
