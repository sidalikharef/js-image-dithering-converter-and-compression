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
