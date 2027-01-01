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
// Explicit playback order over the original complete row-major range.
// Ping-pong uses forward then the interior backwards; turnaround and cycle
// endpoints are not duplicated. A finite cycle ends at its last interior
// frame, and returning to the first occurs only with the next cycle.
export const SPRITE_PLAYBACK_ORDERS=Object.freeze(['forward','reverse','ping-pong']);
export function spritePlaybackSequence(count,{start=1,end=count,order='forward'}={}){
  const range=validateAnimationRange(count,{start,end});
  if(!SPRITE_PLAYBACK_ORDERS.includes(order))throw new RangeError('Choose forward, reverse, or ping-pong playback.');
  const frames=Array.from({length:range.end-range.start+1},(_,i)=>range.start+i);
  if(order==='reverse')frames.reverse();
  else if(order==='ping-pong')frames.push(...frames.slice(1,-1).reverse());
  return frames;
}
export function advancePlaybackPosition(position,length,loop,steps=1){
  if(!Number.isSafeInteger(length)||length<1||length>1022||!Number.isSafeInteger(position)||position<0||position>=length||
    typeof loop!=='boolean'||!Number.isSafeInteger(steps)||steps<0)throw new RangeError('Invalid playback sequence position.');
  if(loop)return {position:(position+(steps%length))%length,finished:false};
  return {position:position+Math.min(steps,length-1-position),finished:steps>=length-1-position};
}
