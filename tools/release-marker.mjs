import {execFileSync} from 'node:child_process';
import {realpathSync} from 'node:fs';

// This is an unsigned deployment revision marker, not signed provenance. A
// dirty checkout, archive or nested folder in an unrelated repo has no exact
// source revision to advertise.
export function cleanGitRevision(root){
  try{
    const git=args=>execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
    if(realpathSync(git(['rev-parse','--show-toplevel']))!==realpathSync(root))return null;
    const revision=git(['rev-parse','--verify','HEAD']);
    if(!/^[0-9a-f]{40}$/.test(revision)||git(['status','--porcelain','--untracked-files=all']))return null;
    return revision;
  }catch{return null;}
}
export function releaseMarker(revision){
  if(revision!==null&&(typeof revision!=='string'||!/^[0-9a-f]{40}$/.test(revision)))throw new TypeError('Release revision must be a full lowercase Git SHA or null.');
  return JSON.stringify({revision})+'\n';
}
