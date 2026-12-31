import {expect,test,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';

const sample = readFileSync('assets/sample-art.png').toString('base64');
async function upload(page:Page){
  await page.locator('#file').setInputFiles('assets/sample-art.png');
  await expect(page.locator('#status')).toContainText('Preview ready');
}

test('inspect exactly the original and output preview pixels, including keyboard and side-by-side',async({page,context},testInfo)=>{
  await page.setViewportSize({width:1440,height:900});
  await context.grantPermissions(['clipboard-read','clipboard-write']);
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto('/editor.html');
  await expect(page.locator('#pixelInspect')).toBeDisabled();
  await upload(page);
  const dimensions=await page.locator('#outputCanvas').evaluate((element:HTMLCanvasElement)=>({w:element.width,h:element.height}));
  await page.locator('#pixelInspect').click();
  await expect(page.locator('#pixelInspector')).toBeVisible();
  const box=(await page.locator('#outputCanvas').boundingBox())!;
  await page.mouse.click(box.x+box.width*.4,box.y+box.height*.6);
  const coord=await page.locator('#pixelPosition').innerText();
  const match=coord.match(/X (\d+) · Y (\d+)/)!;
  const x=Number(match[1]),y=Number(match[2]);
  expect(Math.abs(x-dimensions.w*.4)).toBeLessThan(3);
  expect(Math.abs(y-dimensions.h*.6)).toBeLessThan(3);
  const expected=await page.evaluate(({x,y})=>['originalCanvas','outputCanvas'].map(id=>{
    const rgba=(document.getElementById(id) as HTMLCanvasElement).getContext('2d')!.getImageData(x,y,1,1).data;
    return '#'+Array.from(rgba).slice(0,rgba[3]===255?3:4).map(n=>n.toString(16).padStart(2,'0')).join('').toUpperCase();
  }),{x,y});
  await expect(page.locator('#pixelOriginal')).toHaveText(expected[0]);
  await expect(page.locator('#pixelOutput')).toHaveText(expected[1]);
  await expect(page.locator('#pixelMarkerOutput')).toBeVisible();
  await page.locator('#pixelCopyOutput').click();
  expect(await page.evaluate(()=>navigator.clipboard.readText())).toBe(expected[1]);
  await page.locator('#canvasStage').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#pixelPosition')).toContainText('X '+(x+1)+' · Y '+y);
  await page.locator('[data-view="side-by-side"]').click();
  await expect(page.locator('#pixelMarkerOriginal')).toBeVisible();
  await expect(page.locator('#pixelMarkerOutput')).toBeVisible();
  await page.locator('[data-view="compare"]').click();
  // BEFORE appears left, AFTER right. Output must expose its right half.
  expect(await page.locator('#outputCanvas').evaluate((e:HTMLElement)=>e.style.clipPath)).toBe('inset(0px 0px 0px 50%)');
  // Both layers must be clipped, so transparent output does not falsely expose original.
  expect(await page.locator('#originalCanvas').evaluate((e:HTMLElement)=>e.style.clipPath)).toBe('inset(0px 50% 0px 0px)');
  await page.screenshot({path:testInfo.outputPath('precision-desktop.png')});
  await page.locator('#grain').evaluate((el:HTMLInputElement)=>{el.value='7';el.dispatchEvent(new Event('input',{bubbles:true}));});
  await expect(page.locator('#pixelPosition')).toHaveText('Preview updating…');
  await expect(page.locator('#pixelCopyOutput')).toBeDisabled();
  await expect(page.locator('#status')).toContainText('Preview ready');
  await expect(page.locator('#pixelPosition')).toHaveText('Choose a pixel');
  await page.locator('#pixelInspect').click();
  await expect(page.locator('#pixelInspector')).toBeHidden();
  expect(errors).toEqual([]);
});

test.use({hasTouch:true});
test('mobile touch inspection, clipboard/import drop, keyboard hold/release and modal keyboard isolation',async({page},testInfo)=>{
  await page.setViewportSize({width:390,height:844});
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto('/editor.html');
  // Simulate user-initiated paste carrying a real PNG file, not a remote URL.
  await page.evaluate(base64=>{
    const png=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
    const data=new DataTransfer();data.items.add(new File([png],'pasted-local.png',{type:'image/png'}));
    window.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));
  },sample);
  await expect(page.locator('#filename')).toHaveText('pasted-local.png');
  await expect(page.locator('#status')).toContainText('Preview ready');
  await page.locator('#pixelInspect').click();
  await page.locator('#outputCanvas').tap({position:{x:35,y:35}});
  await expect(page.locator('#pixelPosition')).toContainText('X ');
  await expect(page.locator('#pixelOutput')).not.toHaveText('—');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({path:testInfo.outputPath('precision-mobile.png')});
  await page.setViewportSize({width:320,height:740});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  // Wider native system fonts can expand intrinsic grid minimums. Exercise the
  // fallback explicitly as well as the browser's default font at a 320px width.
  await page.evaluate(()=>{document.documentElement.style.fontFamily='DejaVu Sans, sans-serif';});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  const columnCount=await page.locator('.right-sidebar').evaluate(node=>getComputedStyle(node).gridTemplateColumns.split(' ').length);
  expect(columnCount).toBe(1);
  await page.evaluate(()=>{document.documentElement.style.removeProperty('font-family');});
  await page.locator('#theme').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme','light');
  await page.screenshot({path:testInfo.outputPath('precision-mobile-light.png')});
  await page.setViewportSize({width:390,height:844});
  const hold=page.locator('#holdOriginal');
  await hold.focus();await page.keyboard.down('Space');await expect(hold).toHaveAttribute('aria-pressed','true');
  await page.keyboard.up('Space');await expect(hold).toHaveAttribute('aria-pressed','false');
  await page.locator('#shortcutsOpen').click();
  await expect(page.locator('#shortcutsDialog')).toBeVisible();
  const download=page.waitForEvent('download',{timeout:500}).then(()=>true,()=>false);
  await page.keyboard.press('Control+s');
  expect(await download).toBe(false);
  await page.locator('#shortcutsClose').click();
  await page.locator('#canvasWrap').evaluate((wrap,base64)=>{
    const data=new DataTransfer();data.items.add(new File([Uint8Array.from(atob(base64),c=>c.charCodeAt(0))],'dropped-local.png',{type:'image/png'}));
    wrap.dispatchEvent(new DragEvent('drop',{dataTransfer:data,bubbles:true,cancelable:true}));
  },sample);
  await expect(page.locator('#filename')).toHaveText('dropped-local.png');
  await expect(page.locator('#status')).toContainText('Preview ready');
  await page.locator('#width').focus();
  await page.evaluate(base64=>{
    const data=new DataTransfer();data.items.add(new File([Uint8Array.from(atob(base64),c=>c.charCodeAt(0))],'ignored-paste.png',{type:'image/png'}));
    document.activeElement!.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));
  },sample);
  await expect(page.locator('#filename')).toHaveText('dropped-local.png');
  expect(errors).toEqual([]);
});
