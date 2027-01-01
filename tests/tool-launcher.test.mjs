import test from 'node:test';
import assert from 'node:assert/strict';
import {TOOL_ACTIONS,TOOL_GROUPS,findToolActions} from '../src/editor/tool-launcher.mjs';

test('launcher registry is unique, grouped and retains actual top-level tool IDs',()=>{
  assert.equal(new Set(TOOL_ACTIONS.map(a=>a.id)).size,TOOL_ACTIONS.length);
  assert.ok(TOOL_ACTIONS.every(a=>TOOL_GROUPS.includes(a.group)));
  assert.equal(TOOL_ACTIONS.find(a=>a.id==='outlineOpen').requires,'idle-preview');
  assert.equal(TOOL_ACTIONS.find(a=>a.id==='bayerPatternOpen').requires,'none');
  assert.ok(!TOOL_ACTIONS.some(a=>a.id==='batchContactOpen'||a.id==='installStudio'));
  assert.deepEqual(findToolActions(''),TOOL_ACTIONS);
});
test('launcher search is case-insensitive, supports all-word aliases and returns no fabricated actions',()=>{
  assert.deepEqual(findToolActions('contact sheet').map(a=>a.id),['openBatch']);
  assert.deepEqual(findToolActions('HSL harmonious triadic').map(a=>a.id),[]);
  assert.deepEqual(findToolActions('TRIADIC  hsl').map(a=>a.id),['harmonyOpen']);
  assert.deepEqual(findToolActions('píxel-perfect upscale').map(a=>a.id),['upscaleOpen']);
  assert.deepEqual(findToolActions('nine slice button').map(a=>a.id),['nineSliceOpen']);
  assert.deepEqual(findToolActions('sprite ping-pong').map(a=>a.id),['spriteOpen']);
  assert.deepEqual(findToolActions('single image trim').map(a=>a.id),['alphaTrimOpen']);
  assert.deepEqual(findToolActions('simultaneous palette swap').map(a=>a.id),['paletteSwapOpen']);
  assert.deepEqual(findToolActions('impossible-tool-123'),[]);
});
