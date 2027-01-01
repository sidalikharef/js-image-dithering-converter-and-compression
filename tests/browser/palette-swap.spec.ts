import {test,expect,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {decodePNG,encodeRgbaPNG} from '../../tools/cli/png.mjs';

function fixture(width:number,height:number,art=false){
  const data=new Uint8ClampedArray(width*height*4),colors=[[0,0,0],[255,0,77],[41,173,255],[255,241,232],[0,228,54]];
  const pattern=['0000000000000000','0000000000000000','0000001111000000','0000012222100000','0000122222210000','0000123232210000','0000122222210000','0000124444210000','0000011111100000','0000000000000000','0000000000000000','0000000000000000'];
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    if(art){const v=Number(pattern[y]?.[x]??0);data.set([...colors[v],v?255:0],(y*width+x)*4);}
    else {const c=colors[(x+y)%colors.length],a=x%8===0?255:(x+y*17)%256;data.set([...c,a],(y*width+x)*4);}
  }
  return Buffer.from(encodeRgbaPNG({width,height,data}));
}
async function prepare(page:Page,width:number,height:number,art=false,path='/editor.html'){
  await page.goto(path);await expect(page.locator('#paletteSwapOpen')).toBeDisabled();
  await page.locator('#file').setInputFiles({name:'swap.sprite.png',mimeType:'image/png',buffer:fixture(width,height,art)});
  await expect(page.locator('#status')).toContainText('Preview ready');await page.locator('#resizePreset').selectOption('source');
  await page.locator('#grain').evaluate((e:HTMLInputElement)=>{e.value='1';e.dispatchEvent(new Event('input',{bubbles:true}));});
  await page.locator('#mode').selectOption('color');await page.locator('#paletteId').selectOption('pico-8');
  await page.locator('#strength').evaluate((e:HTMLInputElement)=>{e.value='0';e.dispatchEvent(new Event('input',{bubbles:true}));});
  await page.locator('#exportFormat').selectOption('png');await expect(page.locator('#status')).toContainText('Preview ready');await expect(page.locator('#exportDimensions')).toHaveText(width+' × '+height);
}
async function download(page:Page,selector:string,name:string){
  const event=page.waitForEvent('download');await page.locator(selector).click();const file=await event;expect(file.suggestedFilename()).toBe(name);return readFileSync(await file.path());
}
type Rule={from:string,to:string};
async function setRows(page:Page,rules:Rule[]){
  await page.locator('#paletteSwapReset').click();
  const rows=page.locator('.palette-swap-rule');
  for(let i=0;i<rules.length;i++){
    if(i)await page.locator('#paletteSwapAdd').click();
    await rows.nth(i).locator('[data-swap-from]').fill(rules[i].from);await rows.nth(i).locator('[data-swap-to]').fill(rules[i].to);
  }
}
function hex(data:Uint8Array|Uint8ClampedArray,i:number){return '#'+[data[i],data[i+1],data[i+2]].map(v=>v.toString(16).padStart(2,'0')).join('').toUpperCase();}
function unseen(base:any){const visible=new Set<string>();for(let i=0;i<base.data.length;i+=4)if(base.data[i+3])visible.add(hex(base.data,i));for(let n=0;n<0xFFFFFF;n++){const c='#'+n.toString(16).padStart(6,'0').toUpperCase();if(!visible.has(c))return c;}throw Error('No unused color');}
function verify(base:any,out:any|null,manifest:any,rules:Rule[]){
  const ordered=rules.map(r=>({...r,count:0,partial:0}));let matched=0,partial=0;
  if(out)expect([out.width,out.height]).toEqual([base.width,base.height]);
  for(let i=0;i<base.data.length;i+=4){
    const a=base.data[i+3],c=hex(base.data,i),r=a?ordered.find(r=>r.from===c):null;
    let expected=[base.data[i],base.data[i+1],base.data[i+2],a];
    if(r){r.count++;matched++;if(a<255){r.partial++;partial++;}expected=[parseInt(r.to.slice(1,3),16),parseInt(r.to.slice(3,5),16),parseInt(r.to.slice(5,7),16),a];}
    if(out)for(let j=0;j<4;j++)if(out.data[i+j]!==expected[j])throw Error('exact simultaneous swap mismatch byte '+(i+j));
  }
  expect(manifest).toEqual({schemaVersion:1,scope:'palette-swap-processed-rgba',dimensions:{width:base.width,height:base.height},mapping:'simultaneous exact original visible RGB; no cascading; alpha-zero pixels untouched',rules:ordered,matched,partial,unchanged:base.width*base.height-matched,unmatchedRules:ordered.filter(r=>r.count===0).length});
  return manifest;
}
test('actual full processed >256 RGBA simultaneous palette swap preserves all alpha/untouched bytes, exact counts, cancel, no matches and source history',async({page})=>{
  await page.setViewportSize({width:1440,height:900});const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await prepare(page,1030,6);
  await expect(page.locator('#dimensions')).toContainText('1024 × 6 preview');const original=await download(page,'#download','swap.sprite-dithered.png'),base=decodePNG(original);
  const keys=new Set<string>();for(let i=0;i<base.data.length;i+=4)keys.add([...base.data.slice(i,i+4)].join(','));expect(keys.size).toBeGreaterThan(256);
  const ruleA={from:'#000000',to:'#FF004D'},ruleB={from:'#FF004D',to:'#29ADFF'},ruleC={from:'#29ADFF',to:'#FF004D'},missing={from:unseen(base),to:'#123456'},rules=[ruleA,ruleB,ruleC,missing];
  const preview=await page.locator('#outputCanvas').evaluate((c:HTMLCanvasElement)=>c.toDataURL()),undo=await page.locator('#undo').isEnabled();
  await page.locator('#paletteSwapOpen').click();await expect(page.locator('#paletteSwapCandidates option')).not.toHaveCount(0);
  await setRows(page,[ruleA,{from:ruleA.from,to:ruleB.to}]);await expect(page.locator('#paletteSwapPlan')).toContainText('Duplicate source RGB');await expect(page.locator('#paletteSwapBuild')).toBeDisabled();
  await setRows(page,[{from:'#000000',to:'#000000'}]);await expect(page.locator('#paletteSwapPlan')).toContainText('Choose a different replacement');await expect(page.locator('#paletteSwapBuild')).toBeDisabled();
  await setRows(page,rules);await expect(page.locator('#paletteSwapBuild')).toBeEnabled();
  await page.evaluate(()=>{const original=Response.prototype.arrayBuffer;Response.prototype.arrayBuffer=function(){
    if(!document.getElementById('paletteSwapStatus')?.textContent?.includes('Encoding exact'))return original.call(this);
    const response=this;Response.prototype.arrayBuffer=original;
    return new Promise((resolve,reject)=>{(window as any).releaseSwap=()=>original.call(response).then(resolve,reject);});
  };});
  let downloads=0;page.on('download',()=>downloads++);await page.locator('#paletteSwapBuild').click();
  await expect.poll(()=>page.evaluate(()=>typeof (window as any).releaseSwap)).toBe('function');await page.locator('#paletteSwapCancel').click();await page.evaluate(()=>(window as any).releaseSwap());
  await expect(page.locator('#paletteSwapStatus')).toHaveText('Palette swap cancelled.');await expect(page.locator('#paletteSwapExport')).toBeDisabled();expect(downloads).toBe(0);
  await page.locator('#paletteSwapBuild').click();await expect(page.locator('#paletteSwapExport')).toBeEnabled();expect(downloads).toBe(0);
  const out=decodePNG(await download(page,'#paletteSwapExport','swap.sprite-palette-swap.png')),manifest=JSON.parse((await download(page,'#paletteSwapJSON','swap.sprite-palette-swap.json')).toString());verify(base,out,manifest,rules);
  expect(manifest.rules[0].count).toBeGreaterThan(0);expect(manifest.rules[1].count).toBeGreaterThan(0);expect(manifest.partial).toBeGreaterThan(0);expect(manifest.unmatchedRules).toBe(1);
  await expect(page.locator('.palette-swap-rule-count').last()).toHaveText('0 matches · 0 partial alpha');await expect(page.locator('#paletteSwapUnmatched')).toHaveText('1 / 4');
  await setRows(page,[missing]);await expect(page.locator('#paletteSwapExport')).toBeDisabled();await page.locator('#paletteSwapBuild').click();await expect(page.locator('#paletteSwapJSON')).toBeEnabled();
  await expect(page.locator('#paletteSwapStatus')).toContainText('No exact visible RGB matches');await expect(page.locator('#paletteSwapExport')).toBeDisabled();
  const report=JSON.parse((await download(page,'#paletteSwapJSON','swap.sprite-palette-swap.json')).toString());verify(base,null,report,[missing]);expect(report.matched).toBe(0);
  await page.locator('#paletteSwapClose').click();expect(await page.locator('#outputCanvas').evaluate((c:HTMLCanvasElement)=>c.toDataURL())).toBe(preview);expect(await page.locator('#undo').isEnabled()).toBe(undo);
  expect(await download(page,'#download','swap.sprite-dithered.png')).toEqual(original);expect(errors).toEqual([]);
});
test('actual rule cap, stale snapshot invalidation and native picker synchronization',async({page})=>{
  await prepare(page,16,12,true);await page.locator('#paletteSwapOpen').click();
  const rows=page.locator('.palette-swap-rule');
  for(let i=1;i<16;i++)await page.locator('#paletteSwapAdd').click();await expect(rows).toHaveCount(16);await expect(page.locator('#paletteSwapAdd')).toBeDisabled();
  await rows.last().locator('.palette-swap-remove').click();await expect(rows).toHaveCount(15);await expect(page.locator('#paletteSwapAdd')).toBeEnabled();
  await page.locator('#paletteSwapReset').click();await expect(rows).toHaveCount(1);
  await rows.first().locator('[data-swap-from]').fill('#29ADFF');await rows.first().getByRole('textbox').last().fill('#00E436');
  const picker=rows.first().locator('input[type=color]').last();await expect(picker).toHaveValue('#00e436');
  await picker.evaluate((e:HTMLInputElement)=>{e.value='#ff004d';e.dispatchEvent(new Event('input',{bubbles:true}));});await expect(rows.first().locator('[data-swap-to]')).toHaveValue('#FF004D');
  await page.locator('#paletteSwapBuild').click();await expect(page.locator('#paletteSwapExport')).toBeEnabled();
  const state=await page.locator('#mode').evaluate((select:HTMLSelectElement)=>{select.value='monochrome';select.dispatchEvent(new Event('input',{bubbles:true}));return {status:document.getElementById('status')!.textContent,open:(document.getElementById('paletteSwapDialog') as HTMLDialogElement).open,disabled:(document.getElementById('paletteSwapExport') as HTMLButtonElement).disabled};});
  expect(state).toEqual({status:'Preview updating…',open:false,disabled:true});await expect(page.locator('#status')).toContainText('Preview ready');
});
test('actual palette swap sprite creative before/after capture and independent downloaded PNG',async({page},testInfo)=>{
  await page.setViewportSize({width:1440,height:900});await prepare(page,16,12,true);
  const base=decodePNG(await download(page,'#download','swap.sprite-dithered.png')),rules=[{from:'#29ADFF',to:'#FF004D'},{from:'#FF004D',to:'#00E436'}];
  await page.locator('#paletteSwapOpen').click();await setRows(page,rules);await page.locator('#paletteSwapBuild').click();await expect(page.locator('#paletteSwapExport')).toBeEnabled();
  const manifest=JSON.parse((await download(page,'#paletteSwapJSON','swap.sprite-palette-swap.json')).toString()),out=decodePNG(await download(page,'#paletteSwapExport','swap.sprite-palette-swap.png'));verify(base,out,manifest,rules);
  await page.screenshot({path:testInfo.outputPath('palette-swap-desktop.png')});
});
test.describe('high DPI local offline',()=>{
  test.use({viewport:{width:320,height:740},hasTouch:true,deviceScaleFactor:2});
  test('mobile offline actual multi-rule swap and match report, 320px dialog and preserved local workflow',async({page,context},testInfo)=>{
    await prepare(page,16,12,true,'/dist/playground/');await expect(page.locator('#offlineStatus')).toContainText('Offline ready',{timeout:20000});await context.setOffline(true);
    const base=decodePNG(await download(page,'#download','swap.sprite-dithered.png')),rules=[{from:'#29ADFF',to:'#FF004D'},{from:'#FF004D',to:'#00E436'}];
    await page.locator('#toolLauncherOpen').tap();await page.locator('#toolLauncherSearch').fill('simultaneous palette swap');await page.locator('[data-tool-id="paletteSwapOpen"]').tap();
    await setRows(page,rules);await page.locator('#paletteSwapBuild').tap();await expect(page.locator('#paletteSwapExport')).toBeEnabled();
    const out=decodePNG(await download(page,'#paletteSwapExport','swap.sprite-palette-swap.png')),report=JSON.parse((await download(page,'#paletteSwapJSON','swap.sprite-palette-swap.json')).toString());verify(base,out,report,rules);
    expect(await page.locator('#paletteSwapDialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await page.locator('#paletteSwapOutputPreview').scrollIntoViewIfNeeded();await page.screenshot({path:testInfo.outputPath('palette-swap-mobile.png')});
  });
});
test('missing deflate preserves exact match report without falsely claiming an RGBA PNG',async({page})=>{
  await page.addInitScript(()=>Object.defineProperty(window,'CompressionStream',{value:undefined,configurable:true}));await prepare(page,16,12,true);
  await page.locator('#paletteSwapOpen').click();await setRows(page,[{from:'#29ADFF',to:'#FF004D'}]);await page.locator('#paletteSwapBuild').click();await expect(page.locator('#paletteSwapJSON')).toBeEnabled();
  await expect(page.locator('#paletteSwapExport')).toBeDisabled();await expect(page.locator('#paletteSwapStatus')).toContainText('PNG requires local deflate support');const report=JSON.parse((await download(page,'#paletteSwapJSON','swap.sprite-palette-swap.json')).toString());expect(report.matched).toBeGreaterThan(0);
});

async function importRulesFile(page:Page,name:string,buffer:Buffer){
  const event=page.waitForEvent('filechooser');await page.locator('#paletteSwapPresetImport').click();await (await event).setFiles({name,mimeType:'application/json',buffer});
}
test('portable rules-only preset export and explicit import review/cancel/replace without automatic preview or source mutation',async({page},testInfo)=>{
  await page.setViewportSize({width:1440,height:900});await prepare(page,16,12,true);
  const original=await download(page,'#download','swap.sprite-dithered.png'),base=decodePNG(original),beforeRules=[{from:'#29ADFF',to:'#FF004D'}],afterRules=[{from:'#29ADFF',to:'#00E436'},{from:'#FF004D',to:'#29ADFF'}];
  await page.locator('#paletteSwapOpen').click();await setRows(page,beforeRules);await page.locator('#paletteSwapBuild').click();await expect(page.locator('#paletteSwapExport')).toBeEnabled();
  const saved=await download(page,'#paletteSwapPresetExport','palette-swap-rules.json');expect(JSON.parse(saved.toString())).toEqual({schemaVersion:1,rules:beforeRules});
  const preset=Buffer.from(JSON.stringify({schemaVersion:1,rules:afterRules}));
  let downloads=0;page.on('download',()=>downloads++);
  await importRulesFile(page,'variant.json',preset);await expect(page.locator('#paletteSwapPresetReview')).toBeVisible();await expect(page.locator('#paletteSwapPresetList li')).toHaveCount(2);
  await expect(page.locator('#paletteSwapPresetList').locator('code')).toHaveText(afterRules.flatMap(r=>[r.from,r.to]));
  await expect(page.locator('.palette-swap-rule')).toHaveCount(1);await expect(page.locator('[data-swap-to]')).toHaveValue(beforeRules[0].to);await expect(page.locator('#paletteSwapExport')).toBeEnabled();expect(downloads).toBe(0);
  await page.locator('#paletteSwapPresetReview').scrollIntoViewIfNeeded();await page.screenshot({path:testInfo.outputPath('swap-preset-review-desktop.png')});
  await page.locator('#paletteSwapPresetCancel').click();await expect(page.locator('#paletteSwapPresetReview')).toBeHidden();await expect(page.locator('#paletteSwapExport')).toBeEnabled();
  for(const [name,bytes] of [
    ['report.json',Buffer.from(JSON.stringify({schemaVersion:1,rules:afterRules,matched:1}))],
    ['invalid.json',Buffer.from(JSON.stringify({schemaVersion:1,rules:[beforeRules[0],beforeRules[0]]}))],
    ['large.json',Buffer.alloc(64*1024+1,32)],['utf.json',Buffer.from([255,254])]
  ] as const){
    await importRulesFile(page,name,bytes);await expect(page.locator('#paletteSwapStatus')).toContainText(/preset|Duplicate|UTF-8/);
    await expect(page.locator('#paletteSwapPresetReview')).toBeHidden();await expect(page.locator('[data-swap-to]')).toHaveValue(beforeRules[0].to);await expect(page.locator('#paletteSwapExport')).toBeEnabled();
  }
  await importRulesFile(page,'variant.json',preset);await expect(page.locator('#paletteSwapPresetReview')).toBeVisible();await page.locator('#paletteSwapPresetLoad').click();
  await expect(page.locator('#paletteSwapStatus')).toHaveText('Loaded 2 exact rules. Build a preview when ready.');await expect(page.locator('.palette-swap-rule')).toHaveCount(2);
  for(let i=0;i<2;i++){await expect(page.locator('[data-swap-from]').nth(i)).toHaveValue(afterRules[i].from);await expect(page.locator('[data-swap-to]').nth(i)).toHaveValue(afterRules[i].to);}
  await expect(page.locator('#paletteSwapExport')).toBeDisabled();await expect(page.locator('#paletteSwapJSON')).toBeDisabled();expect(downloads).toBe(0);
  await page.locator('#paletteSwapBuild').click();await expect(page.locator('#paletteSwapExport')).toBeEnabled();
  const out=decodePNG(await download(page,'#paletteSwapExport','swap.sprite-palette-swap.png')),report=JSON.parse((await download(page,'#paletteSwapJSON','swap.sprite-palette-swap.json')).toString());verify(base,out,report,afterRules);
  await page.locator('#paletteSwapClose').click();expect(await download(page,'#download','swap.sprite-dithered.png')).toEqual(original);
});
test.describe('offline rules import review',()=>{
  test.use({viewport:{width:320,height:740},hasTouch:true,deviceScaleFactor:2});
  test('actual offline mobile file import review and reusable rules JSON, no automatic preview',async({page,context},testInfo)=>{
    await prepare(page,16,12,true,'/dist/playground/');await expect(page.locator('#offlineStatus')).toContainText('Offline ready',{timeout:20000});await context.setOffline(true);
    await page.locator('#paletteSwapOpen').tap();const rules=[{from:'#29ADFF',to:'#FF004D'},{from:'#FF004D',to:'#00E436'}],preset=Buffer.from(JSON.stringify({schemaVersion:1,rules}));
    await importRulesFile(page,'offline-variant.json',preset);await expect(page.locator('#paletteSwapPresetReview')).toBeVisible();await expect(page.locator('[data-swap-from]')).toHaveValue('');
    expect(await page.locator('#paletteSwapDialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
    await page.locator('#paletteSwapPresetReview').scrollIntoViewIfNeeded();await page.screenshot({path:testInfo.outputPath('swap-preset-review-mobile.png')});
    await page.locator('#paletteSwapPresetLoad').tap();await expect(page.locator('#paletteSwapExport')).toBeDisabled();await expect(page.locator('#paletteSwapJSON')).toBeDisabled();
    const exported=JSON.parse((await download(page,'#paletteSwapPresetExport','palette-swap-rules.json')).toString());expect(exported).toEqual({schemaVersion:1,rules});
    await page.locator('#paletteSwapBuild').tap();await expect(page.locator('#paletteSwapExport')).toBeEnabled();
  });
});
