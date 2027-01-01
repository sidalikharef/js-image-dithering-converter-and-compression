# Animation to sprite sheet

Open **Pixel tools → Animation to sprite sheet** from the local editor. Choose
one actual animated PNG (APNG) or GIF file. The tool requires the browser's
ImageDecoder API; it reports available PNG/GIF decoder support and confirms
each chosen file is actually animated. Static PNG and static GIF files are
rejected. Other image formats and video/audio are not converted by this tool.

The file structure is checked before a decoder is allocated, and an animation
with a valid frame count and canvas dimensions must be confirmed by the
browser. Choose the desired number of columns or **Fit sheet layout**. Press
**Build sheet** to decode frames sequentially, including the browser's
compositing/disposal behavior, and place each complete frame into its own
full-size cell without rescaling, cropping, applying editor dithering or
trimming. Remaining cells are transparent. The preview may be scaled for
display only.

Download `animation-sheet.png` or a ZIP containing that PNG plus
`animation.json`. The sheet never replaces the main editor image, and selecting
a file does not automatically build, play or download anything. Use ordinary
Import if you want to edit the completed sheet. Files and results stay only in
the current editor session until cleared; no external upload occurs.

## Limits and compatibility

- APNG/GIF files at most 16 MiB, 2–128 frames.
- Full composited frame dimensions at most 1,024 pixels per side and 16 million
  total decoded frame pixels.
- Exact sheet dimensions at most 4,096 px per side and 16 million output pixels;
  output PNG/ZIP at most 64 MiB.
- The tool requires a capable local ImageDecoder API. Decoder support for a
  particular format is checked and animated track/frame count confirmed.
  Normal static PNG import and other export tools remain available if this
  feature is unsupported.

Conversion is cancellable. Each decoded VideoFrame is closed before the next
frame; the decoder is released before PNG encoding, and the full sheet canvas
is released after a bounded display preview is made.

## Timing and placement manifest

`animation.json` has `schemaVersion: 1` and
`type: "ditherrune-animation-sheet"`. It is separate from sprite-slicer v1/v2,
fixed-cell atlas and APNG export formats.

- `source`: safe local filename, APNG/GIF format and media type, complete
  composited frame dimensions and count.
- `timing`: `source: "browser ImageDecoder"`, `unit: "microseconds"`,
  `loopKnown`, `infinite`, reported finite `repetitionCount` and derived
  `plays` (one initial play plus finite repetitions). Infinite or unreported
  counts are recorded as null with explicit flags.
- `sheet` and `grid`: PNG filename, sheet dimensions, columns/rows, original
  frame width/height and unused cells.
- `frames`: one-based index, zero-based row and column, exact complete-frame
  rectangle (`x`, `y`, `width`, `height`), browser-reported
  `durationMicroseconds` and `timestampMicroseconds` (null if unavailable).

All coordinates refer to the top-left of the output PNG. Extract each
rectangle without rescaling to reconstruct its decoded RGBA frame, including
partial alpha for APNG or transparent composited GIF pixels. The timeline
metadata is the browser decoder's reported timing, not an independent parser
of raw animation delays; some browsers normalize delays or loop handling.
Missing values are not invented. No animation is autoplayed by the tool.

References: [W3C PNG specification](https://www.w3.org/TR/png-3/) and
[GIF89a specification](https://www.w3.org/Graphics/GIF/spec-gif89a.txt).

The tiny original QA APNG/GIF fixtures under `tests/fixtures/animations` can
optionally be regenerated with their local Pillow script. Pillow is not a
runtime or test dependency.
