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

// Exact opposite-edge comparison from the rendered preview, not the source or
// scaled repeat canvas. The 1024px-per-side preview bounds at most 2048 pairs.
export function inspectTileSeams({width,height,data}) {
  valid(width,height);
  if (!(data instanceof Uint8ClampedArray)||data.length!==width*height*4)
    throw new TypeError('Invalid RGBA preview.');
  function read(x,y){const i=(y*width+x)*4;return Array.from(data.subarray(i,i+4));}
  function compare(a,b){
    if(a[3]===0&&b[3]===0)return null; // invisible RGB has no seam
    if(a[3]!==b[3]&&(a[3]===0||b[3]===0))return 'alpha'; // hidden RGB is irrelevant
    const alphaDiff=a[3]!==b[3],rgbDiff=a[0]!==b[0]||a[1]!==b[1]||a[2]!==b[2];
    if(alphaDiff&&rgbDiff)return 'rgb-and-alpha';
    if(alphaDiff)return 'alpha';
    if(rgbDiff)return 'rgb';
    return null;
  }
  const horizontal=[],vertical=[];
  for(let y=0;y<height;y++){
    const left=read(0,y),right=read(width-1,y),difference=compare(left,right);
    if(difference)horizontal.push({coordinate:y,first:left,second:right,difference});
  }
  for(let x=0;x<width;x++){
    const top=read(x,0),bottom=read(x,height-1),difference=compare(top,bottom);
    if(difference)vertical.push({coordinate:x,first:top,second:bottom,difference});
  }
  return {schemaVersion:1,scope:'rendered-preview',width,height,
    alphaRule:'exact visible RGBA; both alpha-0 pixels match; when only one is alpha 0 classify as alpha difference',
    horizontal:{coordinate:'zero-based y; first=left, second=right',matching:height-horizontal.length,total:height,mismatches:horizontal},
    vertical:{coordinate:'zero-based x; first=top, second=bottom',matching:width-vertical.length,total:width,mismatches:vertical}};
}

export function compareEdges(image) {
  const {horizontal,vertical}=inspectTileSeams(image);
  return {horizontal:{matching:horizontal.matching,total:horizontal.total},vertical:{matching:vertical.matching,total:vertical.total}};
}

/** Map exact preview mismatch locations to display-only internal seam marks.
 * Positions are normalized before rounding to the potentially reduced repeat
 * canvas; multiple mismatches may share a rendered pixel at reduced resolution. */
export function seamMarks(report,plan,{axis,coordinate}={}) {
  const {width,height}=report,{tileWidth,tileHeight,repeats}=plan;
  valid(width,height);
  if(![2,3,4].includes(repeats)||!Number.isInteger(tileWidth)||!Number.isInteger(tileHeight)||tileWidth<1||tileHeight<1||
     tileWidth*repeats>MAX_SIDE||tileHeight*repeats>MAX_SIDE)throw new RangeError('Invalid tiled display dimensions.');
  for(const [edge,limit] of [[report.horizontal,height],[report.vertical,width]]){
    if(!Array.isArray(edge?.mismatches)||edge.mismatches.length>limit||edge.mismatches.some(pair=>!Number.isInteger(pair?.coordinate)||pair.coordinate<0||pair.coordinate>=limit))
      throw new RangeError('Invalid seam mismatch coordinates.');
  }
  const marks=[];
  const add=(kind,position)=>{
    const selected=axis===kind&&coordinate===position;
    for(let band=0;band<repeats;band++)for(let seam=1;seam<repeats;seam++){
      if(kind==='horizontal'){
        const y=band*tileHeight+Math.floor(position*tileHeight/height);
        const end=band*tileHeight+Math.max(Math.floor(position*tileHeight/height)+1,Math.ceil((position+1)*tileHeight/height));
        marks.push({axis:kind,x:seam*tileWidth,y,length:end-y,selected});
      }else{
        const x=band*tileWidth+Math.floor(position*tileWidth/width);
        const end=band*tileWidth+Math.max(Math.floor(position*tileWidth/width)+1,Math.ceil((position+1)*tileWidth/width));
        marks.push({axis:kind,x,y:seam*tileHeight,length:end-x,selected});
      }
    }
  };
  for(const pair of report.horizontal.mismatches)add('horizontal',pair.coordinate);
  for(const pair of report.vertical.mismatches)add('vertical',pair.coordinate);
  return marks;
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
