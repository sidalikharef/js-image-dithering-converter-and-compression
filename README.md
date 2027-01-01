<div align="center">

<img src="./assets/dither-orbit.svg" alt="DitherRune symbol" width="112" />

<h1>DitherRune</h1>

<p><strong>Make every pixel count.</strong></p>

<p>A privacy-first pixel-art and texture studio for artists, designers and indie game developers.</p>

<p>
  <a href="https://ditherrune.sidalikharef.cc/">Website</a> · <a href="https://ditherrune-playground.sidalikharef.cc/">Playground</a> · <a href="https://ditherrune-playground.sidalikharef.cc/?sample=1">Try sample</a> ·
  <a href="https://sidalikharef.cc/">Portfolio</a> ·
  <a href="https://github.com/sidalikharef">GitHub</a> ·
  <a href="https://www.linkedin.com/in/sid-ali-kharef-b5195419b/">LinkedIn</a> ·
  <a href="https://discord.gg/FRwW8tH4k">Discord</a>
</p>

![License](https://img.shields.io/badge/License-MIT-B6F36B?style=flat-square)
![JavaScript](https://img.shields.io/badge/JavaScript-ES_Modules-F7DF1E?style=flat-square&logo=javascript&logoColor=black)
![Status](https://img.shields.io/badge/Status-Active_Development-B6F36B?style=flat-square)
![Dependencies](https://img.shields.io/badge/Runtime_Dependencies-0-171A1C?style=flat-square)

</div>

---

![DitherRune — Graphite, Acid Lime, and the linked pixel-rune symbol](./assets/social-preview.png)

## ✨ Overview

**DitherRune** is a lightweight, privacy-first image-processing application built with vanilla JavaScript, HTML, and CSS. Its reusable engine supports monochrome output and full-color palette dithering without uploading images or palettes.

It provides nine monochrome and full-color dithering algorithms, six monochrome presets and eight color presets, algorithm/palette comparisons, non-destructive crop and resize, palette interchange, portable local project files, worker-backed previews, batch conversion, sprite-sheet slicing, a local Node CLI, and format-aware exports.

The studio runs locally in your browser; the separate Node CLI processes local PNG files on your computer. Your images are not uploaded to a server.

Designed for pixel artists, indie game developers, designers and anyone interested in deliberate image processing. DitherRune is an image-processing and asset-preparation studio, not a drawing program or game engine.

### 🌐 Try It Online

**[Website](https://ditherrune.sidalikharef.cc/)** · **[Open the Playground →](https://ditherrune-playground.sidalikharef.cc/)** · [Try sample artwork](https://ditherrune-playground.sidalikharef.cc/?sample=1)

Production entry points use the DitherRune-branded hostnames. The former `ditterlab.sidalikharef.cc` host is kept as a compatibility alias (same landing/editor build) so existing browser-saved settings remain available on that origin; browser storage is origin-specific and is not migrated automatically. Export/import custom palettes, editor presets or an explicit `.drune` project file if you want to move your work. The project file includes your original image and settings; no source images are transferred automatically between domains. For local development and GitHub Pages, the same-origin editor is at `editor.html`.

No installation, account, or image upload to a server required.

### Creative workflows

| Goal | Suggested workflow |
|---|---|
| **Pixel art** | Import an original, crop to the intended composition, set the exact output dimensions, choose a limited-color palette and compare dithering algorithms. Export lossless PNG or indexed PNG when every processed RGBA entry fits in the palette. |
| **Game textures** | Crop to your intended texture boundaries, choose exact dimensions, then open the tile inspector and review repeats and matching horizontal/vertical edges. Export the image for import into your chosen engine. The inspector is diagnostic and does not generate seamless textures or modify an export. |
| **Sprite sheets** | Set exact output size, open the sprite-sheet tool, enter frame dimensions, offsets and gaps, and download complete PNG frames and a coordinate manifest as a ZIP. |
| **Consistent asset sets** | Import or create a shared GPL, HEX/TXT, CSS or JSON palette and use batch conversion for related images. Save an editable .drune project when you need to preserve the original source and settings. |

For scripted workflows, use the [Node CLI](./docs/cli.md) to process a local PNG or batch with reproducible palette and algorithm settings. Use `node tools/ditherrune-cli.mjs --audit asset.png` for a read-only exact decoded palette/alpha JSON report or add `--require-indexed` as a nonzero-exit asset gate for outputs over 256 distinct RGBA entries. No audit writes or reprocesses images. Use `--palette-order hue --palette pico-8 -o ordered.hex` to reorder exact colors in a new palette; `--palette-order-map hue --palette pico-8` emits read-only zero-based original-to-new index JSON. No RGB changes or source writes. Use `--pack-rgb --red-file ao.png --red-channel red --green-file rough.png --green-channel alpha --blue-value 0 -o orm.png` to pack exact raw PNG mask bytes into an opaque RGB texture; `--pack-rgb-map` with the same explicit lane arguments validates and reports the map without writing files. Use `--extract-channels red,green,blue --invert-channels blue -o masks.zip orm.png` for exact opaque grayscale masks + manifest, or `--extract-channels alpha -o opacity.png sprite.png` for one raw alpha mask. Use `--palette-texture --palette pico-8 --texture-layout horizontal --texture-cell 1 -o palette.png` to produce an ordered exact RGBA lookup PNG without an image input; `--palette-texture-map` with the same palette/geometry emits read-only coordinate JSON to stdout. Use `--tile-audit --require-matching-edges texture.png` for a read-only full decoded exact opposite-edge diagnostic and optional nonzero mismatch gate. Counts cover all edge pairs, with the first 1,024 coordinate mismatches per axis and explicit omitted counts; matching edges do not guarantee visually seamless artwork. Use `node tools/ditherrune-cli.mjs --upscale 2 sprite.png` for exact integer 2–8× raw RGBA replication into a new PNG (CLI output ≤4 MP; no dither, no smoothing, no overwrites). Use `--pad-texture 2 --pad-mode wrap texture.png` for exact local clamp/wrap border copies including hidden RGB and low alpha, with no dither or seam repair. Use `--palette-swap rules.json -o variant.png sprite.png` for 1–16 simultaneous exact raw RGB replacements preserving alpha/hidden bytes, no output when none match; `--palette-swap-map rules.json sprite.png` emits exact read-only report. Use `--trim-alpha -o trimmed.png input.png` for exact raw alpha bounds crop (no alpha threshold, explicit canonical transparent 1×1 if empty); `--trim-alpha-map input.png` emits read-only source/offset geometry JSON. Use `--nine-slice 64x32 --slice-left 4 --slice-right 4 --slice-top 4 --slice-bottom 4 -o panel-wide.png panel.png` for exact raw RGBA UI texture resizing with fixed margins and no source overwrite; `--nine-slice-map` takes the same geometry without an output flag and emits read-only metadata JSON. Use `--outline 2 --outline-color '#C7F31B' sprite.png` for an exact raw RGBA silhouette outline (diamond/square, padded/same, 1–4 px; no dither or source overwrite). For original ≤4 MP / ≤256 RGBA assets, `--recolor '#FF0000' --replace-with '#123456' sprite.png` exports a separate exact indexed PNG, preserving alpha, all unmatched and hidden RGB exactly. Use `--sprite-pivots 16x16 --pivot-anchor bottom-center sheet.png` for read-only exact complete-frame pivot JSON with an optional bounded `--pivot-overrides` file; zero-based original cell coordinates, no image writes. Use `--sprite-duplicates 16x16 sheet.png` for read-only exact raw decoded RGBA duplicate-frame groups with original coordinate mappings; no archive mutation or compressed savings estimate. Use `--sprite-hitboxes 16x16 --hitbox-default full-frame sheet.png` for read-only complete-frame collision rectangle JSON, with optional explicit null or integer rectangle overrides via a bounded local `--hitbox-overrides` file. Use `--slice 16x16 sheet.png` to extract complete raw RGBA frames and the v1 grid-coordinate manifest in a ZIP, with optional pixel offsets and gaps. Use `--atlas -o atlas.zip sprite-a.png sprite-b.png` for the inverse fixed-cell assembly of exact raw RGBA sprites, deterministic v1 atlas manifest, optional geometry/padding/gap/alignment, atomic single ZIP and no scaling. Use `--animate 16x16 --start 1 --end 8 --fps 12 --plays 0 sheet.png` for lossless APNG from an explicit complete-frame range, optionally add `--animation-order reverse` or `--animation-order ping-pong` (actual encoded count ≤256); preserve raw RGBA including alpha, no re-dither or audio.

The Playground can also be installed for local offline work after a successful online visit. The static editor and sample are cached, not your own artwork; explicitly save any original-plus-settings you need to keep.


## 📸 DitherRune screenshots

Real captures of the current graphite and acid-lime studio, using the bundled
sample artwork and original local QA sprite/texture fixtures. Nothing here is a
mockup.

| Landing — Desktop | Landing — Mobile |
|---|---|
| ![Current DitherRune desktop landing](./assets/screenshots/landing-current-desktop.webp) | ![Current DitherRune mobile landing](./assets/screenshots/landing-current-mobile.webp) |

| Desktop editor | Mobile workbench |
|---|---|
| ![Current dark editor with local pixel tools](./assets/screenshots/editor-current-dark.webp) | ![Current responsive mobile editor](./assets/screenshots/editor-current-mobile.webp) |

| Preview palette audit | Local batch conversion |
|---|---|
| ![Exact preview RGB color coverage and alpha usage](./assets/screenshots/palette-audit.webp) | ![Actual completed three-image local batch with downloadable ZIP](./assets/screenshots/batch-showcase.webp) |

| Sprite playback and export | Exact tile seam diagnostics |
|---|---|
| ![Original robot sprite fixture with silent animation range and optional transparent trim](./assets/screenshots/sprite-animation.webp) | ![Actual original texture fixture with exact mismatch overlay and RGBA navigator](./assets/screenshots/tile-seams.webp) |

| Optional transparent trim | Pixel inspection |
|---|---|
| ![Measured nonzero-alpha sprite bounds and opt-in v2 export](./assets/screenshots/sprite-trim.webp) | ![Actual paired original/output pixel readout and comparison](./assets/screenshots/pixel-inspector.webp) |

<details>
<summary>More actual editor and mobile captures</summary>

| Light editor | Non-destructive crop |
|---|---|
| ![Current light-theme editor](./assets/screenshots/editor-current-light.webp) | ![Actual crop controls and source-pixel coordinates](./assets/screenshots/crop-current.webp) |

| Restored portable project | Mobile light inspection |
|---|---|
| ![Actual restored project source and output size](./assets/screenshots/project-current.webp) | ![320px mobile light editor with pixel inspection](./assets/screenshots/pixel-inspector-mobile.webp) |

| Mobile palette audit | Mobile batch results |
|---|---|
| ![320px actual preview transparency metrics](./assets/screenshots/palette-audit-mobile.webp) | ![320px actual completed local batch results](./assets/screenshots/batch-showcase-mobile.webp) |

| Mobile sprite playback | Mobile seam navigator |
|---|---|
| ![320px actual sprite animation controls](./assets/screenshots/sprite-animation-mobile.webp) | ![320px exact mismatch navigation](./assets/screenshots/tile-seams-mobile.webp) |

| Lossless animated PNG | Mobile animation export |
|---|---|
| ![Actual local APNG export from selected range with exact FPS, plays and alpha](./assets/screenshots/sprite-apng.webp) | ![Actual 320px animated PNG export controls and completed file label](./assets/screenshots/sprite-apng-mobile.webp) |

| Explicit playback order desktop | Offline high-DPI mobile sequence |
| --- | --- |
| ![Actual ping-pong sequence playback and separate APNG export controls](./assets/screenshots/sprite-order.webp) | ![Actual offline 320px sequence slider and ping-pong order](./assets/screenshots/sprite-order-mobile.webp) |

| Fixed-cell atlas builder | Mobile atlas guides |
|---|---|
| ![Actual local three-sprite transparent atlas with deterministic duplicate names and exact cell guides](./assets/screenshots/sprite-atlas.webp) | ![Actual responsive atlas output and preview-only cell guides](./assets/screenshots/sprite-atlas-mobile.webp) |

| Local animated PNG extraction | Mobile local GIF extraction |
|---|---|
| ![Actual original APNG frames with transparent cell and timing summary](./assets/screenshots/animation-import.webp) | ![Actual original GIF frames with transparent unused cell and timing ZIP](./assets/screenshots/animation-import-mobile.webp) |

| Exact preview grid · side by side | Mobile high-DPI grid + inspector |
|---|---|
| ![Actual original and processed preview at 800 percent with exact pixel grid and selected coordinate](./assets/screenshots/pixel-grid.webp) | ![Actual 320px high-DPI mobile preview with grid and touch pixel readout](./assets/screenshots/pixel-grid-mobile.webp) |

| Completed batch contact sheet · desktop | Mobile proof sheet |
| --- | --- |
| ![Actual completed two-pair thumbnail proof with skipped optional thumbnail count, original and processed pixels](./assets/screenshots/batch-contact-sheet.webp) | ![Actual 320px selected original/processed pair and separate PNG download](./assets/screenshots/batch-contact-sheet-mobile.webp) |

| Searchable studio tool launcher · desktop | Mobile tool discovery |
|---|---|
| ![Actual grouped editor tool launcher with ready tools](./assets/screenshots/tool-launcher.webp) | ![Actual 320px search results with available and image-dependent actions](./assets/screenshots/tool-launcher-mobile.webp) |

| Manual sprite collision rectangles · desktop | High-DPI offline touch hitbox editing |
|---|---|
| ![Actual selected sprite frame with a manual rectangle overlay, X Y width height and separate JSON export](./assets/screenshots/sprite-frame-hitboxes.webp) | ![Actual 320px offline manually authored collision rectangle on a complete frame](./assets/screenshots/sprite-frame-hitboxes-mobile.webp) |

| Simultaneous palette swap · desktop | High-DPI offline mobile palette variants |
| --- | --- |
| ![Actual original and swapped sprite with exact source and replacement RGB rules and measured matches](./assets/screenshots/palette-swap.webp) | ![Actual local offline before/after recolored sprite and explicit PNG or match report downloads](./assets/screenshots/palette-swap-mobile.webp) |

| Transparent alpha-bounds trim · desktop | High-DPI offline mobile trim |
| --- | --- |
| ![Actual detected content bounds, original processed image and separate exact crop](./assets/screenshots/alpha-trim.webp) | ![Actual offline mobile source/trim comparison and bounds JSON download](./assets/screenshots/alpha-trim-mobile.webp) |

| Nine-slice UI texture · desktop | High-DPI offline mobile nine-slice |
| --- | --- |
| ![Actual nine-slice processed base and widened target with guides and exact controls](./assets/screenshots/nine-slice-ui.webp) | ![Actual local offline mobile target PNG and geometry preview](./assets/screenshots/nine-slice-ui-mobile.webp) |

| Complete-frame pivot metadata · desktop | High-DPI offline mobile pivot control |
|---|---|
| ![Actual frame pivot marker and shared anchor controls on the processed sprite frame](./assets/screenshots/sprite-frame-pivots.webp) | ![Actual touch-selected frame pixel center and exact sheet coordinate](./assets/screenshots/sprite-frame-pivots-mobile.webp) |

| Extract exact grayscale channels · desktop | Offline mobile individual mask previews |
|---|---|
| ![Actual four selected local PNG grayscale masks with individual downloads and inverted blue channel](./assets/screenshots/mask-channel-extract.webp) | ![Actual offline 320px selected RGB and alpha masks](./assets/screenshots/mask-channel-extract-mobile.webp) |

| RGB mask channel pack · desktop | Offline mobile RGB and exact channel previews |
|---|---|
| ![Actual local PNG lane controls, opaque RGB texture and red green blue mask outputs](./assets/screenshots/mask-channel-pack.webp) | ![Actual 320px offline packed texture and channel previews](./assets/screenshots/mask-channel-pack-mobile.webp) |

| Exact palette ordering · desktop | Mobile index controls |
|---|---|
| ![Actual known-color original/proposed RGB order and zero-based index map](./assets/screenshots/palette-order.webp) | ![Actual offline 320px PICO-8 palette order studio](./assets/screenshots/palette-order-mobile.webp) |

| Ordered Bayer tile and 4×4 repeat · desktop | Mobile exact two-color pattern |
| --- | --- |
| ![Actual six of sixteen foreground cells, transparent single tile and repeated preview](./assets/screenshots/bayer-pattern.webp) | ![Actual 320px two-color Bayer tile and repeated preview with separate PNG download](./assets/screenshots/bayer-pattern-mobile.webp) |

| Exact wrapped texture edge padding | Mobile copied-pixel border |
| --- | --- |
| ![Actual original 16px tile with 3px wrap padding and display-only original boundary](./assets/screenshots/texture-padding.webp) | ![Actual 320px padded 22px PNG result with optional guide and download](./assets/screenshots/texture-padding-mobile.webp) |

| Transparent sprite outline · desktop | Outline result · mobile |
| --- | --- |
| ![Actual original pixel robot processed with a lime diamond outline and exact PNG dimensions](./assets/screenshots/sprite-outline.webp) | ![Actual 320px outline result and completed separate PNG download](./assets/screenshots/sprite-outline-mobile.webp) |

| Full-resolution integer upscale | Mobile separate lossless export |
|---|---|
| ![Actual completed 7× pixel-perfect upscale of a full-resolution processed image and labeled replication diagram](./assets/screenshots/pixel-upscale.webp) | ![Actual 320px upscale controls and completed 2× PNG download](./assets/screenshots/pixel-upscale-mobile.webp) |

| Full-resolution exact palette audit | Mobile full-output RGBA overflow |
|---|---|
| ![Actual 1100px full-resolution color counts, transparency and indexed-PNG eligibility](./assets/screenshots/full-palette-audit.webp) | ![Actual mobile full-output report showing more than 256 RGBA entries and precise transparency counts](./assets/screenshots/full-palette-audit-mobile.webp) |

| Exact indexed color replacement · full output | Mobile completed recolor |
|---|---|
| ![Actual measured RGB replacement with 13,750 partial-alpha matches and separate indexed PNG](./assets/screenshots/indexed-recolor.webp) | ![Actual 320px completed indexed recolor with exact match count and original alpha preserved](./assets/screenshots/indexed-recolor-mobile.webp) |

| Ordered palette texture PNG · desktop | Actual mobile palette grid |
| --- | --- |
| ![Actual exact PICO-8 palette texture with transparent unused cells and coordinate JSON](./assets/screenshots/palette-texture.webp) | ![Actual 320px palette grid and separate PNG download](./assets/screenshots/palette-texture-mobile.webp) |

| HSL harmony explorer · rectangular tetrad | Mobile split complementary |
| --- | --- |
| ![Actual exact lime-base rectangular tetrad with computed hue positions and swatches](./assets/screenshots/palette-harmony.webp) | ![Actual 320px red-base split complementary swatches and hue guide](./assets/screenshots/palette-harmony-mobile.webp) |

| Palette text contrast · selected PICO-8 colors | Mobile opaque color pair |
| --- | --- |
| ![Actual WCAG text-pair contrast check and ranked selected palette candidates](./assets/screenshots/palette-contrast.webp) | ![Actual 320px contrast result and criterion checks](./assets/screenshots/palette-contrast-mobile.webp) |

| Palette ramp builder · CIELAB | Mobile custom ramp |
|---|---|
| ![Actual endpoint-based CIELAB ramp, out-of-gamut samples marked and exact endpoints retained](./assets/screenshots/palette-ramp.webp) | ![Actual mobile Lab graphite-to-lime ramp and completed HEX export](./assets/screenshots/palette-ramp-mobile.webp) |

[Mobile transparent-frame trim measurement](./assets/screenshots/sprite-trim-mobile.webp) ·
[Current landing feature cards](./assets/screenshots/landing-current-features.webp) · [Expanded creative studio gallery](./assets/screenshots/landing-studio-library.webp)

</details>

## ⚡ Features

### 🎨 Image Processing

- **Nine algorithms:** Floyd–Steinberg, Atkinson, Jarvis–Judice–Ninke, Stucki, Burkes, Sierra, Sierra Lite, Bayer Ordered, and Seeded Random.
- **Algorithm selector:** Algorithms are grouped by error-diffusion, ordered, and stochastic families, with descriptions and relevant controls.
- **Algorithm-specific controls:** Error-diffusion strength and optional serpentine scan; Bayer 2×2, 4×4, and 8×8 matrices and ordered strength; seeded random value and randomness strength.
- **Built-in presets:** Classic Mono, Retro Macintosh, Newspaper Texture, Soft Diffusion, Sharp Pixel Mono, and Experimental Noise.
- **Preview palette audit:** Measure exact visible RGB color counts, per-color coverage, opaque/partial/transparent pixel totals and the RGBA-entry limit for indexed PNG. Copy colors or export a JSON report; explicitly reuse 2–256 visible colors as an undoable custom palette. By default measurements describe the rendered preview, not full-resolution export. Explicitly choose **Audit full output** to run the same full-resolution export pipeline (up to 20 MP), scan bounded row stripes, and receive exact RGBA/transparency counts and indexed-PNG color-limit guidance without encoding an image. Separate JSON scopes and filenames identify preview and full output; cancel restores the preview report. Rankings are omitted safely above 256 visible colors; only an explicit, undoable palette-reuse action changes settings.
- **Exact indexed color replacement:** After a verified full-output palette audit, explicitly choose an actual measured visible RGB color and enter a different replacement RGB. The tool displays exact affected and partial-alpha pixel counts, then offers a *separate lossless indexed PNG*. **Original full output must be at most 4 MP and 256 distinct RGBA entries** (even if replacement might merge colors); browser deflate support is required. Every matched visible RGB is replaced exactly, every alpha byte, fully transparent pixel and other RGB is untouched. This is not re-dithering, in-place editing, or palette reuse. Source, undo, project settings and ordinary exports remain intact; stale audits are rejected.
- **Preview pixel inspector:** Click, tap, or use arrow keys to inspect the same zero-based preview coordinate before and after processing. Read/copy exact RGB or RGBA hex and alpha; previews may be reduced, so these samples do not claim to match full-resolution exports. Import images from an explicit clipboard paste or drop directly on the canvas.
- **Exact preview zoom and grid:** Choose 1×, 2×, 4× or 8× magnification or use the corresponding keyboard keys. Toggle Grid (G) to display one cell per rendered preview pixel at 400% or higher; it follows zoom, pan, original/output, comparison and side-by-side. Inspection markers align to the selected cell. The overlay is view-only and never changes source/output pixels, undo history, project data or exported files.
- **Batch contact sheet:** Build a separate visual PNG proof comparing selected completed original-input and processed-pixel thumbnail pairs. Both thumbnails are retained locally at up to 96 × 72 px without crop or enlargement; processed pixels are the pre-encoding result, not a decoded lossy export. Choose 2–4 columns and 1–100 eligible completed pairs from a snapshot; missing thumbnails are reported and skipped, and newly completed items are not added until reopening. Build/cancel, preview and explicitly download the labeled checkerboard sheet (≤4 MP). Original files, actual batch outputs and ZIP bytes stay unchanged.
- **PNG mask channel extractor:** Inverse game texture workflow: select one local static PNG (≤2,048 px/side, 4 MP, 8 MiB), then choose any unique R/G/B/A channels with independent optional inversion. One browser decode and full opacity preflight before generating any selected RGB masks; RGB selection requires a fully opaque source, while alpha-only accepts transparent/low alpha. Each selected browser-decoded channel byte becomes exact grayscale RGB (optionally 255 − value), output alpha 255 and original full dimensions. Individual lossless PNGs with safe filenames, bounded nearest-cell previews and channel-map JSON, or an explicit ZIP of the selected PNGs plus channels.json (≤64 MiB). No resizing, source replacement or automatic writes; cancellation and changed selection invalidate stale builds. Browser-decoded bytes are not raw encoded/profiled PNG bytes.
- **RGB mask channel packer:** Source-independent local game texture workflow, useful for AO/roughness/metallic maps. Choose red, green and blue output lanes independently as constant 0–255 bytes or selected R/G/B/A bytes from same-size static PNGs, with optional exact inversion (255 − byte). At least one PNG defines the size; each is ≤2,048 px/side, 4 MP and 8 MiB, total ≤24 MiB. All source PNG headers are validated before sequential bitmap decode. R/G/B sampling requires a fully opaque PNG to avoid browser premultiplication loss; alpha sampling accepts transparency, including zero and low alpha. Samples are explicitly browser-decoded 8-bit RGBA, not raw encoded/profiled PNG bytes. The full output is opaque alpha 255, lossless PNG, no resize or dithering. Bounded combined/individual nearest-cell previews and separate channel-map JSON; explicitly build, cancel or download. Changing controls invalidates any previous result; no editor source replacement or automatic write.
- **Ordered Bayer pattern tile:** Source-independent exact two-color or transparent-background patterns from the existing 2 × 2, 4 × 4 or 8 × 8 Bayer rank matrices. Select 0–N² foreground cells (rank less than count), horizontal/vertical whole-cell phase, and 1–16 px square cell replication. Choose exact opaque foreground RGB and opaque RGB or transparent-black background. The actual single tile (2–128 px) and 4 × 4 repeat preview are generated locally. Export the single lossless PNG and/or separate reconstruction JSON with matrix ranks, exact count/fraction, phase, colors and scale. Repeats are periodic by construction; opposite boundary pixels can differ, and this is not a seam repair or a guarantee that other artwork is seamless. No image or palette changes.
- **Texture edge padding PNG:** Add 1–8 px around every edge of the full-resolution processed result. Clamp/extrude repeats the nearest source edge pixel; periodic wrap copies coordinates modulo the original dimensions, even when padding exceeds the original size. All RGBA center and border pixels are exact 1:1 copies, no smoothing, no re-dither, no seam repair or source change. Build an actual result preview (optional original-boundary guide is display-only), cancel safely, and download a separate PNG. Maximum 4 MP / 8,192 px per side; useful for game texture sampling and export, not a guarantee of visually seamless artwork.
- **Simultaneous palette swap:** Enter 1–16 exact unique original RGB → replacement RGB rules with native color pickers and current palette suggestions. All matching uses original visible colors without cascading; alpha bytes and untouched browser-read RGBA remain exact. Measured per-rule/partial counts, explicit no-match status, actual before/after preview, separate regular RGBA PNG (not indexed-limited) and versioned match report. Bound 4 MP / 8,192 px, exact PNG requires local deflate; counts/report remain available without it. No source, palette, history or normal export mutation. Export or locally import portable rules-only JSON presets with explicit review and table replacement; the same version 1 preset works with the CLI. See [palette swap](./docs/palette-swap.md).
- **Trim transparent edges:** Build an explicit separate PNG from the smallest full processed rectangle containing every alpha > 0 pixel, including alpha 1. Exact browser-read RGBA inside the crop, source reconstruction offset/size JSON, display-only bound overlay, cancellation and explicit canonical transparent 1 × 1 output for all-zero-alpha sources. Reconstruct visible content on a transparent source-size canvas; omitted hidden RGB is not retained. Bound 4 MP / 8,192 px, local deflate required, no source/project/history or sprite ZIP change. See [alpha trim](./docs/alpha-trim.md).
- **Nine-slice UI texture:** Build a separate exact RGBA UI button, card or window-frame PNG from the full processed output. Set nonnegative integer fixed margins and target dimensions; original corners stay unchanged while center axes sample nearest destination pixel centers, with no smoothing or extra dithering. Source and target each fit 4 MP / 8,192 px per side and must retain at least one center pixel per axis. Compare actual processed and target previews, toggle display-only guides, cancel, and download PNG or engine-neutral v1 geometry JSON. Exact local deflate support required; no source/project/history mutation. See [nine-slice UI texture](./docs/nine-slice.md).
- **Explicit sprite playback order:** Select forward (default), reverse, or ping-pong for the chosen complete-frame range. Ping-pong follows forward frames and then the interior backwards, without duplicated endpoints; a finite cycle stops on its final interior frame, returning to the start only on the next cycle. Sequence position disambiguates repeated original frames, and FPS/loop/manual scrub stay explicit. APNG follows that exact playback sequence, with the encoded frame count (including repeated interiors) capped at 256, distinct reverse/ping-pong filenames, no audio or automatic export. Complete-frame ZIP/trim/pivot/collision JSON stay unchanged.
- **Read-only exact duplicate complete-frame report:** Explicit local full processed grid scan using SHA-256 candidates plus exact RGBA equality, first row-major representative, bounded 512 cells / 4 MP complete-frame pixels. Exact unique and duplicate counts, uncompressed duplicate RGBA bytes (not PNG/ZIP sizes), and a separate versioned JSON map. No archive, frame or source mutation. See [sprite frame metadata](./docs/sprite-frames.md#read-only-exact-duplicate-complete-frame-report).
- **Manual sprite collision rectangles:** Inside the Sprite sheet tool, open Frame collision rectangles. Choose a shared no-hitbox/full-frame default and explicit individual rectangles or no-hitbox overrides. Coordinates are zero-based integer pixel edges of the original untrimmed complete frame, with right/bottom exclusive; drag between inclusive source pixel endpoints, tap for a 1 × 1 box, enter exact X/Y/width/height, move by one with arrows or resize right/bottom with Shift + arrows. The separate versioned engine-neutral JSON maps each of ≤512 complete row-major frames to an exact frame-relative rectangle or null and absolute sheet rectangle, with explicit override flags. Grid changes clear stale overrides; cancelled drags restore previous state, closing resets metadata. No automatic collision detection, pixel modification, pivot/ZIP/trim/APNG rewrite, or game-engine integration claim. See [sprite frame metadata](./docs/sprite-frames.md).
- **Complete-frame sprite pivot metadata:** Inside the actual Sprite sheet tool, open Frame pivot markers, choose one of nine shared top/center/bottom anchors and optionally set explicit per-frame integer pixel-center indices via touch/click, arrow keys or X/Y fields. Coordinates are zero-based in the original untrimmed complete frame, top-left origin; even-sized center uses the lower central index. The separate engine-neutral JSON covers all ≤512 row-major complete frames, exact frame rectangles, frame-relative and absolute sheet pixel indices, shared preset and override flags. Grid changes discard old individual overrides, closing resets local edits. No image pixels, frame ZIP v1/trim v2, or APNG data are altered. See [sprite frame and pivot metadata](./docs/sprite-frames.md).
- **Sprite outline PNG:** Add a 1–4 px opaque RGB silhouette outline to transparent areas of the already processed full-resolution result. Choose diamond (4-neighbor Manhattan distance) or square (8-neighbor Chebyshev distance), preserve the existing canvas extent or pad every edge by thickness. Original nonzero-alpha pixels stay intact; empty images remain empty. Build an actual result preview, then explicitly download a separate PNG. Cancellable, ≤4 MP and 8,192 px per side; no changes to the source, settings, history or normal export.
- **Pixel-perfect upscale PNG:** Enlarge a snapshot of the already processed full-resolution image by an exact integer factor from 2× through 8×, with no second dither pass or smoothing. Every processed RGBA pixel is replicated into an identical square block, including alpha. Confirm final dimensions before a separate lossless PNG download; maximum 8,192 px per side, 20 MP and 64 MiB encoded. Cancel safely; source, settings, undo and normal exports remain unchanged. This is replication, not AI enhancement or new detail.
- **Tile inspector:** Repeat the current processed preview in 2×2, 3×3 or 4×4 grids, display optional tile boundaries, and compare matching left/right and top/bottom visible RGBA edges. Non-destructive, preview-only diagnostics for pixel art and textures. Optionally highlight exact mismatches at repeated boundaries, step through zero-based opposite-edge pixel pairs with their RGBA values, and export a bounded JSON seam report. Both fully transparent pixels match regardless of hidden RGB.
- **Animation to sprite sheet:** When the browser supports ImageDecoder, extract full composited APNG/GIF animation frames into an exact transparent fixed-cell PNG sheet. Export PNG plus JSON frame positions, browser-reported durations, timestamps and loop metadata. Bounded local-only conversion; static files are rejected and editor source is never replaced. [Animation sheet and timing guide](./docs/animation-sheet.md).
- **Fixed-cell sprite atlas builder:** Assemble up to 64 individual static PNG files into a transparent grid, with explicit cell size, columns, gap, padding and center/top-left placement. Reorder files, retain duplicate names as unique manifest entries, and download the unchanged-size sprites as a PNG sheet or PNG + JSON ZIP, without replacing your editor source. [Atlas builder and manifest guide](./docs/atlas-builder.md).
- **Sprite-sheet slicer:** Export complete, full-resolution PNG frames with exact dimensions, offsets and horizontal/vertical gaps. Includes a row-major JSON coordinate manifest in a ZIP, up to 512 frames and 128 MiB. Preview animation silently at 1–24 fps on any contiguous frame range in forward, reverse, or endpoint-once ping-pong order; step or scrub the sequence manually, loop or play once. Playback displays processed frames without modifying export or manifest. Optional transparent-margin trim exports a v2 manifest with original frame dimensions and relative nonzero-alpha content rectangle, so a padded frame can be reconstructed. Fully transparent cells are retained as 1×1 transparent PNGs with explicit empty metadata. Default untrimmed v1 output is unchanged. Export the selected playback sequence as optional lossless 8-bit RGBA APNG at 1–24 fps with explicit finite plays or infinite loop. Animation export is separate from PNG ZIP/trim, supports 2–256 frames within bounded pixel and byte limits, and requires browser deflate support. See the [sprite ZIP and animation guide](./docs/sprite-frames.md).
- **Algorithm comparison:** Render two algorithms from the same original image at a bounded preview resolution and apply either result to the editor.
- **Processing metrics:** Worker algorithm time, decode duration, resize/preparation duration, preview and full-resolution dimensions, input bytes, encoding duration, total export time, measured encoded size, and comparison against a same-dimension encoded source.
- **Color metrics:** Current mode, palette and color count, matching metric, and the measured duration of the most recent extraction.
- **Non-destructive crop:** Select a region of the original image, use aspect-ratio presets or precise source-pixel coordinates, and reset or undo changes. Crop is anchored to the original pixels before rotation and mirror transforms.
- **Adjustable output dimensions:** Resize with the original/cropped aspect ratio or enter an exact output width and height; the editor enforces safe pixel limits.
- **Pixel-size control:** Create fine-grained dithering or bold pixelated styles.
- **Black threshold:** Control the balance between black and transparent pixels.
- **Contrast adjustment:** Fine-tune image detail before quantization.
- **Diffusion strength:** Adjust how quantization error spreads between pixels.
- **Transparency support:** Generate opaque black pixels on a transparent background.
- **Full-color mode:** Quantize original image pixels to a selected palette using Floyd–Steinberg, Atkinson, Jarvis–Judice–Ninke, Stucki, Burkes, Sierra, Sierra Lite, Bayer, or seeded random dithering.
- **Palette library:** Browse 19 built-in palettes in Classic, Retro Computing, Artistic, and Technical categories, including Game Boy Classic, CGA, Commodore 64, PICO-8, RGB332, and Web-safe.
- **Color matching:** Choose RGB — Fast, Linear RGB — Light-aware, or CIELAB ΔE76 — Perceptual. These are explicit distance measures, not claims of universally optimal perception.
- **Palette editing:** Create, name, duplicate, reorder, edit HEX or native color values, and add or remove unique colors. Custom palettes support 2–256 colors, JSON import/export, and versioned localStorage persistence. Exchange palettes using GIMP GPL, plain HEX/TXT and static CSS custom-property files. Files are parsed as data, not executable CSS.
- **Palette texture PNG and coordinates:** Turn the selected ordered palette into an exact label-free opaque RGB lookup strip (horizontal/vertical) or row-major grid. Choose 1–32 px square cells and 2–16 requested grid columns; every color occupies its exact cell, unused positions are transparent black, and the palette order is preserved including repeated supplied entries. Preview the actual pixels at display magnification, then explicitly export PNG and/or a separate JSON manifest with zero-based row-major swatch indices and pixel rectangles. Up to 256 colors, 8,192 px per side and 300,000 pixels, no source or palette mutation. Entirely local.
- **Palette order studio:** Organize a current, built-in or saved palette (2–256 exact opaque RGB colors) without changing any RGB value. Preview dark-to-light/light-to-dark sRGB relative luminance, HSL hue with neutrals first, RGB lexicographic, or reverse original order. Equal sort keys retain original index order; the hue method sorts neutrals dark-to-light, then chromatics by hue, saturation and relative luminance. Compare original/proposed swatches and export HEX/GPL/CSS/JSON or a separate exact zero-based old-to-new index map. Explicitly apply as one new undoable unsaved palette only. Reordering can change palette-texture lookup coordinates or quantization ties; existing artwork and saved palettes are not rewritten.
- **Palette harmony explorer:** Rotate a precise opaque sRGB base color using [HSL color geometry](https://www.w3.org/TR/css-color-4/#hsl-colors), with constant saturation/lightness before eight-bit rounding. Defined offsets: analogous 0/−30/+30°, complementary 0/180°, split 0/150/210°, triadic 0/120/240°, rectangular tetrad 0/60/180/240°, square tetrad 0/90/180/270°. Exact base preserved; hue positions are shown as a guide, with distinct actual RGB swatches. Gray has no hue, and rounded duplicate colors are marked and removed from the unique reusable palette. Copy unique HEX, export GPL/HEX/CSS/JSON, or explicitly apply as one undoable palette change (at least two unique colors). No automatic palette changes or saves, no claim that mathematical harmony guarantees attractive or accessible design.
- **Palette text contrast:** Compare two solid opaque sRGB text/background colors, with explicit WCAG 2.2 [AA](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) and [AAA](https://www.w3.org/WAI/WCAG22/Understanding/contrast-enhanced.html) normal and large-text checks. The exact relative-luminance contrast ratio is assessed without rounding. Choose any HEX pair or rank up to 256 colors from the selected palette against a background, filter by criterion, preview, swap and export the full local JSON or copy the pair report. No image or palette changes. This assesses only opaque text color pairs, not the overall accessibility of an artwork, interface or website.
- **Palette ramp builder:** Create a named, source-independent ramp of 2–32 requested swatches between exact RGB endpoints. Select gamma-encoded sRGB, linear-light RGB or D65 CIELAB interpolation. Interior samples are rounded to eight-bit sRGB; duplicate colors are labeled and deduplicated in the reusable palette. CIELAB samples outside the sRGB gamut are channel-clipped and marked. Exact endpoints are retained. Preview/copy unique HEX, export GPL/HEX/CSS/JSON, or explicitly apply the unique colors as one undoable custom palette; no palette changes or reusable palette saves happen automatically.
- **Palette extraction:** Generate local palettes with deterministic Median Cut or seeded K-Means from a bounded representative sample of up to 50,000 visible pixels.
- **Color adjustments:** Apply brightness, contrast, saturation, gamma, exposure, hue, temperature, and tint non-destructively to the decoded source before quantization.
- **Alpha handling:** Preserve source alpha, composite onto a chosen background, or emit opaque palette-mapped pixels. Fully transparent pixels are excluded from preserved-mode diffusion.
- **Color presets:** Game Boy Classic, Retro CGA, 1-Bit Newspaper, PICO-8 Pixel Art, Warm Duotone, Sunset Dither, Adaptive 8-Color, and High-Contrast Poster.
- **Palette comparison:** Compare algorithm and palette combinations from the same original; choose the same algorithm with two palettes or different algorithms with a shared palette.
- **Worker-backed processing:** Interactive previews, algorithm comparisons, and explicit palette extraction use native module workers when available. Jobs use transferable pixel buffers, bounded priority scheduling, and stale-preview cancellation; a main-thread engine fallback remains available.
- **Resolution-aware previews:** Previews are capped at 1024 pixels on the longest side and reuse the decoded source. Exports reprocess original pixels at the configured output dimensions instead of enlarging the preview.
- **Batch conversion:** Queue up to 100 images and 200 MiB of source files, choose a shared processing preset and output format, pause/resume scheduling, cancel or retry items, and download completed results individually or as a ZIP. Settings, including JPEG background, are captured when files are added. Savings compare only completed input/output pairs. Remove finished items or clear finished results to reclaim queue space; original files and existing downloads are untouched. Batch output retention is capped at 256 MiB.
- **Advanced export:** Export PNG, indexed PNG, JPEG, or WebP; AVIF is enabled only when the browser's Canvas encoder returns a verified AVIF blob. JPEG transparency is composited on the selected background. Lossy controls are hidden for lossless formats.
- **True indexed PNG:** Create standard PNG color type 3 with a 1-, 2-, 4- or 8-bit palette and transparency when the processed buffer has at most 256 distinct RGBA entries. More than 256 colors/alpha combinations require regular PNG or a smaller palette/less alpha variation. No silent quantization or mislabeled fallback. Requires browser deflate support.
- **Target-size search:** For adjustable-quality formats, measure up to eight actual encodes and select the closest tested result. This bounded search does not guarantee a target; PNG and indexed PNG do not support quality-based size search.

### 🖥️ Professional Editor

- Premium Graphite + Acid Lime interface with a unified linked pixel-rune identity.
- Dark and light themes.
- Image upload through file picker or drag and drop.
- Interactive original/output comparison slider.
- Original, processed, and comparison views.
- Side-by-side output comparison.
- Hold-original preview mode.
- Zoom in, zoom out, fit-to-screen and exact 1×/2×/4×/8× magnification; space plus drag pans. Optional high-zoom preview pixel grid.
- Undo and redo adjustment changes with coalesced rapid slider commits.
- Reset settings to defaults.
- Transform orientation with counter-clockwise/clockwise rotation, 180° rotation, horizontal or vertical flip, and reset.
- Adjustments for brightness, contrast, saturation, exposure, gamma, hue, grayscale, and inversion before quantization.
- Built-in and locally saved editor presets, plus preset JSON import/export.
- Versioned local session persistence for settings, geometry, view, and theme.
- Portable `.drune` project files preserve the original image bytes, editor settings, crop, orientation, view, theme and custom palette, ready to reopen locally. Projects are explicit downloads, not automatic image storage or uploads.
- **Studio tool launcher:** click Tools or press Ctrl/⌘+K to search 29 actual grouped editor actions, see ready/disabled explanations, and navigate with arrows, Enter and Escape. No hidden nested operations or external service requests. All 29 routes are exercised in the built offline Playground at 320px, with real file import, project round-trip and PNG download ([actual offline acceptance capture](./assets/screenshots/release-audit-mobile-offline.webp)).
- Keyboard shortcuts for undo/redo, open/save/export, zoom, fit, actual size, pan, tool search, and help.
- Responsive layouts for desktop and mobile.

### 📦 Image Optimization

- PNG, indexed PNG, JPEG, and WebP export, plus AVIF only when runtime encoding is verified.
- Adjustable quality for supported lossy formats; JPEG uses a selectable compositing background.
- Optional bounded target-size quality search for lossy formats.
- Actual encoded file-size reporting.
- Output dimension information.
- Batch export with individual downloads and a standards-compliant ZIP archive.
- Browser-based image processing.
- No third-party runtime dependencies.

### 📲 Install and work offline

Open the built Playground once online and wait for “Offline ready.” Use the Install DitherRune button (when offered) or your browser’s Install app / Add to Home Screen menu. The installed static editor, workers, and sample are cached locally; import, crop, dither and export without a connection. Your own images and project files are never cached by the service worker or uploaded. Save an explicit .drune project before closing. Browser storage eviction may require reconnecting. New builds activate normally when older editor tabs close; no forced reload.

### 🔒 Privacy First

- No account required.
- No server-side image processing.
- No image uploads.
- No mandatory cloud services.
- Image processing happens in the browser.

**Input limits:** 40 MiB per image file and 50 megapixels. Full-resolution export output is limited to 20 megapixels for browser memory safety. A portable project contains up to 40 MiB of source image data and a 64 KiB metadata header. Treat projects like images when sharing them, because they include the original file.

## 🚀 Getting Started

### Option 1 — Use the Online Studio

Open the Playground:

**https://ditherrune-playground.sidalikharef.cc/**

Import an image, adjust the dithering parameters, compare the result, and export your optimized artwork.

### Option 2 — Run Locally

Clone the repository:

```bash
git clone https://github.com/sidalikharef/js-image-dithering-converter-and-compression.git
```

Navigate into the project:

```bash
cd js-image-dithering-converter-and-compression
```

Start a local development server (Python 3 is sufficient):

```bash
python3 -m http.server 8000
```

Open:

**http://localhost:8000/** (landing) · **http://localhost:8000/editor.html** (editor)

Because the application uses native JavaScript ES modules, it must be served over HTTP rather than opened directly through the `file://` protocol.

No `npm install` or external runtime dependencies are required to run the source application. For deployment, run `npm run build` to generate the two independent production static roots and the same-origin GitHub Pages fallback. Each generated root contains an unsigned revision-only `release.json` marker for a clean Git checkout (null for a dirty checkout/archive). The pinned deploy guard checks exact generated revision, recreates only the DitherRune service to load the current Nginx configuration, then checks both canonical served revision responses and JSON/no-store policy before reporting success. See [Deployment](docs/deployment.md) for host routing, testing, and rollback.

## 🧠 How Dithering Works

DitherRune always processes the decoded original image rather than feeding a previous dithered output back into the engine:

The processing pipeline follows these steps:

1. Apply the selected crop and orientation to the original, then resize to the requested bounded output dimensions (aspect-locked or exact width and height).
2. Reduce the image to a logical pixel grid.
3. Calculate pixel luminance and apply contrast.
4. Quantize each pixel into black or transparent with the selected algorithm.
5. Apply the selected error-diffusion kernel, Bayer ordered threshold matrix, or seeded stochastic threshold.
6. Scale the result using nearest-neighbor interpolation.
7. Encode the final image as PNG, indexed PNG, JPEG, WebP, or AVIF if supported.

### Error Diffusion Matrix

Error-diffusion kernels include Floyd–Steinberg (16), Atkinson (6/8 propagated error), Jarvis–Judice–Ninke (48), Stucki (42), Burkes (32), Sierra (32), and Sierra Lite (4). Optional serpentine scanning mirrors horizontal kernel offsets on alternate rows.

The Floyd–Steinberg kernel distributes error according to:

```text
             X    7/16
    3/16    5/16  1/16
```

Where `X` represents the currently processed pixel.

Fractional error is preserved using a `Float32Array`, preventing premature clamping during diffusion.

The diffusion-strength setting controls how much error is propagated. Bayer uses a repeating 2×2, 4×4, or 8×8 threshold matrix; its ordered-strength control blends to ordinary thresholding at zero. Seeded Random uses a deterministic PRNG, so the same input and seed reproduce the same output.

Fully transparent source pixels are composited against white for luminance calculations.

The resulting image contains opaque black pixels and fully transparent pixels, without partially transparent dots.

## 🌈 Full-Color Palette Studio

Switch **Processing mode** to **Full color** to use an independent RGB palette pipeline. The selected algorithm maps each adjusted source pixel directly to an exact palette entry; error diffusion operates on floating-point RGB channel errors, while palette matching uses the independently selected RGB, linear-light RGB, or CIELAB ΔE76 metric. RGB Euclidean distance uses gamma-encoded 8-bit channel values; Linear RGB uses normalized linear-light sRGB; Lab distance is Euclidean ΔE76 with sRGB converted to CIELAB using the D65 reference white and 2° standard observer. Thus the selected matching space is never confused with the RGB space used by the diffusion kernels.

Color Bayer adds a repeating, zero-mean spatial RGB offset before palette matching. Strength zero is plain palette quantization. Seeded Random applies deterministic shared-channel noise before matching; zero strength is also plain quantization. The seven error-diffusion algorithms retain their existing kernels and optional serpentine scanning. No CSS filter is used as a processing substitute.

Built-in Commodore 64 colors use the common Pepto RGB palette variant; CGA uses the classic 16-entry RGBI color set assembled across display modes. The Game Boy Classic palette is a DMG-inspired four-tone set. Artistic palette colors are original selections. Palette matching can produce only the palette colors; preserved fully transparent pixels remain transparent. Partial alpha is retained in Preserve mode. Composite mode blends against the selected background in sRGB code values before adjustments; Opaque mode uses that same background for transparent portions and emits opaque pixels. Hidden RGB values in fully transparent pixels are therefore ignored in both modes.

Color adjustments are applied to a fresh sample of the original on every render, in this order: decode sRGB to linear RGB; apply exposure; apply contrast and brightness; adjust saturation; rotate hue; apply temperature and tint offsets; apply grayscale; apply gamma; encode back to sRGB; then apply inversion. Brightness and temperature/tint ranges are normalized offsets; exposure uses EV stops; hue is degrees; gamma is a positive exponent control. Grayscale and inversion are explicit boolean controls. Adjustments never modify the uploaded image.

The palette library is local and versioned. User-created palettes are stored under `sidali-ditherlab:custom-palettes:v1` in the current browser profile. Palette imports use bounded JSON, GPL, HEX/TXT or static CSS parsing and are treated as data only. No image or palette information is sent to a service.

Median Cut splits sampled boxes by the largest channel range and uses each box's mean. K-Means uses seeded initialization, a bounded iteration count, and sampled RGB pixels; it is deterministic for fixed inputs and settings but does not guarantee a globally optimal palette. Fully transparent pixels are excluded from extraction. Uniform or limited-color images may yield fewer colors than requested.

## 📤 Export and Compression

Regular PNG, JPEG, WebP and AVIF use the browser Canvas API. Indexed PNG uses DitherRune’s own lossless palette writer and browser-native deflate compression. In one reproducible 1200 × 800 monochrome sample, indexed PNG used 68,232 bytes versus 147,403 bytes for a regular RGBA PNG encoded by Pillow 13 with default settings (53.7% smaller, identical decoded RGBA pixels). This is an example, not a universal compression guarantee or a comparison against every browser’s Canvas encoder.

Monochrome controls include:

- Output width.
- Pixel size.
- WebP quality.
- Contrast.
- Threshold.
- Diffusion strength.

The application validates the encoded blob's MIME type to avoid incorrectly labeling an unsupported format as WebP.

The reported output size is based on the actual encoded blob.

**Note:** The 30 KiB indicator is a target, not a guaranteed output size. Compression efficiency depends on source content, dimensions, dithering patterns, and browser encoding behavior.

## 🏗️ Project Structure

The application is built with native JavaScript ES modules and has no runtime package dependencies; Playwright is a development-only dependency. The algorithm registry connects the nine monochrome and color-processing choices to shared validation, quantization, luminance, seeded-random, and error-diffusion utilities. Color-space conversion and distance calculations are isolated from palette validation, extraction, and quantization. The browser UI in `main.js` connects those modules to the editor controls and Canvas-based image pipeline. Node.js's built-in test runner exercises the engine, and separate scripts benchmark monochrome algorithms and color processing.

```text
ditherrune/
├── assets/
│   ├── dither-orbit.svg
│   ├── dither-orbit-light.svg
│   ├── dither-orbit-lockup-dark.svg
│   ├── dither-orbit-lockup-light.svg
│   ├── favicon.svg
│   ├── sample-art.png
│   ├── sample-art.svg
│   ├── social-preview.svg
│   ├── social-preview.png
│   └── screenshots/
│       ├── editor-dark.png
│       ├── editor-light.png
│       ├── compare-view.png
│       ├── mobile-editor.png
│       ├── algorithm-comparison.png
│       ├── color-studio.png
│       ├── gameboy-palette.png
│       ├── custom-palette.png
│       ├── palette-comparison.png
│       ├── mobile-color-studio.png
│       ├── worker-processing.png
│       ├── advanced-export.png
│       ├── batch-workspace.png
│       └── batch-processing.png
├── tests/
│   ├── fixtures/algorithm-images.mjs
│   ├── core.test.mjs
│   ├── engine.test.mjs
│   ├── color.test.mjs
│   ├── phase-e.test.mjs
│   └── editor.test.mjs
├── benchmarks/
│   ├── algorithms.mjs
│   ├── color-processing.mjs
│   ├── worker-performance.mjs
│   └── worker-task.mjs
├── src/
│   ├── engine/
│   │   ├── algorithms/
│   │   ├── color/
│   │   ├── palettes/
│   │   ├── utilities/
│   │   ├── history.mjs
│   │   ├── index.mjs
│   │   ├── presets.mjs
│   │   ├── registry.mjs
│   │   └── validation.mjs
│   ├── editor/
│   │   ├── adjustments.mjs
│   │   ├── pipeline.mjs
│   │   ├── presets.mjs
│   │   ├── preview-scheduler.mjs
│   │   ├── session.mjs
│   │   ├── state.mjs
│   │   └── transforms.mjs
│   ├── workers/
│   │   ├── image-worker.mjs
│   │   ├── job-scheduler.mjs
│   │   ├── worker-client.mjs
│   │   └── worker-protocol.mjs
│   ├── export/
│   │   ├── filename.mjs
│   │   ├── formats.mjs
│   │   └── target-size.mjs
│   ├── batch/
│   │   ├── batch-queue.mjs
│   │   └── zip-writer.mjs
│   └── utilities/
│       ├── performance-metrics.mjs
│       └── resource-manager.mjs
├── index.html
├── main.js
├── core.mjs
├── styles.css
├── package.json
├── README.md
└── LICENSE
```

## 🧪 Development and Testing

The application uses native JavaScript modules and Node.js's built-in testing tools. No dependency installation is required for the unit tests; install the pinned development dependencies for browser tests with `npm ci`. The test suite covers the modular engine, full-color processing, exports, workers, batch queue, and editor transforms, adjustments, pipeline, presets, session persistence, preview scheduling, and worker operations.

Run the test suite:

```bash
npm test
```

Run syntax checks:

```bash
npm run check
```

The legacy Floyd–Steinberg API remains in `core.mjs` for compatibility. The modular engine in `src/engine` is independent of browser APIs and is tested with Node.js fixtures.

Run the deterministic median benchmark for all algorithms at 256×256, 512×512, and 1024×1024:

```bash
npm run benchmark
```

The benchmark runs one warm-up and three measured iterations per case; it prints measurements from the current machine and does not encode or assert performance claims.

Run color processing and extraction benchmarks:

```bash
npm run benchmark:color
```

This reports median timings for RGB, linear RGB, and Lab image quantization; color Floyd–Steinberg, Atkinson, and Bayer; and sample-bounded Median Cut and K-Means. Extraction uses at most 50,000 sampled visible pixels. Timings are local observations, not performance guarantees.

Compare direct engine calls with transferable-buffer Node worker-thread runs:

```bash
npm run benchmark:workers
```

The worker benchmark reports median direct processing, worker compute, worker end-to-end latency, repeated-job throughput, and busy-worker cancellation-to-termination response at 256², 512², 1024², and 2048² by default. Set `DITHERLAB_BENCH_MAX_SIZE=1024` to cap the largest workload or `DITHERLAB_BENCH_ITERATIONS` to change the measured repeat count. Node worker-thread numbers are an instrumentation comparison, not browser measurements or a promise that workers reduce single-job latency.

## 🗺️ Roadmap

Phase E’s core performance and export features are implemented: worker-backed previews, resolution-bounded previews, full-resolution format-aware export, measured target-size search, a bounded batch queue, and ZIP download. The following phases remain future work:

- **Pixel-art studio —** tile diagnostics and sprite slicing are implemented; future work includes pixel-grid editing and expanded animation workflows.
- **Phase F — Developer toolkit:** the local Node PNG CLI is implemented; TypeScript SDK, packaged NPM library and monorepo remain planned.
- **Phase G — DitherRune experiment workspace:** A dedicated space for future image-processing experiments.
- **Phase H — Sidali AutoLab:** Local-first intelligent optimization agents for exploring image-processing settings.
- **Phase I — Open-source v1.0 release.**

## ⚠️ Current Limitations

- If module workers cannot be created or fail at startup, the existing engine falls back to the main thread; heavy work can then temporarily block the interface. Some setup, Canvas resizing/encoding, and the Adaptive 8-Color preset's small extraction still run on the main thread.
- Full-color image processing is CPU-intensive, especially with larger palettes and Lab matching; benchmark figures are machine-dependent.
- Color calculations assume sRGB channel values and do not preserve embedded ICC profiles or guarantee color-managed output across browsers.
- WebP encoding uses the browser-specific Canvas encoder; supported output and encoding behavior may vary between browsers. Configured WebP quality is lossy, so decoded exports can differ slightly from exact palette RGB values even though the processing buffer and preview use only selected palette entries.
- Algorithm comparison caps the rendered preview's longest side at 512 pixels to keep comparisons responsive.
- Canvas PNG/JPEG/WebP encoding and AVIF support vary by browser. AVIF remains disabled unless an actual test encode returns `image/avif`.
- Target-size search performs at most eight sequential encodes; output sizes can be non-monotonic with quality, and a requested limit may not be met.
- Batch work is limited to 100 images, 200 MiB of total input, 20 megapixels per output, and 256 MiB of retained output. ZIP output uses uncompressed stored entries, is limited to 256 MiB and classic ZIP bounds, and temporarily allocates archive memory.
- PNG and indexed PNG are lossless; neither exposes a lossy quality setting. Indexed PNG requires no more than 256 distinct RGBA entries and browser native deflate support. JPEG is opaque after background compositing; WebP may be lossy.
- The interactive preview is capped at 1024 pixels on its longest side; export independently processes the full selected dimensions.
- Browser Canvas dimensions, memory limits, worker support, and encoder behavior vary.
- The CLI supports bounded local non-interlaced PNG input, PNG/APNG output and explicit sprite-frame/atlas ZIPs only; no browser, animated or 16-bit PNG input, interlacing, or arbitrary formats. See [CLI limits](./docs/cli.md). TypeScript packages and AI optimization agents are not yet available.
- Sprite export slices complete grid cells from a snapshot of the current full-resolution processed output; it does not generate characters or animations.
- Offline studio requires a successful online first visit to a built HTTPS editor (or localhost). Browser support and storage retention vary; source-only development does not install a service worker.

## 🤝 Contributing

Contributions, bug reports, feature ideas, and improvements are welcome.

You can participate by opening a GitHub issue, suggesting a new dithering algorithm, reporting a processing bug, or proposing improvements to the editor.

See [CONTRIBUTING.md](./CONTRIBUTING.md) for the development and review workflow, [SECURITY.md](./SECURITY.md) for responsible vulnerability reports, and [CHANGELOG.md](./CHANGELOG.md) for tracked changes. Join the [DitherRune Discord](https://discord.gg/FRwW8tH4k) for community discussion; GitHub issues remain the durable source for bugs and feature requests.

**[View the repository on GitHub](https://github.com/sidalikharef/js-image-dithering-converter-and-compression)**

## 📄 License

DitherRune is released under the **MIT License**.

See [LICENSE](./LICENSE) for the complete MIT license terms and copyright notices. Any applicable upstream or third-party notices must remain with the code to which they apply.

The current application declares no third-party runtime dependencies.

## Founder & contact

<table>
<tr>
<td width="150" align="center" valign="top">
<a href="https://github.com/sidalikharef"><img src="./assets/maintainer.webp" width="132" alt="Sid-Ali Kharef"></a>
</td>
<td valign="top">
<strong><a href="https://sidalikharef.cc">Sid-Ali Kharef</a></strong><br>
Founder, Project Lead &amp; Core Maintainer of DitherRune.<br><br>
<strong>Portfolio:</strong> <a href="https://sidalikharef.cc">sidalikharef.cc</a><br>
<strong>GitHub:</strong> <a href="https://github.com/sidalikharef">@sidalikharef</a><br>
<strong>LinkedIn:</strong> <a href="https://www.linkedin.com/in/sid-ali-kharef-b5195419b/">Sid-Ali Kharef</a><br>
<strong>Email:</strong> <a href="mailto:sidalikharef@gmail.com">sidalikharef@gmail.com</a><br>
<strong>Community:</strong> <a href="https://discord.gg/FRwW8tH4k">DitherRune Discord</a> · <a href="https://github.com/sidalikharef/js-image-dithering-converter-and-compression/issues">GitHub issues</a>
</td>
</tr>
</table>

DitherRune is an independent open-source project. Thanks to contributors and the browser graphics and open-source communities for their work. See [LICENSE](LICENSE) for copyright and licensing.

---

<div align="center">

### Make every pixel count.

**[Website](https://ditherrune.sidalikharef.cc/)** · **[Playground](https://ditherrune-playground.sidalikharef.cc/)** · **[Portfolio](https://sidalikharef.cc)** · **[GitHub](https://github.com/sidalikharef)**

**[Join Discord](https://discord.gg/FRwW8tH4k)** · **Open Source · MIT Licensed · Privacy First**

</div>
