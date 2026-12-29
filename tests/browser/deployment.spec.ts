import {expect,test,type BrowserContext} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
const landingOrigin='https://diterrune.sidalikharef.cc';
const oldLanding='https://ditterlab.sidalikharef.cc';
const oldPlayground='https://ditterlab-playground.sidalikharef.cc';
const playgroundOrigin='https://diterrune-playground.sidalikharef.cc';
const types:Record<string,string>={'.html':'text/html','.css':'text/css','.js':'application/javascript','.mjs':'application/javascript','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml'};
// Serve the two production fixture hostnames from the built roots. No live DNS/TLS access.
async function serveBuiltHosts(context:BrowserContext){
 await context.route(/https:\/\/(?:diterrune|ditterlab)(?:-playground)?\.sidalikharef\.cc\//,async route=>{
  const url=new URL(route.request().url());
  const name=[landingOrigin,oldLanding].includes(url.origin)?'landing':[playgroundOrigin,oldPlayground].includes(url.origin)?'playground':null;
  if(!name)return route.abort();
  const root=resolve('dist',name);
  const path=resolve(root,'.'+(url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname));
  if(!path.startsWith(root+'/'))return route.abort();
  try{await route.fulfill({status:200,body:await readFile(path),contentType:types[extname(path)]??'application/octet-stream'});}
  catch{await route.fulfill({status:404,body:'Not found'});}
 });
}
test('built host entry points route correctly and process the real sample',async({page,context})=>{
 await serveBuiltHosts(context);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto(landingOrigin+'/');
 await expect(page.locator('#demo-canvas')).toBeVisible();
 await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href',landingOrigin+'/');
 await expect(page.getByRole('link',{name:'Try with sample'})).toHaveAttribute('href',playgroundOrigin+'/?sample=1');
 await expect(page.getByRole('heading',{name:'Sid-Ali Kharef'})).toBeVisible();
 await expect(page.locator('#discord-community')).toHaveAttribute('href','https://discord.gg/FRwW8tH4k');
 await expect(page.getByRole('link',{name:'Email →'})).toHaveAttribute('href','mailto:sidalikharef@gmail.com');
 await page.getByRole('link',{name:'Try with sample'}).click();
 await expect(page).toHaveURL(playgroundOrigin+'/?sample=1');
 await expect(page.locator('#status')).toContainText('Preview ready');
 await expect(page.locator('#download')).toBeEnabled();
 await page.getByRole('button',{name:'Keyboard shortcuts'}).click();
 const community=page.getByRole('link',{name:'Join Discord ↗'});
 await expect(community).toHaveAttribute('href','https://discord.gg/FRwW8tH4k');
 await expect(community).toHaveAttribute('target','_blank');
 await page.getByRole('button',{name:'Close keyboard shortcuts'}).click();
 await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href',playgroundOrigin+'/');
 await expect(page.getByRole('link',{name:'DitherRune home'})).toHaveAttribute('href',landingOrigin+'/');
 await page.getByRole('link',{name:'DitherRune home'}).click();
 await expect(page).toHaveURL(landingOrigin+'/');
 expect(errors).toEqual([]);
});
test('legacy editor and new alias work, storage stays on each origin',async({page,context})=>{
 await serveBuiltHosts(context);
 await page.goto(oldLanding+'/editor.html?sample=1');
 await expect(page.locator('#status')).toContainText('Preview ready');
 await expect(page.locator('[data-legacy-playground]')).toBeVisible();
 await page.evaluate(()=>localStorage.setItem('ditherrune-origin-check','old-origin'));
 await page.goto(playgroundOrigin+'/editor.html?sample=1');
 await expect(page.locator('#status')).toContainText('Preview ready');
 expect(await page.evaluate(()=>localStorage.getItem('ditherrune-origin-check'))).toBeNull();
 await expect(page.locator('[data-legacy-playground]')).toBeHidden();
 await page.goto(oldLanding+'/editor.html');
 expect(await page.evaluate(()=>localStorage.getItem('ditherrune-origin-check'))).toBe('old-origin');
 await page.goto(oldPlayground+'/?sample=1');
 await expect(page.locator('#status')).toContainText('Preview ready');
 await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href',playgroundOrigin+'/');
});
test('Pages built fallback supports a nested repository path',async({page})=>{
 await page.goto('/dist/pages/');
 await expect(page.locator('#demo-canvas')).toBeVisible();
 await expect(page.getByRole('link',{name:'Try with sample'})).toHaveAttribute('href','editor.html?sample=1');
 await page.getByRole('link',{name:'Try with sample'}).click();
 await expect(page).toHaveURL(/\/dist\/pages\/editor\.html\?sample=1$/);
 await expect(page.locator('#status')).toContainText('Preview ready');
 await page.getByRole('link',{name:'DitherRune home'}).click();
 await expect(page).toHaveURL(/\/dist\/pages\/$/);
});
