import {expect,test} from '@playwright/test';
import {readFileSync} from 'node:fs';
test('actual three-image local batch workflow used in the public showcase',async({page},testInfo)=>{
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/editor.html');
  const originals=await page.evaluate(()=>{
    // Small original tile and robot sprite QA fixtures, not external artwork.
    function make(width:number,height:number,paint:(ctx:CanvasRenderingContext2D)=>void){
      const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
      paint(canvas.getContext('2d')!);return canvas.toDataURL('image/png').split(',')[1];
    }
    return [
      make(64,64,ctx=>{
        ctx.fillStyle='#1D2B53';ctx.fillRect(0,0,64,64);
        ctx.fillStyle='#83769C';for(let y=8;y<64;y+=16)for(let x=8;x<64;x+=16)ctx.fillRect(x,y,8,8);
        ctx.fillStyle='#FFF1E8';ctx.fillRect(28,28,8,8);
      }),
      make(48,16,ctx=>{
        ['#FF004D','#00E436','#29ADFF'].forEach((color,n)=>{
          ctx.fillStyle=color;const x=n*16;
          ctx.fillRect(x+4,3,8,6);ctx.fillRect(x+6,9,4,3);ctx.fillRect(x+3,9,3,2);ctx.fillRect(x+10,10,3,2);
          ctx.fillRect(x+5,12,2,2+n%2);ctx.fillRect(x+9,12,2,3-n%2);
          ctx.fillStyle='#FFF1E8';ctx.fillRect(x+6,5,1,2);ctx.fillRect(x+9,5,1,2);
        });
      })
    ];
  });
  await page.locator('#width').fill('320');await page.locator('#width').press('Tab');
  await page.locator('#openBatch').click();
  await page.locator('#batchPreset').selectOption('pico-8-pixel-art');
  await page.locator('#batchFormat').selectOption('webp');
  await page.locator('#batchFiles').setInputFiles([
    {name:'mountain-art.png',mimeType:'image/png',buffer:readFileSync('assets/sample-art.png')},
    {name:'texture-tile.png',mimeType:'image/png',buffer:Buffer.from(originals[0],'base64')},
    {name:'robot-sprites.png',mimeType:'image/png',buffer:Buffer.from(originals[1],'base64')}
  ]);
  await page.locator('#batchStart').click();
  await expect(page.locator('#batchStatus')).toContainText('3 completed');
  await expect(page.locator('#batchList .batch-item')).toHaveCount(3);
  await expect(page.locator('#batchList img')).toHaveCount(3);
  const zip=page.waitForEvent('download');await page.locator('#batchDownloadZip').click();
  const file=await zip;expect(file.suggestedFilename()).toBe('ditherrune-batch.zip');
  const data=readFileSync(await file.path());expect(data.readUInt32LE(0)).toBe(0x04034b50);
  await page.screenshot({path:testInfo.outputPath('showcase-batch-desktop.png')});
  await page.setViewportSize({width:320,height:740});
  expect(await page.locator('#batchDialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
  await page.locator('#batchList').scrollIntoViewIfNeeded();
  expect(await page.locator('#batchClose').evaluate(el=>{const rect=el.getBoundingClientRect(),dialog=document.getElementById('batchDialog')!.getBoundingClientRect();return rect.top>=dialog.top&&rect.bottom<=dialog.bottom;})).toBe(true);
  await page.screenshot({path:testInfo.outputPath('showcase-batch-mobile.png')});
});
