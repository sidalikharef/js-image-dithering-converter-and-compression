import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

test('every README and landing screenshot resolves to genuine local raster asset bytes',async()=>{
  const docs=await Promise.all(['README.md','index.html'].map(path=>readFile(path,'utf8')));
  const screenshots=new Set(docs.flatMap(text=>[...text.matchAll(/assets\/screenshots\/[A-Za-z0-9._-]+\.(?:webp|png)/g)].map(m=>m[0])));
  assert.ok(screenshots.size>=14);
  for(const path of screenshots){
    const bytes=await readFile(path);
    if(path.endsWith('.webp')){
      assert.equal(bytes.subarray(0,4).toString(),'RIFF',path);
      assert.equal(bytes.subarray(8,12).toString(),'WEBP',path);
    }else assert.deepEqual([...bytes.subarray(0,8)],[137,80,78,71,13,10,26,10],path);
  }
});
