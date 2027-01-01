import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,mkdir,writeFile,unlink,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {cleanGitRevision,releaseMarker} from '../tools/release-marker.mjs';
test('deterministic revision-only marker and strict exact lowercase full SHA',()=>{
  const sha='2f9a0e84be22cdca79d22f5d42581516839ede28';
  assert.equal(releaseMarker(sha),'{"revision":"'+sha+'"}\n');assert.equal(releaseMarker(null),'{"revision":null}\n');
  for(const value of ['abc','A'.repeat(40),'g'.repeat(40),undefined,'','a'.repeat(41),{toString:()=>sha}])assert.throws(()=>releaseMarker(value),TypeError);
});
test('actual isolated clean Git checkout only: archive, nested folder, untracked/modified files and exact restoration',async()=>{
  const root=await mkdtemp(join(tmpdir(),'ditherrune-marker-'));
  try{
    assert.equal(cleanGitRevision(root),null);
    const git=args=>execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
    git(['init']);await writeFile(join(root,'source.txt'),'original\n');await writeFile(join(root,'.gitignore'),'dist/\n');
    git(['add','.']);git(['-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-m','Initial']);
    const sha=git(['rev-parse','HEAD']);assert.match(sha,/^[0-9a-f]{40}$/);assert.equal(cleanGitRevision(root),sha);
    await mkdir(join(root,'nested'));assert.equal(cleanGitRevision(join(root,'nested')),null);
    await mkdir(join(root,'dist'));await writeFile(join(root,'dist','generated.json'),'{}');assert.equal(cleanGitRevision(root),sha);
    await writeFile(join(root,'untracked.txt'),'not committed');assert.equal(cleanGitRevision(root),null);await unlink(join(root,'untracked.txt'));
    await writeFile(join(root,'source.txt'),'edited\n');assert.equal(cleanGitRevision(root),null);await writeFile(join(root,'source.txt'),'original\n');assert.equal(cleanGitRevision(root),sha);
  }finally{await rm(root,{recursive:true,force:true});}
});
