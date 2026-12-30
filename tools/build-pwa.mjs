import {createHash} from 'node:crypto';
import {readFile, readdir, writeFile} from 'node:fs/promises';
import {join} from 'node:path';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
async function files(directory, prefix='') {
  const result = [];
  for (const entry of await readdir(join(directory,prefix),{withFileTypes:true})) {
    const path = prefix + entry.name;
    if (entry.isDirectory()) result.push(...await files(directory,path+'/'));
    else if (entry.isFile()) result.push(path);
  }
  return result;
}
export async function buildPWA(dest, {playground}) {
  const start = playground ? './' : './editor.html';
  const manifest = {
    id: './editor.html', name:'DitherRune Studio', short_name:'DitherRune',
    description:'Private, offline image dithering and optimization studio.',
    start_url:start, scope:'./', display:'standalone',
    theme_color:'#0B0D0E', background_color:'#0B0D0E',
    icons:[192,512].map(size=>({src:'assets/install-'+size+'.png',sizes:size+'x'+size,type:'image/png',purpose:'any'}))
  };
  await writeFile(join(dest,'manifest.webmanifest'),JSON.stringify(manifest,null,2)+'\n');
  const editor = await readFile(join(dest,'editor.html'),'utf8');
  const enabled = editor.includes('rel="manifest"') ? editor : editor.replace('</head>', '  <link rel="manifest" href="manifest.webmanifest" />\n  <link rel="apple-touch-icon" href="assets/install-192.png" />\n  <script type="module" src="src/pwa/install.js"></script>\n</head>');
  await writeFile(join(dest,'editor.html'),enabled);
  if (playground) await writeFile(join(dest,'index.html'),enabled);
  // Only the actual editor shell and source code; exclude screenshots and marketing assets.
  const code = (await files(dest,'src/')).filter(path=>/\.(mjs|js)$/.test(path) && path!=='src/pwa/service-worker.js');
  const paths = ['editor.html','main.js','core.mjs','styles.css?v=ditherrune','manifest.webmanifest',
    'assets/favicon.svg','assets/dither-orbit-lockup-dark.svg','assets/dither-orbit-lockup-light.svg','assets/sample-art.png',
    'assets/install-192.png','assets/install-512.png', ...code].sort();
  const assets = await Promise.all(paths.map(async path=>({path,sha256:sha(await readFile(join(dest,path.split('?')[0])))})));
  const template = await readFile(join(dest,'src/pwa/service-worker.js'),'utf8');
  const navigationPaths = playground ? ['./','editor.html','index.html'] : ['editor.html'];
  const version = sha(JSON.stringify({assets,navigationPaths,template}));
  const config = {version,assets,navigationPaths};
  await writeFile(join(dest,'service-worker.js'),template.replace('/*__DITHERRUNE_CONFIG__*/ null',JSON.stringify(config)));
}
