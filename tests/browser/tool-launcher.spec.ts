import {test,expect} from '@playwright/test';
import {TOOL_ACTIONS} from '../../src/editor/tool-launcher.mjs';

test('launcher searches actual tools, reports disabled state, supports keyboard and opens real workspaces',async({page},testInfo)=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.setViewportSize({width:1440,height:900});await page.goto('/editor.html');
  const open=page.locator('#toolLauncherOpen'),dialog=page.locator('#toolLauncherDialog'),search=page.locator('#toolLauncherSearch'),rows=page.locator('.tool-launcher-row');
  await open.focus();await page.keyboard.press('Control+k');await expect(dialog).toBeVisible();await expect(search).toBeFocused();
  await expect(rows).toHaveCount(TOOL_ACTIONS.length);
  expect(await rows.evaluateAll(items=>items.every(item=>!!document.getElementById((item as HTMLElement).dataset.toolId!)))).toBe(true);
  await search.fill('outline');await expect(rows).toHaveCount(1);await expect(rows).toBeDisabled();await expect(rows).toContainText('Import an image first.');
  await search.press('Enter');await expect(dialog).toBeVisible();await expect(page.locator('#outlineDialog')).toBeHidden();
  await search.fill('palette texture');await expect(rows).toHaveCount(1);await expect(rows).toBeEnabled();await search.press('ArrowDown');await expect(rows).toBeFocused();await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();await expect(page.locator('#paletteTextureDialog')).toBeVisible();await page.locator('#paletteTextureClose').click();
  await open.click();await search.fill('contact sheet');await expect(rows).toHaveCount(1);await expect(rows).toHaveAttribute('data-tool-id','openBatch');await search.press('Enter');await expect(page.locator('#batchDialog')).toBeVisible();await page.locator('#batchClose').click();
  await open.click();await search.fill('no-such-thing');await expect(rows).toHaveCount(0);await expect(page.locator('#toolLauncherList')).toContainText('No tools match');await page.keyboard.press('Escape');await expect(dialog).toBeHidden();await expect(open).toBeFocused();
  await open.click();await search.fill('import image');const fileChooser=page.waitForEvent('filechooser');await search.press('Enter');const chooser=await fileChooser;await chooser.setFiles('assets/sample-art.png');await expect(page.locator('#status')).toContainText('Preview ready');
  await open.click();await expect(page.locator('#toolLauncherSummary')).toHaveText(`${TOOL_ACTIONS.length} tools · ${TOOL_ACTIONS.length} ready`);await page.screenshot({path:testInfo.outputPath('launcher-desktop.png')});
  await search.fill('outline');await expect(rows).toBeEnabled();await search.press('Enter');await expect(page.locator('#outlineDialog')).toBeVisible();await page.locator('#outlineClose').click();
  await open.click();await search.fill('pixel grid');await expect(rows).toContainText('Off');await search.press('Enter');await expect(page.locator('#pixelGridToggle')).toHaveAttribute('aria-pressed','true');
  await open.click();await search.fill('pixel grid');await expect(rows).toContainText('On');await page.keyboard.press('Escape');
  expect(errors).toEqual([]);
});

test('launcher preserves original header controls and supports 320px touch/light theme',async({page},testInfo)=>{
  await page.goto('/editor.html');
  for(const width of [320,375,390,480,520,540,560,640,780,900,1440]){
    await page.setViewportSize({width,height:740});expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    for(const id of ['brandLogo','toolLauncherOpen','openBatch','download','shortcutsOpen']){
      const rect=await page.locator('#'+id).boundingBox();expect(rect).not.toBeNull();expect(rect!.x).toBeGreaterThanOrEqual(0);expect(rect!.x+rect!.width).toBeLessThanOrEqual(width+1);
    }
  }
  await page.setViewportSize({width:320,height:740});await page.locator('#toolLauncherOpen').click();await page.locator('#toolLauncherSearch').fill('simultaneous palette swap');await expect(page.locator('[data-tool-id="paletteSwapOpen"]')).toBeDisabled();await page.locator('#toolLauncherSearch').fill('single image trim');await expect(page.locator('[data-tool-id="alphaTrimOpen"]')).toBeDisabled();await page.locator('#toolLauncherSearch').fill('texture');
  await expect(page.locator('[data-tool-id="texturePaddingOpen"]')).toBeDisabled();await expect(page.locator('[data-tool-id="nineSliceOpen"]')).toBeDisabled();await expect(page.locator('[data-tool-id="paletteTextureOpen"]')).toBeEnabled();
  expect(await page.locator('#toolLauncherDialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);await page.screenshot({path:testInfo.outputPath('launcher-mobile.png')});
  await page.locator('#toolLauncherSearch').fill('Bayer');await page.locator('[data-tool-id="bayerPatternOpen"]').click();await expect(page.locator('#bayerPatternDialog')).toBeVisible();await page.locator('#bayerPatternClose').click();
  await page.locator('#theme').click();await page.locator('#toolLauncherOpen').click();await expect(page.locator('#toolLauncherDialog')).toBeVisible();
  expect(await page.locator('#toolLauncherDialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);await page.locator('#toolLauncherClose').click();
});
