import test from 'node:test';
import assert from 'node:assert/strict';
import {contactThumbnailDimensions,planBatchContactSheet,contactSheetCard,contactSheetBasename,buildBatchContactSheet} from '../src/batch/contact-sheet.mjs';
test('thumbnail dimensions contain without enlargement and maintain small bounded geometry',()=>{
  assert.deepEqual(contactThumbnailDimensions(1200,800),{width:96,height:64});
  assert.deepEqual(contactThumbnailDimensions(10,15),{width:10,height:15});
  assert.deepEqual(contactThumbnailDimensions(800,1200),{width:48,height:72});
  assert.deepEqual(contactThumbnailDimensions(1,50000),{width:1,height:72});
  assert.throws(()=>contactThumbnailDimensions(0,1),RangeError);
});
test('all 1–100 pair layouts fit and cells do not overlap or crop',()=>{
  for(let count=1;count<=100;count++)for(let columns=2;columns<=4;columns++){
    const plan=planBatchContactSheet(count,columns);assert.ok(plan.pixels<=4_000_000&&plan.width<=8192&&plan.height<=8192);
    const cards=Array.from({length:count},(_,i)=>contactSheetCard(plan,i));
    for(const card of cards){
      assert.ok(card.x>=12&&card.y>=64&&card.x+card.width<=plan.width&&card.y+card.height<=plan.height);
      assert.equal(card.source.width,96);assert.equal(card.source.height,72);
      assert.equal(card.processed.x-card.source.x,108);assert.equal(card.processed.y,card.source.y);
      assert.ok(card.source.x+96<card.processed.x&&card.processed.x+96<card.x+card.width);
    }
    assert.equal(new Set(cards.map(c=>c.x+','+c.y)).size,count);
  }
  assert.deepEqual(planBatchContactSheet(1,3),{count:1,requestedColumns:3,columns:1,rows:1,width:252,height:214,pixels:53928});
  assert.deepEqual(planBatchContactSheet(2,2),{count:2,requestedColumns:2,columns:2,rows:1,width:490,height:214,pixels:104860});
  for(const [count,col] of [[0,2],[101,3],[1,1],[1,5],[1.5,2]])assert.throws(()=>planBatchContactSheet(count,col),RangeError);
});
test('labels retain safe basename, remove direction controls and cap codepoints; invalid entries fail before canvas',async()=>{
  assert.equal(contactSheetBasename('folder\\dir/abc\u202E.png'),'abc.png');
  assert.equal(contactSheetBasename('\u0000\u0085'),'image');
  assert.equal([...contactSheetBasename('🔥'.repeat(200))].length,160);
  let count=0;
  await assert.rejects(()=>buildBatchContactSheet([{source:{},processed:{}}],2,{createCanvas:()=>{count++;}}));
  assert.equal(count,0);
  const controller=new AbortController();controller.abort();
  await assert.rejects(()=>buildBatchContactSheet([],2,{signal:controller.signal,createCanvas:()=>{count++;}}),{name:'AbortError'});
  assert.equal(count,0);
});
