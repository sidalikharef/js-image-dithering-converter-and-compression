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

## Limits and supported PNG features

Inputs must be non-interlaced PNG: grayscale, RGB, grayscale+alpha or RGBA at 8 bits per channel, or indexed at 1/2/4/8 bits per pixel. PNG's standard row filters, PLTE and tRNS are supported. Animated PNG, 16-bit samples, interlacing, malformed chunks/CRC/compressed data and other image formats are rejected. Ancillary metadata (including color profiles, gamma, EXIF, text and physical resolution) is not interpreted or carried into the output; pixel values are processed directly as SDR RGB. Convert other inputs locally to 8-bit non-interlaced PNG first if needed.

Each source is capped at 32 MiB, 4 megapixels, 8,192 pixels per dimension and 128 million pixel/palette comparisons (pixel count × palette size). Each invocation processes at most 64 input files sequentially. Palette files use the editor's documented validation and size limits; only strict UTF-8 text is accepted. Output publication uses an exclusive hard link to a complete temporary file in the destination directory, so a filesystem supporting regular files and hard links is required. Paths are not recursively scanned and no remote URLs or network filesystem protocols are resolved by the CLI itself.

Run the tests with Node's built-in test runner:

    node --test tests/cli.test.mjs

