import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { Buffer } from 'node:buffer';

function unzipStored(bytes:Buffer) {
  const result:Record<string,Buffer>={};
  let offset=0;
  while(bytes.readUInt32LE(offset)===0x04034b50) {
    expect(bytes.readUInt16LE(offset+8)).toBe(0);
    const size=bytes.readUInt32LE(offset+18),nameLength=bytes.readUInt16LE(offset+26),extra=bytes.readUInt16LE(offset+28);
    const filename=bytes.subarray(offset+30,offset+30+nameLength).toString('utf8');
    const start=offset+30+nameLength+extra;result[filename]=bytes.subarray(start,start+size);offset=start+size;
  }
  return result;
}

test('sprite sheet slices exact full output instead of the reduced preview and exports a valid PNG ZIP',async({page},testInfo)=>{
  const errors:string[]=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto('/editor.html');
  await page.locator('#file').setInputFiles('assets/sample-art.png');
  await expect(page.locator('#status')).toContainText('Preview ready');
  await page.locator('#cropOpen').click();
  await page.locator('#cropRatio').selectOption('1.7777777777777777');
  await page.locator('#cropApply').click();
  await expect(page.locator('#exportDimensions')).toHaveText('1200 × 675');
  await expect(page.locator('#outputCanvas')).toHaveAttribute('width','1024');
  await page.locator('#exportFormat').selectOption('png');
  await expect(page.locator('#status')).toContainText('Preview ready');
  const normalDownload=page.waitForEvent('download');await page.locator('#download').click();
  const normal=readFileSync(await (await normalDownload).path());
  await page.locator('#spriteOpen').click();
  await expect(page.locator('#spriteDialog')).toBeVisible();
  await expect(page.locator('#spriteControls')).toBeEnabled();
  for(const [id,value] of [['spriteWidth','500'],['spriteHeight','300'],['spriteOffsetX','10'],['spriteOffsetY','25'],['spriteSpacingX','20'],['spriteSpacingY','50']]) await page.locator('#'+id).fill(value);
  await expect(page.locator('#spriteSummary')).toContainText('4 frames of 500 × 300 px');
  await expect(page.locator('#spriteStatus')).toContainText('170 px right, 0 px bottom');
  await page.screenshot({path:testInfo.outputPath('sprite-grid.png')});
  const archiveDownload=page.waitForEvent('download');await page.locator('#spriteExport').click();
  const archive=await archiveDownload;
  expect(archive.suggestedFilename()).toBe('sample-art-sprites.zip');
  const entries=unzipStored(readFileSync(await archive.path()));
  expect(Object.keys(entries)).toEqual(['frame-0001.png','frame-0002.png','frame-0003.png','frame-0004.png','frames.json']);
  const manifest=JSON.parse(entries['frames.json'].toString('utf8'));
  expect(manifest.sheet).toEqual({width:1200,height:675});
  const frame=manifest.frames[2],frameBytes=entries['frame-0003.png'];
  expect(frameBytes.readUInt32BE(16)).toBe(500);expect(frameBytes.readUInt32BE(20)).toBe(300);
  const pixelMatch=await page.evaluate(async({normal,frameBytes,frame})=>{
    async function decode(data:number[]){
      const image=await createImageBitmap(new Blob([new Uint8Array(data)],{type:'image/png'}));
      const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
      const ctx=canvas.getContext('2d')!;ctx.drawImage(image,0,0);image.close();return ctx;
    }
    const full=await decode(normal),tile=await decode(frameBytes);
    const expected=full.getImageData(frame.x,frame.y,frame.width,frame.height).data;
    const actual=tile.getImageData(0,0,frame.width,frame.height).data;
    return {matches:Array.from(actual).every((value,index)=>value===expected[index]),transparent:Array.from(actual).some((v,i)=>i%4===3&&v===0),opaque:Array.from(actual).some((v,i)=>i%4===3&&v===255)};
  },{normal:Array.from(normal),frameBytes:Array.from(frameBytes),frame});
  expect(pixelMatch).toEqual({matches:true,transparent:true,opaque:true});
  await expect(page.locator('#spriteStatus')).toContainText('Exported 4 PNG frames');
  await page.locator('#spriteWidth').fill('1');await page.locator('#spriteHeight').fill('1');
  await page.locator('#spriteSpacingX').fill('0');await page.locator('#spriteSpacingY').fill('0');
  await expect(page.locator('#spriteStatus')).toContainText('maximum is 512');
  await expect(page.locator('#spriteExport')).toBeDisabled();
  await page.locator('#spriteClose').click();
  await expect(page.locator('#spriteDialog')).not.toBeVisible();
  await expect(page.locator('#exportDimensions')).toHaveText('1200 × 675');
  await expect(page.locator('#cropLabel')).toContainText('1200 × 675 px');
  await page.locator('#undo').click();
  await expect(page.locator('#cropLabel')).toContainText('Full image');
  expect(errors).toEqual([]);
});

test('sprite dialog fits narrow mobile viewport and closes without changing edits',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto('/editor.html');
  await page.locator('#file').setInputFiles('assets/sample-art.png');
  await expect(page.locator('#status')).toContainText('Preview ready');
  await page.locator('#spriteOpen').click();
  await expect(page.locator('#spriteControls')).toBeEnabled();
  const noOverflow=await page.locator('#spriteDialog').evaluate(el=>el.scrollWidth<=el.clientWidth+1);
  expect(noOverflow).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.locator('#spriteDialog')).not.toBeVisible();
  await expect(page.locator('#undo')).toBeDisabled();
});

test('closing a preparing sprite dialog aborts it and allows a new source to reopen',async({page})=>{
  await page.goto('/editor.html');
  await page.locator('#file').setInputFiles('assets/sample-art.png');
  await expect(page.locator('#status')).toContainText('Preview ready');
  await page.evaluate(()=>{
    document.getElementById('spriteOpen')!.click();
    (document.getElementById('spriteDialog') as HTMLDialogElement).close();
  });
  await expect(page.locator('#spriteDialog')).not.toBeVisible();
  await page.locator('#file').setInputFiles('assets/sample-art.png');
  await expect(page.locator('#status')).toContainText('Preview ready');
  await page.locator('#spriteOpen').click();
  await expect(page.locator('#spriteControls')).toBeEnabled();
  await expect(page.locator('#spriteExport')).toBeEnabled();
  await page.locator('#spriteClose').click();
  await expect(page.locator('#spriteDialog')).not.toBeVisible();
});
