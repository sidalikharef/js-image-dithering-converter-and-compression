import {validatePaletteColors, validatePaletteName, MAX_PALETTE_COLORS} from '../color/palette-validation.mjs';
import {hexToRGB, rgbToHex} from '../color/color-space.mjs';

export const MAX_PALETTE_TEXT_BYTES = 256 * 1024;
export const PALETTE_TEXT_FORMATS = Object.freeze({
  gpl:Object.freeze({extension:'gpl', mime:'text/plain'}),
  hex:Object.freeze({extension:'hex', mime:'text/plain'}),
  css:Object.freeze({extension:'css', mime:'text/css'})
});

const HEX_TOKEN = /^#?(?:[\da-f]{3}|[\da-f]{6})$/i;
const NAME_PREFIX = 'DitherRune palette: ';
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;

export function detectPaletteFormat(filename) {
  if (typeof filename !== 'string') return null;
  const extension = filename.match(/\.([a-z]+)$/i)?.[1].toLowerCase();
  if (extension === 'txt') return 'hex';
  return Object.hasOwn(PALETTE_TEXT_FORMATS, extension) ? extension : null;
}

function normalizeFormat(format) {
  if (format === 'txt') return 'hex';
  if (typeof format !== 'string' || !Object.hasOwn(PALETTE_TEXT_FORMATS, format)) {
    throw new TypeError('Unsupported palette text format; expected GPL, HEX/TXT or CSS.');
  }
  return format;
}

function checkedName(name) {
  const normalized = validatePaletteName(name);
  if (CONTROL.test(normalized)) throw new TypeError('Palette names must not contain control characters.');
  // Reject unpaired UTF-16 surrogates so names round-trip reliably as UTF-8.
  if (new TextDecoder().decode(new TextEncoder().encode(normalized)) !== normalized) {
    throw new TypeError('Palette name must be valid Unicode text.');
  }
  return normalized;
}

function checkedText(text) {
  if (typeof text !== 'string') throw new TypeError('Palette file must contain text.');
  if (text.length > MAX_PALETTE_TEXT_BYTES || new TextEncoder().encode(text).length > MAX_PALETTE_TEXT_BYTES) {
    throw new RangeError('Palette text must be no larger than 256 KiB.');
  }
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u2028\u2029]/.test(text)) {
    throw new TypeError('Palette text contains unsupported control characters.');
  }
  return text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
}

function appendColor(colors, value) {
  if (!HEX_TOKEN.test(value)) throw new TypeError('Color must be a 3- or 6-digit hexadecimal value.');
  if (colors.length >= MAX_PALETTE_COLORS) throw new RangeError('A palette must contain 2–256 colors.');
  colors.push(value);
}

function metadataName(value, previous) {
  if (!value.startsWith(NAME_PREFIX)) return previous;
  if (previous !== null) throw new TypeError('Palette file contains multiple names.');
  let name;
  try { name = decodeURIComponent(value.slice(NAME_PREFIX.length)); }
  catch { throw new TypeError('Palette name metadata is invalid.'); }
  return checkedName(name);
}

function parseGPL(text) {
  const lines = text.split('\n');
  if (lines.shift()?.trim() !== 'GIMP Palette') throw new TypeError('GPL file must start with GIMP Palette.');
  const colors = [];
  let name = null;
  let hasColumns = false;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('Name:')) {
      if (name !== null || colors.length) throw new TypeError('Invalid GPL Name header.');
      name = checkedName(line.slice(5));
      continue;
    }
    if (line.startsWith('Columns:')) {
      const columns = line.slice(8).trim();
      if (hasColumns || colors.length || !/^\d{1,3}$/.test(columns) || Number(columns) > 256) {
        throw new TypeError('Invalid GPL Columns header.');
      }
      hasColumns = true;
      continue;
    }
    const match = /^(\d{1,3})[ \t]+(\d{1,3})[ \t]+(\d{1,3})(?:[ \t]+[^\n]*)?$/.exec(line);
    if (!match) throw new TypeError('Invalid GPL color row; expected three RGB bytes.');
    const rgb = match.slice(1, 4).map(Number);
    if (rgb.some(channel => channel > 255)) throw new RangeError('GPL RGB values must be 0–255.');
    appendColor(colors, rgbToHex(rgb));
  }
  return {name, colors};
}

function parseHEX(text) {
  const colors = [];
  let name = null;
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;
    // A leading hash is a color prefix; only explicit hash-space comments are skipped.
    if (line.startsWith(';') || line.startsWith('//') || line === '#' || /^#[ \t]/.test(line)) {
      const comment = line.replace(/^(?:;|\/\/|#)[ \t]*/, '');
      name = metadataName(comment, name);
      continue;
    }
    for (const token of line.split(/[ \t]+/)) appendColor(colors, token);
  }
  return {name, colors};
}

function parseCSS(text) {
  let name = null;
  // Remove only complete comments, replacing each with whitespace to avoid joining tokens.
  const pieces = [];
  let cursor = 0;
  while (cursor < text.length) {
    const start = text.indexOf('/*', cursor);
    if (start < 0) { pieces.push(text.slice(cursor)); break; }
    const end = text.indexOf('*/', start + 2);
    if (end < 0) throw new TypeError('CSS palette contains an unclosed comment.');
    pieces.push(text.slice(cursor, start), ' ');
    name = metadataName(text.slice(start + 2, end).trim(), name);
    cursor = end + 2;
  }
  const sanitized = pieces.join('').trim();
  // A sole :root block or declaration list is supported. No general-purpose CSS parser.
  const block = /^:root[ \t\n]*\{([\s\S]*)\}$/.exec(sanitized);
  const declarations = block ? block[1] : sanitized;
  if (/[{}]/.test(declarations)) throw new TypeError('Only static CSS custom properties are supported.');
  const colors = [];
  const properties = new Set();
  const parts = declarations.split(';');
  for (let i = 0; i < parts.length; i++) {
    const declaration = parts[i].trim();
    if (!declaration && i === parts.length - 1) continue;
    const match = /^(--[a-zA-Z_][a-zA-Z0-9_-]{0,127})[ \t\n]*:[ \t\n]*(#[\da-fA-F]{3}|#[\da-fA-F]{6})$/.exec(declaration);
    if (!match) throw new TypeError('CSS palette values must be static 3- or 6-digit HEX custom properties.');
    if (properties.has(match[1])) throw new TypeError('CSS palette contains duplicate custom property names.');
    properties.add(match[1]);
    appendColor(colors, match[2]);
  }
  return {name, colors};
}

export function importPaletteText(text, format, {name = 'Imported palette'} = {}) {
  const clean = checkedText(text);
  const selected = normalizeFormat(format);
  const parsed = ({gpl:parseGPL, hex:parseHEX, css:parseCSS})[selected](clean);
  return {name:checkedName(parsed.name ?? name), colors:validatePaletteColors(parsed.colors)};
}

export function exportPaletteText(palette, format) {
  const selected = normalizeFormat(format);
  const name = checkedName(palette?.name);
  const colors = validatePaletteColors(palette?.colors);
  if (selected === 'gpl') {
    return ['GIMP Palette', 'Name: ' + name, 'Columns: 0', '#',
      ...colors.map((color, index) => hexToRGB(color).join(' ') + '\tColor ' + (index + 1)), ''].join('\n');
  }
  const encodedName = encodeURIComponent(name);
  if (selected === 'hex') return ['; ' + NAME_PREFIX + encodedName, ...colors, ''].join('\n');
  return ['/* ' + NAME_PREFIX + encodedName + ' */', ':root {',
    ...colors.map((color, index) => '  --palette-' + (index + 1) + ': ' + color + ';'), '}', ''].join('\n');
}
