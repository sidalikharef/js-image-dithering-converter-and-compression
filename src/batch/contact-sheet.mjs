import {encodeCanvas} from '../export/formats.mjs';

export const CONTACT_THUMB_WIDTH=96,CONTACT_THUMB_HEIGHT=72,CONTACT_THUMB_MAX_BYTES=65536;
const CARD_W=228,CARD_H=138,GAP=10,MARGIN=12,HEADER=64;
const cancelled=signal=>{if(signal?.aborted)throw new DOMException('Contact sheet cancelled.','AbortError');};
const defaultYield=()=>new Promise(resolve=>setTimeout(resolve,0));

export function contactThumbnailDimensions(width,height){
  if(!Number.isSafeInteger(width)||width<1||!Number.isSafeInteger(height)||height<1)throw new RangeError('Invalid thumbnail source dimensions.');
  const scale=Math.min(1,CONTACT_THUMB_WIDTH/width,CONTACT_THUMB_HEIGHT/height);
  return {width:Math.max(1,Math.round(width*scale)),height:Math.max(1,Math.round(height*scale))};
}
export async function makeContactThumbnail(source,{signal,smoothing=true,createCanvas=()=>document.createElement('canvas'),encode=canvas=>encodeCanvas(canvas,'png')}={}){
  cancelled(signal);
  const dimensions=contactThumbnailDimensions(source?.width,source?.height);
  let canvas;
  try{
    canvas=createCanvas();canvas.width=dimensions.width;canvas.height=dimensions.height;
    const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Unable to create thumbnail.');
    ctx.imageSmoothingEnabled=smoothing;ctx.drawImage(source,0,0,canvas.width,canvas.height);
    const blob=await encode(canvas);cancelled(signal);
    if(!blob||blob.type!=='image/png'||!blob.size||blob.size>CONTACT_THUMB_MAX_BYTES)throw new Error('Thumbnail PNG exceeds the bounded file size.');
    return {...dimensions,blob};
  }finally{if(canvas)canvas.width=canvas.height=1;}
}
export function planBatchContactSheet(count,requestedColumns=3){
  if(!Number.isInteger(count)||count<1||count>100)throw new RangeError('Select 1–100 completed thumbnail pairs.');
  if(!Number.isInteger(requestedColumns)||requestedColumns<2||requestedColumns>4)throw new RangeError('Choose 2–4 columns.');
  const columns=Math.min(count,requestedColumns),rows=Math.ceil(count/columns);
  const width=MARGIN*2+columns*CARD_W+(columns-1)*GAP,height=HEADER+MARGIN+rows*CARD_H+(rows-1)*GAP,pixels=width*height;
  if(width>8192||height>8192||pixels>4_000_000)throw new RangeError('Contact sheet exceeds 8,192 px per side or 4 MP.');
  return {count,requestedColumns,columns,rows,width,height,pixels};
}
export function contactSheetCard(plan,index){
  if(!Number.isInteger(index)||index<0||index>=plan.count)throw new RangeError('Invalid contact sheet pair index.');
  const x=MARGIN+(index%plan.columns)*(CARD_W+GAP),y=HEADER+Math.floor(index/plan.columns)*(CARD_H+GAP);
  return {x,y,width:CARD_W,height:CARD_H,source:{x:x+12,y:y+30,width:96,height:72},processed:{x:x+120,y:y+30,width:96,height:72}};
}
export function contactSheetBasename(value){
  // A label, not a path; remove control characters and directional overrides.
  const leaf=String(value??'').split(/[\\/]/).pop()?.normalize('NFC')??'';
  return [...leaf.replace(/[\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g,'')].slice(0,160).join('').trim()||'image';
}
function validateThumbnail(thumb){
  if(!thumb||!Number.isInteger(thumb.width)||thumb.width<1||thumb.width>CONTACT_THUMB_WIDTH||
    !Number.isInteger(thumb.height)||thumb.height<1||thumb.height>CONTACT_THUMB_HEIGHT||
    !(thumb.blob instanceof Blob)||thumb.blob.type!=='image/png'||thumb.blob.size<1||thumb.blob.size>CONTACT_THUMB_MAX_BYTES)
    throw new Error('A bounded thumbnail pair is unavailable. Refresh completed results.');
}
function label(ctx,value,x,y,maxWidth){
  let text=contactSheetBasename(value),parts=[...text];
  if(ctx.measureText(text).width>maxWidth){
    while(parts.length&&ctx.measureText(parts.join('')+'…').width>maxWidth)parts.pop();
    text=parts.join('')+'…';
  }
  ctx.fillText(text,x,y);
}
function checker(ctx,box){
  const step=8;
  for(let y=0;y<box.height;y+=step)for(let x=0;x<box.width;x+=step){
    ctx.fillStyle=((x/step+y/step)%2===0)?'#F2F0E9':'#BDBDB5';
    ctx.fillRect(box.x+x,box.y+y,Math.min(step,box.width-x),Math.min(step,box.height-y));
  }
}
async function drawThumbnail(ctx,thumb,box,decodeImage,signal){
  cancelled(signal);let bitmap;
  try{
    bitmap=await decodeImage(thumb.blob);cancelled(signal);
    if(!bitmap||bitmap.width!==thumb.width||bitmap.height!==thumb.height)throw new Error('Thumbnail dimensions changed.');
    checker(ctx,box);
    ctx.imageSmoothingEnabled=false;
    ctx.drawImage(bitmap,box.x+Math.floor((box.width-bitmap.width)/2),box.y+Math.floor((box.height-bitmap.height)/2));
  }finally{bitmap?.close?.();}
}
export async function buildBatchContactSheet(entries,columns,{signal,onProgress=()=>{},onPreview=()=>{},decodeImage=blob=>createImageBitmap(blob),createCanvas=()=>document.createElement('canvas'),encode=canvas=>encodeCanvas(canvas,'png'),yieldControl=defaultYield}={}){
  cancelled(signal);
  if(!Array.isArray(entries))throw new TypeError('Select completed thumbnail pairs.');
  const plan=planBatchContactSheet(entries.length,columns);
  for(const e of entries){validateThumbnail(e?.source);validateThumbnail(e?.processed);}
  let canvas;
  try{
    canvas=createCanvas();canvas.width=plan.width;canvas.height=plan.height;
    const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Unable to allocate contact sheet.');
    ctx.fillStyle='#111315';ctx.fillRect(0,0,plan.width,plan.height);
    ctx.fillStyle='#C7F31B';ctx.font='bold 16px sans-serif';ctx.fillText('DITHERRUNE / BATCH CONTACT SHEET',MARGIN,22,plan.width-24);
    ctx.fillStyle='#F5F2E9';ctx.font='11px sans-serif';
    ctx.fillText(plan.count+' pair'+(plan.count===1?'':'s')+' · Original input / Processed pixels',MARGIN,39,plan.width-24);
    ctx.fillText('96 × 72 thumbnail previews · before final file encoding',MARGIN,52,plan.width-24);
    for(let i=0;i<entries.length;i++){
      cancelled(signal);
      const e=entries[i],card=contactSheetCard(plan,i);
      ctx.fillStyle='#232629';ctx.fillRect(card.x,card.y,card.width,card.height);
      ctx.strokeStyle='#45494C';ctx.strokeRect(card.x+.5,card.y+.5,card.width-1,card.height-1);
      ctx.fillStyle='#F5F2E9';ctx.font='bold 12px sans-serif';label(ctx,e.name,card.x+12,card.y+18,card.width-24);
      await drawThumbnail(ctx,e.source,card.source,decodeImage,signal);
      await drawThumbnail(ctx,e.processed,card.processed,decodeImage,signal);
      ctx.fillStyle='#F5F2E9';ctx.font='10px sans-serif';
      ctx.fillText('ORIGINAL INPUT',card.source.x,card.y+115);
      ctx.fillText('PROCESSED',card.processed.x,card.y+115);
      ctx.fillStyle='#BDBDB5';
      ctx.fillText(e.source.width+' × '+e.source.height+' preview',card.source.x,card.y+128);
      ctx.fillText(e.processed.width+' × '+e.processed.height+' preview',card.processed.x,card.y+128);
      onProgress({stage:'draw',completed:i+1,total:entries.length});await yieldControl();
    }
    cancelled(signal);onProgress({stage:'encode',completed:0,total:1});const blob=await encode(canvas);cancelled(signal);
    if(!blob||blob.type!=='image/png'||!blob.size||blob.size>32*1024*1024)throw new Error('Contact sheet could not be encoded within the 32 MiB file limit.');
    onPreview(canvas,plan);onProgress({stage:'encode',completed:1,total:1});
    return {blob,plan};
  }finally{if(canvas)canvas.width=canvas.height=1;}
}
