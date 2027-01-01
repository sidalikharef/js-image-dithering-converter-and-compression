import {test,expect,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {encodeRgbaPNG,decodePNG} from '../../tools/cli/png.mjs';
const opaque=[10,20,30,255,40,50,60,255,70,80,90,255,100,110,120,255,130,140,150,255,160,170,180,255];
const alpha=[250,240,230,0,210,200,190,1,180,170,160,128,150,140,130,254,120,110,100,255,90,80,70,15];
const png=(data:number[],width=3,height=2)=>encodeRgbaPNG({width,height,data:new Uint8ClampedArray(data)});
const file=(name:string,buffer:Buffer)=>({name,mimeType:'image/png',buffer});
async function choose(page:Page,lane:string,channel:string,buffer:Buffer,name:string){
  await page.locator(`#maskPack${lane}Mode`).selectOption('image');await page.locator(`#maskPack${lane}Channel`).selectOption(channel);await page.locator(`#maskPack${lane}File`).setInputFiles(file(name,buffer));
}
async function download(page:Page,id:string,name:string){const event=page.waitForEvent('download');await page.locator(id).click();const item=await event;expect(item.suggestedFilename()).toBe(name);return readFileSync(await item.path());}
async function canvasBytes(page:Page,id:string){return page.locator(id).evaluate((c:HTMLCanvasElement)=>({width:c.width,height:c.height,data:[...c.getContext('2d')!.getImageData(0,0,c.width,c.height).data]}));}

test('actual local RGB mask pack exact independent PNG and alpha selection, invalid static/dimensions/opacity, cancellation, explicit downloads and preserved source',async({page},testInfo)=>{
  await page.setViewportSize({width:1440,height:900});const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));let downloads=0;page.on('download',()=>downloads++);
  await page.goto('/editor.html?sample=1');await expect(page.locator('#status')).toContainText('Preview ready');
  const original=await page.locator('#outputCanvas').evaluate((c:HTMLCanvasElement)=>c.toDataURL());
  await page.locator('#toolLauncherOpen').click();await page.locator('#toolLauncherSearch').fill('mask channels');await page.locator('[data-tool-id="maskPackOpen"]').click();await expect(page.locator('#maskPackDialog')).toBeVisible();await expect(page.locator('#maskPackBuild')).toBeDisabled();
  await choose(page,'R','green',png(opaque),'opaque.png');await choose(page,'G','alpha',png(alpha),'opacity.png');await page.locator('#maskPackGInvert').check();await page.locator('#maskPackBValue').fill('200');await page.locator('#maskPackBInvert').check();
  await page.locator('#maskPackGFile').setInputFiles(file('mismatch.png',png(Array(16).fill(255),2,2)));await page.locator('#maskPackBuild').click();await expect(page.locator('#maskPackStatus')).toContainText('identical dimensions');await expect(page.locator('#maskPackDownload')).toBeDisabled();
  await page.locator('#maskPackGFile').setInputFiles('tests/fixtures/animations/original-alpha.apng');await page.locator('#maskPackBuild').click();await expect(page.locator('#maskPackStatus')).toContainText('Animated PNG');await expect(page.locator('#maskPackDownload')).toBeDisabled();
  await page.locator('#maskPackGFile').setInputFiles(file('opacity.png',png(alpha)));await page.locator('#maskPackGChannel').selectOption('blue');await page.locator('#maskPackBuild').click();await expect(page.locator('#maskPackStatus')).toContainText('fully opaque PNG');await expect(page.locator('#maskPackMap')).toBeDisabled();await page.locator('#maskPackGChannel').selectOption('alpha');
  await page.evaluate(()=>{const original=createImageBitmap;let once=true;(window as any).createImageBitmap=(...args:any[])=>{if(!once)return (original as any)(...args);once=false;return new Promise(resolve=>{(window as any).releaseMaskDecode=()=>{(window as any).createImageBitmap=original;resolve((original as any)(...args));};});};});
  await page.locator('#maskPackBuild').click();await expect.poll(()=>page.evaluate(()=>typeof (window as any).releaseMaskDecode)).toBe('function');await page.locator('#maskPackCancel').click();await page.evaluate(()=>(window as any).releaseMaskDecode());
  await expect(page.locator('#maskPackStatus')).toHaveText('Channel pack cancelled.');await expect(page.locator('#maskPackDownload')).toBeDisabled();expect(downloads).toBe(0);
  await page.locator('#maskPackBuild').click();await expect(page.locator('#maskPackDimensions')).toHaveText('3 × 2 px');await expect(page.locator('#maskPackDownload')).toBeEnabled();expect(downloads).toBe(0);
  const expected:number[]=[];for(let i=0;i<opaque.length;i+=4)expected.push(opaque[i+1],255-alpha[i+3],55,255);
  const packed=decodePNG(await download(page,'#maskPackDownload','ditherrune-packed-rgb.png'));expect([packed.width,packed.height]).toEqual([3,2]);expect([...packed.data]).toEqual(expected);
  expect((await canvasBytes(page,'#maskPackRGBPreview')).data).toEqual(expected);
  for(const [i,id] of ['#maskPackRedPreview','#maskPackGreenPreview','#maskPackBluePreview'].entries()){
    const gray:number[]=[];for(let at=i;at<expected.length;at+=4)gray.push(expected[at],expected[at],expected[at],255);expect((await canvasBytes(page,id)).data).toEqual(gray);
  }
  const manifest=JSON.parse((await download(page,'#maskPackMap','ditherrune-packed-rgb.json')).toString());
  expect(manifest).toEqual({schemaVersion:1,scope:'browser-decoded-rgb-mask-pack',width:3,height:2,alpha:255,lanes:[{output:'red',mode:'image',sourceName:'opaque.png',sourceChannel:'green',invert:false},{output:'green',mode:'image',sourceName:'opacity.png',sourceChannel:'alpha',invert:true},{output:'blue',mode:'constant',value:200,invert:true,finalValue:55}]});
  await page.locator('#maskPackDialog').evaluate(e=>e.scrollTop=0);await page.screenshot({path:testInfo.outputPath('mask-pack-desktop.png')});
  await page.locator('#maskPackBValue').fill('42');await expect(page.locator('#maskPackDownload')).toBeDisabled();await expect(page.locator('#maskPackRGBPreview')).toBeHidden();
  await page.locator('#maskPackClose').click();expect(await page.locator('#outputCanvas').evaluate((c:HTMLCanvasElement)=>c.toDataURL())).toBe(original);await expect(page.locator('#filename')).toHaveText('sample-art.png');await expect(page.locator('#undo')).toBeDisabled();expect(errors).toEqual([]);
});

test.describe('mobile offline',()=>{
  test.use({viewport:{width:320,height:740},hasTouch:true});
  test('320px actual offline source-independent pack with native chooser and exact downloaded bytes',async({page,context},testInfo)=>{
    await page.goto('/dist/playground/');await expect(page.locator('#offlineStatus')).toContainText('Offline ready',{timeout:20000});await context.setOffline(true);await page.reload();
    await page.locator('#toolLauncherOpen').tap();await page.locator('#toolLauncherSearch').fill('RGB mask');await page.locator('[data-tool-id="maskPackOpen"]').tap();
    await page.locator('#maskPackRMode').selectOption('image');const event=page.waitForEvent('filechooser');await page.locator('#maskPackRChoose').tap();await (await event).setFiles(file('mobile-mask.png',png(opaque)));
    await page.locator('#maskPackRChannel').selectOption('blue');await page.locator('#maskPackGValue').fill('64');await page.locator('#maskPackBValue').fill('96');await page.locator('#maskPackBuild').tap();await expect(page.locator('#maskPackDownload')).toBeEnabled();
    const actual=decodePNG(await download(page,'#maskPackDownload','ditherrune-packed-rgb.png'));const expected:number[]=[];for(let i=0;i<opaque.length;i+=4)expected.push(opaque[i+2],64,96,255);expect([...actual.data]).toEqual(expected);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);expect(await page.locator('#maskPackDialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
    await page.locator('#maskPackDialog .mask-pack-preview-head').scrollIntoViewIfNeeded();await page.screenshot({path:testInfo.outputPath('mask-pack-mobile.png')});
    await page.locator('#maskPackClose').tap();await expect(page.locator('#placeholder')).toBeVisible();await expect(page.locator('#undo')).toBeDisabled();
  });
});
