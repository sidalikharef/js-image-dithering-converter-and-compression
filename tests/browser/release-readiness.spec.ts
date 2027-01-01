import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {TOOL_ACTIONS} from '../../src/editor/tool-launcher.mjs';
import {decodePNG} from '../../tools/cli/png.mjs';

const dialogRoutes=[
  ['cropOpen','cropDialog','cropClose'],['algorithmCompareOpen','algorithmCompare','algorithmCompareClose'],
  ['rampOpen','rampDialog','rampClose'],['harmonyOpen','harmonyDialog','harmonyClose'],['contrastOpen','contrastDialog','contrastClose'],
  ['paletteOrderOpen','paletteOrderDialog','paletteOrderClose'],['paletteTextureOpen','paletteTextureDialog','paletteTextureClose'],['paletteAuditOpen','paletteAudit','paletteAuditClose'],['paletteSwapOpen','paletteSwapDialog','paletteSwapClose'],
  ['tileInspectorOpen','tileInspector','tileInspectorClose'],['spriteOpen','spriteDialog','spriteClose'],
  ['animationImportOpen','animationImportDialog','animationImportClose'],['atlasOpen','atlasDialog','atlasClose'],
  ['bayerPatternOpen','bayerPatternDialog','bayerPatternClose'],['upscaleOpen','upscaleDialog','upscaleClose'],
  ['outlineOpen','outlineDialog','outlineClose'],['maskPackOpen','maskPackDialog','maskPackClose'],['maskExtractOpen','maskExtractDialog','maskExtractClose'],['texturePaddingOpen','texturePaddingDialog','texturePaddingClose'],['nineSliceOpen','nineSliceDialog','nineSliceClose'],['alphaTrimOpen','alphaTrimDialog','alphaTrimClose'],
  ['openBatch','batchDialog','batchClose'],['shortcutsOpen','shortcutsDialog','shortcutsClose']
];

test.use({viewport:{width:320,height:740},hasTouch:true});
test('exact built offline playground: every launcher action opens its actual tool, with real file/project/PNG exports and 320px geometry',async({page,context},testInfo)=>{
  test.setTimeout(60000);
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/dist/playground/?sample=1');await expect(page.locator('#offlineStatus')).toContainText('Offline ready',{timeout:20000});
  await expect(page.locator('#status')).toContainText('Preview ready');
  const cached=await page.evaluate(async()=> (await Promise.all((await caches.keys()).map(async name=>(await (await caches.open(name)).keys()).map(r=>r.url)))).flat());
  expect(cached.some(url=>url.endsWith('/src/editor/tool-launcher.mjs'))).toBe(true);expect(cached.some(url=>url.includes('/screenshots/'))).toBe(false);
  await context.setOffline(true);await page.reload();await expect(page.locator('#status')).toContainText('Preview ready');await expect(page.locator('#offlineStatus')).toContainText('Offline ready');
  const tested=new Set<string>();
  async function open(id:string){
    const action=TOOL_ACTIONS.find(a=>a.id===id);expect(action,`missing actual registered action ${id}`).toBeTruthy();
    await page.locator('#toolLauncherOpen').tap();await expect(page.locator('#toolLauncherDialog')).toBeVisible();
    await page.locator('#toolLauncherSearch').fill(action!.label);const row=page.locator(`[data-tool-id="${id}"]`);
    await expect(row).toBeEnabled();await row.tap();await expect(page.locator('#toolLauncherDialog')).toBeHidden();tested.add(id);
  }
  const original=readFileSync('assets/sample-art.png');
  const imageChooser=page.waitForEvent('filechooser');await open('file');await (await imageChooser).setFiles({name:'release-audit.png',mimeType:'image/png',buffer:original});
  await expect(page.locator('#sourceName')).toContainText('release-audit.png');await expect(page.locator('#status')).toContainText('Preview ready');
  const projectEvent=page.waitForEvent('download');await open('saveProject');const saved=await projectEvent;expect(saved.suggestedFilename()).toBe('release-audit.drune');const projectBytes=readFileSync(await saved.path());expect(projectBytes.subarray(-original.length).equals(original)).toBe(true);
  const projectChooser=page.waitForEvent('filechooser');await open('openProject');await (await projectChooser).setFiles({name:saved.suggestedFilename(),mimeType:'application/vnd.ditherrune.project',buffer:projectBytes});
  await expect(page.locator('#projectStatus')).toContainText('Project opened');await expect(page.locator('#status')).toContainText('Preview ready');
  await open('pixelInspect');await expect(page.locator('#pixelInspect')).toHaveAttribute('aria-pressed','true');await open('pixelInspect');await expect(page.locator('#pixelInspect')).toHaveAttribute('aria-pressed','false');
  await open('pixelGridToggle');await expect(page.locator('#pixelGridToggle')).toHaveAttribute('aria-pressed','true');await open('pixelGridToggle');await expect(page.locator('#pixelGridToggle')).toHaveAttribute('aria-pressed','false');
  for(const [action,dialogId,closeId] of dialogRoutes){
    await test.step(action,async()=>{
      await open(action);const dialog=page.locator('#'+dialogId);await expect(dialog).toBeVisible();
      const bounds=await dialog.boundingBox();expect(bounds!.x).toBeGreaterThanOrEqual(0);expect(bounds!.x+bounds!.width).toBeLessThanOrEqual(321);
      expect(await dialog.evaluate(e=>e.scrollWidth<=e.clientWidth+1),`whole-dialog horizontal overflow in ${dialogId}`).toBe(true);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
      await page.locator('#'+closeId).tap();await expect(dialog).toBeHidden();
    });
  }
  await page.locator('#exportFormat').selectOption('png');await expect(page.locator('#status')).toContainText('Preview ready');
  const pngEvent=page.waitForEvent('download');await open('download');const png=await pngEvent;expect(png.suggestedFilename()).toBe('release-audit-dithered.png');
  const decoded=decodePNG(readFileSync(await png.path()));expect([decoded.width,decoded.height]).toEqual([1200,800]);
  expect([...tested].sort()).toEqual(TOOL_ACTIONS.map(a=>a.id).sort());
  await page.locator('#toolLauncherOpen').tap();await expect(page.locator('#toolLauncherSummary')).toHaveText(`${TOOL_ACTIONS.length} tools · ${TOOL_ACTIONS.length} ready`);
  await page.screenshot({path:testInfo.outputPath('release-audit-mobile-offline.png')});
  expect(errors).toEqual([]);
});
