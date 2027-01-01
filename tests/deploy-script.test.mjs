import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const script = fileURLToPath(new URL('../deploy/deploy.sh', import.meta.url));
const sha='2f9a0e84be22cdca79d22f5d42581516839ede28';
async function fixture(run) {
  const root = await mkdtemp(join(tmpdir(),'ditherrune-deploy-'));
  try {
    const bin=join(root,'bin'), repository=join(root,'repository'), deploy=join(root,'existing');
    for (const dir of [bin, repository,join(deploy,'deploy'),join(deploy,'dist')]) await mkdir(dir,{recursive:true});
    const log=join(root,'commands.log'); await writeFile(log,'');
    const mock = [
      '#!/usr/bin/env bash', 'set -eu', 'name=$(basename "$0")',
      'printf "%s %s\\n" "$name" "$*" >> "$LOG"',
      'case "$name" in',
      'git) if [[ "$*" == *rev-parse* ]]; then if [[ -f "$HOME/head-drift" ]]; then printf "%040d\\n" 1; else echo "$MOCK_SHA"; fi; elif [[ "$*" == *status* && "${DIRTY:-0}" == 1 || -f "$HOME/source-drift" ]]; then echo " M source.js"; fi ;;',
      'npm) if [[ "$*" == test && "${FAIL_TESTS:-0}" == 1 ]]; then exit 42; fi; if [[ "$*" == "run build" ]]; then for root in landing playground pages; do mkdir -p "dist/$root"; if [[ "${MISSING_BUILD_REVISION:-0}" == 1 && "$root" == pages ]]; then continue; fi; rev="$MOCK_SHA"; if [[ "${BAD_BUILD_REVISION:-0}" == 1 && "$root" == playground ]]; then rev=ffffffffffffffffffffffffffffffffffffffff; fi; printf \'{"revision":"%s"}\\n\' "$rev" > "dist/$root/release.json"; done; fi; if [[ "$*" == "run build" && "${HEAD_DRIFT:-0}" == 1 ]]; then touch "$HOME/head-drift"; fi; if [[ "$*" == "run build" && "${SOURCE_DRIFT:-0}" == 1 ]]; then touch "$HOME/source-drift"; fi ;;',
      'curl) if [[ "$*" == *%{http_code}* ]]; then printf 200; elif [[ "$*" == */release.json ]]; then rev="$MOCK_SHA"; if [[ "$*" == *"Host: ditherrune-playground.sidalikharef.cc"* && "${BAD_SERVED_REVISION:-}" == playground || "$*" == *"Host: ditherrune.sidalikharef.cc"* && "${BAD_SERVED_REVISION:-}" == landing ]]; then rev=ffffffffffffffffffffffffffffffffffffffff; fi; printf \'{"revision":"%s"}\\n\' "$rev"; elif [[ "$*" == */src/editor/tool-launcher.mjs ]]; then [[ "${BAD_MODULE:-0}" == 1 ]] && echo "wrong module" || echo "export const TOOL_GROUPS"; elif [[ "$*" == */manifest.webmanifest ]]; then echo "DitherRune Studio"; elif [[ "$*" == */service-worker.js ]]; then echo "src/editor/tool-launcher.mjs"; elif [[ "$*" == *"Host: ditherrune-playground.sidalikharef.cc"* ]]; then echo "DitherRune Playground toolLauncherOpen"; printf "%0100000d" 0; else echo "DitherRune studio-library-grid"; printf "%0100000d" 0; fi ;;',
      'rsync|docker|sleep) ;;', '*) exit 99 ;;', 'esac', ''
    ].join('\n');
    for(const command of ['git','npm','curl','rsync','docker','sleep']) await writeFile(join(bin,command),mock,{mode:0o755});
    const env={...process.env,PATH:bin+':'+process.env.PATH,HOME:root,LOG:log,MOCK_SHA:sha,EXPECTED_SHA:'',REPO_DIR:repository,DEPLOY_ROOT:deploy,LEGACY_WWW:join(root,'missing')};
    await run(env,log);
  } finally {await rm(root,{recursive:true,force:true});}
}
test('deployment stops before syncing or restarting when any unit test fails', {skip:process.platform==='win32'}, async()=>{
  await fixture(async(env,log)=>{
    const result=spawnSync('bash',[script],{env:{...env,FAIL_TESTS:'1'},encoding:'utf8'});
    assert.equal(result.status,42,result.stderr);
    const commands=await readFile(log,'utf8');
    assert.match(commands,/npm test/);
    assert.doesNotMatch(commands,/npm run build|rsync |docker /);
  });
});
test('joint deployment runs all checks and verifies both large HTML responses', {skip:process.platform==='win32'}, async()=>{
  await fixture(async(env,log)=>{
    const result=spawnSync('bash',[script],{env,encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
    assert.match(result.stdout,/OK: local container verified/);
    const commands=await readFile(log,'utf8');
    assert.match(commands,/npm run check\nnpm test\nnpm run build/);
    assert.match(commands,/rsync -a --delete dist\//);
    assert.match(commands,/docker compose -p ditherrune -f deploy\/compose.yml up -d/);
    assert.match(commands,/Host: ditherrune\.sidalikharef\.cc/);
    assert.match(commands,/Host: ditherrune-playground\.sidalikharef\.cc/);
  });
});

test('clean exact pinned release never fetches, switches or pulls and records full SHA', {skip:process.platform==='win32'}, async()=>{
  await fixture(async(env,log)=>{
    const result=spawnSync('bash',[script],{env:{...env,EXPECTED_SHA:sha},encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
    assert.match(result.stdout,new RegExp(`Pinned checkout: ${sha}`));
    assert.match(result.stdout,new RegExp(`deploy complete ${sha}`));
    const commands=await readFile(log,'utf8');
    assert.doesNotMatch(commands,/git (fetch|checkout|switch|pull)/);
    assert.match(commands,/git status --porcelain --untracked-files=all/);
    assert.match(commands,/src\/editor\/tool-launcher\.mjs/);
    assert.match(commands,/manifest\.webmanifest/);assert.match(commands,/service-worker\.js/);assert.match(commands,/Host: ditherrune\.sidalikharef\.cc.*release\.json/);assert.match(commands,/Host: ditherrune-playground\.sidalikharef\.cc.*release\.json/);
  });
});
test('wrong, abbreviated or dirty pinned checkout refuses any build, network or sync; default dirty also refuses', {skip:process.platform==='win32'}, async()=>{
  for(const extra of [{EXPECTED_SHA:'a'.repeat(40)},{EXPECTED_SHA:'474743a'},{EXPECTED_SHA:sha,DIRTY:'1'},{DIRTY:'1'}]) await fixture(async(env,log)=>{
    const result=spawnSync('bash',[script],{env:{...env,...extra},encoding:'utf8'});
    assert.equal(result.status,1,result.stderr);assert.match(result.stderr,/FAIL:/);
    assert.doesNotMatch(await readFile(log,'utf8'),/git (fetch|checkout|switch|pull)|npm |rsync |docker |curl /);
  });
});
test('source or HEAD drift during build refuses sync/restart; wrong served module fails smoke verification', {skip:process.platform==='win32'}, async()=>{
  for(const extra of [{HEAD_DRIFT:'1'},{SOURCE_DRIFT:'1'}]) await fixture(async(env,log)=>{
    const result=spawnSync('bash',[script],{env:{...env,EXPECTED_SHA:sha,...extra},encoding:'utf8'});
    assert.equal(result.status,1,result.stderr);assert.match(result.stderr,/FAIL:/);
    const commands=await readFile(log,'utf8');assert.match(commands,/npm run build/);assert.doesNotMatch(commands,/rsync |docker |curl /);
  });
  await fixture(async(env,log)=>{
    const result=spawnSync('bash',[script],{env:{...env,EXPECTED_SHA:sha,BAD_MODULE:'1'},encoding:'utf8'});
    assert.equal(result.status,1,result.stderr);assert.doesNotMatch(result.stdout,/OK: local container verified|deploy complete/);
    assert.match(await readFile(log,'utf8'),/src\/editor\/tool-launcher\.mjs/);
  });
});

test('missing or stale built release marker refuses any sync/restart; wrong served revision on either host fails verified deployment', {skip:process.platform==='win32'}, async()=>{
  for(const extra of [{BAD_BUILD_REVISION:'1'},{MISSING_BUILD_REVISION:'1'}]) await fixture(async(env,log)=>{
    const result=spawnSync('bash',[script],{env:{...env,EXPECTED_SHA:sha,...extra},encoding:'utf8'});
    assert.equal(result.status,1,result.stderr);assert.match(result.stderr,/FAIL: built release marker/);assert.doesNotMatch(await readFile(log,'utf8'),/rsync |docker |curl /);
  });
  for(const host of ['landing','playground'])await fixture(async(env,log)=>{
    const result=spawnSync('bash',[script],{env:{...env,EXPECTED_SHA:sha,BAD_SERVED_REVISION:host},encoding:'utf8'});
    assert.equal(result.status,1,result.stderr);assert.match(result.stderr,/served a release marker other than/);assert.match(result.stderr,/Backup:/);assert.doesNotMatch(result.stdout,/OK: local container verified|deploy complete/);
    const commands=await readFile(log,'utf8');assert.match(commands,/docker compose/);assert.match(commands,/release\.json/);
  });
});
