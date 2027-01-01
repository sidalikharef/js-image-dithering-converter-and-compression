import {test,expect,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {decodePNG,encodeRgbaPNG} from '../../tools/cli/png.mjs';

function fixture(width=1030,height=32,kind='sprite'){
  const data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const u=x%32;
    const face=(u>=8&&u<24&&y>=5&&y<20),body=(u>=10&&u<22&&y>=20&&y<26),legs=(y>=26&&y<30&&((u>=10&&u<14)||(u>=18&&u<22)));
    if(kind==='opaque'||(kind==='sprite'&&(face||body||legs))){
      const i=(x+y)%7;
      if(width===32&&kind==='sprite'){
        const eye=y>=9&&y<12&&((u>=11&&u<14)||(u>=18&&u<21));
        const mouth=y===16&&u>=13&&u<19;
        const glow=body&&y>=21&&y<24&&u>=14&&u<18;
        data.set(eye||mouth?[29,43,83,255]:glow?[255,204,170,255]:face?[41,173,255,255]:[126,37,83,255],(y*width+x)*4);
        continue;
      }
      data.set(i===0?[255,0,77,1]:i===1?[41,173,255,2]:i===2?[0,228,54,128]:[255,241,232,255],(y*width+x)*4);
    }
  }
  return Buffer.from(encodeRgbaPNG({width,height,data}));
}
async function prepare(page:Page,width=1030,height=32,kind='sprite'){
  await page.goto('/editor.html');await expect(page.locator('#outlineOpen')).toBeDisabled();
  await page.locator('#file').setInputFiles({name:'local.sprite.png',mimeType:'image/png',buffer:fixture(width,height,kind)});
  await expect(page.locator('#status')).toContainText('Preview ready');
  await page.locator('#resizePreset').selectOption('source');
  await page.locator('#grain').evaluate((e:HTMLInputElement)=>{e.value='1';e.dispatchEvent(new Event('input',{bubbles:true}));});
  await page.locator('#mode').selectOption('color');await page.locator('#paletteId').selectOption('pico-8');
  await page.locator('#exportFormat').selectOption('png');
  await expect(page.locator('#status')).toContainText('Preview ready');
  await expect(page.locator('#exportDimensions')).toHaveText(width+' × '+height);
}
async function download(page:Page,selector:string,name:string){
  const event=page.waitForEvent('download');await page.locator(selector).click();const file=await event;
  expect(file.suggestedFilename()).toBe(name);return readFileSync(await file.path());
}
function exactOutline(base:any,result:any,thickness:number,shape:string,padded:boolean,rgb:number[]){
  const pad=padded?thickness:0;let count=0;
  expect(result.width).toBe(base.width+pad*2);expect(result.height).toBe(base.height+pad*2);
  const pixel=(x:number,y:number)=>x>=0&&x<base.width&&y>=0&&y<base.height?Array.from(base.data.subarray((y*base.width+x)*4,(y*base.width+x)*4+4)):[0,0,0,0];
  for(let y=0;y<result.height;y++)for(let x=0;x<result.width;x++){
    let wanted=pixel(x-pad,y-pad);
    if(wanted[3]===0){
      let nearby=false;
      for(let dy=-thickness;dy<=thickness;dy++)for(let dx=-thickness;dx<=thickness;dx++){
        if(shape==='diamond'&&Math.abs(dx)+Math.abs(dy)>thickness)continue;
        if(pixel(x-pad+dx,y-pad+dy)[3]>0)nearby=true;
      }
      if(nearby){wanted=[...rgb,255];count++;}
    }
    const i=(y*result.width+x)*4;
    for(let c=0;c<4;c++)if(result.data[i+c]!==wanted[c])throw new Error(`Mismatch at ${x},${y} channel ${c}: ${result.data[i+c]} != ${wanted[c]}`);
  }
  return count;
}
test('full-resolution outline actual PNG matches independent exact geometry and alpha; cancellation and normal export unchanged',async({page},testInfo)=>{
  await page.setViewportSize({width:1440,height:900});
  await prepare(page);await expect(page.locator('#dimensions')).toContainText('1024 × 32 preview');
  const original=await download(page,'#download','local.sprite-dithered.png'),base=decodePNG(original);
  for(const alpha of [0,1,2,128,255])expect(base.data.some((v,i)=>i%4===3&&v===alpha)).toBe(true);
  const preview=await page.locator('#outputCanvas').evaluate((e:HTMLCanvasElement)=>e.toDataURL());
  const undoBefore=await page.locator('#undo').isEnabled();
  let events=0;page.on('download',()=>events++);
  await page.locator('#outlineOpen').click();
  await expect(page.locator('#outlineBase')).toHaveText('1030 × 32 px');
  await expect(page.locator('#outlineDimensions')).toHaveText('1034 × 36 px');
  await page.locator('#outlineColor').fill('#xx');await expect(page.locator('#outlineBuild')).toBeDisabled();
  await page.locator('#outlineColor').fill('#A1B2C3');
  await page.evaluate(()=>{
    const original=HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob=function(callback,type,quality){
      if(this.width!==1034||this.height!==36)return original.call(this,callback,type,quality);
      const canvas=this;HTMLCanvasElement.prototype.toBlob=original;
      (window as any).releaseOutline=()=>original.call(canvas,callback,type,quality);
    };
  });
  await page.locator('#outlineBuild').click();
  await expect.poll(()=>page.evaluate(()=>typeof (window as any).releaseOutline)).toBe('function');
  await expect(page.locator('#outlineThickness')).toBeDisabled();
  await page.locator('#outlineCancel').click();await page.evaluate(()=>(window as any).releaseOutline());
  await expect(page.locator('#outlineStatus')).toHaveText('Outline cancelled.');
  await expect(page.locator('#outlineExport')).toBeDisabled();expect(events).toBe(0);
  for(const [thickness,shape,padded] of [[2,'diamond',true],[4,'square',false]] as const){
    await page.locator('#outlineThickness').selectOption(String(thickness));
    await page.locator('#outlineShape').selectOption(shape);
    await page.locator('#outlineCanvasMode').selectOption(padded?'pad':'same');
    await expect(page.locator('#outlineExport')).toBeDisabled();
    const before=events;
    await page.locator('#outlineBuild').click();await expect(page.locator('#outlineExport')).toBeEnabled();
    expect(events).toBe(before);
    const result=decodePNG(await download(page,'#outlineExport',`local.sprite-outline-${thickness}px-${shape}-${padded?'pad':'in'}.png`));
    const count=exactOutline(base,result,thickness,shape,padded,[161,178,195]);
    expect(count).toBeGreaterThan(0);
    await expect(page.locator('#outlineResultInfo')).toContainText(count.toLocaleString('en-US')+' new outline pixels');
  }
  await page.locator('#outlineColor').fill('#C7F31B');await expect(page.locator('#outlineExport')).toBeDisabled();
  await page.locator('#outlineClose').click();
  expect(await page.locator('#outputCanvas').evaluate((e:HTMLCanvasElement)=>e.toDataURL())).toBe(preview);
  expect(await page.locator('#undo').isEnabled()).toBe(undoBefore);
  expect(await download(page,'#download','local.sprite-dithered.png')).toEqual(original);
});
test('empty and opaque outlines have honest counts; actual padded outline is useful',async({page})=>{
  for(const kind of ['empty','opaque']){
    await prepare(page,16,16,kind);
    const base=decodePNG(await download(page,'#download','local.sprite-dithered.png'));
    await page.locator('#outlineOpen').click();
    for(const padded of [false,true]){
      await page.locator('#outlineCanvasMode').selectOption(padded?'pad':'same');
      await page.locator('#outlineBuild').click();await expect(page.locator('#outlineExport')).toBeEnabled();
      const result=decodePNG(await download(page,'#outlineExport',`local.sprite-outline-2px-diamond-${padded?'pad':'in'}.png`));
      const count=exactOutline(base,result,2,'diamond',padded,[199,243,27]);
      expect(count>0).toBe(kind==='opaque'&&padded);
      await expect(page.locator('#outlineResultInfo')).toContainText(count.toLocaleString('en-US')+' new outline pixels');
    }
    await page.locator('#outlineClose').click();
  }
});
test('actual small sprite preview, separate PNG and mobile keyboard controls',async({page},testInfo)=>{
  await page.setViewportSize({width:1440,height:900});
  await prepare(page,32,32);
  const base=decodePNG(await download(page,'#download','local.sprite-dithered.png'));
  await page.locator('#outlineOpen').click();
  await page.locator('#outlineBuild').click();await expect(page.locator('#outlineExport')).toBeEnabled();
  await page.screenshot({path:testInfo.outputPath('outline-desktop.png')});
  await page.setViewportSize({width:320,height:740});
  expect(await page.locator('#outlineDialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
  await page.locator('#outlineExport').scrollIntoViewIfNeeded();
  const result=decodePNG(await download(page,'#outlineExport','local.sprite-outline-2px-diamond-pad.png'));
  expect(exactOutline(base,result,2,'diamond',true,[199,243,27])).toBeGreaterThan(0);
  await page.screenshot({path:testInfo.outputPath('outline-mobile.png')});
  await page.keyboard.press('Escape');await expect(page.locator('#outlineDialog')).toBeHidden();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
