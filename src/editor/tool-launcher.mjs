// Only stable, visible top-level editor actions. Nested operations belong to
// their parent workspace (e.g. contact sheets are opened from Batch).
export const TOOL_GROUPS=Object.freeze(['Project & preview','Color studio','Pixel & asset tools','Batch & help']);
const action=(id,group,label,description,keywords='',requires='none')=>Object.freeze({id,group,label,description,keywords,requires});
export const TOOL_ACTIONS=Object.freeze([
  action('file','Project & preview','Import image','Choose a local source image.','open file upload browse'),
  action('openProject','Project & preview','Open project','Restore a portable .drune source and settings.','load project drune'),
  action('saveProject','Project & preview','Save project','Download the original source and settings as .drune.','save drune portable','source'),
  action('cropOpen','Project & preview','Crop image','Select an exact non-destructive source rectangle.','geometry crop aspect resize','source'),
  action('algorithmCompareOpen','Project & preview','Compare algorithms','Render two processing methods side-by-side.','dither comparison before after','source'),
  action('pixelInspect','Project & preview','Toggle pixel inspector','Inspect original and processed preview RGBA pixels.','sample eyedropper hex cursor','preview'),
  action('pixelGridToggle','Project & preview','Toggle preview pixel grid','Show precise preview pixel boundaries at high zoom.','grid magnification zoom','preview'),
  action('download','Project & preview','Export image','Export the processed image in the selected format.','download png jpeg webp avif indexed output','idle-preview'),
  action('rampOpen','Color studio','Build palette ramp','Generate exact color ramps in sRGB, linear RGB or CIELAB.','gradient interpolation palette'),
  action('harmonyOpen','Color studio','Explore palette harmonies','Generate fixed-angle HSL color relationships.','color wheel analogous complementary triadic tetrad'),
  action('contrastOpen','Color studio','Check palette text contrast','Compare opaque RGB text/background pairs against WCAG criteria.','accessibility aa aaa luminance contrast'),
  action('paletteOrderOpen','Color studio','Organize palette order','Preview stable exact palette reordering and export the zero-based index map.','sort hue luminance RGB reverse palette mapping'),
  action('paletteTextureOpen','Color studio','Export palette texture PNG','Make an exact ordered color strip/grid with coordinate JSON.','palette lookup swatch texture'),
  action('paletteSwapOpen','Color studio','Simultaneous palette swap','Apply exact non-cascading original RGB rules to a separate full processed RGBA PNG and report.','multiple colors recolor replace sprite variants mapping non cascading swap','idle-preview'),
  action('paletteAuditOpen','Color studio','Audit palette usage','Measure preview or full output RGB/alpha and indexed eligibility.','colors counts rgba recolor indexed audit','preview'),
  action('tileInspectorOpen','Pixel & asset tools','Inspect repeating tile','Review exact preview opposite-edge mismatches and repeated tiles.','seam diagnostic tile texture repeat','preview'),
  action('spriteOpen','Pixel & asset tools','Slice sprite sheet','Extract complete frames, preview playback, export ZIP or APNG, set separate frame pivots and collision rectangles, and scan exact duplicate cells.','sprite animation reverse ping-pong trim frame fps pivot anchor coordinates metadata hitbox collision rectangle duplicate identical frames','idle-preview'),
  action('animationImportOpen','Pixel & asset tools','Animation to sprite sheet','Extract local APNG/GIF frames where browser decoding is supported.','gif apng animation import'),
  action('atlasOpen','Pixel & asset tools','Build sprite atlas','Assemble local PNGs into a fixed-cell atlas and layout manifest.','pack sprites png atlas'),
  action('bayerPatternOpen','Pixel & asset tools','Build ordered Bayer pattern tile','Design exact rank/phase patterns with optional transparent background.','pattern dithering bayer coverage generate repeat'),
  action('upscaleOpen','Pixel & asset tools','Pixel-perfect upscale PNG','Replicate full processed RGBA pixels into exact integer blocks.','upscale enlarge 2x 8x pixel art','idle-preview'),
  action('outlineOpen','Pixel & asset tools','Outline sprite PNG','Add an exact silhouette outline to transparent pixels.','outline border sprite alpha','idle-preview'),
  action('maskExtractOpen','Pixel & asset tools','Extract PNG mask channels','Split selected decoded R/G/B/A channels into opaque grayscale masks and ZIP.','unpack split RGB alpha grayscale mask texture'),
  action('maskPackOpen','Pixel & asset tools','Pack RGB mask channels','Combine static PNG masks and constants into an opaque exact channel texture.','ORM AO roughness metallic mask RGB alpha texture pack'),
  action('alphaTrimOpen','Pixel & asset tools','Trim transparent edges','Export a separate full processed alpha bounding-box PNG and reconstruction JSON.','single image trim transparency alpha bounds crop sprite','idle-preview'),
  action('nineSliceOpen','Pixel & asset tools','Nine-slice UI texture','Stretch or shrink the full processed texture with fixed pixel margins and separate geometry JSON.','9 slice nine patch button panel scalable UI texture margins stretch','idle-preview'),
  action('texturePaddingOpen','Pixel & asset tools','Pad texture edges PNG','Copy clamp or periodic wrap borders from full processed output.','padding extrusion wrap tile texture','idle-preview'),
  action('openBatch','Batch & help','Batch workspace','Convert local images, download individual files or ZIP, and build a contact sheet from completed pairs.','batch queue zip contact sheet thumbnail proof'),
  action('shortcutsOpen','Batch & help','Keyboard shortcuts','Open the editor shortcut reference.','help keyboard commands')
]);
const normal=value=>String(value??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase();
export function findToolActions(query,actions=TOOL_ACTIONS){
  const tokens=normal(query).trim().split(/\s+/).filter(Boolean);
  if(!tokens.length)return [...actions];
  return actions.filter(a=>{
    const haystack=normal([a.label,a.description,a.keywords,a.group].join(' '));
    return tokens.every(token=>haystack.includes(token));
  });
}
