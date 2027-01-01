import {test,expect,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';

async function pair(page:Page,fg:string,bg:string){
  await page.locator('#contrastForeground').fill(fg);await page.locator('#contrastBackground').fill(bg);
}
async function report(page:Page){
  const event=page.waitForEvent('download');await page.locator('#contrastExport').click();const file=await event;
  expect(file.suggestedFilename()).toBe('palette-text-contrast.json');return JSON.parse(readFileSync(await file.path(),'utf8'));
}
const independent=(hex:string)=>{
  const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=0.04045?v/12.92:Math.pow((v+.055)/1.055,2.4));
  return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;
};
const ratio=(a:string,b:string)=>{
  const [hi,lo]=[independent(a),independent(b)].sort((x,y)=>y-x);return (hi+.05)/(lo+.05);
};

test('actual source-independent text contrast pair, unrounded thresholds, ranked palette and no palette mutation',async({page,context},testInfo)=>{
  await page.setViewportSize({width:1440,height:1040});await context.grantPermissions(['clipboard-read','clipboard-write']);
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/editor.html');
  await expect(page.locator('#placeholder')).toBeVisible();await expect(page.locator('#undo')).toBeDisabled();
  await page.locator('#contrastOpen').focus();await page.keyboard.press('Enter');await expect(page.locator('#contrastDialog')).toBeVisible();
  await pair(page,'#000000','#FFFFFF');
  await expect(page.locator('#contrastRatio')).toHaveText('21.0000 : 1');
  for(const id of ['AaNormal','AaLarge','AaaNormal','AaaLarge'])await expect(page.locator('#contrast'+id)).toHaveText('Pass');
  await expect(page.locator('#contrastSample')).toHaveCSS('color','rgb(0, 0, 0)');
  await expect(page.locator('#contrastSample')).toHaveCSS('background-color','rgb(255, 255, 255)');
  await pair(page,'#006FFB','#FFFFFF');
  await expect(page.locator('#contrastRatio')).toHaveText('4.4999 : 1');
  await expect(page.locator('#contrastAaNormal')).toHaveText('Fail');
  await expect(page.locator('#contrastAaLarge')).toHaveText('Pass');
  await expect(page.locator('#contrastAaaLarge')).toHaveText('Fail');
  const near=await report(page);
  expect(near.pair.ratio).toBeLessThan(4.5);expect(near.pair.ratio).toBeCloseTo(ratio('#006FFB','#FFFFFF'),12);
  expect(near.pair.passes).toEqual({aaNormal:false,aaLarge:true,aaaNormal:false,aaaLarge:false});
  await page.locator('#contrastCopy').click();await expect(page.locator('#contrastStatus')).toHaveText('Pair report copied.');
  expect(await page.evaluate(()=>navigator.clipboard.readText())).toContain('AA normal: Fail; AA large: Pass');
  await page.locator('#contrastSwap').click();await expect(page.locator('#contrastForeground')).toHaveValue('#FFFFFF');
  await expect(page.locator('#contrastBackground')).toHaveValue('#006FFB');await expect(page.locator('#contrastRatio')).toHaveText('4.4999 : 1');
  await page.locator('#contrastForeground').fill('#FFF');await expect(page.locator('#contrastError')).toContainText('six-digit HEX');
  await expect(page.locator('#contrastExport')).toBeDisabled();await expect(page.locator('#contrastCopy')).toBeDisabled();
  await expect(page.locator('#contrastSample')).toBeHidden();await expect(page.locator('#contrastCandidates button')).toHaveCount(0);
  await page.keyboard.press('Escape');await expect(page.locator('#contrastDialog')).toBeHidden();
  await expect(page.locator('#undo')).toBeDisabled();await expect(page.locator('#mode')).toHaveValue('monochrome');
  await page.locator('#mode').selectOption('color');await page.locator('#paletteId').selectOption('pico-8');
  const undo=await page.locator('#undo').isEnabled(),redo=await page.locator('#redo').isEnabled();
  await page.locator('#contrastOpen').click();await expect(page.locator('#contrastPaletteName')).toHaveText('PICO-8');
  await page.locator('#contrastBackgroundPalette').selectOption('#1D2B53');
  await page.locator('#contrastForegroundPalette').selectOption('#FFEC27');
  await expect(page.locator('#contrastForeground')).toHaveValue('#FFEC27');
  await expect(page.locator('#contrastBackground')).toHaveValue('#1D2B53');
  await expect(page.locator('#contrastCandidates button')).toHaveCount(16);
  await page.locator('#contrastFilter').selectOption('aaaNormal');
  const filtered=await page.locator('#contrastCandidates button').count();expect(filtered).toBeGreaterThan(0);expect(filtered).toBeLessThan(16);
  const current=await report(page);
  expect(current.schemaVersion).toBe(1);expect(current.scope).toBe('opaque-srgb-text-contrast-only');expect(current.paletteName).toBe('PICO-8');
  expect(current.candidates).toHaveLength(16);expect(current.candidates.filter(c=>c.passes.aaaNormal)).toHaveLength(filtered);
  const values=current.candidates.map(c=>c.ratio);
  expect(values).toEqual([...values].sort((a,b)=>b-a));
  for(const c of current.candidates)expect(c.ratio).toBeCloseTo(ratio(c.foreground,c.background),12);
  await page.locator('#contrastFilter').selectOption('all');
  const first=page.locator('#contrastCandidates button').first(),hex=(await first.getAttribute('data-hex'))!;
  await first.focus();await page.keyboard.press('Enter');await expect(page.locator('#contrastForeground')).toHaveValue(hex);
  await expect(page.locator(`#contrastCandidates [data-hex="${hex}"]`)).toBeFocused();
  await expect(page.locator(`#contrastCandidates [data-hex="${hex}"]`)).toHaveAttribute('aria-pressed','true');
  await page.locator('#contrastDialog').evaluate(e=>{e.scrollTop=0;});
  await page.screenshot({path:testInfo.outputPath('contrast-desktop.png')});
  await page.locator('#contrastClose').click();await expect(page.locator('#paletteId')).toHaveValue('pico-8');await expect(page.locator('#mode')).toHaveValue('color');
  expect(await page.locator('#undo').isEnabled()).toBe(undo);expect(await page.locator('#redo').isEnabled()).toBe(redo);
  expect(errors).toEqual([]);
});
test.describe('mobile',()=>{
  test.use({viewport:{width:320,height:740},hasTouch:true});
  test('320px opaque palette contrast offers touch selection, exact candidate reports and resets nothing',async({page},testInfo)=>{
    await page.goto('/editor.html');await page.locator('#contrastOpen').tap();
    await pair(page,'#767676','#FFFFFF');await expect(page.locator('#contrastAaNormal')).toHaveText('Pass');await expect(page.locator('#contrastAaaNormal')).toHaveText('Fail');
    await page.locator('#contrastForegroundPicker').evaluate((e:HTMLInputElement)=>{e.value='#595959';e.dispatchEvent(new Event('input',{bubbles:true}));});
    await expect(page.locator('#contrastForeground')).toHaveValue('#595959');await expect(page.locator('#contrastAaaNormal')).toHaveText('Pass');
    expect(await page.locator('#contrastDialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
    await page.locator('#contrastCandidates button').first().tap();await expect(page.locator('#contrastForeground')).toHaveValue('#000000');
    const data=await report(page);expect(data.pair.ratio).toBe(21);expect(data.candidates).toHaveLength(2);
    await page.locator('#contrastRatio').scrollIntoViewIfNeeded();await page.screenshot({path:testInfo.outputPath('contrast-mobile.png')});
    await page.keyboard.press('Escape');await expect(page.locator('#contrastDialog')).toBeHidden();
    await expect(page.locator('#mode')).toHaveValue('monochrome');await expect(page.locator('#undo')).toBeDisabled();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });
});
