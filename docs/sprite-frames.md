# Sprite frame ZIP exports

DitherRune slices the full-resolution processed image, not the scaled editor
preview. Enter frame width and height, starting offsets and horizontal/vertical
gaps. Only complete grid cells are exported, in row-major order. Up to 512 frames
and a 128 MiB ZIP are supported within the editor's 20-megapixel output limit.

Animation playback and the selected frame are for preview only. They do not
change frame order, the export range, or the source image.

## Default: full-frame PNGs (manifest v1)

By default each PNG has exactly the requested frame width and height, with
transparent padding retained. The ZIP contains `frame-0001.png`,
`frame-0002.png`, and so on, plus `frames.json` with `schemaVersion: 1`.
The existing v1 structure is unchanged:

- `sheet.width` and `sheet.height`: full processed sheet dimensions.
- `grid`: frame size, offsets, spacing, row and column counts, trailing unused
  margins.
- `frames`: filename, one-based index, zero-based row and column, and original
  frame rectangle in the sheet (`x`, `y`, `width`, `height`, top-left origin).

## Optional: transparent-padding trim (manifest v2)

Choose **Measure selected frame** to inspect exact nonzero-alpha content bounds
before exporting. The control does not change the image. Enable **Trim
transparent padding on PNG export** to explicitly choose a separate trimmed ZIP
and manifest v2. The checkbox resets to off when reopening the sprite tool.

Trimming removes only completely transparent rows and columns outside the
smallest rectangle containing all nonzero-alpha pixels. Partial alpha is
retained; the editor does not threshold alpha or crop interior transparent
regions. The original complete cell geometry remains in every v2 frame record.
The v2 `trim` metadata explains the local coordinate system and empty-frame
convention. Example frame record:

```json
{
  "filename": "frame-0001.png",
  "index": 1,
  "row": 0,
  "column": 0,
  "x": 0,
  "y": 0,
  "width": 16,
  "height": 16,
  "contentRect": { "x": 2, "y": 3, "width": 8, "height": 10 },
  "pngWidth": 8,
  "pngHeight": 10,
  "empty": false
}
```

The PNG contains only that 8×10 rectangle. To reconstruct the original frame,
allocate a transparent 16×16 image and draw the decoded PNG at (2, 3) **without
rescaling**. To place it in the full sheet, add the original frame's `x` and
`y` to the content offsets. All offsets are zero-based pixels relative to the
top-left of the specified rectangle.

Fully transparent frames remain in row-major order. They have `empty: true`,
`contentRect: null`, `pngWidth: 1`, and `pngHeight: 1` with a transparent PNG.
Reconstruct the blank frame from its original width and height; there is no
content to draw.

The reconstruction describes the decoded processed canvas frame, not the untouched source file. Fully transparent hidden RGB is not visible content.

Trim does not alter tile borders, animation view, source, crop settings, or saved
projects. It is not a sprite atlas packer; it produces individual PNG frame
files and the explicit DitherRune coordinate manifest. Use the default v1
option for consumers that expect full-size frame PNGs.

## Optional: animated PNG (APNG)

Choose a valid contiguous range and explicit forward/reverse/ping-pong playback order in **Animation preview**, then select 1–24 fps.
Choose the separate **Number of plays** (1 plays once, 2 plays twice, 0 loops
forever, maximum 99 finite plays). Press **Animated PNG (APNG)** to export a
separate `-animation.png` file. This does not autoplay the editor or modify the
source, ZIP export, trim checkbox, animation selection, or saved project.

The exporter writes lossless 8-bit RGBA PNG frames directly from the original
processed full-resolution grid cells, with nonzero partial alpha retained and
no quantization, frame resizing, or margin trimming. Each frame replaces the
previous one, including fully transparent pixels; no ghosting from earlier
frames is intended. Timing is the exact 1/FPS fraction in each frame-control
chunk. The first selected frame is also the static image shown in viewers
without animation support. Animation-enabled viewers can follow the encoded
timing and loop count; actual timing can be affected by a viewer's scheduler.

Limits: 2–256 selected frames, 4,096 pixels per side, at most 1,048,576 pixels
per frame, 20 million total frame pixels, and a 64 MiB encoded file. The encoder
requires browser CompressionStream deflate support. If unavailable, the regular
PNG frames + JSON ZIP remains usable. The browser processes all frames locally,
with a cancellable export and only one raw frame at a time.

See the [W3C PNG specification](https://www.w3.org/TR/png-3/) for animated PNG
chunk, frame-control and timing details. No external encoder or audio is used.

## Separate complete-frame pivot metadata (v1)

Open **Frame pivot markers** inside the actual processed sprite-sheet tool after choosing a valid complete-frame grid. Select a shared anchor (nine top/center/bottom positions). Each frame may independently override the shared anchor with integer X/Y fields, a direct click/tap on the frame preview, or arrow keys. Reset one frame to the shared anchor or clear all overrides. Changing the frame grid clears stale individual overrides; closing the tool resets these local metadata edits. No image pixels or existing ZIP/APNG settings are changed.

A pivot coordinate is the **zero-based integer index of a pixel center**, with top-left origin inside the *original untrimmed complete frame*: `0 ≤ x < frameWidth`, `0 ≤ y < frameHeight`. The preview marker is drawn at `(x + 0.5, y + 0.5)` in that frame, independent of CSS/device scaling. For even dimensions the shared center uses the lower central pixel index (`floor((dimension - 1)/2)`). Choose a different per-frame index when that anchor is not what your engine needs.

Explicitly download the separate `*-sprite-pivots.json` file. It contains `schemaVersion: 1`, `scope: sprite-complete-frame-pivots`, coordinate/order descriptions, full sheet and grid dimensions/offsets/spacing/margins, `sharedPreset`, `sharedPivot`, `overrideCount`, and one entry for each complete row-major frame (max 512). Each entry includes `frameIndex` zero-based, `frameNumber` one-based, the default frame PNG filename, zero-based row/column, `rect` in full sheet pixels, `pivot` in original complete-frame pixels, `sheetPivot` absolute sheet pixel index (`rect.x + pivot.x`, `rect.y + pivot.y`), and whether the point was explicitly overridden.

This is **engine-neutral** metadata, not an automatic game-engine importer. Original complete-frame coordinates remain independent of trim v2; when using a trimmed sprite, consult its separate `contentRect`/trim offset manifest and subtract the retained content's original offset if a crop-local coordinate is required. A pivot may lie outside the trimmed visible pixels, intentionally. The original ZIP v1, optional trim v2 and APNG export contracts remain byte-for-byte unchanged by pivot edits.

## Separate manual collision rectangle metadata (v1)

Open **Frame collision rectangles** in the Sprite sheet tool after selecting a valid complete-frame grid. Set a shared default (`none` or `full-frame`), then assign an individual rectangle or explicitly no hitbox for any complete frame. Use a direct drag between source cells (inclusive endpoint cells), a tap/click for 1×1, or exact X/Y/width/height fields. With the frame preview focused, arrows move an existing rectangle one original pixel, and Shift + arrows resize its right/bottom edge within the frame. Use shared default removes that frame's override; clear frame overrides resets all. Cancelling a drag restores its previous state, and changing the grid clears stale overrides. No images or pivot metadata are modified. These are manually authored rectangles, not automatic collision detection.

Coordinates use **zero-based integer pixel edges** in the original untrimmed complete frame with top-left origin. A hitbox `(x, y, width, height)` covers pixel columns `x` through `x + width − 1` and rows `y` through `y + height − 1`; right/bottom edges are exclusive, width/height ≥ 1, x/y ≥ 0 and rectangle fully inside the cell. `null` denotes no hitbox, and an explicit null override remains distinct from shared None or full-frame default.

Explicitly download `*-sprite-hitboxes.json`. The engine-neutral file has `schemaVersion: 1`, `scope: sprite-complete-frame-hitboxes`, coordinate/order descriptions, original sheet and grid geometry, `sharedPreset`, `sharedHitbox` (rectangle or null), `overrideCount`, and an entry for each complete row-major frame (max 512). Frame indices are zero-based and display numbers one-based. Each frame has its filename, row/column and original sheet `rect`, the frame-relative `hitbox` or null, absolute `sheetHitbox` or null (add frame rectangle origin; width/height unchanged), and an `overridden` flag. These coordinates do not refer to a trimmed crop. If using trim v2, use its separate original-content offset to translate rectangles for your own engine. The existing complete-frame PNG ZIP v1, optional trim v2, APNG and separate pivot JSON are unchanged by hitbox edits.


## Explicit playback order

The selected complete-frame range defaults to forward, with the original APNG filename and byte mapping unchanged. Reverse starts at the last selected frame and walks backwards. Ping-pong emits the full forward range then the interior in reverse (for frames 1–4: 1, 2, 3, 4, 3, 2). Endpoints are not duplicated: the next loop begins at frame 1; a finite one-cycle preview ends at frame 2. One- and two-frame ranges naturally have no repeated interior. The visible sequence position identifies duplicated original frames; previous/next/scrub navigate that sequence. Playback remains silent, explicit, and pauses on export/close/invalidation.

APNG uses the selected sequence and actual encoded count (2–256, including repeated interior frames, existing pixel/byte bounds), selected FPS and explicit number of plays. Forward retains the existing `-animation.png` filename; reverse and ping-pong use distinct suffixes. The complete-frame PNG ZIP, trim v2 offsets, pivot JSON and collision rectangles continue to use original row-major complete-frame geometry; playback order does not mutate those exports.

## Read-only exact duplicate complete-frame report

Open **Exact duplicate frames** inside the sprite-sheet tool after selecting a valid complete grid, then explicitly scan. The analysis compares all **complete original, untrimmed cells** in row-major order, using full-resolution processed browser-read RGBA bytes, never scaled previews or approximate similarity. Every alpha and RGB byte participates, including browser-read hidden RGB; browser decoding/processing may normalize hidden original file values or color profiles. SHA-256 selects candidate groups, then every candidate is verified by byte equality. First row-major member is the representative. Bounds: 512 complete frames, 4 MP total complete-frame pixels, and a conservative exact comparison work cap. Local SHA-256 browser support is required (normally secure HTTPS/localhost).

The displayed exact unique and duplicate counts include all complete cells. The estimated avoidable bytes are strictly *uncompressed RGBA* (`duplicateCount × frameWidth × frameHeight × 4`), **not PNG or ZIP compressed savings**. Only duplicate groups are summarized in the interface; the separate `*-sprite-duplicates.json` includes all groups and original frame mappings with zero-based indices, one-based display numbers, exact sheet rectangles and SHA-256 candidate digests. Cancellation, closing and grid changes invalidate unfinished or stale reports. No frame removal, deduplicated archive, image mutation, trim/pivot/hitbox/APNG change, or upload.

[Actual desktop duplicate report capture](../assets/screenshots/sprite-duplicates.webp) · [Actual offline mobile duplicate report capture](../assets/screenshots/sprite-duplicates-mobile.webp).

For exact source-file raw decoded RGBA instead of browser processed pixels, the [CLI read-only duplicate report](./cli.md#exact-read-only-raw-sprite-duplicate-report) uses the corresponding raw source scope, preserving distinctions in hidden RGB at alpha zero.
