import {cp, mkdir, readFile, rm, writeFile} from 'node:fs/promises';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildPWA} from './build-pwa.mjs';
import {cleanGitRevision,releaseMarker} from './release-marker.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'dist');
const initialRevision = cleanGitRevision(root);
const landingOrigin = 'https://ditherrune.sidalikharef.cc/';
const playgroundOrigin = 'https://ditherrune-playground.sidalikharef.cc/';
const shared = ['assets', 'src', 'core.mjs', 'main.js', 'styles.css'];
const marketing = ['landing.js', 'landing.css'];
const landing = await readFile(join(root, 'index.html'), 'utf8');
const editor = await readFile(join(root, 'editor.html'), 'utf8');

// Build only inside this checkout's generated dist directory. Never touch source/user files.
await rm(out, {recursive:true, force:true});
for (const name of ['landing', 'playground', 'pages']) {
  const dest = join(out, name);
  await mkdir(dest, {recursive:true});
  for (const path of shared) await cp(join(root,path), join(dest,path), {recursive:true});
}
for (const name of ['landing','pages']) {
  for (const path of marketing) await cp(join(root,path), join(out,name,path));
}
const markEditorLink = /href="editor\.html(\?sample=1)?" data-editor-link/g;
const productionLanding = landing.replace(markEditorLink, (_m, query='') => `href="${playgroundOrigin}${query}" data-editor-link`);
const productionEditor = editor.replace('href="./" data-home-link', `href="${landingOrigin}" data-home-link`);
// Same-origin legacy editor stays fully functional; a visible link offers a deliberate move.
const legacyEditor = editor.replace('hidden data-legacy-playground', 'data-legacy-playground');
await writeFile(join(out,'landing','index.html'),productionLanding);
await writeFile(join(out,'landing','editor.html'),legacyEditor);
await writeFile(join(out,'playground','index.html'),productionEditor);
await writeFile(join(out,'playground','editor.html'),productionEditor);
await writeFile(join(out,'pages','index.html'),landing);
await writeFile(join(out,'pages','editor.html'),editor);
await writeFile(join(out,'pages','.nojekyll'),'');
for (const name of ['landing','playground','pages']) await buildPWA(join(out,name),{playground:name==='playground'});
// Advertise only an exact clean checkout still at the same revision once
// all copying and PWA generation completes. The marker is not cached offline.
const revision = initialRevision && cleanGitRevision(root)===initialRevision ? initialRevision : null;
for (const name of ['landing','playground','pages']) await writeFile(join(out,name,'release.json'),releaseMarker(revision));
console.log('Built dist/landing, dist/playground, dist/pages. No deployment performed.');
