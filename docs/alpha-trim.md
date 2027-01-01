# Trim transparent edges

Open **Trim transparent edges** from Pixel tools or the searchable Tools launcher. Build an explicit preview of the minimum integer bounding rectangle containing every pixel with nonzero alpha in the current full-resolution processed image. The editor preview may be smaller than the full output; this tool renders the full processed result for the measurement.

- Alpha **1–255** all counts as content; there is no threshold or destructive alpha change.
- The output is a separate, true lossless RGBA PNG encoded directly from the browser-read processed crop bytes, preserving all pixels inside the rectangle (including transparent interior pixels and partial alpha). Display-only bounds and scaling never appear in the PNG.
- Both source/output fit 4 MP and 8,192 px per side. Local deflate support is required for exact PNG encoding. Cancel discards an incomplete result; a source/settings change invalidates and closes the local result.
- A fully transparent source has no content rectangle. The separate PNG is a canonical **1 × 1 transparent black** placeholder, not an invented content area. Zero alpha outside a removed rectangle is reconstructed as transparent; hidden RGB outside the omitted rectangle is not retained. Browser decode and processed Canvas may already normalize original file hidden RGB, color profile and premultiplied samples.
- Fully opaque images and images with nonzero alpha reaching every edge have identity bounds. There is no source replacement, project/history mutation or change to sprite ZIP/optional trim v2.

## Separate reconstruction metadata

Download **Bounds JSON** explicitly after building a result. Schema version 1, scope `alpha-bounds-processed-rgba`, records original processed source dimensions, the content rectangle (or null), actual stored PNG dimensions, zero-based source offset (or null) and an explicit empty flag. Coordinates are integer pixel edges, top-left origin with right/bottom exclusive. To reconstruct visible original content, place the trimmed PNG at the recorded offset on a transparent canvas with the source dimensions; for an empty result, use a transparent canvas without placing content. This is engine-neutral geometry, not an importer for a specific game engine.
