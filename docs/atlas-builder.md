# Fixed-cell sprite atlas builder

Open **Pixel tools → Build sprite atlas** from the local editor, even without an
image loaded. Choose individual static PNG sprite files and put them into the
desired order. Files are validated locally before decoding; animated PNGs are
not accepted in this tool. Use the separate sprite animation/APNG workflow for
animated exports.

Choose the fixed cell width and height, number of columns, optional gap
between cells and outer padding, and center or top-left placement. **Fit cells
to largest sprite** gives a starting layout. No sprite is resized, cropped, or
automatically rotated. Oversized sprites are rejected with a message to use
larger cells. Unoccupied cells, padding and the area surrounding each smaller
sprite remain transparent.

Press **Build atlas** to decode the files sequentially and draw each decoded
sprite at exact integer coordinates. The preview may be scaled for display;
the exported PNG retains its exact sheet dimensions. Optional solid occupied-cell and dashed unused-cell guides are display-only and never drawn into the exported PNG. Download either
`atlas.png` or `ditherrune-atlas.zip` containing `atlas.png` and `atlas.json`.
The builder never changes the main editor source. Import the output PNG
separately if you want to edit or slice it. The list and result remain only in
the current editor session until cleared; no original files are deleted,
uploaded or persisted. Work can be cancelled.

## Limits

- 1–64 static PNGs, 8 MiB per file and 32 MiB total input.
- Maximum 2,048 px per sprite/cell side, 16 million total input pixels.
- Maximum 4,096 px per atlas side, 16 million output pixels and 64 MiB output.
- Gap and outer padding each 0–128 pixels, integer geometry only.

The PNG header is validated before bitmap decoding. The builder keeps one
decoded source bitmap at a time and releases the full sheet canvas after
encoding and creating a bounded preview.

## Atlas manifest (distinct from the sprite-slicer v1/v2 manifests)

`atlas.json` has `schemaVersion: 1` and
`type: "ditherrune-fixed-cell-atlas"`. The `atlas` object gives filename and
dimensions; `grid` provides columns, rows, cell dimensions, gap, padding,
alignment and unused cell count. Every `sprites` entry contains a unique
ID/name, sanitized source name, one-based index, zero-based row/column,
original cell rectangle and exact decoded-image rectangle in atlas
coordinates.

Example placement for an 8×8 cell with a 5×3 sprite, center alignment:

```json
{
  "id": "sprite-0001",
  "name": "leaf.png",
  "sourceName": "leaf.png",
  "index": 1,
  "row": 0,
  "column": 0,
  "cell": { "x": 1, "y": 1, "width": 8, "height": 8 },
  "rect": { "x": 2, "y": 3, "width": 5, "height": 3 }
}
```

All coordinates are zero-based from the top-left; extract `rect` without
rescaling to recover the decoded sprite pixels (including partial alpha).
Duplicate filenames become deterministic unique names (such as
`leaf (2).png`) in the manifest, without modifying source files. This is a
simple fixed-cell atlas, not a packed/rotated engine-specific atlas.
