// Playback works on the bounded row-major plan; frame numbers are one-based.
export const MIN_SPRITE_FPS=1;
export const MAX_SPRITE_FPS=24;

export function validateAnimationRange(count,{start=1,end=count,fps=8,loop=true}={}) {
  if(!Number.isSafeInteger(count)||count<1||count>512)throw new RangeError('A valid sprite grid is required.');
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<1||end<start||end>count)
    throw new RangeError(`Enter a range from 1 to ${count}, with start at or before end.`);
  if(!Number.isSafeInteger(fps)||fps<MIN_SPRITE_FPS||fps>MAX_SPRITE_FPS)
    throw new RangeError('Playback speed must be 1–24 frames per second.');
  if(typeof loop!=='boolean')throw new TypeError('Loop must be enabled or disabled.');
  return {start,end,fps,loop};
}

export function advanceAnimationFrame(frame,range,steps=1) {
  const {start,end,loop}=range;
  if(!Number.isSafeInteger(frame)||frame<start||frame>end||!Number.isSafeInteger(steps)||steps<0)
    throw new RangeError('Invalid playback position.');
  const length=end-start+1;
  // Reduce steps before adding, avoiding large integer overflow.
  if(loop)return {frame:start+((frame-start)+(steps%length))%length,finished:false};
  return {frame:frame+Math.min(steps,end-frame),finished:steps>=end-frame};
}

/** Actual source-frame aspect ratio, scaled only for display. */
export function animationPreviewSize(width,height,maxEdge=256) {
  if(![width,height,maxEdge].every(v=>Number.isSafeInteger(v)&&v>0))
    throw new RangeError('Invalid sprite frame dimensions.');
  const scale=Math.min(1,maxEdge/width,maxEdge/height);
  return {width:Math.max(1,Math.round(width*scale)),height:Math.max(1,Math.round(height*scale)),reduced:scale<1};
}
