import {encodeCanvas} from './formats.mjs';
export const MAX_PALETTE_TEXTURE_PIXELS=300_000;
export const MAX_PALETTE_TEXTURE_SIDE=8192;

export function planPaletteTexture(colors,{layout='grid',cellSize=16,columns=4}={}){
  if(!Array.isArray(colors)||colors.length<1||colors.length>256)
    throw new RangeError('Choose 1–256 ordered opaque palette colors.');
  const normalized=colors.map(color=>{
    if(typeof color!=='string'||!/^#[a-f\d]{6}$/i.test(color))throw new RangeError('Palette texture requires exact six-digit RGB swatches.');
    return color.toUpperCase();
  });
  if(!['horizontal','vertical','grid'].includes(layout))throw new RangeError('Choose horizontal, vertical or grid layout.');
  if(!Number.isInteger(cellSize)||cellSize<1||cellSize>32)throw new RangeError('Choose an integer cell size of 1–32 pixels.');
  if(!Number.isInteger(columns)||columns<2||columns>16)throw new RangeError('Grid columns must be an integer from 2 to 16.');
  const actualColumns=layout==='horizontal'?normalized.length:layout==='vertical'?1:Math.min(columns,normalized.length);
  const rows=Math.ceil(normalized.length/actualColumns);
  const width=actualColumns*cellSize,height=rows*cellSize,pixels=width*height;
  if(width>MAX_PALETTE_TEXTURE_SIDE||height>MAX_PALETTE_TEXTURE_SIDE||pixels>MAX_PALETTE_TEXTURE_PIXELS)
    throw new RangeError('Palette texture exceeds 8,192 px per side or 300,000 pixels.');
  const entries=normalized.map((hex,index)=>({index,hex,x:(index%actualColumns)*cellSize,y:Math.floor(index/actualColumns)*cellSize,width:cellSize,height:cellSize}));
  return {colors:normalized,layout,cellSize,requestedColumns:columns,columns:actualColumns,rows,width,height,pixels,unusedCells:actualColumns*rows-normalized.length,entries};
}
export function buildPaletteTexture(colors,options){
  const plan=planPaletteTexture(colors,options),data=new Uint8ClampedArray(plan.pixels*4);
  for(const e of plan.entries){
    const rgb=[1,3,5].map(i=>parseInt(e.hex.slice(i,i+2),16));
    for(let y=e.y;y<e.y+e.height;y++)for(let x=e.x;x<e.x+e.width;x++){
      const p=(y*plan.width+x)*4;data[p]=rgb[0];data[p+1]=rgb[1];data[p+2]=rgb[2];data[p+3]=255;
    }
  }
  return {plan,image:{width:plan.width,height:plan.height,data}};
}
export function paletteTextureManifest(colors,options,name){
  const plan=planPaletteTexture(colors,options);
  if(typeof name!=='string'||!name.trim()||name.trim().length>64)throw new RangeError('Choose a valid selected palette name.');
  return {schemaVersion:1,scope:'opaque-srgb-palette-texture',paletteName:name.trim(),order:'row-major-zero-based',
    layout:plan.layout,cellSize:plan.cellSize,columns:plan.columns,rows:plan.rows,width:plan.width,height:plan.height,
    unusedCells:plan.unusedCells,entries:plan.entries};
}
export function paintPaletteTexture(canvas,image){
  canvas.width=image.width;canvas.height=image.height;
  const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Could not allocate palette texture.');
  ctx.putImageData(new ImageData(image.data,image.width,image.height),0,0);
}
export async function exportPaletteTexture(colors,options,{signal,createCanvas=()=>document.createElement('canvas'),encode=canvas=>encodeCanvas(canvas,'png')}={}){
  if(signal?.aborted)throw new DOMException('Palette texture cancelled.','AbortError');
  const result=buildPaletteTexture(colors,options),canvas=createCanvas();
  try{
    paintPaletteTexture(canvas,result.image);
    const blob=await encode(canvas);
    if(signal?.aborted)throw new DOMException('Palette texture cancelled.','AbortError');
    if(!blob||blob.type!=='image/png'||!blob.size||blob.size>4*1024*1024)throw new Error('Palette texture PNG encoding failed or exceeded 4 MiB.');
    return {blob,plan:result.plan};
  }finally{canvas.width=canvas.height=1;}
}
