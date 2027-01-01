# Nine-slice UI texture

Open **Nine-slice UI texture** from the editor's Pixel tools or the searchable Tools launcher. It is a local, non-destructive workflow for pixel-art UI borders, buttons, panels and windows. It takes a snapshot of the full-resolution processed output, not the reduced editor preview or original encoded file.

1. Choose integer left, right, top and bottom fixed margins. Zero is valid. Opposite margin sums must be strictly less than the source and target dimension.
2. Enter target width and height. Both source and target must have at least one center pixel per axis and fit 8,192 px per side and 4 million pixels.
3. Build an actual local result. The display comparison shows the processed base and target; optionally show slice boundaries. The guides and display scaling are never exported. Cancel discards an incomplete result.
4. Download the separate lossless RGBA PNG or versioned geometry JSON. This never replaces the source, changes editor/history/project settings, or triggers normal export.

## Pixel mapping

For one axis of source extent S, target extent T, fixed leading margin L and trailing margin R, destination pixel index d maps to source index:
- d, if d < L;
- S - (T - d), if d ≥ T - R;
- L + floor(((d - L) + 0.5) × (S - L - R) / (T - L - R)), otherwise.

The two axes are independent, so all corners stay fixed, the edge strips stretch only along their central axis and the center scales in both axes. The operation copies each sampled browser-read processed RGBA tuple exactly (including alpha); there is no smoothing, re-dithering, alpha flattening or palette quantization. PNG type 6 uses local deflate encoding without a second canvas re-encoding. Browser decode/processed Canvas sampling can itself normalize raw source pixels and color profiles, so this does not claim preservation of hidden RGB from the original file. If local CompressionStream is unavailable, exact PNG generation is disabled rather than silently falling back.

## Geometry JSON

The separate schemaVersion 1, scope `nine-slice-processed-rgba` manifest records processed source size, target size, margins and all nine source/target rectangles, in row-major region order. Rectangles are zero-based integer pixel edges, top-left origin, right/bottom exclusive; a region may have zero width or height when a fixed margin is zero. Fixed margins are unchanged in the target. The manifest is engine-neutral; it does not claim game-engine-native nine-patch import.
