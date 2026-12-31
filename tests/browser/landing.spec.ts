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
  await expect(page.locator('#gallery img')).toHaveCount(3);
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
