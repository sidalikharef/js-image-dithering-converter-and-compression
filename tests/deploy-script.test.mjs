import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const script = fileURLToPath(new URL('../deploy/deploy.sh', import.meta.url));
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
      'git) if [[ "$*" == *rev-parse* ]]; then echo 474743a; fi ;;',
      'npm) if [[ "$*" == test && "${FAIL_TESTS:-0}" == 1 ]]; then exit 42; fi ;;',
      'curl) if [[ "$*" == *%{http_code}* ]]; then printf 200; elif [[ "$*" == *"Host: ditherrune-playground.sidalikharef.cc"* ]]; then echo "DitherRune Playground"; printf "%0100000d" 0; else echo DitherRune; printf "%0100000d" 0; fi ;;',
      'rsync|docker|sleep) ;;', '*) exit 99 ;;', 'esac', ''
    ].join('\n');
    for(const command of ['git','npm','curl','rsync','docker','sleep']) await writeFile(join(bin,command),mock,{mode:0o755});
    const env={...process.env,PATH:bin+':'+process.env.PATH,HOME:root,LOG:log,REPO_DIR:repository,DEPLOY_ROOT:deploy,LEGACY_WWW:join(root,'missing')};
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
