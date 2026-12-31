const EXTENSIONS = Object.freeze({'indexed-png':'png',png:'png', jpeg:'jpg', webp:'webp', avif:'avif'});
const WINDOWS_RESERVED_STEM=/^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i;

export function safeOutputFilename(input, format, usedNames = new Set(), {suffix=''} = {}) {
  const extension = EXTENSIONS[format];
  if (!extension) throw new RangeError(`Unsupported export format: ${format}`);
  if(typeof suffix!=='string'||!/^[-_A-Za-z0-9]{0,24}$/.test(suffix))throw new TypeError('Invalid output filename suffix.');
  const raw = String(input ?? 'image').split(/[\\/]/).pop() || 'image';
  // Strip the source extension once, append the suffix only after sanitizing the stem.
  let stem = raw.replace(/\.[^.]*$/, '').normalize('NFC')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[<>:"|?*]/g, '_')
    .trim().replace(/^\.+|[. ]+$/g, '') || 'image';
  // Windows rejects reserved device names even when followed by an extension.
  if(WINDOWS_RESERVED_STEM.test(stem))stem='_'+stem;
  // Limit by UTF-16 length without retaining a split surrogate pair.
  const available=160-suffix.length;
  if(stem.length>available)stem=stem.slice(0,available).replace(/[\uD800-\uDBFF]$/,'').replace(/[. ]+$/,'')||'image';
  const basename=stem+suffix;
  let name = `${basename}.${extension}`;
  let counter = 2;
  while (usedNames.has(name.toLocaleLowerCase())) name = `${basename} (${counter++}).${extension}`;
  usedNames.add(name.toLocaleLowerCase());
  return name;
}
