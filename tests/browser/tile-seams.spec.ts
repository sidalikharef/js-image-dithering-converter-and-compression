import {expect,test,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
async function load(page:Page,{matching=false}={}){
  await page.goto('/editor.html');
  const image=await page.evaluate(matching=>{
    // Original little texture fixture: exact same dark blue opposite edges
    // apart from deliberately colored and transparent segments.
    const canvas=document.createElement('canvas');canvas.width=32;canvas.height=24;
    const ctx=canvas.getContext('2d')!;
    ctx.fillStyle='#1D2B53';ctx.fillRect(0,0,32,24);
    ctx.fillStyle='#83769C';ctx.fillRect(7,6,18,12);
    ctx.fillStyle='#FFF1E8';ctx.fillRect(13,9,6,6);
    ctx.fillStyle='#1D2B53';ctx.fillRect(15,11,2,2);
    if(!matching){
      ctx.fillStyle='#FF004D';ctx.fillRect(0,4,3,4);
      ctx.fillStyle='#00E436';ctx.fillRect(29,14,3,3);
      ctx.clearRect(8,0,4,3);
      ctx.fillStyle='#29ADFF';ctx.fillRect(20,21,5,3);
    }
    return canvas.toDataURL('image/png').split(',')[1];
  },matching);
  await page.locator('#file').setInputFiles({name:'texture.v2.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')});
  await expect(page.locator('#status')).toContainText('Preview ready');
  await page.locator('#width').fill('32');await page.locator('#width').press('Tab');
  await page.locator('#grain').evaluate((e:HTMLInputElement)=>{e.value='1';e.dispatchEvent(new Event('input',{bubbles:true}));});
  await page.locator('#mode').selectOption('color');await page.locator('#paletteId').selectOption('pico-8');
  await expect(page.locator('#tileInspectorOpen')).toBeEnabled();
}
async function exactReport(page:Page){
  return page.locator('#outputCanvas').evaluate((canvas:HTMLCanvasElement)=>{
    const {width,height}=canvas,bytes=canvas.getContext('2d')!.getImageData(0,0,width,height).data;
    function pixel(x:number,y:number){return Array.from(bytes.subarray((y*width+x)*4,(y*width+x)*4+4));}
    function compare(first:number[],second:number[]){
      if(first[3]===0&&second[3]===0)return null;
      if(first[3]!==second[3]&&(!first[3]||!second[3]))return 'alpha';
      const rgb=first.slice(0,3).some((n,i)=>n!==second[i]),alpha=first[3]!==second[3];
      return rgb&&alpha?'rgb-and-alpha':alpha?'alpha':rgb?'rgb':null;
    }
    function edge(horizontal:boolean){
      const total=horizontal?height:width,mismatches=[];
      for(let coordinate=0;coordinate<total;coordinate++){
        const first=horizontal?pixel(0,coordinate):pixel(coordinate,0);
        const second=horizontal?pixel(width-1,coordinate):pixel(coordinate,height-1);
        const difference=compare(first,second);if(difference)mismatches.push({coordinate,first,second,difference});
      }
      return {total,matching:total-mismatches.length,mismatches};
    }
    return {width,height,horizontal:edge(true),vertical:edge(false)};
  });
}
async function downloadReport(page:Page){
  const event=page.waitForEvent('download');await page.locator('#tileMismatchDownload').click();const file=await event;
  expect(file.suggestedFilename()).toBe('texture.v2-tile-seams.json');
  return JSON.parse(readFileSync(await file.path(),'utf8'));
}
test('edge navigator reports exact opposite pixels, shows independent repeat seam marks and preserves image output',async({page},testInfo)=>{
  await page.setViewportSize({width:1440,height:900});
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  await load(page);
  const expected=await exactReport(page);
  expect(expected.horizontal.mismatches.length).toBeGreaterThan(1);
  expect(expected.vertical.mismatches.some(pair=>pair.difference==='alpha')).toBe(true);
  const original=await page.locator('#outputCanvas').evaluate((c:HTMLCanvasElement)=>c.toDataURL());
  await page.locator('#tileInspectorOpen').click();
  await expect(page.locator('#tileMismatchPosition')).toContainText('y = '+expected.horizontal.mismatches[0].coordinate);
  const repeated=await page.locator('#tileCanvas').evaluate((c:HTMLCanvasElement)=>c.toDataURL());
  await expect(page.locator('#tileMismatchOverlay')).toBeHidden();
  await page.locator('#tileMismatches').check();
  await expect(page.locator('#tileMismatchOverlay')).toBeVisible();
  const overlayPixel=(coordinate:number)=>page.locator('#tileMismatchOverlay').evaluate((c:HTMLCanvasElement,{x,y})=>Array.from(c.getContext('2d')!.getImageData(x,y,1,1).data),{x:expected.width,y:coordinate});
  expect(await overlayPixel(expected.horizontal.mismatches[0].coordinate)).toEqual([199,243,27,255]);
  await page.locator('#tileMismatchNext').focus();await page.keyboard.press('Enter');
  await expect(page.locator('#tileMismatchPosition')).toContainText('y = '+expected.horizontal.mismatches[1].coordinate);
  expect(await overlayPixel(expected.horizontal.mismatches[1].coordinate)).toEqual([199,243,27,255]);
  expect(await overlayPixel(expected.horizontal.mismatches[0].coordinate)).toEqual([255,98,108,255]);
  const report=await downloadReport(page);
  expect(report).toMatchObject({...expected,schemaVersion:1,scope:'rendered-preview'});
  await page.locator('#tileMismatchAxis').selectOption('vertical');
  await expect(page.locator('#tileMismatchPosition')).toContainText('x = '+expected.vertical.mismatches[0].coordinate);
  await expect(page.locator('#tileMismatchDifference')).toContainText('alpha');
  await page.locator('#tileGuides').check();
  await page.locator('#tileInspector').evaluate(e=>{e.scrollTop=0;});
  await page.screenshot({path:testInfo.outputPath('tile-seams-desktop.png')});
  expect(await page.locator('#tileCanvas').evaluate((c:HTMLCanvasElement)=>c.toDataURL())).toBe(repeated);
  await page.locator('#tileRepeats').selectOption('4');
  await expect(page.locator('#tileInfo')).toContainText('4 × 4 repeat');
  expect(await downloadReport(page)).toMatchObject(expected);
  await page.setViewportSize({width:320,height:740});
  await page.locator('#tileMismatchPanel').scrollIntoViewIfNeeded();
  await page.screenshot({path:testInfo.outputPath('tile-seams-mobile-mismatch.png')});
  expect(await page.locator('#tileInspector').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
  await page.locator('#tileInspectorClose').click();
  expect(await page.locator('#outputCanvas').evaluate((c:HTMLCanvasElement)=>c.toDataURL())).toBe(original);
  await expect(page.locator('#tileMismatchOverlay')).toHaveAttribute('width','1');
  expect(errors).toEqual([]);
});
test('320px matching tile report has zero mismatches and navigators stay disabled',async({page},testInfo)=>{
  await page.setViewportSize({width:320,height:740});
  await load(page,{matching:true});
  await page.locator('#tileInspectorOpen').click();
  await expect(page.locator('#tileMismatchPosition')).toHaveText('No mismatches on these opposite edges.');
  await expect(page.locator('#tileMismatchNext')).toBeDisabled();
  await expect(page.locator('#tileMismatchPrevious')).toBeDisabled();
  await page.locator('#tileMismatchAxis').selectOption('vertical');
  await expect(page.locator('#tileMismatchPosition')).toHaveText('No mismatches on these opposite edges.');
  await page.locator('#tileMismatches').check();
  expect(await page.locator('#tileMismatchOverlay').evaluate((c:HTMLCanvasElement)=>c.getContext('2d')!.getImageData(0,0,c.width,c.height).data.every(n=>n===0))).toBe(true);
  expect(await downloadReport(page)).toMatchObject({horizontal:{mismatches:[]},vertical:{mismatches:[]}});
  expect(await page.locator('#tileInspector').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
  await page.locator('#tileMismatchPanel').scrollIntoViewIfNeeded();
  await page.screenshot({path:testInfo.outputPath('tile-seams-mobile.png')});
  await page.keyboard.press('Escape');await expect(page.locator('#tileInspector')).toBeHidden();
});

test('scaled repeated display preserves exact 1024px-preview coordinates rather than reduced tile coordinates',async({page})=>{
  await load(page);
  await page.locator('#width').fill('1200');await page.locator('#width').press('Tab');
  await expect(page.locator('#tileInspectorOpen')).toBeEnabled();
  const expected=await exactReport(page);
  expect(expected.width).toBe(1024);
  await page.locator('#tileInspectorOpen').click();
  await page.locator('#tileRepeats').selectOption('4');
  await expect(page.locator('#tileInfo')).toContainText('1024 × 768 px preview · 4 × 4 repeat · reduced for inspection');
  await page.locator('#tileMismatches').check();
  await expect(page.locator('#tileMismatchOverlay')).toHaveAttribute('width','1536');
  expect(await downloadReport(page)).toMatchObject(expected);
  expect(expected.horizontal.mismatches.length+expected.vertical.mismatches.length).toBeLessThanOrEqual(2048);
});
