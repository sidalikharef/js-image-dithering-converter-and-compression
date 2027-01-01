import {test,expect,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {importPaletteText} from '../../src/engine/palettes/interchange.mjs';
import {parsePaletteJSON} from '../../src/engine/color/palette-validation.mjs';

async function setHarmony(page:Page,base:string,scheme:string){
  await page.locator('#harmonyBase').fill(base);await page.locator('#harmonyScheme').selectOption(scheme);
}
async function samples(page:Page){return page.locator('#harmonySwatches .ramp-swatch').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('data-hex')));}
async function exportPalette(page:Page,format:string,name:string){
  await page.locator('#harmonyExportFormat').selectOption(format);
  const event=page.waitForEvent('download');await page.locator('#harmonyExport').click();const file=await event;
  expect(file.suggestedFilename()).toBe(name);return readFileSync(await file.path(),'utf8');
}
test('all harmony schemes exact sRGB, independent CSS HSL samples, local formats and one explicit undoable apply',async({page,context},testInfo)=>{
  await page.setViewportSize({width:1440,height:900});await context.grantPermissions(['clipboard-read','clipboard-write']);
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/editor.html');await expect(page.locator('#placeholder')).toBeVisible();await expect(page.locator('#undo')).toBeDisabled();
  await page.locator('#harmonyOpen').focus();await page.keyboard.press('Enter');await expect(page.locator('#harmonyDialog')).toBeVisible();
  const expected={
    analogous:['#FF0000','#FF0080','#FF8000'],
    complementary:['#FF0000','#00FFFF'],
    split:['#FF0000','#00FF80','#0080FF'],
    triadic:['#FF0000','#00FF00','#0000FF'],
    tetradic:['#FF0000','#FFFF00','#00FFFF','#0000FF'],
    square:['#FF0000','#80FF00','#00FFFF','#8000FF']
  };
  for(const [scheme,colors] of Object.entries(expected)){
    await setHarmony(page,'#FF0000',scheme);expect(await samples(page)).toEqual(colors);
    await expect(page.locator('#harmonyMarkers .harmony-marker')).toHaveCount(colors.length);
    const offsets=await page.locator('#harmonySwatches button').evaluateAll(nodes=>nodes.map(n=>Number(n.getAttribute('data-offset'))));
    const browser=await page.evaluate(offsets=>offsets.map(h=>{
      const canvas=document.createElement('canvas');canvas.width=canvas.height=1;const ctx=canvas.getContext('2d')!;
      ctx.fillStyle='hsl('+h+' 100% 50%)';ctx.fillRect(0,0,1,1);return '#'+[...ctx.getImageData(0,0,1,1).data].slice(0,3).map(v=>v.toString(16).padStart(2,'0')).join('').toUpperCase();
    }),offsets);
    // CSS's 8-bit canvas conversion may differ by one at an exact half-byte.
    for(let i=0;i<colors.length;i++)for(const start of [1,3,5])expect(Math.abs(parseInt(colors[i].slice(start,start+2),16)-parseInt(browser[i].slice(start,start+2),16))).toBeLessThanOrEqual(1);
  }
  await setHarmony(page,'#777777','square');
  await expect(page.locator('#harmonyWheelCenter')).toHaveText('Hue undefined');
  await expect(page.locator('#harmonyMarkers .harmony-marker')).toHaveCount(0);
  await expect(page.locator('#harmonySummary')).toContainText('4 requested · 1 unique · 3 duplicates removed');
  await expect(page.locator('#harmonyExport')).toBeDisabled();await expect(page.locator('#harmonyApply')).toBeDisabled();
  await setHarmony(page,'#000101','analogous');
  await expect(page.locator('#harmonySummary')).toContainText('3 requested · 1 unique · 2 duplicates removed');
  await expect(page.locator('#harmonyStatus')).toContainText('All rotations round');
  await expect(page.locator('#harmonyMarkers .harmony-marker')).toHaveCount(3);
  await page.locator('#harmonyBase').fill('#FFF');await expect(page.locator('#harmonySummary')).toContainText('six-digit HEX');
  await expect(page.locator('#harmonyCopy')).toBeDisabled();await expect(page.locator('#harmonyApply')).toBeDisabled();
  await setHarmony(page,'#123456','triadic');const exact=['#123456','#561234','#345612'];expect(await samples(page)).toEqual(exact);
  await page.locator('#harmonyName').fill('Night Colors');
  await page.locator('#harmonyCopy').click();await expect(page.locator('#harmonyStatus')).toContainText('3 unique HEX');
  expect(await page.evaluate(()=>navigator.clipboard.readText())).toBe(exact.join('\n')+'\n');
  for(const format of ['hex','gpl','css'])expect(importPaletteText(await exportPalette(page,format,'night-colors.'+format),format).colors).toEqual(exact);
  expect(parsePaletteJSON(await exportPalette(page,'json','night-colors.json')).colors).toEqual(exact);
  await page.locator('#harmonyName').fill('');await expect(page.locator('#harmonyApply')).toBeDisabled();
  await page.locator('#harmonyName').fill('Night Colors');
  await page.locator('#harmonyClose').click();await expect(page.locator('#mode')).toHaveValue('monochrome');await expect(page.locator('#undo')).toBeDisabled();
  await page.locator('#harmonyOpen').click();await page.locator('#harmonyApply').click();
  await expect(page.locator('#mode')).toHaveValue('color');await expect(page.locator('#paletteCount')).toHaveText('3 colors');
  await expect(page.locator('#undo')).toBeEnabled();await page.locator('#undo').click();
  await expect(page.locator('#mode')).toHaveValue('monochrome');await expect(page.locator('#undo')).toBeDisabled();
  await page.locator('#harmonyOpen').click();await setHarmony(page,'#C7F31B','tetradic');
  await page.locator('#harmonyName').fill('Pixel Harmony');await page.screenshot({path:testInfo.outputPath('harmony-desktop.png')});
  await page.keyboard.press('Escape');await expect(page.locator('#harmonyDialog')).toBeHidden();
  expect(errors).toEqual([]);
});
test.describe('mobile',()=>{
  test.use({viewport:{width:320,height:740},hasTouch:true});
  test('320px harmony picker, selected palette base, real export and no implicit apply',async({page},testInfo)=>{
    await page.goto('/editor.html');await page.locator('#harmonyOpen').tap();
    await page.locator('#harmonyBasePalette').selectOption('#FFFFFF');await expect(page.locator('#harmonyBase')).toHaveValue('#FFFFFF');
    await expect(page.locator('#harmonyApply')).toBeDisabled();
    await page.locator('#harmonyBasePicker').evaluate((e:HTMLInputElement)=>{e.value='#ff0000';e.dispatchEvent(new Event('input',{bubbles:true}));});
    await expect(page.locator('#harmonyBase')).toHaveValue('#FF0000');await page.locator('#harmonyScheme').selectOption('split');
    expect(await samples(page)).toEqual(['#FF0000','#00FF80','#0080FF']);
    expect(await page.locator('#harmonyDialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
    const result=await exportPalette(page,'hex','pixel-harmony.hex');
    expect(importPaletteText(result,'hex').colors).toEqual(['#FF0000','#00FF80','#0080FF']);
    await page.locator('.harmony-guide').evaluate(e=>{const dialog=document.getElementById('harmonyDialog')!;dialog.scrollTop+=e.getBoundingClientRect().top-dialog.getBoundingClientRect().top-80;});
    await page.screenshot({path:testInfo.outputPath('harmony-mobile.png')});
    await page.keyboard.press('Escape');await expect(page.locator('#harmonyDialog')).toBeHidden();
    await expect(page.locator('#mode')).toHaveValue('monochrome');await expect(page.locator('#undo')).toBeDisabled();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });
});
