// DitherRune: bounded, non-destructive diagnostics of the current processed preview.
const MAX_SIDE = 1536;
function valid(width,height) {
  if (!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>1024||height>1024)
    throw new RangeError('Tile inspector requires a bounded editor preview.');
}
export function tileLayout(width,height,repeats) {
  valid(width,height);
  if (![2,3,4].includes(repeats)) throw new RangeError('Choose two, three or four repeats.');
  const scale=Math.min(1,MAX_SIDE/(Math.max(width,height)*repeats));
  const tileWidth=Math.max(1,Math.floor(width*scale));
  const tileHeight=Math.max(1,Math.floor(height*scale));
  return {tileWidth,tileHeight,width:tileWidth*repeats,height:tileHeight*repeats,repeats,scaled:scale<1};
}

export function compareEdges({width,height,data}) {
  valid(width,height);
  if (!(data instanceof Uint8ClampedArray)||data.length!==width*height*4)
    throw new TypeError('Invalid RGBA preview.');
  function match(a,b) {
    const alpha=data[a+3];
    return alpha===data[b+3]&&(alpha===0||(data[a]===data[b]&&data[a+1]===data[b+1]&&data[a+2]===data[b+2]));
  }
  let horizontal=0,vertical=0;
  for(let y=0;y<height;y++) if(match(y*width*4,(y*width+width-1)*4))horizontal++;
  for(let x=0;x<width;x++) if(match(x*4,((height-1)*width+x)*4))vertical++;
  return {horizontal:{matching:horizontal,total:height},vertical:{matching:vertical,total:width}};
}

export function drawTiles(target,source,repeats) {
  const plan=tileLayout(source.width,source.height,repeats);
  target.width=plan.width;target.height=plan.height;
  const context=target.getContext('2d');
  if(!context)throw new Error('Tile preview could not be initialized.');
  context.imageSmoothingEnabled=false;
  for(let y=0;y<repeats;y++) for(let x=0;x<repeats;x++) {
    context.drawImage(source,x*plan.tileWidth,y*plan.tileHeight,plan.tileWidth,plan.tileHeight);
  }
  return plan;
}
