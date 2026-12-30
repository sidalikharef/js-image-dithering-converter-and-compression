import {test,expect} from '@playwright/test';

test('tile inspector repeats exact processed pixels, boundaries do not mutate output, and state stays local',async({page})=>{
  await page.goto('/editor.html');
  await expect(page.locator('#tileInspectorOpen')).toBeDisabled();
  await page.locator('#trySample').click();
  await expect(page.locator('#status')).toContainText('Preview ready');
  await page.locator('#width').fill('96');
  await page.locator('#width').blur();
  await expect(page.locator('#status')).toContainText('Preview ready · 96');
  const output=await page.locator('#outputCanvas').evaluate((canvas:HTMLCanvasElement)=>canvas.toDataURL());
  await page.locator('#tileInspectorOpen').click();
  await expect(page.getByRole('dialog',{name:'Tile inspector'})).toBeVisible();
  await expect(page.locator('#tileInfo')).toContainText('96 × 64 px preview · 3 × 3 repeat');
  expect(await page.evaluate(()=>{
    const source=document.querySelector<HTMLCanvasElement>('#outputCanvas')!;
    const canvas=document.querySelector<HTMLCanvasElement>('#tileCanvas')!;
    const a=source.getContext('2d')!.getImageData(0,0,source.width,source.height).data;
    const b=canvas.getContext('2d')!.getImageData(source.width,source.height,source.width,source.height).data;
    return canvas.width===source.width*3&&canvas.height===source.height*3&&a.every((pixel,i)=>pixel===b[i]);
  })).toBeTruthy();
  await page.locator('#tileGuides').check();
  await expect(page.locator('#tileGrid')).toBeVisible();
  await page.locator('#tileRepeats').selectOption('4');
  await expect(page.locator('#tileInfo')).toContainText('4 × 4 repeat');
  await expect(page.locator('#tileHorizontal')).toHaveText(/\d+% · \d+\/64/);
  await expect(page.locator('#tileVertical')).toHaveText(/\d+% · \d+\/96/);
  await page.getByRole('button',{name:'Close tile inspector'}).click();
  expect(await page.locator('#outputCanvas').evaluate((canvas:HTMLCanvasElement)=>canvas.toDataURL())).toBe(output);
  await expect(page.locator('#download')).toBeEnabled();
  await page.setViewportSize({width:390,height:844});
  await page.locator('#tileInspectorOpen').click();
  expect(await page.locator('#tileInspector').evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBeTruthy();
});
