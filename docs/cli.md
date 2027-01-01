# DitherRune command-line workflow

Run the same color dithering engine as the browser editor offline from Node.js 22 or newer. No runtime package installation, network access, browser, or native image library is required.

    node tools/ditherrune-cli.mjs --help
    node tools/ditherrune-cli.mjs --list-algorithms
    node tools/ditherrune-cli.mjs --list-palettes

## Reproducible processing

    node tools/ditherrune-cli.mjs --palette pico-8 --algorithm bayer --matrix-size 4 --format indexed photo.png
    node tools/ditherrune-cli.mjs --palette-file palette.gpl --algorithm random --seed 123 -o result.png photo.png
    mkdir -p rendered
    node tools/ditherrune-cli.mjs --output-dir rendered --palette game-boy-classic --serpentine input/*.png

Provide only local regular PNG files. A single input accepts an explicit output path with -o; otherwise each output uses the input stem plus .dither.png in the original directory or an existing --output-dir. Duplicate output destinations are rejected before processing starts. Files already present are never overwritten, even if another process creates one during processing. Independent processing errors leave other successfully written outputs intact and return a nonzero exit code. No file is written for a failed image. Symlink inputs are rejected.

All editor color dithering algorithms and built-in palettes are available. Custom palettes use the editor's schemaVersion 1 JSON, GIMP GPL, HEX/TXT or static CSS interchange formats. Dithering is deterministic for the same input pixels, settings, random seed and engine version. The compressed PNG byte representation can vary across Node/zlib versions.

The default color palette is black-white; unlike the legacy browser monochrome stencil mode, the CLI always uses the color engine, which preserves input alpha by default. Fully transparent pixels become transparent black as defined by that engine. To flatten transparency onto a background, use --alpha composite --background '#FFFFFF'. Normal RGBA PNG output supports all resulting alpha values. True indexed PNG output requires at most 256 distinct RGBA entries; if partial alpha introduces too many entries, choose RGBA output or intentionally composite instead. Indexed export does not silently discard colors or alpha.

## Exact palette texture and coordinate map

Generate a machine-readable ordered palette lookup texture directly from an explicit built-in palette ID or validated local JSON/GPL/HEX/TXT/CSS palette file, without importing an image or applying dithering.

    node tools/ditherrune-cli.mjs --palette-texture --palette pico-8 --texture-layout horizontal --texture-cell 1 -o pico8.png
    node tools/ditherrune-cli.mjs --palette-texture --palette-file my-colors.gpl --texture-layout grid --texture-cell 8 --texture-columns 5 -o palette.png
    node tools/ditherrune-cli.mjs --palette-texture-map --palette pico-8 --texture-layout horizontal --texture-cell 1

Choose horizontal, vertical or grid (default grid); square cell size 1–32 pixels (default 16), and requested grid columns 2–16 (default 4, grid only). Up to 256 ordered opaque RGB swatches, 8,192 px per side and 300,000 pixels. Every occupied square is its exact RGB at alpha 255; unused grid slots are transparent black. No labels, spacing, interpolation or invented colors. PNG is lossless 8-bit RGBA type 6.

The PNG operation requires an explicit local -o .png path with existing parent directory; no default output, no image/positional inputs, no --output-dir, no conversion/audit options and no overwrites. A complete PNG is published exclusively via the same atomic file rule as other CLI outputs. The separate --palette-texture-map operation never writes a file; it emits the same versioned zero-based row-major manifest as the browser, with palette name, geometry, unused cells and per-color exact pixel rectangle. Choose the same palette/geometry with either operation to obtain matching output. Redirect the map's JSON stdout yourself if a file is desired; output flags are rejected in map mode. Built-in/JSON/GPL names are retained, and plain HEX/CSS names are derived from the local filename. Source palette limits and local regular-file validation apply.

## Exact palette order and index map

Reorder a chosen built-in palette or a validated local palette file without changing any RGB values, processing images or writing the input.

    node tools/ditherrune-cli.mjs --palette-order hue --palette pico-8 -o pico8-ordered.hex
    node tools/ditherrune-cli.mjs --palette-order luminance-asc --palette-file original.gpl -o ordered.json
    node tools/ditherrune-cli.mjs --palette-order-map hue --palette pico-8

Methods: `luminance-asc`, `luminance-desc`, `hue`, `rgb`, `reverse`. Relative luminance uses sRGB; ties retain original index order. HSL hue orders neutrals dark-to-light first, then chromatic colors by hue, saturation and relative luminance, with remaining ties stable. `rgb` sorts exact #RRGGBB lexicographically. `reverse` reverses the original order. Every original opaque RGB remains present exactly once (2–256 unique colors); no interpolation, deduplication, quantization or re-dither occurs.

Provide exactly one explicit `--palette ID` or `--palette-file FILE`; no default palette, PNG/positional input, conversion options or `--output-dir`. The palette export requires an explicit new local `-o` path with extension `.json`, `.gpl`, `.hex`, `.txt` or `.css` and an existing parent directory. It publishes atomically and cannot overwrite an existing file or the original palette. The output palette name is the original name (at most its first 54 characters) followed by ` Ordered`, matching the browser's default name; plain HEX/CSS input names derive from their filename. The separate `--palette-order-map` mode emits deterministic versioned JSON to stdout only (same browser schema, zero-based original/new indices, both color orders, moved count, original and output names). Output flags are rejected in map mode. Redirect stdout yourself if a report file is desired.

Order can change palette-texture lookup coordinates and quantization ties. Existing indexed artwork is not rewritten; the map provides exact index correspondence for your own asset pipeline.

## RGB mask channel pack and map

Pack precisely chosen raw decoded local PNG bytes or constant values into one opaque RGB game texture (for example AO, roughness and metallic) without applying dithering, resizing, color adjustments or modifying source files.

    node tools/ditherrune-cli.mjs --pack-rgb --red-file ao.png --red-channel red --green-file roughness.png --green-channel alpha --green-invert --blue-value 0 -o orm.png
    node tools/ditherrune-cli.mjs --pack-rgb-map --red-file ao.png --red-channel red --green-file roughness.png --green-channel alpha --green-invert --blue-value 0

Specify each output lane explicitly: exactly one of `--red-file FILE` and `--red-value N` (integer 0–255), with `--red-channel red|green|blue|alpha` required for a file. Use optional `--red-invert` to set the output to 255 − selected byte. Repeat equivalent `--green-*` and `--blue-*` flags. At least one PNG defines the dimensions. All file sources must be same-size local static PNGs, regular non-symlink files, ≤2,048 px per side, 4 million pixels, 8 MiB per file and 24 MiB total. The static PNG headers are preflighted before raw decoding; only the CLI's strict supported PNG formats are accepted. RGB sampling requires a fully opaque source file to match browser packer eligibility; alpha sampling accepts all alpha values, including zero and one. Every output pixel has alpha 255. The CLI samples **raw decoded local PNG bytes**, not browser-decoded/canvas-profiled bytes, and never extracts hidden RGB under transparency.

The PNG operation requires one new local `-o .png` output with existing parent directory. It publishes a complete lossless RGBA PNG atomically, with no overwrite, implicit output, positional inputs or conversion flags. The map-only operation reads and validates all lanes, including actual decoded opacity eligibility, and emits deterministic JSON to stdout with `scope: decoded-local-rgb-mask-pack`, dimensions, alpha, exact lane sources/constants/inversion and safe names. No writes or output flags in map mode; redirect stdout yourself if desired. A single PNG can supply multiple output lanes using repeated explicit file/channel flags.

## Extract grayscale PNG mask channels

The inverse of RGB channel packing: select exact R/G/B/A bytes from one strict local decoded PNG, optionally invert individual bytes, and export opaque grayscale masks at the original full dimensions.

    node tools/ditherrune-cli.mjs --extract-channels red,green,blue --invert-channels blue -o masks.zip packed.png
    node tools/ditherrune-cli.mjs --extract-channels alpha -o opacity.png source.png
    node tools/ditherrune-cli.mjs --extract-channels red,alpha -o red-and-alpha.zip opaque-source.png

Select a comma-separated list of 1–4 unique `red,green,blue,alpha` names. Optional `--invert-channels` is a unique subset of selected channels; inversion is precisely 255 − byte. Provide one local static `.png` and a new explicit local `-o .png` for a single selected channel or `-o .zip` for one or multiple selected channels and `channels.json`. No defaults, output-dir, conversion/audit flags or overwrites. The complete output publishes atomically with no source writes. Archive order is always red, green, blue, alpha among selected channels, regardless of argument order; output names are sanitized source-name plus channel and optional `-inverted`. The versioned manifest uses `scope: decoded-local-rgba-mask-extract` and records full dimensions, source filename, output alpha 255, chosen channel/inversion/files. Combined archive ≤64 MiB.

One raw decoded local PNG (same strict supported formats as the other commands), ≤2,048 px per side, 4 MP and 8 MiB, with regular-file/symlink/static preflight. Before any selected RGB mask is generated, every decoded source alpha must be 255; request alpha only for transparent input. Alpha bytes including 0, 1 and partial values are exact. Each selected byte is replicated to RGB and output alpha 255, without resize, dithering, color conversion or source mutation. The CLI uses raw decoded local PNG bytes, not browser-decoded/profiled pixels. You can repack the extracted opaque masks with `--pack-rgb` to reconstruct the original packed RGB bytes (undo any selected inversion explicitly).

## Read-only sprite frame pivot metadata

Generate the same versioned engine-neutral pivot JSON as the browser's complete-frame pivot panel, using the geometry of an explicitly selected **raw decoded local PNG**. No image export, no file writes, no dithering or mutation of ZIP/APNG formats.

    node tools/ditherrune-cli.mjs --sprite-pivots 16x16 --pivot-anchor bottom-center sheet.png
    node tools/ditherrune-cli.mjs --sprite-pivots 16x16 --offset-x 2 --offset-y 2 --spacing-x 1 --spacing-y 1 --pivot-overrides overrides.json sheet.png

Provide one supported static local PNG, exact positive `WIDTHxHEIGHT` and optional zero-based left/top offsets and horizontal/vertical gaps, with up to 512 complete row-major frames (incomplete margins excluded). Strict CLI PNG limits apply (32 MiB, 4 MP, 8,192 px/side, supported raw formats, regular non-symlink file). Choose `--pivot-anchor` from `top-left`, `top-center`, `top-right`, `center-left`, `center`, `center-right`, `bottom-left`, `bottom-center`, `bottom-right` (default `center`). Even-sized center uses the lower central integer pixel index, matching the browser.

Optional `--pivot-overrides` is one local regular `.json` file (≤64 KiB, valid UTF-8, strict schema). It must contain exactly `schemaVersion: 1` and `overrides`, with up to 512 entries, each exactly three integer fields `frameIndex`, `x`, `y`. Frame index is zero-based, unique and in the actual grid; x/y are zero-based pixel-center indices inside the original untrimmed complete frame. Example:

```json
{"schemaVersion":1,"overrides":[{"frameIndex":0,"x":7,"y":15},{"frameIndex":2,"x":4,"y":12}]}
```

The CLI emits deterministic JSON to stdout only, with the same browser schema (`scope: sprite-complete-frame-pivots`), frame number/index/filename/rect, shared anchor, per-frame pivot, absolute sheet pivot and override flag. Redirect stdout yourself if desired. Invalid geometry, invalid overrides, unsupported/animated PNGs or other mode/output flags exit nonzero without writing files. See [sprite frame and pivot metadata](./sprite-frames.md) for exact coordinate conventions and trim caveats.

## Read-only sprite frame collision rectangles

Generate the same engine-neutral collision rectangle metadata as the browser's Sprite sheet panel from one explicitly selected raw decoded local PNG. No automatic detection, image processing, writes, or changes to sprite archive formats.

    node tools/ditherrune-cli.mjs --sprite-hitboxes 16x16 --hitbox-default full-frame sheet.png
    node tools/ditherrune-cli.mjs --sprite-hitboxes 16x16 --offset-x 2 --spacing-x 1 --hitbox-overrides rectangles.json sheet.png

Use the same bounded complete-frame geometry as pivot metadata (up to 512 complete frames, ≤4 MP, 8192 px/side, ≤32 MiB supported regular static PNG). The shared default is `none`; choose `full-frame` for the original cell rectangle. Optional local regular `.json` override file is ≤64 KiB and strict UTF-8 with exactly this versioned structure:

```json
{"schemaVersion":1,"overrides":[{"frameIndex":0,"hitbox":{"x":2,"y":3,"width":12,"height":10}},{"frameIndex":1,"hitbox":null}]}
```

Each frame index is a unique zero-based integer in the actual grid. Rectangles require integer x/y and positive width/height, inside the original untrimmed complete frame; right/bottom edges are exclusive. Explicit null means no collision rectangle even when the shared preset is full-frame. JSON to stdout only includes exact relative and absolute sheet rectangles, shared default and explicit override flags; redirect yourself if desired. Invalid geometry/override/input or other mode/output flags fail before emitting JSON. See [sprite frame metadata](./sprite-frames.md) for coordinate conventions.

## Simultaneous raw RGB palette swap and read-only map

One local regular static PNG, 1–16 exact RGB source/replacement rules in a regular local UTF-8 JSON file (≤64 KiB). Strict schema with exactly these keys; source RGB unique and different from its replacement, replacement values may repeat. Six-digit #RRGGBB is case-insensitive.

```json
{"schemaVersion":1,"rules":[{"from":"#29ADFF","to":"#FF004D"},{"from":"#FF004D","to":"#00E436"}]}
```

    node tools/ditherrune-cli.mjs --palette-swap rules.json -o variant.png sprite.png
    node tools/ditherrune-cli.mjs --palette-swap-map rules.json sprite.png

All rules match the original raw decoded visible RGB simultaneously (no cascade), preserving every alpha, untouched pixel and hidden RGB at alpha zero. No indexed color limit; regular raw RGBA output up to 4 MP / 8,192 px per side, strict static input ≤32 MiB. PNG mode requires a new output path and never overwrites. If no visible matches occur, PNG mode exits nonzero with no file; map mode still emits the exact deterministic `palette-swap-raw-decoded-rgba` report to stdout, with per-rule and partial-alpha counts. No file writes in map mode, other processing modes or hidden source changes. The editor can export the same rules-only preset and import it for explicit review; match reports are deliberately not accepted as presets. See [palette swap](./palette-swap.md).

## Exact raw alpha-bounds trim and read-only map

Use one supported regular static local PNG. The exact minimum rectangle containing every nonzero-alpha raw decoded pixel is copied without dithering, alpha threshold, smoothing, or source mutation. Hidden RGB inside the stored rectangle is preserved exactly; omitted area reconstructs as transparent and omitted hidden RGB is not retained. Fully transparent sources produce a canonical transparent black 1 × 1 placeholder and explicit empty geometry.

    node tools/ditherrune-cli.mjs --trim-alpha -o trimmed.png input.png
    node tools/ditherrune-cli.mjs --trim-alpha-map input.png

The PNG operation requires an explicit new .png path and never overwrites. Map mode is read-only deterministic stdout JSON (schemaVersion 1, scope `alpha-bounds-raw-decoded-rgba`) including source dimensions, stored PNG dimensions, exact source edge rectangle and offset or null, and empty flag. Use normal CLI 4 MP / 8,192 px / 32 MiB static PNG bounds. The modes cannot be combined with other processing flags; no output flag in map mode. See [alpha trim](./alpha-trim.md) for reconstruction semantics.

## Nine-slice UI texture resize and geometry map

Use the exact raw decoded local RGBA bytes (including hidden RGB and all alpha values) of one supported regular static PNG. Choose all four explicit integer margins and positive target dimensions. No dither, smoothing, alpha compositing, or source mutation.

    node tools/ditherrune-cli.mjs --nine-slice 64x32 --slice-left 4 --slice-right 4 --slice-top 4 --slice-bottom 4 -o panel-wide.png panel.png
    node tools/ditherrune-cli.mjs --nine-slice-map 64x32 --slice-left 4 --slice-right 4 --slice-top 4 --slice-bottom 4 panel.png

Both source and target must fit 4 MP / 8,192 px per side. Zero margins are permitted; margins must leave at least one center pixel on each axis in source and target. The four corners remain fixed, the center axes are sampled with exact nearest destination pixel centers, as described in [nine-slice UI texture](./nine-slice.md). The resize mode requires an explicit new .png output path and never overwrites; the map mode reads and validates PNG input, then emits deterministic schemaVersion 1 geometry JSON to stdout only, with scope `nine-slice-raw-decoded-rgba`. Neither mode combines with other processing options.

## Exact opposite-edge tile audit

Check existing raw decoded PNG assets before using them as repeating textures. The CLI only reads input files and writes a deterministic JSON report to stdout; use redirection yourself if a report file is desired.

    node tools/ditherrune-cli.mjs --tile-audit texture.png
    node tools/ditherrune-cli.mjs --tile-audit --require-matching-edges tiles/*.png

The audit uses exactly the editor inspector's opposite-edge alpha rules, but on the full **decoded local PNG**, not the editor's processed/reduced preview. Horizontal pairs compare left/right at each zero-based y; vertical pairs compare top/bottom at each zero-based x. Two alpha-zero pixels match even with different hidden RGB. If exactly one pixel is alpha-zero, classify the mismatch as alpha. Otherwise compare visible RGB and alpha bytes exactly; report RGB, alpha, or both differences. No re-dithering, interpolation, tolerance or hidden-color mutation.

Each axis reports exact total, matching and mismatch counts over the entire edge. The report retains the first 1,024 mismatch coordinates per axis in ascending order with both original RGBA arrays and difference class; reportedMismatchCount and omittedMismatchCount explicitly indicate any coordinate truncation. The boolean matchingEdges is true only when both exact mismatch counts are zero. The optional gate exits nonzero on any mismatch (even beyond the reported coordinates) or any input error; an ungated valid mismatch report exits zero. Reports for valid siblings are retained if another input fails.

This is a byte-exact opposing-edge diagnostic, **not a guarantee of visually seamless artwork** or an automatic tile repair. Static local PNG bounds (32 MiB, 4 MP, 8,192 px per side and 64 files) and symlink rejection apply. The gate requires --tile-audit and cannot be combined with conversion, palette, audit or output flags.

## Exact integer PNG enlargement

Use the standalone upscale operation when you need larger pixel-art assets, without re-dithering or changing the RGB or alpha samples:

    node tools/ditherrune-cli.mjs --upscale 2 sprite.png
    node tools/ditherrune-cli.mjs --upscale 4 -o sprite-large.png sprite.png
    mkdir -p enlarged
    node tools/ditherrune-cli.mjs --upscale 2 --output-dir enlarged sprite-*.png

Every decoded local RGBA pixel becomes an exact N×N block, including low and zero alpha and hidden RGB. The result is always a separate lossless 8-bit RGBA PNG (type 6), even for an indexed or grayscale input. No palette, interpolation, re-dithering or color metadata processing is performed.

Choose an integer factor 2 through 8. The enlarged output must fit the CLI's stricter 4 MP and 8,192 px-per-side limits **before** allocating the destination; the editor's separate browser upscale has a different limit. The default filename is input.upscaled-Nx.png; use the existing -o or --output-dir rules and exclusive publication to preserve existing files. Source regular-file/32 MiB/4 MP/8,192 px/64-file decoder limits still apply. Incompatible dithering, format, palette and audit options are rejected instead of silently changing the result. Independent failures return nonzero without preventing valid siblings.

## Exact raw texture edge padding

Extend a decoded static PNG with 1–8 copied pixels around every edge, without reprocessing or changing the original RGBA bytes.

    node tools/ditherrune-cli.mjs --pad-texture 2 texture.png
    node tools/ditherrune-cli.mjs --pad-texture 4 --pad-mode wrap -o texture-periodic.png texture.png
    mkdir -p padded
    node tools/ditherrune-cli.mjs --pad-texture 2 --pad-mode clamp --output-dir padded texture-*.png

Clamp (default) repeats the nearest edge pixel; wrap maps each padded pixel to its periodic source coordinate modulo the original width/height. The center and border are exact raw RGBA copies, including hidden RGB under alpha zero and partial alpha. The wrap rule works even when padding exceeds the source extent. No smoothing, dither, alpha flattening, inferred seam repair or guarantee of visually seamless artwork.

Output is a separate lossless 8-bit RGBA PNG (type 6). The padded dimensions add twice the specified padding to each side and must fit 8,192 px and 4 MP before allocation. Existing strict local static PNG input limits (32 MiB/4 MP/8,192 px/64 files), exclusive publication/no overwrite, optional -o or --output-dir and independent batch failures apply. Default name is input.pad-Npx-MODE.png (e.g. input.pad-2px-wrap.png). --pad-mode requires --pad-texture, and this operation rejects conversion, format, palette, audit and other processing modes.

## Exact raw silhouette outline

Add a 1–4 px opaque outline to transparency around a decoded local PNG, preserving every existing nonzero-alpha pixel and unpainted transparent RGB byte exactly:

    node tools/ditherrune-cli.mjs --outline 2 --outline-color '#C7F31B' sprite.png
    node tools/ditherrune-cli.mjs --outline 4 --outline-color '#123456' --outline-shape square --outline-canvas same -o outlined.png sprite.png
    mkdir -p outlined
    node tools/ditherrune-cli.mjs --outline 1 --outline-color '#FF00AA' --output-dir outlined sprite-*.png

The required color is an exact six-digit HEX RGB; quote it in the shell. The --outline-shape diamond option (default) uses Manhattan distance to the closest nonzero-alpha source pixel; square uses Chebyshev distance. Only original alpha-zero or new padding pixels within the chosen thickness are filled, at alpha 255; existing nonzero-alpha pixels including alpha 1/2 are never overwritten. Unpainted alpha-zero pixels retain their hidden RGB; new untouched padding is transparent black. The --outline-canvas pad option (default) adds the thickness to each edge; same retains original dimensions and may clip the outline. An entirely transparent image has no outline; a fully opaque image only gains an outline if padded.

The output is separate lossless 8-bit RGBA PNG (type 6) regardless of input indexed/RGBA type. No dither, interpolation, alpha flattening or source-file modification. Source and output must fit strict 4 MP and 8,192 px per side; the padded output is checked before allocation. Existing source 32 MiB/64-file regular static PNG limits, no overwrite, exclusive publication and independent failure handling apply. Default filename is input.outline-Npx-SHAPE-EXTENT-RRGGBB.png, e.g. input.outline-2px-diamond-pad-C7F31B.png. Color, shape and canvas flags require --outline, and other processing/audit/format options cannot be combined.

## Exact selective indexed color replacement

For an existing indexed-compatible asset, replace one exact, visible RGB value without re-dithering or changing any alpha/nonmatching bytes:

    node tools/ditherrune-cli.mjs --recolor '#FF0000' --replace-with '#123456' sprite.png
    node tools/ditherrune-cli.mjs --recolor '#FF0000' --replace-with '#123456' -o sprite-blue.png sprite.png

Quote six-digit hex values, and choose different source and target colors. The CLI measures the original decoded local PNG itself and requires that the exact selected RGB exists on at least one visible pixel. The original must already have at most 256 distinct RGBA entries and 4 MP, even when the replacement might merge colors. A fully transparent match is not replaced. Every alpha byte, unmatched RGB and hidden RGB under alpha zero is retained exactly, including very low alpha. Output is always a separate lossless indexed PNG (type 3), not a Canvas recolor, original edit or palette/dither workflow.

Default name: input.rgb-FF0000-to-123456.png. Existing -o/--output-dir selection, exclusive publication/no overwrite and strict local PNG limits apply. No match, eligibility failure, invalid input or malformed hex writes no output for that image; independent siblings continue. Logs report exact matching pixel count. The operation rejects other conversion, upscale, audit, format and palette flags; `--replace-with` requires `--recolor`.

Use the read-only audit below to choose a measured original RGB if unsure.

## Slice raw PNG sprite sheets

Extract complete fixed-size sprite frames from a local decoded PNG, without applying dithering, resizing, transparency trimming, or inferred frame boundaries:

    node tools/ditherrune-cli.mjs --slice 16x16 sheet.png
    node tools/ditherrune-cli.mjs --slice 32x32 --offset-x 2 --offset-y 2 --spacing-x 1 --spacing-y 1 -o sprites.zip sheet.png
    mkdir -p frames
    node tools/ditherrune-cli.mjs --slice 16x16 --output-dir frames sheet-*.png

The ZIP includes complete lossless, raw RGBA frame PNGs in stable row-major order and the same schemaVersion 1 `frames.json` grid manifest as the editor's untrimmed export. Coordinates refer to the original decoded PNG (top-left, zero-based pixel coordinates; indices start at one). Explicit offsets and horizontal/vertical gaps default to zero. Only complete grid cells are included; right/bottom remainders are recorded, not padded. Every frame pixel, including alpha and hidden transparent RGB, is copied exactly. See the [sprite frame guide](sprite-frames.md) for manifest geometry.

Input is subject to existing 32 MiB / 4 MP / 8,192 px / 64-file strict PNG limits; at most 512 complete frames and a 128 MiB final ZIP per input. Default output is input.sprites.zip; use -o with a .zip path or --output-dir. Existing exclusive publication/no overwrite applies. Invalid geometry, malformed/unsupported PNG and archive limits fail without partial ZIP, while other valid inputs may complete. Slice options are mutually exclusive with conversion, format, upscale, recolor and audit options. Grid options require --slice. CLI slicing always uses v1 complete frames (do not pass --trim).

## Lossless animation from a raw PNG sprite sheet

Export a selected consecutive range of complete fixed cells as a standalone animated PNG. Choose the grid, inclusive one-based frame range, integer FPS and total plays explicitly:

    node tools/ditherrune-cli.mjs --animate 16x16 --start 1 --end 8 --fps 12 --plays 0 sheet.png
    node tools/ditherrune-cli.mjs --animate 32x32 --offset-x 2 --offset-y 2 --spacing-x 1 --spacing-y 1 --start 2 --end 5 --fps 8 --plays 3 -o animation.png sheet.png

The last example selects frames 2–5 of the same row-major complete-cell grid as --slice. The range must contain at least two consecutive complete frames, with at most 256 encoded frames after applying any playback order. FPS is 1–24; plays is 0 for forever or 1–99 total plays. Each frame must fit 4,096 px per side and 1,048,576 pixels, with at most 20 MP total frame pixels and 64 MiB encoded APNG. The CLI's stricter source PNG limits (4 MP, 8,192 px, 32 MiB and 64 files) still apply. Node.js requires deflate CompressionStream support, as for indexed PNG.

Output is lossless color type 6 animated PNG with each full-sized frame replacing the previous one and exact 1/FPS timing. Every raw decoded RGBA pixel, including hidden RGB beneath alpha zero, is retained; no resizing, trimming, re-dither, source metadata or audio. The CLI only creates the requested file; it does not start playback. Default output is input.animation.png, or use the existing -o .png/--output-dir rules. Existing files are not overwritten. Animated PNG is an output option, but the strict input decoder still accepts static PNGs only. Range/timing/order flags require --animate, and other processing modes cannot be combined.

Optional `--animation-order forward|reverse|ping-pong` selects exact frame order (default forward retains the existing .animation.png suffix and bytes). Reverse walks the chosen range backwards. Ping-pong visits all selected frames forward, then interior frames backwards without duplicating endpoints, e.g. 1, 2, 3, 4, 3, 2. The actual encoded frame count includes repeated interior frames and must fit 2–256 and the existing pixel/byte limits. Reverse/ping-pong default output suffixes are .animation-reverse.png and .animation-ping-pong.png; explicit output remains supported and never overwritten. Timing, raw RGBA bytes including hidden RGB/alpha and explicit plays are unchanged.

    node tools/ditherrune-cli.mjs --animate 16x16 --start 1 --end 4 --fps 12 --plays 0 --animation-order ping-pong sheet.png

## Assemble a fixed-cell sprite atlas

Combine local static PNG sprites into one transparent atlas ZIP, with no scaling, cropping, dithering or image mutation:

    node tools/ditherrune-cli.mjs --atlas -o atlas.zip idle.png walk.png jump.png
    node tools/ditherrune-cli.mjs --atlas -o atlas.zip --columns 2 --cell-width 32 --cell-height 32 --gap 1 --padding 2 --alignment top-left sprites/*.png

The explicit single .zip output is required because this is a **joint** operation, not an independent conversion batch. Do not use --output-dir. Argument order defines row-major placement. By default choose the largest input width and height as the cell size and select a deterministic square-like grid from layouts that fit the bounds; optional columns/cell sizes control geometry explicitly. Gap and outer padding default to zero (0–128 pixels); alignment defaults to center (integer offsets), with top-left also available. If the selected cell is too small, fail instead of scaling.

The archive contains `atlas.png` (lossless raw 8-bit RGBA) and the same v1 `atlas.json` coordinate/placement manifest as the editor's fixed-cell atlas builder. Duplicate source basenames get deterministic distinguishable names in the manifest, while original source names remain recorded. All input sprite RGBA bytes, including fully transparent hidden RGB and partial alpha, are copied exactly; transparent padding, gaps and unused cells are zeroed.

Accept 1–64 local regular static PNGs, each at most 8 MiB and 2,048 px per side, at most 32 MiB total compressed input and 4 MP total decoded sprite pixels. CLI atlas output is at most 4 MP / 4,096 px per side and 64 MiB final ZIP. These are stricter than the browser atlas output-pixel ceiling. The strict decoder and static-header check reject malformed, interlaced/16-bit or animated PNGs. A single invalid sprite, geometry or existing output aborts the whole joint operation without partial ZIP or source edits. Existing exclusive publication prevents overwrites. Atlas geometry flags require --atlas; all other processing modes are mutually exclusive.

## Read-only palette and indexed-PNG audit

Measure exact decoded RGBA from one or several existing local PNGs without converting them:

    node tools/ditherrune-cli.mjs --audit asset.png sprite.png
    node tools/ditherrune-cli.mjs --audit --require-indexed rendered/*.png

The second command is useful as an asset-validation CI gate. Each invocation emits one deterministic JSON document on stdout. It contains schemaVersion 1, mode `palette-audit`, whether the indexed gate was requested, and `files` in supplied order. Successfully decoded entries contain the resolved local path, `status: "ok"`, `indexedEligible`, and an `audit` object. Invalid file entries contain the path, `status: "error"` and an error string; other files are still audited. Diagnostics go to stderr. Nothing is created or changed by the audit; the caller may choose to redirect stdout.

The report scope is explicitly `decoded-local-png`: no browser preview, re-dither, transforms, resizing, color conversion or new encoding. Width, height, total pixels, opaque/partial-alpha/transparent counts, visible RGB groups and exact RGBA entry count are from the decoder's SDR byte values. Visible RGB rankings omit fully transparent pixels, combine alpha variants and are sorted by descending pixel count then RGB. Coverage uses all pixels. Hidden RGB under fully transparent pixels *does* count towards distinct RGBA entries, just as the lossless indexed encoder does.

Counts and rankings are bounded: when visible RGB exceeds 256, `visibleColorCount` and `colors` are null; when RGBA exceeds 256, `rgbaCount` is null and `indexedEligible` is false. The transparency counters stay exact. That eligibility flag measures only the 256 distinct RGBA entry requirement, not a promise of encoding capability.

Without `--require-indexed`, valid images that exceed the entry limit are still successful audits. With the gate, any overflow or decoding failure produces exit code 1 while reporting every independent input. `--require-indexed` requires `--audit`, and audit mode rejects conversion/output/palette options. The same strict PNG decoding/regular-file/32 MiB/4 MP/8,192 px/64-file limits apply; no palette-matching work is performed.

## Limits and supported PNG features

Inputs must be non-interlaced PNG: grayscale, RGB, grayscale+alpha or RGBA at 8 bits per channel, or indexed at 1/2/4/8 bits per pixel. PNG's standard row filters, PLTE and tRNS are supported. Animated PNG, 16-bit samples, interlacing, malformed chunks/CRC/compressed data and other image formats are rejected. Ancillary metadata (including color profiles, gamma, EXIF, text and physical resolution) is not interpreted or carried into the output; pixel values are processed directly as SDR RGB. Convert other inputs locally to 8-bit non-interlaced PNG first if needed.

Each source is capped at 32 MiB, 4 megapixels and 8,192 pixels per dimension. Conversion additionally caps work at 128 million pixel/palette comparisons (pixel count × palette size). Each invocation processes at most 64 input files sequentially. Palette files use the editor's documented validation and size limits; only strict UTF-8 text is accepted. Output publication uses an exclusive hard link to a complete temporary file in the destination directory, so a filesystem supporting regular files and hard links is required. Paths are not recursively scanned and no remote URLs or network filesystem protocols are resolved by the CLI itself.

Run the tests with Node's built-in test runner:

    node --test tests/cli.test.mjs


## Exact read-only raw sprite duplicate report

    node tools/ditherrune-cli.mjs --sprite-duplicates 16x16 sheet.png
    node tools/ditherrune-cli.mjs --sprite-duplicates 16x16 --offset-x 1 --offset-y 2 --spacing-x 1 --spacing-y 1 sheet.png

Exactly one strict local static PNG, 32 MiB encoded / 4 MP / 8,192 px side bounds and ≤512 complete frames. Grid options share `--slice` geometry. All original raw decoded RGBA bytes participate, including hidden RGB at alpha zero and low alpha. The report groups SHA-256 candidates only after exact byte equality, first row-major member as representative. Output is deterministic JSON to stdout only (`scope: sprite-complete-frame-duplicates-raw-decoded-rgba`, `sourceScope: raw-decoded-rgba`); no image, palette, project or archive writes. Distinct from the editor's processed browser-read scope. Counts and estimated avoidable bytes refer only to uncompressed RGBA frame bytes, not actual PNG/ZIP savings. No automatic deduplication; output flags and other processing modes are rejected. See [sprite frame metadata](./sprite-frames.md#read-only-exact-duplicate-complete-frame-report).
