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

const ALPHA_RULE='exact visible RGBA; both alpha-0 pixels match; when only one is alpha 0 classify as alpha difference';
export const RAW_SEAM_REPORT_LIMIT=1024;
function seamDifference(a,b){
  if(a[3]===0&&b[3]===0)return null; // invisible RGB has no seam
  if(a[3]!==b[3]&&(a[3]===0||b[3]===0))return 'alpha'; // hidden RGB is irrelevant
  const alphaDiff=a[3]!==b[3],rgbDiff=a[0]!==b[0]||a[1]!==b[1]||a[2]!==b[2];
  if(alphaDiff&&rgbDiff)return 'rgb-and-alpha';
  if(alphaDiff)return 'alpha';
  if(rgbDiff)return 'rgb';
  return null;
}
// Shared exact opposite-edge rule. Counts always include all pairs even when
// the raw CLI report's retained coordinates reach a fixed per-axis limit.
function scanSeams({width,height,data},limit){
  function read(x,y){const i=(y*width+x)*4;return Array.from(data.subarray(i,i+4));}
  function scan(total,coordinateLabel,firstPixel,secondPixel){
    let mismatchCount=0;const mismatches=[];
    for(let coordinate=0;coordinate<total;coordinate++){
      const first=firstPixel(coordinate),second=secondPixel(coordinate),difference=seamDifference(first,second);
      if(!difference)continue;
      mismatchCount++;
      if(mismatches.length<limit)mismatches.push({coordinate,first,second,difference});
    }
    return {coordinate:coordinateLabel,matching:total-mismatchCount,total,mismatchCount,mismatches};
  }
  return {
    horizontal:scan(height,'zero-based y; first=left, second=right',y=>read(0,y),y=>read(width-1,y)),
    vertical:scan(width,'zero-based x; first=top, second=bottom',x=>read(x,0),x=>read(x,height-1))
  };
}
// Exact preview comparison; preserve existing browser schema and 1024px bound.
export function inspectTileSeams({width,height,data}) {
  valid(width,height);
  if (!(data instanceof Uint8ClampedArray)||data.length!==width*height*4)
    throw new TypeError('Invalid RGBA preview.');
  const {horizontal,vertical}=scanSeams({width,height,data},1024);
  const previewEdge=({coordinate,matching,total,mismatches})=>({coordinate,matching,total,mismatches});
  return {schemaVersion:1,scope:'rendered-preview',width,height,alphaRule:ALPHA_RULE,
    horizontal:previewEdge(horizontal),vertical:previewEdge(vertical)};
}
// Raw decoded local PNG counterpart. Do not downscale or reprocess; strict
// CLI input bounds are also enforced here, and coordinate retention is capped
// independently of exact counts (up to 2,048 entries per input).
export function inspectDecodedTileSeams({width,height,data}={}){
  if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||width>8192||height>8192||width*height>4_000_000)
    throw new RangeError('Decoded tile audit requires at most 4 MP and 8,192 px per side.');
  if(!(data instanceof Uint8Array||data instanceof Uint8ClampedArray)||data.length!==width*height*4)
    throw new TypeError('Invalid decoded RGBA PNG.');
  const {horizontal,vertical}=scanSeams({width,height,data},RAW_SEAM_REPORT_LIMIT);
  const rawEdge=edge=>({...edge,reportedMismatchCount:edge.mismatches.length,omittedMismatchCount:edge.mismatchCount-edge.mismatches.length});
  return {schemaVersion:1,scope:'decoded-local-png',width,height,alphaRule:ALPHA_RULE,
    reportLimitPerAxis:RAW_SEAM_REPORT_LIMIT,
    horizontal:rawEdge(horizontal),vertical:rawEdge(vertical)};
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
