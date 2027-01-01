import test from 'node:test';
import assert from 'node:assert/strict';
import {planPaletteTexture,buildPaletteTexture,paletteTextureManifest,exportPaletteTexture} from '../src/export/palette-texture.mjs';
const palette=['#FF0000','#00FF00','#0000FF','#ABCDEF','#000000'];
test('palette texture exact ordered horizontal, vertical and grid RGBA swatches, no invented colors',()=>{
  for(const layout of ['horizontal','vertical','grid'])for(const cellSize of [1,2,8,32]){
    const {plan,image}=buildPaletteTexture(palette,{layout,cellSize,columns:3});
    const expectedColumns=layout==='horizontal'?5:layout==='vertical'?1:3;
    const rows=Math.ceil(5/expectedColumns);
    assert.deepEqual([image.width,image.height],[expectedColumns*cellSize,rows*cellSize]);
    assert.equal(plan.unusedCells,expectedColumns*rows-palette.length);
    for(let y=0;y<image.height;y++)for(let x=0;x<image.width;x++){
      const index=Math.floor(y/cellSize)*expectedColumns+Math.floor(x/cellSize);
      const hex=palette[index],expected=hex?[parseInt(hex.slice(1,3),16),parseInt(hex.slice(3,5),16),parseInt(hex.slice(5,7),16),255]:[0,0,0,0];
      assert.deepEqual([...image.data.subarray((y*image.width+x)*4,(y*image.width+x)*4+4)],expected);
    }
  }
});
test('ordered zero-based manifest matches positions and retains repeated palette entries',()=>{
  const colors=['#ff0000','#abcdef','#ff0000','#FFFFFF','#000000'];
  const m=paletteTextureManifest(colors,{layout:'grid',cellSize:2,columns:3},'My Palette');
  assert.deepEqual(m,{schemaVersion:1,scope:'opaque-srgb-palette-texture',paletteName:'My Palette',order:'row-major-zero-based',layout:'grid',cellSize:2,columns:3,rows:2,width:6,height:4,unusedCells:1,
    entries:[{index:0,hex:'#FF0000',x:0,y:0,width:2,height:2},{index:1,hex:'#ABCDEF',x:2,y:0,width:2,height:2},{index:2,hex:'#FF0000',x:4,y:0,width:2,height:2},{index:3,hex:'#FFFFFF',x:0,y:2,width:2,height:2},{index:4,hex:'#000000',x:2,y:2,width:2,height:2}]});
});
test('maximum dimensions and all layout counts bounded, validation fails before encoding/allocating',async()=>{
  const colors=Array.from({length:256},(_,i)=>'#'+i.toString(16).padStart(6,'0'));
  assert.equal(planPaletteTexture(colors,{layout:'horizontal',cellSize:32}).width,8192);
  assert.equal(planPaletteTexture(colors,{layout:'vertical',cellSize:32}).height,8192);
  for(let n=1;n<=256;n++)for(let columns=2;columns<=16;columns++){
    const p=planPaletteTexture(colors.slice(0,n),{layout:'grid',cellSize:32,columns});
    assert.ok(p.pixels<=300_000&&p.width<=8192&&p.height<=8192);
  }
  for(const args of [[[],{}],[Array(257).fill('#000000'),{}],[['#FFF'],{}],[['#11223344'],{}],[palette,{layout:'circle'}],[palette,{cellSize:0}],[palette,{cellSize:33}],[palette,{cellSize:1.2}],[palette,{columns:17}]]){
    assert.throws(()=>planPaletteTexture(...args),RangeError);
  }
  let allocations=0;const controller=new AbortController();controller.abort();
  await assert.rejects(()=>exportPaletteTexture(palette,{},{signal:controller.signal,createCanvas:()=>{allocations++;}}),{name:'AbortError'});
  await assert.rejects(()=>exportPaletteTexture([],{}, {createCanvas:()=>{allocations++;}}),RangeError);
  assert.equal(allocations,0);
});
