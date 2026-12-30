import test from 'node:test';
import assert from 'node:assert/strict';
import {createCustomPalette} from '../src/engine/palettes/custom.mjs';
import {parsePaletteJSON, serializePaletteJSON} from '../src/engine/color/palette-validation.mjs';
import {detectPaletteFormat, importPaletteText, exportPaletteText, MAX_PALETTE_TEXT_BYTES, PALETTE_TEXT_FORMATS} from '../src/engine/palettes/interchange.mjs';

const palette = {name:'Étoile / 星 */', colors:['#112233','#00FF88','#abcdef']};
const normalized = {...palette, colors:['#112233','#00FF88','#ABCDEF']};

test('all text formats round-trip exact ordered colors and Unicode palette name', () => {
  for (const format of ['gpl','hex','txt','css']) {
    const exported = exportPaletteText(palette, format);
    assert.deepEqual(importPaletteText(exported, format), normalized);
  }
  assert.match(exportPaletteText(palette,'css'), /^\/\* [^/]* \*\//); // name cannot break the comment
});

test('extension detection and MIME metadata', () => {
  for (const format of ['gpl','hex','css']) assert.equal(detectPaletteFormat('a.'+format.toUpperCase()),format);
  assert.equal(detectPaletteFormat('a.txt'),'hex');
  assert.equal(detectPaletteFormat('a.json'),null);
  assert.equal(detectPaletteFormat('constructor'),null);
  assert.equal(detectPaletteFormat(null),null);
  assert.deepEqual(PALETTE_TEXT_FORMATS.hex,{extension:'hex',mime:'text/plain'});
});

test('GPL supports BOM, CRLF, metadata, comments, optional labels and whitespace', () => {
  const input = '\uFEFFGIMP Palette\r\nName: Sample\r\nColumns: 2\r\n# generated\r\n0\t17 34 First color\r\n255 128 0\r\n';
  assert.deepEqual(importPaletteText(input,'gpl'),{name:'Sample',colors:['#001122','#FF8000']});
  assert.equal(importPaletteText('GIMP Palette\n0 0 0\n255 255 255','gpl',{name:'Fallback'}).name,'Fallback');
});

test('HEX accepts prefixed/unprefixed 3 and 6-digit whitespace-separated literals', () => {
  assert.deepEqual(importPaletteText('# Note\n#abc 123456\n// note\n; note\nfFf\n','hex'), {
    name:'Imported palette',colors:['#AABBCC','#123456','#FFFFFF']
  });
});

test('CSS accepts static declarations or one root block with comments', () => {
  const input = '/* note */ :root {\n--tone_one: #abc; /* note */ --Tone-2: #12abFF\n}';
  assert.deepEqual(importPaletteText(input,'css'),{name:'Imported palette',colors:['#AABBCC','#12ABFF']});
  assert.deepEqual(importPaletteText('--first: #abc; --second: #def;','css').colors,['#AABBCC','#DDEEFF']);
});

test('malformed rows, duplicates, invalid names and unsupported formats fail closed', () => {
  for (const input of ['GIMP Palette\n256 0 0\n255 255 255','GIMP Palette\n1.5 0 1\n0 1 2','invalid\n1 2 3\n4 5 6','GIMP Palette\nName: A\nName: B\n1 2 3\n4 5 6']) assert.throws(()=>importPaletteText(input,'gpl'));
  for (const input of ['#aabbcc abc','#abcd #123456','#abc, #def','#000000\n000','#abc','#aabbcc\nGGGGGG']) assert.throws(()=>importPaletteText(input,'hex'));
  assert.throws(()=>importPaletteText('#abc #def','json'));
  assert.throws(()=>exportPaletteText(palette,'__proto__'));
  assert.throws(()=>exportPaletteText({...palette,name:'x\nname'},'gpl'));
  assert.throws(()=>importPaletteText('#abc #def','hex',{name:'x'.repeat(65)}));
});

test('CSS rejects dynamic expressions, escapes, at-rules, URLs, selectors and duplicate declarations', () => {
  for (const input of [
    ':root { --x: url(https://example.invalid); --y: #abc; }',
    '--x: var(--z); --y: #abc;', '--x: rgb(0 0 0); --y: #abc;',
    '@import "remote.css"; --x: #abc; --y: #def;',
    'div { --x: #123; --y: #456; }',
    ':root { --x: #abc; --y: #def; } body {}',
    '--x: #abc; --x: #def;', '--x: #abc !important; --y: #def;',
    '--x: #ab/*comment*/c; --y: #def;', '--x: #abc; color: #def;',
    '--x: #abc; --y: #def; /* unclosed', '--x: #abc; --y: #aabbcc;',
    '--x: #abc; --y: #aabbccff;', '--x: #abc; --y: #def; <script>'
  ]) assert.throws(()=>importPaletteText(input,'css'),undefined,input);
});

test('limits are enforced in bytes, count and locally normalised unique colors', () => {
  assert.throws(()=>importPaletteText('é'.repeat(MAX_PALETTE_TEXT_BYTES/2+1),'hex'),/256 KiB/);
  assert.throws(()=>importPaletteText(' '.repeat(MAX_PALETTE_TEXT_BYTES+1),'gpl'),/256 KiB/);
  const colors = Array.from({length:256},(_,i)=>'#'+i.toString(16).padStart(6,'0'));
  assert.equal(importPaletteText(colors.join('\n'),'hex').colors.length,256);
  assert.throws(()=>importPaletteText([...colors,'#FFFFFF'].join('\n'),'hex'),/2–256/);
  assert.throws(()=>importPaletteText('#abc #ABCDEF\u0000','hex'));
});

test('interchange imports use existing custom palette and schemaVersion 1 JSON without changing schema', () => {
  const imported = importPaletteText(exportPaletteText(normalized,'css'),'css');
  const custom = createCustomPalette(imported.name,imported.colors);
  assert.equal(custom.category,'Custom');
  assert.equal(custom.colorCount,3);
  assert.deepEqual(parsePaletteJSON(serializePaletteJSON(custom)),{schemaVersion:1,...normalized});
});
