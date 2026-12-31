import {expect,test,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
async function prepare(page:Page){
  await page.goto('/editor.html');
  const fixture=await page.evaluate(()=>{
    const canvas=document.createElement('canvas');canvas.width=48;canvas.height=16;
    const ctx=canvas.getContext('2d')!;
    ['#FF004D','#00E436','#29ADFF'].forEach((color,n)=>{
      const x=n*16;ctx.fillStyle=color;
      ctx.fillRect(x+4,3,8,6);ctx.fillRect(x+6,9,4,3);
      ctx.fillRect(x+3,9+(n%2),3,2);ctx.fillRect(x+10,10-(n%2),3,2);
      ctx.fillRect(x+5,12,2,2+n%2);ctx.fillRect(x+9,12,2,3-n%2);
      ctx.fillStyle='#FFF1E8';ctx.fillRect(x+6,5,1,2);ctx.fillRect(x+9,5,1,2);
      ctx.fillStyle='#1D2B53';ctx.fillRect(x+7,8,2,1);
    });
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await page.locator('#file').setInputFiles({name:'original-sprite.png',mimeType:'image/png',buffer:Buffer.from(fixture,'base64')});
  await expect(page.locator('#status')).toContainText('Preview ready');
  await page.locator('#width').fill('48');await page.locator('#width').press('Tab');
  await page.locator('#grain').evaluate((el:HTMLInputElement)=>{el.value='1';el.dispatchEvent(new Event('input',{bubbles:true}));});
  await page.locator('#mode').selectOption('color');await page.locator('#paletteId').selectOption('pico-8');
  await expect(page.locator('#spriteOpen')).toBeEnabled();
  await page.locator('#spriteOpen').click();
  await expect(page.locator('#spriteWidth')).toBeEnabled();
  await page.locator('#spriteWidth').fill('16');await page.locator('#spriteHeight').fill('16');
  await expect(page.locator('#spriteSummary')).toContainText('3 frames of 16 × 16 px');
  await expect(page.locator('#spriteAnimationControls')).toBeEnabled();
  await expect(page.locator('#animationPosition')).toContainText('Frame 1 / 3');
  // Instrument only the real animation's RAF calls; preserve browser scheduling.
  await page.evaluate(()=>{
    const pending=new Set<number>();(window as any).animationPending=pending;
    const request=window.requestAnimationFrame.bind(window),cancel=window.cancelAnimationFrame.bind(window);
    window.requestAnimationFrame=(fn)=>{
      if(fn.name!=='stepSpriteAnimation')return request(fn);
      const id=request(timestamp=>{pending.delete(id);fn(timestamp);});pending.add(id);return id;
    };
    window.cancelAnimationFrame=(id)=>{pending.delete(id);cancel(id);};
  });
}
const pixel=(page:Page)=>page.locator('#animationCanvas').evaluate((canvas:HTMLCanvasElement)=>Array.from(canvas.getContext('2d')!.getImageData(5,4,1,1).data));
const pending=(page:Page)=>page.evaluate(()=>(window as any).animationPending.size);
async function downloadZip(page:Page){
  const download=page.waitForEvent('download');await page.locator('#spriteExport').click();return readFileSync(await (await download).path());
}
test('silent sprite playback shows exact original processed pixels, range, FPS, manual scrub, and unchanged export',async({page},testInfo)=>{
  await page.setViewportSize({width:1440,height:900});
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  await prepare(page);
  expect(await pixel(page)).toEqual([255,0,77,255]);
  expect(await pending(page)).toBe(0);
  await expect(page.locator('#animationPrevious')).toBeDisabled();
  await page.locator('#animationNext').focus();await page.keyboard.press('Enter');
  expect(await pixel(page)).toEqual([0,228,54,255]);
  await page.locator('#animationSeek').focus();await page.keyboard.press('ArrowRight');
  expect(await pixel(page)).toEqual([41,173,255,255]);
  await expect(page.locator('#animationNext')).toBeDisabled();
  const before=await downloadZip(page);
  await expect(page.locator('#spriteAnimationControls')).toBeEnabled();
  await page.locator('#animationStart').fill('2');await page.locator('#animationEnd').fill('3');
  await page.locator('#animationFps').evaluate((el:HTMLInputElement)=>{el.value='2';el.dispatchEvent(new Event('input',{bubbles:true}));});
  await expect(page.locator('#animationFpsLabel')).toHaveText('2 fps');
  await page.locator('#animationLoop').uncheck();
  await page.locator('#animationPlay').click();
  await expect(page.locator('#animationPosition')).toContainText('Frame 2 / 3');
  await expect(page.locator('#animationStatus')).toHaveText('Playback finished.');
  await expect(page.locator('#animationPosition')).toContainText('Frame 3 / 3');
  expect(await pending(page)).toBe(0);
  expect(await pixel(page)).toEqual([41,173,255,255]);
  await page.locator('#animationFps').evaluate((el:HTMLInputElement)=>{el.value='12';el.dispatchEvent(new Event('input',{bubbles:true}));});
  await expect(page.locator('#animationFpsLabel')).toHaveText('12 fps');
  await page.locator('#animationLoop').check();await page.locator('#animationPlay').click();
  await expect.poll(()=>pending(page)).toBe(1);
  await page.locator('#animationPlay').click();
  await expect(page.locator('#animationStatus')).toHaveText('Preview paused.');
  expect(await pending(page)).toBe(0);
  await page.locator('#animationSeek').focus();await page.keyboard.press('Home');
  await expect(page.locator('#animationPosition')).toContainText('Frame 2 / 3');
  await page.locator('#spriteDialog').evaluate(el=>{el.scrollTop=el.scrollHeight;});
  await page.screenshot({path:testInfo.outputPath('sprite-animation-desktop.png')});
  const after=await downloadZip(page);
  // Animation range never affects the existing complete frame ZIP or manifest.
  expect(after.equals(before)).toBe(true);
  await page.locator('#animationPlay').click();await expect.poll(()=>pending(page)).toBe(1);
  await page.locator('#spriteClose').click();expect(await pending(page)).toBe(0);
  await expect(page.locator('#spriteDialog')).toBeHidden();
  expect(errors).toEqual([]);
});
test('320px sprite preview is scrollable and stops on invalid range/grid, export and close',async({page},testInfo)=>{
  await page.setViewportSize({width:320,height:740});
  await prepare(page);
  expect(await page.locator('#spriteDialog').evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  await page.locator('#animationPlay').click();await expect.poll(()=>pending(page)).toBe(1);
  await page.locator('#animationStart').fill('4');
  await expect(page.locator('#animationStatus')).toContainText('Enter a range from 1 to 3');
  expect(await pending(page)).toBe(0);await expect(page.locator('#animationPlay')).toBeDisabled();
  await page.locator('#animationStart').fill('1');await expect(page.locator('#animationPlay')).toBeEnabled();
  await page.locator('#animationStart').fill('2');await page.locator('#animationEnd').fill('2');
  await expect(page.locator('#animationStatus')).toHaveText('Single frame selected.');
  await expect(page.locator('#animationPlay')).toBeDisabled();expect(await pixel(page)).toEqual([0,228,54,255]);
  await page.locator('#animationStart').fill('1');await page.locator('#animationEnd').fill('3');
  await page.locator('#animationPlay').click();await expect.poll(()=>pending(page)).toBe(1);
  await page.locator('#spriteWidth').fill('0');expect(await pending(page)).toBe(0);
  await expect(page.locator('#animationStart')).toBeDisabled();
  await page.locator('#spriteWidth').fill('16');await expect(page.locator('#animationPosition')).toContainText('Frame 1 / 3');
  await page.locator('#animationPlay').click();await expect.poll(()=>pending(page)).toBe(1);
  await downloadZip(page);expect(await pending(page)).toBe(0);
  await expect(page.locator('#spriteAnimationControls')).toBeEnabled();
  await page.locator('#animationCanvas').scrollIntoViewIfNeeded();
  await page.locator('#spriteDialog').evaluate(el=>{const canvas=document.getElementById('animationCanvas')!;el.scrollTop+=canvas.getBoundingClientRect().top-el.getBoundingClientRect().top-78;});
  await page.screenshot({path:testInfo.outputPath('sprite-animation-mobile.png')});
  await page.locator('#animationPlay').click();await expect.poll(()=>pending(page)).toBe(1);
  await page.keyboard.press('Escape');await expect(page.locator('#spriteDialog')).toBeHidden();expect(await pending(page)).toBe(0);
});
