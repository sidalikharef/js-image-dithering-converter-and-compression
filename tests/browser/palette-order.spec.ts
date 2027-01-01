import {test,expect,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {parsePaletteJSON} from '../../src/engine/color/palette-validation.mjs';
import {importPaletteText} from '../../src/engine/palettes/interchange.mjs';

const colors=['#FFFFFF','#00FF00','#0000FF','#FF0000','#000000','#777777','#FFFF00','#FF00FF','#00FFFF'];
const expected={
 'luminance-asc':['#000000','#0000FF','#777777','#FF0000','#FF00FF','#00FF00','#00FFFF','#FFFF00','#FFFFFF'],
 'luminance-desc':['#FFFFFF','#FFFF00','#00FFFF','#00FF00','#FF00FF','#FF0000','#777777','#0000FF','#000000'],
 hue:['#000000','#777777','#FFFFFF','#FF0000','#FFFF00','#00FF00','#00FFFF','#0000FF','#FF00FF'],
 rgb:['#000000','#0000FF','#00FF00','#00FFFF','#777777','#FF0000','#FF00FF','#FFFF00','#FFFFFF'],
 reverse:[...colors].reverse()
};
async function result(page:Page){return page.locator('#paletteOrderResult .palette-order-swatch').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('data-hex')));}
async function fromFile(page:Page,id:string,name:string){const event=page.waitForEvent('download');await page.locator(id).click();const file=await event;expect(file.suggestedFilename()).toBe(name);return readFileSync(await file.path(),'utf8');}

test('palette order studio preserves exact RGB, maps old/new zero-based indices, local formats and explicit undo/redo',async({page},testInfo)=>{
  await page.setViewportSize({width:1440,height:900});const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/editor.html');await expect(page.locator('#placeholder')).toBeVisible();
  await page.locator('#mode').selectOption('color');
  await page.locator('#paletteFile').setInputFiles({name:'known-colors.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({schemaVersion:1,name:'Known Colors',colors}))});
  await expect(page.locator('#paletteMessage')).toContainText('Palette imported');
  const sourceID=await page.locator('#paletteId').inputValue();const stored=await page.evaluate(()=>localStorage.getItem('sidali-ditherlab:custom-palettes:v1'));
  await page.locator('#toolLauncherOpen').click();await page.locator('#toolLauncherSearch').fill('organize palette');await page.locator('[data-tool-id="paletteOrderOpen"]').click();
  await expect(page.locator('#paletteOrderDialog')).toBeVisible();await expect(page.locator('#paletteOrderSource')).toHaveValue(sourceID);
  for(const [method,ordered] of Object.entries(expected)){
    await page.locator('#paletteOrderMethod').selectOption(method);expect(await result(page)).toEqual(ordered);
    const mappings=await page.locator('#paletteOrderMap tr').evaluateAll(rows=>rows.map(row=>({oldIndex:Number(row.getAttribute('data-old-index')),newIndex:Number(row.getAttribute('data-new-index')),hex:row.getAttribute('data-hex')})));
    expect(mappings).toEqual(colors.map((hex,oldIndex)=>({oldIndex,newIndex:ordered.indexOf(hex),hex})));
  }
  await page.locator('#paletteOrderMethod').selectOption('hue');await page.locator('#paletteOrderName').fill('Known Organized');
  for(const format of ['hex','gpl','css']){
    await page.locator('#paletteOrderFormat').selectOption(format);
    const content=await fromFile(page,'#paletteOrderExport','known-organized.'+format);expect(importPaletteText(content,format).colors).toEqual(expected.hue);
  }
  await page.locator('#paletteOrderFormat').selectOption('json');expect(parsePaletteJSON(await fromFile(page,'#paletteOrderExport','known-organized.json')).colors).toEqual(expected.hue);
  const map=JSON.parse(await fromFile(page,'#paletteOrderMapExport','known-organized-index-map.json'));
  expect(map).toEqual({schemaVersion:1,scope:'palette-color-order-only',indexBase:0,sourceName:'Known Colors',outputName:'Known Organized',method:'hue',originalColors:colors,orderedColors:expected.hue,moved:colors.filter((hex,i)=>hex!==expected.hue[i]).length,mapping:colors.map((hex,oldIndex)=>({oldIndex,newIndex:expected.hue.indexOf(hex),hex}))});
  await expect(page.locator('#paletteOrderStatus')).toContainText('Exported exact');await page.screenshot({path:testInfo.outputPath('palette-order-desktop.png')});
  await page.locator('#paletteOrderName').fill('');await expect(page.locator('#paletteOrderApply')).toBeDisabled();await expect(page.locator('#paletteOrderMapExport')).toBeDisabled();
  await page.locator('#paletteOrderName').fill('Known Organized');await page.locator('#paletteOrderClose').click();await expect(page.locator('#paletteId')).toHaveValue(sourceID);expect(await page.evaluate(()=>localStorage.getItem('sidali-ditherlab:custom-palettes:v1'))).toBe(stored);
  await page.locator('#paletteOrderOpen').click();await page.locator('#paletteOrderMethod').selectOption('hue');await page.locator('#paletteOrderName').fill('Known Organized');await page.locator('#paletteOrderApply').click();
  await expect(page.locator('#paletteOrderDialog')).toBeHidden();await expect(page.locator('#customPaletteName')).toHaveValue('Known Organized');expect(await page.evaluate(()=>localStorage.getItem('sidali-ditherlab:custom-palettes:v1'))).toBe(stored);
  expect(await page.locator('#paletteColorList input[type="text"]').evaluateAll(nodes=>nodes.map(n=>(n as HTMLInputElement).value.toUpperCase()))).toEqual(expected.hue);
  await page.locator('#undo').click();await expect(page.locator('#paletteId')).toHaveValue(sourceID);
  expect(await page.locator('#paletteColorList input[type="text"]').evaluateAll(nodes=>nodes.map(n=>(n as HTMLInputElement).value.toUpperCase()))).toEqual(colors);
  await page.locator('#redo').click();await expect(page.locator('#customPaletteName')).toHaveValue('Known Organized');await expect(page.locator('#placeholder')).toBeVisible();
  expect(errors).toEqual([]);
});

test.describe('mobile offline',()=>{
  test.use({viewport:{width:320,height:740},hasTouch:true});
  test('source-independent palette reorder via launcher offline, bounded 320px layout and actual index map',async({page,context},testInfo)=>{
    await page.goto('/dist/playground/');await expect(page.locator('#offlineStatus')).toContainText('Offline ready',{timeout:20000});await context.setOffline(true);await page.reload();
    await page.locator('#toolLauncherOpen').tap();await page.locator('#toolLauncherSearch').fill('palette order');await page.locator('[data-tool-id="paletteOrderOpen"]').tap();
    await page.locator('#paletteOrderSource').selectOption('pico-8');await page.locator('#paletteOrderMethod').selectOption('reverse');
    const original=await page.locator('#paletteOrderOriginal .palette-order-swatch').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('data-hex')));
    expect(original).toHaveLength(16);expect(await result(page)).toEqual([...original].reverse());
    const map=JSON.parse(await fromFile(page,'#paletteOrderMapExport','pico-8-ordered-index-map.json'));expect(map.mapping.map((e:any)=>e.newIndex)).toEqual(Array.from({length:16},(_,i)=>15-i));
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);expect(await page.locator('#paletteOrderDialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
    await page.locator('.palette-order-output').scrollIntoViewIfNeeded();await page.screenshot({path:testInfo.outputPath('palette-order-mobile.png')});
    await page.locator('#paletteOrderClose').tap();await expect(page.locator('#mode')).toHaveValue('monochrome');await expect(page.locator('#undo')).toBeDisabled();await expect(page.locator('#placeholder')).toBeVisible();
  });
});
