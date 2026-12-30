import {expect,test} from '@playwright/test';
import {readFileSync} from 'node:fs';

function contrast(a:string,b:string){
  const linear=(x:number)=>{x/=255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;};
  const luminance=(hex:string)=>[.2126,.7152,.0722].reduce((sum,w,i)=>sum+w*linear(parseInt(hex.slice(1+i*2,3+i*2),16)),0);
  const l1=luminance(a),l2=luminance(b);
  return (Math.max(l1,l2)+.05)/(Math.min(l1,l2)+.05);
}

test('selected pixel rune identity is readable in both themes and cached offline',async({page,context},testInfo)=>{
  const errors:string[]=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto('/dist/playground/?sample=1');
  await expect(page.locator('#status')).toContainText('Preview ready');
  await expect(page.locator('#offlineStatus')).toContainText('Offline ready',{timeout:20000});
  const colors=async()=>page.evaluate(()=>{
    const style=getComputedStyle(document.documentElement);
    return Object.fromEntries(['canvas','surface','text','text-muted','accent','accent-foreground','accent-contrast'].map(name=>[name,style.getPropertyValue('--color-'+name).trim()]));
  });
  const dark=await colors();
  expect(dark.canvas).toBe('#111315');expect(dark.accent).toBe('#C7F31B');
  expect(contrast(dark.text,dark.surface)).toBeGreaterThan(4.5);
  expect(contrast(dark['text-muted'],dark.surface)).toBeGreaterThan(4.5);
  expect(contrast(dark['accent-contrast'],dark.accent)).toBeGreaterThan(4.5);
  await expect(page.locator('#brandLogo')).toHaveAttribute('src','assets/dither-orbit-lockup-dark.svg');
  await expect.poll(()=>page.locator('#brandLogo').evaluate((el:HTMLImageElement)=>el.complete&&el.naturalWidth>0)).toBeTruthy();
  await page.screenshot({path:testInfo.outputPath('editor-brand-dark.png')});
  await page.locator('#theme').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme','light');
  const light=await colors();
  expect(contrast(light.text,light.surface)).toBeGreaterThan(4.5);
  expect(contrast(light['text-muted'],light.surface)).toBeGreaterThan(4.5);
  expect(contrast(light['accent-foreground'],light.surface)).toBeGreaterThan(4.5);
  await expect(page.locator('#brandLogo')).toHaveAttribute('src','assets/dither-orbit-lockup-light.svg');
  await expect.poll(()=>page.locator('#brandLogo').evaluate((el:HTMLImageElement)=>el.complete&&el.naturalWidth>0)).toBeTruthy();
  await page.screenshot({path:testInfo.outputPath('editor-brand-light.png')});
  await context.setOffline(true);await page.reload();
  await expect(page.locator('#status')).toContainText('Preview ready');
  await expect(page.locator('#offlineStatus')).toContainText('Offline ready');
  await expect(page.locator('#brandLogo')).toHaveAttribute('src','assets/dither-orbit-lockup-light.svg');
  await page.locator('#theme').click();
  await expect(page.locator('#brandLogo')).toHaveAttribute('src','assets/dither-orbit-lockup-dark.svg');
  await expect.poll(()=>page.locator('#brandLogo').evaluate((el:HTMLImageElement)=>el.complete&&el.naturalWidth>0)).toBeTruthy();
  const manifest=await page.evaluate(async()=>await (await fetch('manifest.webmanifest')).json());
  expect(manifest.theme_color).toBe('#111315');expect(manifest.background_color).toBe('#111315');
  for(const icon of manifest.icons){
    const size=Number(icon.sizes.split('x')[0]);
    const file=readFileSync('assets/install-'+size+'.png');
    expect(file.readUInt32BE(16)).toBe(size);expect(file.readUInt32BE(20)).toBe(size);
    const offlineIcon=await page.evaluate(async(path)=>{const r=await fetch(path);const image=await createImageBitmap(await r.blob());const dimensions=[image.width,image.height];image.close();return dimensions;},icon.src);
    expect(offlineIcon).toEqual([size,size]);
  }
  await page.setViewportSize({width:390,height:844});
  await expect(page.locator('#brandLogo')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBeTruthy();
  await page.screenshot({path:testInfo.outputPath('editor-brand-mobile.png')});
  expect(errors).toEqual([]);
});
