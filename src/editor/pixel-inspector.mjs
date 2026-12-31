/** Map a point in a displayed canvas to its zero-based backing-buffer pixel. */
export function previewPixelAt(clientX,clientY,rect,width,height) {
  if(!rect || ![clientX,clientY,rect.left,rect.top,rect.width,rect.height].every(Number.isFinite) ||
    rect.width<=0 || rect.height<=0 || !Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1) return null;
  const x=(clientX-rect.left)/rect.width,y=(clientY-rect.top)/rect.height;
  if(x<0||x>=1||y<0||y>=1)return null;
  return {x:Math.min(width-1,Math.floor(x*width)),y:Math.min(height-1,Math.floor(y*height))};
}

/** Hex is six digits for opaque samples, eight for samples with transparency. */
export function describePreviewPixel(rgba) {
  if(!rgba || rgba.length!==4 || !Array.from(rgba).every(v=>Number.isInteger(v)&&v>=0&&v<=255))
    throw new TypeError('Expected one RGBA pixel.');
  const [r,g,b,a]=rgba;
  const hex='#'+[r,g,b,...(a===255?[]:[a])].map(v=>v.toString(16).padStart(2,'0')).join('').toUpperCase();
  return {hex,alpha:Math.round(a/255*100),rgba:`rgba(${r}, ${g}, ${b}, ${a/255})`};
}
