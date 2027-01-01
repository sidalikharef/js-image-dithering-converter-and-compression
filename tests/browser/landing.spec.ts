import { expect, test } from '@playwright/test';

test('landing serves a real, interactive palette demo and a direct sample editor', async ({page,baseURL}) => {
  const errors: string[] = [];
  const remote: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => { if (!request.url().startsWith(new URL('/',baseURL).href)) remote.push(request.url()); });
  await page.goto('/');
  await expect(page).toHaveTitle(/DitherRune/);
  await expect(page.locator('#demo-canvas')).toBeVisible();
  await expect(page.locator('#demo-canvas')).toHaveAttribute('data-palette', 'warm-sepia');
  const before = await page.locator('#demo-canvas').evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
  await page.getByRole('button', {name:'Retro'}).click();
  await expect(page.locator('#demo-canvas')).toHaveAttribute('data-palette', 'game-boy-classic');
  const after = await page.locator('#demo-canvas').evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
  expect(before).not.toEqual(after);
  await page.locator('#split').fill('25');
  await expect(page.locator('#split-value')).toHaveText('25%');
  await expect(page.getByRole('heading',{name:/Every pixel, intentional/})).toBeVisible();
  await expect(page.locator('#gallery')).toBeVisible();
  await expect(page.locator('#gallery .gallery-grid img')).toHaveCount(5);
  await expect(page.locator('#gallery img')).toHaveCount(21);
  await expect(page.locator('#gallery img').first()).toHaveAttribute('src','assets/screenshots/pixel-inspector.webp');
  await expect(page.locator('.feature-media img')).toHaveCount(3);
  for (const img of await page.locator('#gallery img,.feature-media img').all()) {
    await img.scrollIntoViewIfNeeded();
    await expect.poll(() => img.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBeTruthy();
  }
  await expect(page.getByRole('heading',{name:'Slice into frames.'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Inspect the repeat.'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'True indexed PNG.'})).toBeVisible();
  await expect(page.locator('#cli code')).toContainText('tools/ditherrune-cli.mjs');

  await page.getByRole('link', {name:'Try with sample'}).click();
  await expect(page).toHaveURL(/editor\.html\?sample=1$/);
  await expect(page.locator('#status')).toContainText('Preview ready');
  await expect(page.locator('#filename')).toHaveText('sample-art.png');
  await expect(page.locator('#download')).toBeEnabled();
  expect(errors).toEqual([]);
  expect(remote).toEqual([]);
});
test('direct editor remains independently accessible and sample button works', async ({page}) => {
  await page.goto('/editor.html');
  await expect(page.locator('#status')).toContainText('Select an image to begin.');
  await page.getByRole('button', {name:'Try sample artwork'}).click();
  await expect(page.locator('#status')).toContainText('Preview ready');
  await expect(page.locator('#filename')).toHaveText('sample-art.png');
  await page.getByRole('link', {name:'DitherRune home'}).click();
  await expect(page).toHaveTitle(/Pixel craft/);
});
test('mobile landing fits viewport and supports reduced motion', async ({page}) => {
  await page.setViewportSize({width:375,height:667});
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto('/');
  await expect(page.locator('#demo-canvas')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe('auto');
  await expect(page.getByRole('link', {name:'Try with sample'})).toBeVisible();
  await page.setViewportSize({width:320,height:667});
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('built landing showcases genuine current workflows and fits desktop/mobile without external images',async({page,request,baseURL},testInfo)=>{
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  const remote:string[]=[];page.on('request',r=>{if(!r.url().startsWith(new URL('/',baseURL).href))remote.push(r.url());});
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/dist/landing/');
  await expect(page.locator('#demo-canvas')).toBeVisible();
  for(const src of ['sprite-animation.webp','tile-seams.webp','palette-audit.webp','batch-showcase.webp']){
    const image=page.locator('img[src="assets/screenshots/'+src+'"]');
    await expect(image).toHaveCount(1);await image.scrollIntoViewIfNeeded();
    await expect.poll(()=>image.evaluate((el:HTMLImageElement)=>el.complete&&el.naturalWidth>0)).toBe(true);
  }
  for(const name of ['sprite-trim.webp','sprite-order.webp','palette-audit-mobile.webp','batch-showcase-mobile.webp']){
    const link=page.locator('a[href="assets/screenshots/'+name+'"]');
    await expect(link).toHaveCount(1);
    const response=await request.get(new URL((await link.getAttribute('href'))!,page.url()).href);
    expect(response.ok()).toBe(true);expect(response.headers()['content-type']).toContain('image/webp');
  }
  for(const name of ['tool-launcher','palette-harmony','palette-contrast','palette-order','palette-texture','sprite-outline','texture-padding','bayer-pattern','batch-contact-sheet','mask-channel-pack','mask-channel-extract','sprite-frame-pivots','sprite-frame-hitboxes','nine-slice-ui','alpha-trim','palette-swap']){
    const image=page.locator(`.studio-library-grid img[src="assets/screenshots/${name}.webp"]`);
    await expect(image).toHaveCount(1);await image.scrollIntoViewIfNeeded();
    await expect.poll(()=>image.evaluate((el:HTMLImageElement)=>el.complete&&el.naturalWidth===1440)).toBe(true);
    const mobile=page.locator(`.studio-library-grid a[href="assets/screenshots/${name}-mobile.webp"]`);await expect(mobile).toHaveCount(1);
    const response=await request.get(new URL((await mobile.getAttribute('href'))!,page.url()).href);expect(response.ok()).toBe(true);expect(response.headers()['content-type']).toContain('image/webp');
  }
  await expect(page.locator('.studio-library-grid figure')).toHaveCount(16);
  await expect(page.locator('.studio-library-grid')).toContainText('not whole-artwork accessibility');
  await expect(page.locator('.studio-library-grid')).toContainText('not final encoded images');
  await expect(page.locator('#features')).toContainText('1–24 fps');await expect(page.locator('#features')).toContainText('forward, reverse or ping-pong');
  await expect(page.locator('#features')).toContainText('reconstructable offsets');
  await expect(page.locator('#features')).toContainText('lossless animated PNG');
  await expect(page.locator('#features')).toContainText('Assemble static PNGs');
  await expect(page.locator('#features')).toContainText('extract local APNG/GIF frames where supported');
  await expect(page.locator('#gallery')).toContainText('Exact preview or full-output counts');
  await expect(page.locator('#gallery')).toContainText('up to 100 images');
  await expect(page.locator('#cli')).toContainText('--audit --require-indexed');
  await expect(page.locator('#cli')).toContainText('read-only JSON audit');
  await expect(page.locator('#cli')).toContainText('Generate exact ordered palette textures without image inputs');
  await expect(page.locator('#cli')).toContainText('Reorder exact palette colors with stable sort methods and a read-only index map.');
  await expect(page.locator('#cli')).toContainText('Pack raw decoded PNG mask channels and constants into a separate opaque RGB texture or read-only channel map.');
  await expect(page.locator('#cli')).toContainText('Extract selected raw PNG channels as exact opaque grayscale PNGs or a ZIP with a versioned manifest.');
  await expect(page.locator('#cli')).toContainText('read-only tile mismatch gate');
  await expect(page.locator('#cli')).toContainText('Enlarge raw PNG pixels exactly 2–8×');
  await expect(page.locator('#cli')).toContainText('Resize raw RGBA UI textures with exact fixed nine-slice margins or generate read-only geometry JSON.');
  await expect(page.locator('#cli')).toContainText('Add a raw-RGBA silhouette outline');
  await expect(page.locator('#cli')).toContainText('Pad raw texture edges with exact clamp/wrap copies');
  await expect(page.locator('#cli')).toContainText('Apply simultaneous exact raw RGB palette swap rules or generate a read-only match report.');
  await expect(page.locator('#cli')).toContainText('Trim exact nonzero-alpha raw bounds or emit read-only reconstruction JSON.');
  await expect(page.locator('#cli')).toContainText('Replace one exact visible RGB');
  await expect(page.locator('#cli')).toContainText('Generate read-only exact complete-frame sprite pivot and collision rectangle metadata with optional overrides.');
  await expect(page.locator('#cli')).toContainText('Analyze raw complete-frame duplicate groups, with exact uncompressed RGBA byte counts and no archive changes.');
  await expect(page.locator('#cli')).toContainText('complete-frame PNG + v1 JSON ZIP');
  await expect(page.locator('#cli')).toContainText('deterministic fixed-cell atlas ZIP');
  await expect(page.locator('#cli')).toContainText('selected complete sprite frames as lossless APNG with explicit forward, reverse or ping-pong order');
  const rampCapture=page.locator('a[href="assets/screenshots/palette-ramp.webp"]');await expect(rampCapture).toHaveCount(1);
  const rampResponse=await request.get(new URL((await rampCapture.getAttribute('href'))!,page.url()).href);expect(rampResponse.ok()).toBe(true);expect(rampResponse.headers()['content-type']).toContain('image/webp');
  await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:testInfo.outputPath('landing-current-desktop.png')});
  await page.locator('#features').screenshot({path:testInfo.outputPath('landing-current-features.png')});
  await page.locator('.gallery-extra').screenshot({path:testInfo.outputPath('landing-current-extra.png')});
  await page.locator('.studio-library-grid').screenshot({path:testInfo.outputPath('landing-studio-library.png')});
  for(const width of [1440,780,390,320]){
    await page.setViewportSize({width,height:900});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.setViewportSize({width:390,height:844});
  await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:testInfo.outputPath('landing-current-mobile.png')});
  await page.locator('.gallery-extra').scrollIntoViewIfNeeded();
  expect(errors).toEqual([]);expect(remote).toEqual([]);
});
