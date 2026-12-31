import {expect,test,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';

const png=readFileSync('assets/sample-art.png');
async function load(page:Page) {
  await page.goto('/editor.html');
  await page.locator('#file').setInputFiles({name:'landscape.v2.final.png',mimeType:'image/png',buffer:png});
  await expect(page.locator('#status')).toContainText('Preview ready');
  await expect(page.locator('#download')).toBeEnabled();
}

test('export captures the file-size target before asynchronous processing and preserves multi-dot filename',async({page})=>{
  await load(page);
  await page.locator('#targetSizeEnabled').check();
  await page.locator('#targetSize').fill('12');
  await page.locator('#targetSizeUnit').selectOption('KiB');
  const previewSize=await page.locator('#filesize').innerText();
  // Delay exactly the next real worker request, without mocking its result.
  // It gives the test a stable in-flight export boundary independent of CPU speed.
  await page.evaluate(()=>{
    const original=Worker.prototype.postMessage;
    let first=true;
    Worker.prototype.postMessage=function(...args:any[]){
      if(first&&args[0]?.type==='process-editor-image'){
        first=false;
        (window as any).releaseRealExportWorker=()=>{
          Worker.prototype.postMessage=original;
          original.apply(this,args as any);
        };
        return;
      }
      original.apply(this,args as any);
    };
  });
  const download=page.waitForEvent('download');
  await page.locator('#download').click();
  await expect.poll(()=>page.evaluate(()=>typeof (window as any).releaseRealExportWorker)).toBe('function');
  await expect(page.locator('#download')).toBeDisabled();
  // Changes made during this export should apply only to a subsequent export.
  await page.locator('#targetSize').fill('1');
  await page.locator('#targetSizeUnit').selectOption('MiB');
  await page.evaluate(()=>(window as any).releaseRealExportWorker());
  const file=await download;
  expect(file.suggestedFilename()).toBe('landscape.v2.final-dithered.webp');
  const bytes=readFileSync(await file.path());
  expect(bytes.subarray(0,4).toString()).toBe('RIFF');
  expect(bytes.subarray(8,12).toString()).toBe('WEBP');
  await expect(page.locator('#target')).toContainText('/ 12.0 KiB');
  await expect(page.locator('#filesize')).toHaveText(previewSize);
  await expect(page.locator('#encodedFileSize')).not.toHaveText('—');
  await expect(page.locator('#download')).toBeEnabled();
  // Current controls have the new request, and the next output can use it.
  await expect(page.locator('#targetSize')).toHaveValue('1');
  await expect(page.locator('#targetSizeUnit')).toHaveValue('MiB');
});

test('valid encoded image still downloads when optional resized-original encoding fails',async({page})=>{
  await load(page);
  await page.evaluate(()=>{
    const original=HTMLCanvasElement.prototype.toBlob;
    let fullResolutionWebpAttempts=0;
    HTMLCanvasElement.prototype.toBlob=function(callback:BlobCallback,type?:string,quality?:any){
      if(this.width===1200&&this.height===800&&type==='image/webp'&&++fullResolutionWebpAttempts===2){
        callback(null); // Only the optional diagnostic baseline fails.
        return;
      }
      return original.call(this,callback,type,quality);
    };
  });
  const download=page.waitForEvent('download');
  await page.locator('#download').click();
  const file=await download;
  expect(file.suggestedFilename()).toBe('landscape.v2.final-dithered.webp');
  const bytes=readFileSync(await file.path());
  expect(bytes.subarray(8,12).toString()).toBe('WEBP');
  await expect(page.locator('#exportReduction')).toHaveText('Comparison unavailable');
  await expect(page.locator('#exportStatus')).toContainText('Exported');
  await expect(page.locator('#status')).toContainText('Export complete');
});

test('invalid target is rejected before starting a full-resolution worker, then can be corrected',async({page})=>{
  await load(page);
  await page.locator('#targetSizeEnabled').check();
  await page.locator('#targetSize').fill('0');
  await page.evaluate(()=>{
    const original=Worker.prototype.postMessage;
    (window as any).exportWorkerRequests=0;
    Worker.prototype.postMessage=function(...args:any[]){
      if(args[0]?.type==='process-editor-image') (window as any).exportWorkerRequests++;
      return original.apply(this,args as any);
    };
  });
  await page.locator('#download').click();
  await expect(page.locator('#exportStatus')).toContainText('Enter a positive target size');
  expect(await page.evaluate(()=>(window as any).exportWorkerRequests)).toBe(0);
  await expect(page.locator('#download')).toBeEnabled();
  await page.locator('#targetSize').fill('30');
  const download=page.waitForEvent('download');await page.locator('#download').click();await download;
  await expect(page.locator('#target')).toContainText('/ 30.0 KiB');
});

test('JPEG export keeps its configured background and releases each temporary compositing canvas',async({page})=>{
  await page.goto('/editor.html');
  const transparentPng=await page.evaluate(()=>{const canvas=document.createElement('canvas');canvas.width=12;canvas.height=8;return canvas.toDataURL('image/png').split(',')[1];});
  await page.locator('#file').setInputFiles({name:'transparent.v2.final.png',mimeType:'image/png',buffer:Buffer.from(transparentPng,'base64')});
  await expect(page.locator('#status')).toContainText('Preview ready');
  await page.locator('#exportFormat').selectOption('jpeg');
  await page.locator('#jpegBackground').fill('#195dab');
  await expect(page.locator('#status')).toContainText('Preview ready');
  await page.evaluate(()=>{
    const original=HTMLCanvasElement.prototype.toBlob;
    (window as any).fullSizeJpegCanvases=[];
    HTMLCanvasElement.prototype.toBlob=function(callback:BlobCallback,type?:string,quality?:any){
      if(this.width===1200&&this.height===800&&type==='image/jpeg'){
        (window as any).fullSizeJpegCanvases.push(this);
      }
      return original.call(this,callback,type,quality);
    };
  });
  const download=page.waitForEvent('download');await page.locator('#download').click();const file=await download;
  expect(file.suggestedFilename()).toBe('transparent.v2.final-dithered.jpg');
  const bytes=readFileSync(await file.path());
  expect([...bytes.subarray(0,3)]).toEqual([255,216,255]);
  const pixel=await page.evaluate(async encoded=>{
    const image=await createImageBitmap(new Blob([Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))],{type:'image/jpeg'}));
    const canvas=document.createElement('canvas');canvas.width=canvas.height=1;
    const ctx=canvas.getContext('2d')!;ctx.drawImage(image,0,0,1,1);image.close();
    return Array.from(ctx.getImageData(0,0,1,1).data);
  },bytes.toString('base64'));
  for(const [index,expected] of [25,93,171].entries())expect(Math.abs(pixel[index]-expected)).toBeLessThanOrEqual(3);
  expect(pixel[3]).toBe(255);

  expect(await page.evaluate(()=>(window as any).fullSizeJpegCanvases.map((canvas:HTMLCanvasElement)=>[canvas.width,canvas.height]))).toEqual([[1,1],[1,1]]);
  await expect(page.locator('#exportStatus')).toContainText('Exported');
  await expect(page.locator('#jpegBackground')).toHaveValue('#195dab');
});
