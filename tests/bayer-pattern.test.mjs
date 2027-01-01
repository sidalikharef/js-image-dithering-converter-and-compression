import test from 'node:test';
import assert from 'node:assert/strict';
import {planBayerPattern,buildBayerPattern,bayerPatternManifest,exportBayerPattern} from '../src/export/bayer-pattern.mjs';
test('known Bayer 2/4 matrices, exact coverage and phase before pixel-cell scaling',()=>{
  const options={matrixSize:2,foregroundCells:2,phaseX:0,phaseY:0,scale:1,foreground:'#FF0000',backgroundMode:'transparent'};
  const {plan,image}=buildBayerPattern(options);
  assert.deepEqual(plan.matrix,[[0,2],[3,1]]);assert.equal(plan.coverage,.5);
  assert.deepEqual([...image.data],[255,0,0,255,0,0,0,0,0,0,0,0,255,0,0,255]);
  assert.deepEqual([...buildBayerPattern({...options,phaseX:1}).image.data],[0,0,0,0,255,0,0,255,255,0,0,255,0,0,0,0]);
  const matrix=[[0,8,2,10],[12,4,14,6],[3,11,1,9],[15,7,13,5]];
  const r=buildBayerPattern({matrixSize:4,foregroundCells:6,phaseX:1,phaseY:2,scale:3,foreground:'#123456',background:'#ABCDEF'});
  assert.deepEqual(r.plan.matrix,matrix);assert.deepEqual([r.image.width,r.image.height],[12,12]);
  for(let y=0;y<12;y++)for(let x=0;x<12;x++){
    const rank=matrix[(Math.floor(y/3)+2)%4][(Math.floor(x/3)+1)%4],expected=rank<6?[18,52,86,255]:[171,205,239,255];
    assert.deepEqual([...r.image.data.slice((y*12+x)*4,(y*12+x)*4+4)],expected);
  }
});
test('all exact foreground counts across 2/4/8 matrices, transparent or opaque with periodic phase',()=>{
  for(const size of [2,4,8])for(let count=0;count<=size*size;count++){
    const {plan,image}=buildBayerPattern({matrixSize:size,foregroundCells:count,phaseX:size-1,phaseY:1,scale:2,foreground:'#A1B2C3',backgroundMode:'transparent'});
    assert.equal(image.data.filter((v,i)=>i%4===3&&v===255).length,count*4);
    assert.equal(image.data.filter((v,i)=>i%4===3&&v===0).length,(size*size-count)*4);
    assert.equal(plan.coverage,count/(size*size));
  }
  const full=buildBayerPattern({matrixSize:8,foregroundCells:64,scale:16,foreground:'#ABCDEF',backgroundMode:'opaque',background:'#ABCDEF'});
  assert.deepEqual([full.image.width,full.image.height],[128,128]);
  for(let i=0;i<full.image.data.length;i+=4)assert.deepEqual([...full.image.data.slice(i,i+4)],[171,205,239,255]);
});
test('metadata captures exact reconstructable rank rule and validates all geometry/alpha before allocation',async()=>{
  const m=bayerPatternManifest({matrixSize:2,foregroundCells:1,phaseY:1,scale:2,foreground:'#ff0000',backgroundMode:'transparent'});
  assert.equal(m.scope,'ordered-bayer-pattern-tile');assert.equal(m.coverage,.25);assert.equal(m.background,null);assert.equal(m.foreground,'#FF0000');
  assert.deepEqual([m.phaseX,m.phaseY,m.pixelCellSize,m.width,m.height],[0,1,2,4,4]);
  for(const opts of [{matrixSize:3},{matrixSize:2,foregroundCells:5},{foregroundCells:-1},{foregroundCells:1.2},{phaseX:4},{phaseY:-1},{scale:0},{scale:17},{foreground:'#ABC'},{background:'#12345600'},{backgroundMode:'alpha'}])assert.throws(()=>planBayerPattern(opts),RangeError);
  let allocation=0;const controller=new AbortController();controller.abort();
  await assert.rejects(()=>exportBayerPattern({},{signal:controller.signal,createCanvas:()=>{allocation++;}}),{name:'AbortError'});
  await assert.rejects(()=>exportBayerPattern({matrixSize:1},{createCanvas:()=>{allocation++;}}),RangeError);
  assert.equal(allocation,0);
});
