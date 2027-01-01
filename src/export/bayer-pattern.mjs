import {getBayerMatrix} from '../engine/algorithms/bayer.mjs';
import {encodeCanvas} from './formats.mjs';
const exactHex=value=>{
  if(typeof value!=='string'||!/^#[a-f\d]{6}$/i.test(value))throw new RangeError('Use an exact six-digit RGB color (#RRGGBB).');
  return value.toUpperCase();
};
export function planBayerPattern({matrixSize=4,foregroundCells,phaseX=0,phaseY=0,scale=1,foreground='#111315',backgroundMode='opaque',background='#C7F31B'}={}){
  if(![2,4,8].includes(matrixSize))throw new RangeError('Choose Bayer matrix size 2, 4 or 8.');
  const totalCells=matrixSize*matrixSize;
  if(foregroundCells===undefined)foregroundCells=totalCells/2;
  if(!Number.isInteger(foregroundCells)||foregroundCells<0||foregroundCells>totalCells)
    throw new RangeError('Choose an exact foreground cell count from 0 to '+totalCells+'.');
  if(!Number.isInteger(phaseX)||!Number.isInteger(phaseY)||phaseX<0||phaseY<0||phaseX>=matrixSize||phaseY>=matrixSize)
    throw new RangeError('Phase must be a whole-cell offset within the matrix.');
  if(!Number.isInteger(scale)||scale<1||scale>16)throw new RangeError('Choose a whole-pixel cell size from 1 to 16.');
  if(!['opaque','transparent'].includes(backgroundMode))throw new RangeError('Choose an opaque color or transparent background.');
  foreground=exactHex(foreground);background=backgroundMode==='opaque'?exactHex(background):null;
  const width=matrixSize*scale,height=width,matrix=getBayerMatrix(matrixSize);
  return {matrixSize,foregroundCells,totalCells,coverage:foregroundCells/totalCells,phaseX,phaseY,scale,foreground,backgroundMode,background,width,height,matrix};
}
const rgba=color=>color===null?[0,0,0,0]:[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)).concat(255);
export function buildBayerPattern(options){
  const plan=planBayerPattern(options),data=new Uint8ClampedArray(plan.width*plan.height*4),fg=rgba(plan.foreground),bg=rgba(plan.background);
  for(let y=0;y<plan.height;y++)for(let x=0;x<plan.width;x++){
    const row=(Math.floor(y/plan.scale)+plan.phaseY)%plan.matrixSize,col=(Math.floor(x/plan.scale)+plan.phaseX)%plan.matrixSize;
    data.set(plan.matrix[row][col]<plan.foregroundCells?fg:bg,(y*plan.width+x)*4);
  }
  return {plan,image:{width:plan.width,height:plan.height,data}};
}
export function bayerPatternManifest(options){
  const p=planBayerPattern(options);
  return {schemaVersion:1,scope:'ordered-bayer-pattern-tile',rankRule:'rank < foregroundCells, matrix[(y + phaseY) % matrixSize][(x + phaseX) % matrixSize], x/y in matrix cells',
    matrixSize:p.matrixSize,foregroundCells:p.foregroundCells,totalCells:p.totalCells,coverage:p.coverage,
    phaseX:p.phaseX,phaseY:p.phaseY,pixelCellSize:p.scale,foreground:p.foreground,backgroundMode:p.backgroundMode,background:p.background,
    width:p.width,height:p.height,matrix:p.matrix};
}
export function paintBayerPattern(canvas,image){
  canvas.width=image.width;canvas.height=image.height;
  const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Could not allocate ordered pattern preview.');
  ctx.putImageData(new ImageData(image.data,image.width,image.height),0,0);
}
export function paintBayerRepeats(canvas,tile,repeats=4){
  if(![2,3,4].includes(repeats)||!Number.isInteger(tile?.width)||!Number.isInteger(tile?.height)||tile.width<1||tile.height<1||tile.width>128||tile.height>128)
    throw new RangeError('Invalid bounded ordered tile preview.');
  canvas.width=tile.width*repeats;canvas.height=tile.height*repeats;
  const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Could not allocate repeated preview.');
  ctx.imageSmoothingEnabled=false;
  for(let y=0;y<repeats;y++)for(let x=0;x<repeats;x++)ctx.drawImage(tile,x*tile.width,y*tile.height);
}
export async function exportBayerPattern(options,{signal,createCanvas=()=>document.createElement('canvas'),encode=canvas=>encodeCanvas(canvas,'png')}={}){
  if(signal?.aborted)throw new DOMException('Ordered tile cancelled.','AbortError');
  const result=buildBayerPattern(options),canvas=createCanvas();
  try{
    paintBayerPattern(canvas,result.image);
    const blob=await encode(canvas);
    if(signal?.aborted)throw new DOMException('Ordered tile cancelled.','AbortError');
    if(!blob||blob.type!=='image/png'||!blob.size||blob.size>1024*1024)throw new Error('Pattern tile PNG could not be encoded.');
    return {blob,plan:result.plan};
  }finally{canvas.width=canvas.height=1;}
}
