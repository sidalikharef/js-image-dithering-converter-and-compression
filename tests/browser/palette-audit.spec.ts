import {expect,test,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
async function load(page:Page){
  await page.goto('/editor.html');
  await expect(page.locator('#paletteAuditOpen')).toBeDisabled();
  await page.locator('#file').setInputFiles({name:'sample.v2.png',mimeType:'image/png',buffer:readFileSync('assets/sample-art.png')});
  await expect(page.locator('#status')).toContainText('Preview ready');
}
async function exactCounts(page:Page){
  return page.locator('#outputCanvas').evaluate((canvas:HTMLCanvasElement)=>{
    const {width,height}=canvas;
    const bytes=canvas.getContext('2d')!.getImageData(0,0,width,height).data;
    const rgb=new Map<string,{count:number,partial:number}>();
    const rgba=new Set<string>();
    let transparent=0,partial=0,opaque=0;
    for(let i=0;i<bytes.length;i+=4){
      const [r,g,b,a]=bytes.subarray(i,i+4);
      rgba.add([r,g,b,a].join(','));
      if(!a){transparent++;continue;}
      if(a===255)opaque++;else partial++;
      const hex='#'+[r,g,b].map(n=>n.toString(16).padStart(2,'0')).join('').toUpperCase();
      const entry=rgb.get(hex)??{count:0,partial:0};entry.count++;if(a!==255)entry.partial++;
      rgb.set(hex,entry);
    }
    const total=width*height;
    return {width,height,total,transparent,opaque,partial,rgbaCount:rgba.size>256?null:rgba.size,visibleColorCount:rgb.size>256?null:rgb.size,
      colors:rgb.size>256?null:[...rgb].sort((a,b)=>b[1].count-a[1].count||(a[0]<b[0]?-1:1)).map(([hex,v])=>({hex,...v,share:v.count/total}))};
  });
}
async function report(page:Page){
  const event=page.waitForEvent('download');await page.locator('#auditDownload').click();const downloaded=await event;
  expect(downloaded.suggestedFilename()).toBe('sample.v2-preview-palette.json');
  return JSON.parse(readFileSync(await downloaded.path(),'utf8'));
}
test('palette audit measures actual color pixels and exports exact report; reuse is one undoable edit',async({page,context},testInfo)=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.setViewportSize({width:1440,height:900});
  await context.grantPermissions(['clipboard-read','clipboard-write']);
  await load(page);
  await page.locator('#mode').selectOption('color');await page.locator('#paletteId').selectOption('pico-8');
  await page.getByText('Transparency',{exact:true}).click();
  await page.locator('#alphaMode').selectOption('opaque');
  await expect(page.locator('#paletteAuditOpen')).toBeEnabled();
  const expected=await exactCounts(page);
  expect(expected.colors!.length).toBeGreaterThan(1);
  await page.locator('#paletteAuditOpen').focus();await page.keyboard.press('Enter');
  await expect(page.locator('#paletteAudit')).toBeVisible();
  await expect(page.locator('#paletteAuditScope')).toContainText('Full-resolution exports may differ');
  await expect(page.locator('#auditRGB')).toHaveText(String(expected.visibleColorCount));
  await expect(page.locator('#auditRGBA')).toHaveText(String(expected.rgbaCount));
  expect(await report(page)).toMatchObject({...expected,schemaVersion:1,scope:'rendered-preview',colorCountLimit:256});
  await expect(page.locator('#auditIndexed')).toContainText('checked independently');
  await expect(page.locator('.audit-color-row')).toHaveCount(expected.colors!.length);
  await page.getByRole('button',{name:'Copy '+expected.colors![0].hex}).click();
  expect(await page.evaluate(()=>navigator.clipboard.readText())).toBe(expected.colors![0].hex);
  await page.locator('#paletteAudit').evaluate(e=>{e.scrollTop=0;});
  await page.screenshot({path:testInfo.outputPath('palette-audit-desktop.png')});
  await page.locator('#auditUseColors').click();
  await expect(page.locator('#paletteAudit')).toBeHidden();
  await expect(page.locator('#status')).toContainText('Preview ready');
  await expect(page.locator('#mode')).toHaveValue('color');
  await expect(page.locator('#paletteId').locator('option:checked')).toContainText('Preview colors');
  await expect(page.locator('#paletteCount')).toHaveText(expected.colors!.length+' colors');
  await page.locator('#undo').click();await expect(page.locator('#paletteId')).toHaveValue('pico-8');
  await page.locator('#redo').click();await expect(page.locator('#paletteId').locator('option:checked')).toContainText('Preview colors');
  expect(errors).toEqual([]);
});
test('320px palette audit handles transparency, Escape and stale preview without changing the edit',async({page},testInfo)=>{
  await page.setViewportSize({width:320,height:740});
  await load(page);
  const metrics=await exactCounts(page);expect(metrics.transparent).toBeGreaterThan(0);
  await page.locator('#paletteAuditOpen').click();
  await expect(page.locator('#auditTransparent')).toContainText(new Intl.NumberFormat('en-US').format(metrics.transparent));
  expect(await report(page)).toMatchObject(metrics);
  expect(await page.locator('#paletteAudit').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
  await page.locator('#paletteAudit').evaluate(e=>{e.scrollTop=0;});
  await page.screenshot({path:testInfo.outputPath('palette-audit-mobile.png')});
  await page.keyboard.press('Escape');await expect(page.locator('#paletteAudit')).toBeHidden();
  await expect(page.locator('#undo')).toBeDisabled();
  await page.locator('#paletteAuditOpen').click();
  // Programmatic edit mimics asynchronous state invalidation, not a mocked pixel result.
  await page.locator('#grain').evaluate((el:HTMLInputElement)=>{el.value='7';el.dispatchEvent(new Event('input',{bubbles:true}));});
  await expect(page.locator('#paletteAudit')).toBeHidden();
  await expect(page.locator('#status')).toContainText('Preview ready');
  await page.locator('#paletteAuditOpen').click();
  expect(await report(page)).toMatchObject(await exactCounts(page));
});
