import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp, cp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {buildPWA} from '../tools/build-pwa.mjs';

test('generated installs are scope-relative, reproducible, and contain every exact offline editor asset', async()=>{
  const root = await mkdtemp(join(tmpdir(),'ditherrune-pwa-'));
  try {
    for(const name of ['assets','src','editor.html','main.js','core.mjs','styles.css']) {
      await cp(new URL('../'+name,import.meta.url),join(root,name),{recursive:true});
    }
    await buildPWA(root,{playground:true});
    const manifest=JSON.parse(await readFile(join(root,'manifest.webmanifest'),'utf8'));
    assert.equal(manifest.start_url,'./');
    assert.equal(manifest.scope,'./');
    assert.equal(manifest.display,'standalone');
    assert.deepEqual(manifest.icons.map(icon=>icon.sizes),['192x192','512x512']);
    const sw=await readFile(join(root,'service-worker.js'),'utf8');
    const config=JSON.parse(sw.match(/const config = (\{.*\});/)[1]);
    assert.ok(config.assets.some(entry=>entry.path==='src/workers/image-worker.mjs'));
    assert.ok(config.assets.some(entry=>entry.path==='styles.css?v=ditherrune'));
    assert.ok(config.assets.every(entry=>!entry.path.startsWith('/')&&!entry.path.includes('screenshots')&&!entry.path.includes('service-worker.js')));
    for(const {path,sha256} of config.assets) {
      const actual=createHash('sha256').update(await readFile(join(root,path.split('?')[0]))).digest('hex');
      assert.equal(actual,sha256,path);
    }
    // Build inputs are immutable originals; repeated builds must produce identical worker bytes.
    await cp(new URL('../editor.html',import.meta.url),join(root,'editor.html'));
    await buildPWA(root,{playground:true});
    assert.equal(await readFile(join(root,'service-worker.js'),'utf8'),sw);
    await cp(new URL('../editor.html',import.meta.url),join(root,'editor.html'));
    await buildPWA(root,{playground:false});
    const alias=JSON.parse(await readFile(join(root,'manifest.webmanifest'),'utf8'));
    assert.equal(alias.start_url,'./editor.html');
    const legacy=JSON.parse((await readFile(join(root,'service-worker.js'),'utf8')).match(/const config = (\{.*\});/)[1]);
    assert.deepEqual(legacy.navigationPaths,['editor.html']);
    assert.notEqual(legacy.version,config.version);
  } finally{await rm(root,{recursive:true,force:true});}
});
