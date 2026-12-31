import {expect,test,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';

const sample=readFileSync('assets/sample-art.png');
const row=(page:Page,name:string)=>page.locator('.batch-item').filter({hasText:name});
function storedEntries(zip:Buffer){
  const entries=new Map<string,Buffer>();
  let offset=0;
  while(zip.readUInt32LE(offset)===0x04034b50){
    const size=zip.readUInt32LE(offset+18);
    const nameLength=zip.readUInt16LE(offset+26),extraLength=zip.readUInt16LE(offset+28);
    const name=zip.subarray(offset+30,offset+30+nameLength).toString('utf8');
    const dataOffset=offset+30+nameLength+extraLength;
    entries.set(name,zip.subarray(dataOffset,dataOffset+size));
    offset=dataOffset+size;
  }
  expect(zip.readUInt32LE(offset)).toBe(0x02014b50);
  return entries;
}
async function rgbFromJpeg(page:Page,bytes:Buffer){
  return page.evaluate(async encoded=>{
    const bitmap=await createImageBitmap(new Blob([Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))],{type:'image/jpeg'}));
    const canvas=document.createElement('canvas');canvas.width=canvas.height=1;
    const context=canvas.getContext('2d')!;context.drawImage(bitmap,0,0,1,1);bitmap.close();
    return Array.from(context.getImageData(0,0,1,1).data);
  },bytes.toString('base64'));
}

test('batch savings, failures, completed ZIP and terminal cleanup are truthful and local',async({page},testInfo)=>{
  await page.setViewportSize({width:1440,height:900});
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto('/editor.html');
  await page.evaluate(()=>{
    const create=window.createImageBitmap, revoke=URL.revokeObjectURL;
    (window as any).localBatchDecodes=0;(window as any).revokedBatchUrls=[];
    window.createImageBitmap=function(...args:any[]){(window as any).localBatchDecodes++;return create.apply(window,args as any);};
    URL.revokeObjectURL=function(url:string){(window as any).revokedBatchUrls.push(url);return revoke.call(URL,url);};
  });
  await page.locator('#openBatch').click();
  await page.locator('#batchFormat').selectOption('png');
  await page.locator('#batchFiles').setInputFiles([
    {name:'good.png',mimeType:'image/png',buffer:sample},
    {name:'broken.png',mimeType:'image/png',buffer:Buffer.from('not a raster')},
    {name:'cancel.png',mimeType:'image/png',buffer:sample}
  ]);
  await expect(page.locator('#batchStatus')).toContainText('Queued 3 images');
  await expect(page.locator('#batchSummary')).toContainText('Savings available after processing');
  await expect(page.locator('#batchSummary')).not.toContainText('saved');
  expect(await page.evaluate(()=>(window as any).localBatchDecodes)).toBe(0);
  await expect(page.locator('#batchList img')).toHaveCount(0);
  await expect(page.locator('#batchClearFinished')).toBeDisabled();
  await row(page,'cancel.png').getByRole('button',{name:'Cancel item cancel.png'}).click();
  await page.locator('#batchStart').click();
  await expect(page.locator('#batchStatus')).toContainText('1 completed · 1 failed · 1 cancelled');
  expect(await page.evaluate(()=>(window as any).localBatchDecodes)).toBe(2);
  await expect(row(page,'broken.png').locator('.batch-error')).not.toBeEmpty();
  const thumbnail=await row(page,'good.png').locator('img').getAttribute('src');
  expect(thumbnail).toMatch(/^blob:/);
  await expect(row(page,'good.png').locator('.batch-item-info small')).toContainText('1200 × 800 px');
  const archive=page.waitForEvent('download');await page.locator('#batchDownloadZip').click();
  const downloaded=await archive;const zip=readFileSync((await downloaded.path())!);
  const entries=storedEntries(zip);
  expect([...entries.keys()]).toEqual(['good.png']);
  const png=entries.get('good.png')!;
  expect(png.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))).toBe(true);
  expect(png.readUInt32BE(16)).toBe(1200);expect(png.readUInt32BE(20)).toBe(800);
  const sizeText=(n:number)=>n<1024?n+' B':(n/1024).toFixed(1)+' KiB';
  await expect(page.locator('#batchSummary')).toContainText('completed '+sizeText(sample.length)+' → '+sizeText(png.length));
  await page.screenshot({path:testInfo.outputPath('batch-desktop.png')});
  const expectedSavings=(sample.length-png.length)/sample.length*100;
  await expect(page.locator('#batchSummary')).toContainText(Math.abs(expectedSavings).toFixed(1)+'%');
  await row(page,'broken.png').getByRole('button',{name:'Remove broken.png'}).click();
  await expect(row(page,'broken.png')).toHaveCount(0);
  await page.locator('#batchClearFinished').click();
  await expect(page.locator('#batchSummary')).toHaveText('No images queued.');
  await expect(page.locator('#batchDownloadZip')).toBeDisabled();
  expect(await page.evaluate(url=>(window as any).revokedBatchUrls.includes(url),thumbnail)).toBe(true);
  await page.locator('#batchFiles').setInputFiles({name:'good.png',mimeType:'image/png',buffer:sample});
  await expect(page.locator('#batchStatus')).toContainText('Batch finished');
  const itemFile=page.waitForEvent('download');await row(page,'good.png').getByRole('button',{name:'Download good.png'}).click();
  expect((await itemFile).suggestedFilename()).toBe('good.png');
  expect(errors).toEqual([]);
});

test('batch JPEG snapshots per-file background and keyboard add works at mobile width',async({page},testInfo)=>{
  await page.setViewportSize({width:320,height:740});
  await page.goto('/editor.html');
  const source=await page.evaluate(()=>{const canvas=document.createElement('canvas');canvas.width=12;canvas.height=8;return canvas.toDataURL('image/png').split(',')[1];});
  const png=Buffer.from(source,'base64');
  await page.locator('#openBatch').click();
  await expect(page.locator('#batchJpegBackground')).toBeHidden();
  await page.locator('#batchFormat').selectOption('jpeg');
  await expect(page.locator('#batchJpegBackground')).toBeVisible();
  await page.locator('#batchJpegBackground').fill('#195dab');
  const chooser=page.waitForEvent('filechooser');
  await page.locator('#batchAddImages').focus();await page.keyboard.press('Enter');
  const files=await chooser;await files.setFiles({name:'blue.png',mimeType:'image/png',buffer:png});
  await page.locator('#batchJpegBackground').fill('#a53622');
  await page.locator('#batchFiles').setInputFiles({name:'red.png',mimeType:'image/png',buffer:png});
  await expect(page.locator('#batchSummary')).toContainText('2 queued');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  expect(await page.locator('#batchDialog').evaluate(e=>e.scrollWidth<=e.clientWidth)).toBe(true);
  await page.locator('#batchStart').click();
  await expect(page.locator('#batchStatus')).toContainText('2 completed');
  const archive=page.waitForEvent('download');await page.locator('#batchDownloadZip').click();
  const result=await archive;const entries=storedEntries(readFileSync((await result.path())!));
  expect([...entries.keys()]).toEqual(['blue.jpg','red.jpg']);
  const blue=await rgbFromJpeg(page,entries.get('blue.jpg')!);
  const red=await rgbFromJpeg(page,entries.get('red.jpg')!);
  for(const [actual,expected] of [[blue,[25,93,171,255]],[red,[165,54,34,255]]]){
    for(let i=0;i<4;i++)expect(Math.abs(actual[i]-expected[i])).toBeLessThanOrEqual(3);
  }
  expect(await page.locator('#batchDialog').evaluate(e=>e.scrollWidth<=e.clientWidth)).toBe(true);
  await page.locator('#batchSummary').scrollIntoViewIfNeeded();
  await page.screenshot({path:testInfo.outputPath('batch-mobile.png')});
  await page.locator('#batchList').scrollIntoViewIfNeeded();
  await page.screenshot({path:testInfo.outputPath('batch-mobile-results.png')});
});

test('cancel and clear reclaim the real 100-file limit without eager image decoding',async({page})=>{
  await page.goto('/editor.html');
  await page.evaluate(()=>{const create=window.createImageBitmap;(window as any).queueDecodes=0;window.createImageBitmap=function(...args:any[]){(window as any).queueDecodes++;return create.apply(window,args as any);};});
  await page.locator('#openBatch').click();
  await page.locator('#batchFiles').setInputFiles(Array.from({length:100},(_,index)=>({name:'queue-'+index+'.png',mimeType:'image/png',buffer:sample})));
  await expect(page.locator('#batchSummary')).toContainText('100 total · 100 queued');
  await page.locator('#batchFiles').setInputFiles({name:'too-many.png',mimeType:'image/png',buffer:sample});
  await expect(page.locator('#batchStatus')).toContainText('limited to 100 images');
  expect(await page.evaluate(()=>(window as any).queueDecodes)).toBe(0);
  await page.locator('#batchCancel').click();
  await expect(page.locator('#batchSummary')).toContainText('100 cancelled');
  await page.locator('#batchClearFinished').click();
  await expect(page.locator('#batchSummary')).toHaveText('No images queued.');
  await page.locator('#batchFiles').setInputFiles({name:'fresh.png',mimeType:'image/png',buffer:sample});
  await expect(page.locator('#batchSummary')).toContainText('1 total · 1 queued');
  await expect(page.locator('#batchStatus')).toContainText('Queued 1 image');
  expect(await page.evaluate(()=>(window as any).queueDecodes)).toBe(0);
});

test('named monochrome and color presets produce identical single-image and batch output',async({page})=>{
  await page.goto('/editor.html');
  await page.locator('#file').setInputFiles({name:'source.png',mimeType:'image/png',buffer:sample});
  await expect(page.locator('#status')).toContainText('Preview ready');
  await page.locator('#width').fill('320');await page.locator('#width').blur();
  await page.locator('#exportFormat').selectOption('png');
  await page.locator('#mode').selectOption('color');
  await page.locator('#distanceMethod').selectOption('rgb');
  async function exportSingle(){
    await expect(page.locator('#status')).toContainText('Preview ready');
    const event=page.waitForEvent('download');await page.locator('#download').click();return readFileSync((await (await event).path())!);
  }
  async function batchPreset(id:string,name:string){
    await page.locator('#openBatch').click();
    await page.locator('#batchPause').click();
    await page.locator('#batchPreset').selectOption(id);
    await page.locator('#batchFormat').selectOption('png');
    await page.locator('#batchFiles').setInputFiles({name,mimeType:'image/png',buffer:sample});
    await page.locator('#batchStart').click();
    await expect(page.locator('#batchStatus')).toContainText('1 completed');
    const event=page.waitForEvent('download');await row(page,name).getByRole('button',{name:'Download '+name}).click();
    const bytes=readFileSync((await (await event).path())!);
    await page.locator('#batchClearFinished').click();await page.locator('#batchClose').click();
    return bytes;
  }
  await page.locator('#preset').selectOption('pico-8-pixel-art');
  await expect(page.locator('#mode')).toHaveValue('color');
  await expect(page.locator('#distanceMethod')).toHaveValue('lab76');
  const pico=await exportSingle();
  await page.locator('#distanceMethod').selectOption('rgb');
  expect((await batchPreset('pico-8-pixel-art','pico.png')).equals(pico)).toBeTruthy();

  await page.locator('#preset').selectOption('classic-mono');
  await expect(page.locator('#mode')).toHaveValue('monochrome');
  const mono=await exportSingle();
  expect(mono.equals(pico)).toBe(false);
  await page.locator('#mode').selectOption('color');
  expect((await batchPreset('classic-mono','mono.png')).equals(mono)).toBeTruthy();
});

test('completed ZIP snapshot remains exclusive while other queued items complete',async({page})=>{
  await page.goto('/editor.html');
  await page.locator('#openBatch').click();
  await page.locator('#batchFormat').selectOption('png');
  await page.locator('#batchFiles').setInputFiles({name:'first.png',mimeType:'image/png',buffer:sample});
  await page.locator('#batchStart').click();
  await expect(page.locator('#batchStatus')).toContainText('1 completed');
  // Delay the real Blob read used by ZIP creation, not the CRC or ZIP result.
  await page.evaluate(()=>{
    const original=Blob.prototype.arrayBuffer;
    let first=true;
    Blob.prototype.arrayBuffer=function(){
      if(first&&this.type==='image/png'){
        first=false;
        const blob=this;
        return new Promise(resolve=>{
          (window as any).releaseArchiveRead=()=>{Blob.prototype.arrayBuffer=original;resolve(original.call(blob));};
        });
      }
      return original.call(this);
    };
  });
  const archive=page.waitForEvent('download');
  await page.locator('#batchDownloadZip').click();
  await expect.poll(()=>page.evaluate(()=>typeof (window as any).releaseArchiveRead)).toBe('function');
  await expect(page.locator('#batchDownloadZip')).toBeDisabled();
  await page.locator('#batchFiles').setInputFiles({name:'second.png',mimeType:'image/png',buffer:sample});
  await expect(page.locator('#batchSummary')).toContainText('2 completed');
  await expect(page.locator('#batchStatus')).toContainText('Creating ZIP archive');
  await expect(page.locator('#batchDownloadZip')).toBeDisabled();
  await expect(page.locator('#batchClearFinished')).toBeDisabled();
  await expect(row(page,'first.png').getByRole('button',{name:'Remove first.png'})).toBeDisabled();
  await page.evaluate(()=>(window as any).releaseArchiveRead());
  const result=await archive;const entries=storedEntries(readFileSync((await result.path())!));
  expect([...entries.keys()]).toEqual(['first.png']);
  await expect(page.locator('#batchStatus')).toContainText('ZIP ready · 1 completed image');
  await expect(page.locator('#batchClearFinished')).toBeEnabled();
  await expect(page.locator('#batchDownloadZip')).toBeEnabled();
});
