import {test,expect,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {importPaletteText} from '../../src/engine/palettes/interchange.mjs';
import {parsePaletteJSON} from '../../src/engine/color/palette-validation.mjs';

async function setRamp(page:Page,start:string,end:string,steps:number,method:string){
  await page.locator('#rampStart').fill(start);await page.locator('#rampEnd').fill(end);
  await page.locator('#rampSteps').fill(String(steps));await page.locator('#rampMethod').selectOption(method);
}
async function colors(page:Page){return page.locator('.ramp-swatch').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('data-hex')));}
async function download(page:Page,format:string,filename:string){
  await page.locator('#rampExportFormat').selectOption(format);
  const event=page.waitForEvent('download');await page.locator('#rampExport').click();const file=await event;
  expect(file.suggestedFilename()).toBe(filename);return readFileSync(await file.path(),'utf8');
}
test('source-independent palette ramp has exact three method midpoints, clipping/duplicates, real exports and one explicit undoable apply',async({page,context},testInfo)=>{
  await page.setViewportSize({width:1440,height:900});await context.grantPermissions(['clipboard-read','clipboard-write']);
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto('/editor.html');await expect(page.locator('#placeholder')).toBeVisible();await expect(page.locator('#mode')).toHaveValue('monochrome');
  await expect(page.locator('#undo')).toBeDisabled();await page.locator('#rampOpen').focus();await page.keyboard.press('Enter');
  await expect(page.locator('#rampDialog')).toBeVisible();
  for(const [method,mid] of [['srgb','#808080'],['linear-rgb','#BCBCBC'],['lab','#777777']]){
    await setRamp(page,'#000000','#FFFFFF',3,method);
    expect(await colors(page)).toEqual(['#000000',mid,'#FFFFFF']);
    await expect(page.locator('#rampSummary')).toContainText('3 requested · 3 unique · 0 duplicates removed · 0 clipped');
    await expect(page.locator('#rampSwatches .ramp-swatch').nth(1).locator('i')).toHaveCSS('background-color',method==='srgb'?'rgb(128, 128, 128)':method==='linear-rgb'?'rgb(188, 188, 188)':'rgb(119, 119, 119)');
  }
  await setRamp(page,'#000000','#000001',8,'srgb');
  await expect(page.locator('#rampSummary')).toContainText('8 requested · 2 unique · 6 duplicates removed');
  await expect(page.locator('.ramp-swatch[data-duplicate="true"]')).toHaveCount(6);
  await setRamp(page,'#000000','#000000',8,'lab');
  await expect(page.locator('#rampSummary')).toContainText('1 unique');
  await expect(page.locator('#rampApply')).toBeDisabled();await expect(page.locator('#rampExport')).toBeDisabled();
  await page.locator('#rampStart').fill('nothex');await expect(page.locator('#rampSummary')).toContainText('six-digit hex');await expect(page.locator('#rampCopy')).toBeDisabled();
  await setRamp(page,'#000000','#FFFFFF',3,'linear-rgb');
  await page.locator('#rampName').fill('QA Ramp');await expect(page.locator('#rampApply')).toBeEnabled();
  const expected=['#000000','#BCBCBC','#FFFFFF'];
  await page.getByRole('button',{name:'Copy #BCBCBC, sample 2'}).click();expect(await page.evaluate(()=>navigator.clipboard.readText())).toBe('#BCBCBC');
  await page.locator('#rampCopy').click();expect((await page.evaluate(()=>navigator.clipboard.readText())).trim().split('\n')).toEqual(expected);
  let events=0;page.on('download',()=>events++);
  for(const format of ['hex','gpl','css','json']){
    const text=await download(page,format,'qa-ramp.'+format);
    const parsed=format==='json'?parsePaletteJSON(text):importPaletteText(text,format);
    expect(parsed.name).toBe('QA Ramp');expect(parsed.colors).toEqual(expected);
  }
  expect(events).toBe(4);await page.locator('#rampName').fill('');await expect(page.locator('#rampNameError')).toContainText('Enter a palette name');await expect(page.locator('#rampApply')).toBeDisabled();await expect(page.locator('#rampExport')).toBeDisabled();
  await page.locator('#rampName').fill('QA Ramp');await setRamp(page,'#FF0000','#0000FF',9,'lab');
  expect(await page.locator('.ramp-swatch[data-clipped="true"]').count()).toBeGreaterThan(0);
  await expect(page.locator('#rampMethodHelp')).toContainText('clip out-of-gamut');
  await page.locator('#rampDialog').evaluate(e=>{e.scrollTop=0;});
  await page.screenshot({path:testInfo.outputPath('ramp-desktop.png')});
  await page.keyboard.press('Escape');await expect(page.locator('#rampDialog')).toBeHidden();
  await expect(page.locator('#mode')).toHaveValue('monochrome');await expect(page.locator('#undo')).toBeDisabled();await expect(page.locator('#placeholder')).toBeVisible();
  await page.locator('#file').setInputFiles('assets/sample-art.png');await expect(page.locator('#status')).toContainText('Preview ready');
  await page.locator('#mode').selectOption('color');await page.locator('#paletteId').selectOption('pico-8');
  await expect(page.locator('#status')).toContainText('Preview ready');
  const previous=await page.locator('#paletteId').inputValue();
  await page.locator('#rampOpen').click();await setRamp(page,'#000000','#FFFFFF',3,'linear-rgb');
  await page.locator('#rampName').fill('QA Ramp');
  // The actual apply handler must invalidate the ready label and all
  // preview-dependent exports in the same event, before debounced rendering.
  const pending=await page.locator('#rampApply').evaluate((button:HTMLButtonElement)=>{
    button.click();return {status:document.getElementById('status')!.textContent,download:(document.getElementById('download') as HTMLButtonElement).disabled,nineSlice:(document.getElementById('nineSliceOpen') as HTMLButtonElement).disabled};
  });
  expect(pending).toEqual({status:'Preview updating…',download:true,nineSlice:true});
  await expect(page.locator('#rampDialog')).toBeHidden();await expect(page.locator('#status')).toContainText('Preview ready');
  await expect(page.locator('#paletteId option:checked')).toContainText('QA Ramp');await expect(page.locator('#paletteCount')).toHaveText('3 colors');
  const actual=await page.locator('#outputCanvas').evaluate((canvas:HTMLCanvasElement)=>{
    const data=canvas.getContext('2d')!.getImageData(0,0,canvas.width,canvas.height).data;
    const rgb=new Set<string>();
    for(let i=0;i<data.length;i+=4)if(data[i+3]===255)rgb.add('#'+Array.from(data.slice(i,i+3)).map(x=>x.toString(16).padStart(2,'0')).join('').toUpperCase());
    return [...rgb];
  });
  expect(actual.length).toBeGreaterThan(0);expect(actual.every(hex=>expected.includes(hex))).toBe(true);
  await page.locator('#undo').click();await expect(page.locator('#paletteId')).toHaveValue(previous);
  await page.locator('#redo').click();await expect(page.locator('#paletteId option:checked')).toContainText('QA Ramp');
  expect(errors).toEqual([]);
});

test.describe('mobile',()=>{
  test.use({viewport:{width:320,height:740},hasTouch:true});
  test('320px mobile ramp exposes all swatches, exact color-picker sync, touch export and no implicit apply',async({page},testInfo)=>{
    await page.goto('/editor.html');await page.locator('#rampOpen').tap();
    await setRamp(page,'#111315','#C7F31B',32,'lab');
    await expect(page.locator('.ramp-swatch')).toHaveCount(32);
    expect(await page.locator('#rampDialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
    await page.locator('.ramp-swatch').last().scrollIntoViewIfNeeded();
    await expect(page.locator('.ramp-swatch').last()).toContainText('#C7F31B');
    await page.locator('#rampStartPicker').evaluate((e:HTMLInputElement)=>{e.value='#202629';e.dispatchEvent(new Event('input',{bubbles:true}));});
    await expect(page.locator('#rampStart')).toHaveValue('#202629');expect((await colors(page))[0]).toBe('#202629');
    await page.locator('#rampSteps').fill('8');await page.locator('#rampName').fill('Mobile Ramp');
    const hex=await download(page,'hex','mobile-ramp.hex'),parsed=importPaletteText(hex,'hex');
    expect(parsed.colors.length).toBe(8);expect(parsed.colors[0]).toBe('#202629');expect(parsed.colors.at(-1)).toBe('#C7F31B');
    await page.locator('#rampSwatches').scrollIntoViewIfNeeded();
    await page.screenshot({path:testInfo.outputPath('ramp-mobile.png')});
    await page.locator('#rampClose').tap();await expect(page.locator('#rampDialog')).toBeHidden();
    await expect(page.locator('#mode')).toHaveValue('monochrome');await expect(page.locator('#undo')).toBeDisabled();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });
});
