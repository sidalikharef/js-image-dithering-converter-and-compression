import {expect,test} from '@playwright/test';
import {readFileSync} from 'node:fs';

for (const [name, url] of [['playground','/dist/playground/?sample=1'],['pages','/dist/pages/editor.html?sample=1'],['legacy','/dist/landing/editor.html?sample=1']]) {
  test(name+' installs the offline shell and processes images without the network',async({page,context})=>{
    await page.goto(url);
    await expect(page.locator('#status')).toContainText('Preview ready');
    await expect(page.locator('#offlineStatus')).toContainText('Offline ready',{timeout:20000});
    const manifest=await page.locator('link[rel=manifest]').getAttribute('href');
    expect(manifest).toBe('manifest.webmanifest');
    const cached=await page.evaluate(async()=> (await Promise.all((await caches.keys()).map(async name=>(await (await caches.open(name)).keys()).map(r=>r.url)))).flat());
    expect(cached.some(url=>url.endsWith('/src/workers/image-worker.mjs'))).toBeTruthy();
    expect(cached.some(url=>url.endsWith('/src/editor/pixel-inspector.mjs'))).toBeTruthy();
    expect(cached.some(url=>url.endsWith('/src/editor/palette-audit.mjs'))).toBeTruthy();
    expect(cached.some(url=>url.endsWith('/src/editor/sprite-animation.mjs'))).toBeTruthy();
    expect(cached.some(url=>url.endsWith('/src/export/animated-png.mjs'))).toBeTruthy();
    expect(cached.some(url=>url.endsWith('/src/editor/sprite-atlas.mjs'))).toBeTruthy();
    expect(cached.some(url=>url.endsWith('/src/editor/animation-sheet.mjs'))).toBeTruthy();
    expect(cached.some(url=>url.endsWith('/src/export/pixel-upscale.mjs'))).toBeTruthy();
    expect(cached.some(url=>url.endsWith('/src/export/indexed-recolor.mjs'))).toBeTruthy();
    expect(cached.some(url=>url.endsWith('/src/engine/color/palette-ramp.mjs'))).toBeTruthy();
    expect(cached.some(url=>url.includes('/screenshots/'))).toBeFalsy();
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator('#status')).toContainText('Preview ready');
    await expect(page.locator('#offlineStatus')).toContainText('Offline ready');
    await page.locator('#file').setInputFiles({name:'private-local-test.png',mimeType:'image/png',buffer:readFileSync('assets/sample-art.png')});
    await expect(page.locator('#sourceName')).toContainText('private-local-test.png');
    await expect(page.locator('#status')).toContainText('Preview ready');
    await page.locator('#pixelInspect').click();
    await page.locator('#outputCanvas').click({position:{x:20,y:20}});
    await expect(page.locator('#pixelOutput')).toHaveText(/^#[0-9A-F]{6}([0-9A-F]{2})?$/);
    await page.locator('#pixelInspect').click();
    await page.locator('#pixelGridToggle').click();
    await page.locator('#zoomPreset').selectOption('4');
    await expect(page.locator('#pixelGridOutput')).toBeVisible();
    await page.locator('#pixelGridToggle').click();
    await page.locator('#zoomPreset').selectOption('fit');
    if(name==='playground'){
      const modeBefore=await page.locator('#mode').inputValue();
      await page.locator('#rampOpen').click();
      await page.locator('#rampStart').fill('#000000');await page.locator('#rampEnd').fill('#FFFFFF');
      await page.locator('#rampSteps').fill('3');await page.locator('#rampMethod').selectOption('linear-rgb');
      await expect(page.locator('.ramp-swatch').nth(1)).toContainText('#BCBCBC');
      const rampEvent=page.waitForEvent('download');await page.locator('#rampExport').click();
      const rampFile=await rampEvent;expect(rampFile.suggestedFilename()).toBe('pixel-ramp.hex');
      const ramp=readFileSync(await rampFile.path(),'utf8');
      expect(ramp).toContain('#000000\n#BCBCBC\n#FFFFFF');
      await page.locator('#rampClose').click();
      await page.locator('#contrastOpen').click();
      await page.locator('#contrastForeground').fill('#006FFB');await page.locator('#contrastBackground').fill('#FFFFFF');
      await expect(page.locator('#contrastAaNormal')).toHaveText('Fail');
      await expect(page.locator('#contrastRatio')).toHaveText('4.4999 : 1');
      const contrastEvent=page.waitForEvent('download');await page.locator('#contrastExport').click();const contrastFile=await contrastEvent;
      expect(contrastFile.suggestedFilename()).toBe('palette-text-contrast.json');
      const contrast=JSON.parse(readFileSync(await contrastFile.path(),'utf8'));
      expect(contrast.scope).toBe('opaque-srgb-text-contrast-only');expect(contrast.pair.ratio).toBeLessThan(4.5);
      await page.locator('#contrastClose').click();
      await page.locator('#harmonyOpen').click();
      await page.locator('#harmonyBase').fill('#FF0000');await page.locator('#harmonyScheme').selectOption('triadic');
      await expect(page.locator('#harmonySwatches .ramp-swatch').nth(1)).toContainText('#00FF00');
      const harmonyEvent=page.waitForEvent('download');await page.locator('#harmonyExport').click();const harmony=await harmonyEvent;
      expect(harmony.suggestedFilename()).toBe('pixel-harmony.hex');
      expect(readFileSync(await harmony.path(),'utf8')).toContain('#FF0000\n#00FF00\n#0000FF');
      await page.locator('#harmonyClose').click();
      await page.locator('#paletteTextureOpen').click();
      await page.locator('#paletteTextureLayout').selectOption('horizontal');await page.locator('#paletteTextureCell').fill('1');
      await expect(page.locator('#paletteTextureDimensions')).toHaveText('2 × 1 px');
      const paletteTextureEvent=page.waitForEvent('download');await page.locator('#paletteTexturePNG').click();
      const paletteTexture=await paletteTextureEvent;expect(paletteTexture.suggestedFilename()).toBe('black-and-white-texture-horizontal-1px.png');
      const palettePNG=readFileSync(await paletteTexture.path());expect(palettePNG.readUInt32BE(16)).toBe(2);expect(palettePNG.readUInt32BE(20)).toBe(1);
      const paletteMapEvent=page.waitForEvent('download');await page.locator('#paletteTextureJSON').click();
      const paletteMap=await paletteMapEvent;const map=JSON.parse(readFileSync(await paletteMap.path(),'utf8'));
      expect(map.entries.map(e=>e.hex)).toEqual(['#000000','#FFFFFF']);
      await page.locator('#paletteTextureClose').click();
      await page.locator('#toolLauncherOpen').click();await page.locator('#toolLauncherSearch').fill('Bayer');await page.locator('[data-tool-id="bayerPatternOpen"]').click();
      await page.locator('#bayerPatternMatrix').selectOption('2');await page.locator('#bayerPatternCoverage').fill('2');
      await page.locator('#bayerPatternBackgroundMode').selectOption('transparent');
      await expect(page.locator('#bayerPatternDimensions')).toHaveText('2 × 2 px');
      const bayerEvent=page.waitForEvent('download');await page.locator('#bayerPatternPNG').click();
      const bayer=await bayerEvent;expect(bayer.suggestedFilename()).toBe('ditherrune-bayer-2x2-2of4-p0-0-s1.png');
      const bayerPNG=readFileSync(await bayer.path());expect(bayerPNG.readUInt32BE(16)).toBe(2);expect(bayerPNG.readUInt32BE(20)).toBe(2);
      const bayerMapEvent=page.waitForEvent('download');await page.locator('#bayerPatternJSON').click();
      const bayerMap=await bayerMapEvent;const bayerMetadata=JSON.parse(readFileSync(await bayerMap.path(),'utf8'));
      expect(bayerMetadata.matrix).toEqual([[0,2],[3,1]]);expect(bayerMetadata.coverage).toBe(.5);expect(bayerMetadata.background).toBeNull();
      await page.locator('#bayerPatternClose').click();
      await expect(page.locator('#mode')).toHaveValue(modeBefore);
      await expect(page.locator('#sourceName')).toContainText('private-local-test.png');
    }
    await page.locator('#paletteAuditOpen').click();
    await expect(page.locator('#auditRGBA')).not.toHaveText('—');
    const auditDownload=page.waitForEvent('download');
    await page.locator('#auditDownload').click();
    const audit=JSON.parse(readFileSync(await (await auditDownload).path(),'utf8'));
    expect(audit.scope).toBe('rendered-preview');
    expect(audit.opaque+audit.transparent+audit.partial).toBe(audit.total);
    if(name==='playground'){
      await page.locator('#auditFullMode').click();
      await expect(page.locator('#paletteAuditScope')).toContainText('1200 × 800 full-resolution processed output');
      const fullEvent=page.waitForEvent('download');await page.locator('#auditDownload').click();
      const fullFile=await fullEvent;
      expect(fullFile.suggestedFilename()).toBe('private-local-test-full-output-palette.json');
      const fullAudit=JSON.parse(readFileSync(await fullFile.path(),'utf8'));
      expect(fullAudit.scope).toBe('processed-full-resolution');expect(fullAudit.total).toBe(960000);
      expect(fullAudit.opaque+fullAudit.transparent+fullAudit.partial).toBe(fullAudit.total);
      await page.locator('#auditRecolorPanel summary').click();
      await expect(page.locator('#recolorEligibility')).toContainText('Verified full output');
      const oldColor=fullAudit.colors[0].hex,newColor=oldColor==='#C7F31B'?'#123456':'#C7F31B';
      await page.locator('#recolorFrom').selectOption(oldColor);
      await page.locator('#recolorTo').fill(newColor);
      const recolorEvent=page.waitForEvent('download');await page.locator('#recolorExport').click();
      const recolorFile=await recolorEvent;
      expect(recolorFile.suggestedFilename()).toBe('private-local-test-rgb-'+oldColor.slice(1)+'-to-'+newColor.slice(1)+'.png');
      const recolorPNG=readFileSync(await recolorFile.path());
      expect(recolorPNG[25]).toBe(3);expect(recolorPNG.readUInt32BE(16)).toBe(1200);expect(recolorPNG.readUInt32BE(20)).toBe(800);
      await expect(page.locator('#recolorStatus')).toContainText('Exported indexed PNG');
      await page.locator('#auditPreviewMode').click();
      await expect(page.locator('#paletteAuditScope')).toContainText('rendered preview');
    }
    await page.locator('#paletteAuditClose').click();
    if(name==='playground'){
      await page.locator('#upscaleOpen').click();
      await page.locator('#upscaleFactor').selectOption('2');
      await expect(page.locator('#upscaleDimensions')).toHaveText('2400 × 1600 px');
      const upscaleEvent=page.waitForEvent('download');await page.locator('#upscaleExport').click();
      const upscaleFile=await upscaleEvent;
      expect(upscaleFile.suggestedFilename()).toBe('private-local-test-upscaled-2x.png');
      const png=readFileSync(await upscaleFile.path());
      expect(png.readUInt32BE(16)).toBe(2400);expect(png.readUInt32BE(20)).toBe(1600);
      await expect(page.locator('#upscaleStatus')).toContainText('Exported 2400 × 1600 PNG');
      await page.locator('#upscaleClose').click();
      await page.locator('#outlineOpen').click();
      await expect(page.locator('#outlineDimensions')).toHaveText('1204 × 804 px');
      await page.locator('#outlineBuild').click();
      await expect(page.locator('#outlineExport')).toBeEnabled();
      const outlineEvent=page.waitForEvent('download');await page.locator('#outlineExport').click();const outlineFile=await outlineEvent;
      expect(outlineFile.suggestedFilename()).toBe('private-local-test-outline-2px-diamond-pad.png');
      const outlined=readFileSync(await outlineFile.path());expect(outlined.readUInt32BE(16)).toBe(1204);expect(outlined.readUInt32BE(20)).toBe(804);
      await page.locator('#outlineClose').click();
      await page.locator('#texturePaddingOpen').click();
      await page.locator('#texturePaddingMode').selectOption('wrap');
      await expect(page.locator('#texturePaddingDimensions')).toHaveText('1204 × 804 px');
      await page.locator('#texturePaddingBuild').click();await expect(page.locator('#texturePaddingExport')).toBeEnabled();
      const paddingEvent=page.waitForEvent('download');await page.locator('#texturePaddingExport').click();
      const padding=await paddingEvent;expect(padding.suggestedFilename()).toBe('private-local-test-pad-2px-wrap.png');
      const padded=readFileSync(await padding.path());expect(padded.readUInt32BE(16)).toBe(1204);expect(padded.readUInt32BE(20)).toBe(804);
      await page.locator('#texturePaddingClose').click();
    }
    await page.locator('#spriteOpen').click();
    await expect(page.locator('#animationNext')).toBeEnabled();
    await page.locator('#animationNext').click();
    await expect(page.locator('#animationPosition')).toContainText('Frame 2 /');
    if(name==='playground'){
      await page.locator('#animationStart').fill('1');await page.locator('#animationEnd').fill('2');
      const apngEvent=page.waitForEvent('download');await page.locator('#apngExport').click();const apng=await apngEvent;
      expect(apng.suggestedFilename()).toBe('private-local-test-animation.png');
      const animation=readFileSync(await apng.path());expect(animation.subarray(12,16).toString()).toBe('IHDR');
      expect(animation.subarray(37,41).toString()).toBe('acTL');expect(animation.readUInt32BE(41)).toBe(2);expect(animation.readUInt32BE(45)).toBe(1);
      await page.locator('#spriteWidth').fill('1200');await page.locator('#spriteHeight').fill('800');
      await page.locator('#spriteTrimInspect').click();
      await expect(page.locator('#spriteTrimInfo')).toContainText('Frame 1:');
      await page.locator('#spriteTrim').check();
      const event=page.waitForEvent('download');await page.locator('#spriteExport').click();const file=await event;
      expect(file.suggestedFilename()).toBe('private-local-test-sprites-trimmed.zip');
      const zip=readFileSync(await file.path());let offset=0,manifest;
      while(zip.readUInt32LE(offset)===0x04034b50){
        const size=zip.readUInt32LE(offset+18),n=zip.readUInt16LE(offset+26),extra=zip.readUInt16LE(offset+28),start=offset+30+n+extra;
        if(zip.subarray(offset+30,offset+30+n).toString()==='frames.json')manifest=JSON.parse(zip.subarray(start,start+size).toString());
        offset=start+size;
      }
      expect(manifest.schemaVersion).toBe(2);expect(manifest.frames).toHaveLength(1);
    }
    await page.locator('#spriteClose').click();
    if(name==='playground'){
      const fixture=await page.evaluate(()=>{const canvas=document.createElement('canvas');canvas.width=8;canvas.height=8;const ctx=canvas.getContext('2d')!;ctx.fillStyle='#FF004D';ctx.fillRect(1,1,3,3);return canvas.toDataURL('image/png').split(',')[1];});
      await page.locator('#atlasOpen').click();
      await page.locator('#atlasFiles').setInputFiles([{name:'offline-sprite-a.png',mimeType:'image/png',buffer:Buffer.from(fixture,'base64')},{name:'offline-sprite-b.png',mimeType:'image/png',buffer:Buffer.from(fixture,'base64')}]);
      await expect(page.locator('#atlasStatus')).toContainText('Added 2 static PNG');
      await page.locator('#atlasBuild').click();await expect(page.locator('#atlasStatus')).toContainText('Atlas ready');
      const output=page.waitForEvent('download');await page.locator('#atlasZip').click();const zipped=await output;
      expect(zipped.suggestedFilename()).toBe('ditherrune-atlas.zip');
      const zip=readFileSync(await zipped.path());let offset=0,manifest;
      while(zip.readUInt32LE(offset)===0x04034b50){const size=zip.readUInt32LE(offset+18),n=zip.readUInt16LE(offset+26),extra=zip.readUInt16LE(offset+28),start=offset+30+n+extra;
        if(zip.subarray(offset+30,offset+30+n).toString()==='atlas.json')manifest=JSON.parse(zip.subarray(start,start+size).toString());offset=start+size;}
      expect(manifest.type).toBe('ditherrune-fixed-cell-atlas');expect(manifest.sprites).toHaveLength(2);expect(manifest.atlas).toEqual({filename:'atlas.png',width:16,height:8});
      await page.locator('#atlasClose').click();
      await page.locator('#animationImportOpen').click();
      await page.locator('#animationImportFile').setInputFiles('tests/fixtures/animations/original-alpha.apng');
      await expect(page.locator('#animationImportStatus')).toContainText('APNG animation confirmed');
      await page.locator('#animationImportBuild').click();
      await expect(page.locator('#animationImportStatus')).toContainText('Sheet ready');
      const animationEvent=page.waitForEvent('download');await page.locator('#animationImportZip').click();
      const animationFile=await animationEvent;
      expect(animationFile.suggestedFilename()).toBe('ditherrune-animation-sheet.zip');
      const animationZip=readFileSync(await animationFile.path());let animationOffset=0,animationManifest;
      while(animationZip.readUInt32LE(animationOffset)===0x04034b50){
        const size=animationZip.readUInt32LE(animationOffset+18),n=animationZip.readUInt16LE(animationOffset+26),extra=animationZip.readUInt16LE(animationOffset+28),start=animationOffset+30+n+extra;
        if(animationZip.subarray(animationOffset+30,animationOffset+30+n).toString()==='animation.json')animationManifest=JSON.parse(animationZip.subarray(start,start+size).toString());
        animationOffset=start+size;
      }
      expect(animationManifest.type).toBe('ditherrune-animation-sheet');
      expect(animationManifest.sheet).toEqual({filename:'animation-sheet.png',width:16,height:12});
      expect(animationManifest.frames.map(frame=>frame.durationMicroseconds)).toEqual([125000,250000,500000]);
      await page.locator('#animationImportClose').click();
      await expect(page.locator('#sourceName')).toContainText('private-local-test.png');
    }
    await page.locator('#tileInspectorOpen').click();
    await page.locator('#tileMismatches').check();
    const seamDownload=page.waitForEvent('download');
    await page.locator('#tileMismatchDownload').click();
    const seams=JSON.parse(readFileSync(await (await seamDownload).path(),'utf8'));
    expect(seams.scope).toBe('rendered-preview');
    expect(seams.horizontal.matching+seams.horizontal.mismatches.length).toBe(seams.height);
    expect(seams.vertical.matching+seams.vertical.mismatches.length).toBe(seams.width);
    await page.locator('#tileInspectorClose').click();
    await page.locator('#exportFormat').selectOption('indexed-png');
    const downloaded=page.waitForEvent('download');
    await page.locator('#download').click();
    const file=await downloaded;
    expect(readFileSync(await file.path())[25]).toBe(3);
    if(name==='playground'){
      await page.locator('#openBatch').click();
      await page.locator('#batchFormat').selectOption('png');
      await page.locator('#batchFiles').setInputFiles({name:'private-sheet.png',mimeType:'image/png',buffer:readFileSync('assets/sample-art.png')});
      await page.locator('#batchStart').click();await expect(page.locator('#batchStatus')).toContainText('1 completed');
      await page.locator('#batchContactOpen').click();await expect(page.locator('#batchSheetEligibility')).toContainText('1 with both previews');
      await page.locator('#batchSheetBuild').click();await expect(page.locator('#batchSheetDownload')).toBeEnabled();
      const sheetEvent=page.waitForEvent('download');await page.locator('#batchSheetDownload').click();
      const sheet=await sheetEvent;expect(sheet.suggestedFilename()).toBe('ditherrune-batch-contact-sheet.png');
      const png=readFileSync(await sheet.path());expect(png.readUInt32BE(16)).toBe(252);expect(png.readUInt32BE(20)).toBe(214);
      await page.locator('#batchSheetClose').click();await page.locator('#batchClose').click();
    }
    const cacheAfter=await page.evaluate(async()=> (await Promise.all((await caches.keys()).map(async name=>(await (await caches.open(name)).keys()).map(r=>r.url)))).flat());
    expect(cacheAfter).toEqual(cached);
    expect(await page.evaluate(()=>fetch('not-a-cached-resource').then(()=>false,()=>true))).toBeTruthy();
    await context.setOffline(false);
  });
}

test('failed initial integrity check never claims offline readiness',async({page})=>{
  // Serving the bytes from a different origin is unnecessary: use a temporary local copy
  // with a deliberately corrupted script after static build.
  const fs=await import('node:fs/promises');
  const root='dist/pwa-corruption-fixture';
  await fs.cp('dist/playground',root,{recursive:true});
  try {
    await fs.appendFile(root+'/main.js','\n// mismatched version\n');
    await page.goto('/'+root+'/?sample=1');
    await expect(page.locator('#status')).toContainText('Preview ready');
    await expect(page.locator('#offlineStatus')).toContainText('Offline setup could not finish',{timeout:20000});
    expect(await page.evaluate(()=>navigator.serviceWorker.controller)).toBeNull();
    expect(await page.evaluate(async()=> (await caches.keys()).filter(name=>name.includes('/dist/pwa-corruption-fixture/')))).toEqual([]);
  } finally {await fs.rm(root,{recursive:true,force:true});}
});
