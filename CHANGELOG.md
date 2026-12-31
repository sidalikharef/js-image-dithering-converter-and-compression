# Changelog

## Unreleased

- Batch conversion now measures only completed-file savings, snapshots JPEG backgrounds with each queued item, provides accessible remove/clear controls to release finished results, and decodes files only when bounded processing slots start. Shared named presets now apply the intended monochrome mode or color distance method consistently in single-image and batch exports.

- Full-resolution exports capture the requested target size up front, keep multi-dot filenames and safe printable suffixes, and download successfully even when an optional original-size comparison cannot be encoded.

- Added an opt-in preview pixel inspector with paired original/output hex and alpha, pointer and keyboard navigation, explicit clipboard image paste, and canvas drop. Corrected the comparison direction, keyboard and hold-original interaction, and removed raw pointer debug logging.

- Redesigned the website and Playground around a premium graphite and acid-lime pixel-studio identity, with a working local live preview, actual editor captures, honest creator workflows, and the local Node CLI example.

- Added full-resolution sprite-sheet slicing with offsets and spacing, complete transparent PNG frames, ZIP download and coordinate manifest.
- Added a dependency-free, local Node CLI for deterministic batch PNG dithering with built-in/custom palettes and RGBA or indexed output.
- Joint deployment now runs the complete unit suite before copying both static roots.

- Added a non-destructive tile inspector with repeated texture preview, boundary guides, and exact visible RGBA edge-match counts.

- Added installable offline studio for built editor roots, version-verified static caching, and local-only editing/export.

- Added non-destructive crop with aspect presets, precise resize controls and undo/redo.
- Added true indexed PNG export with exact palette entries, support for transparent and partially transparent entries when representable, and explicit limits/errors.
- Added GPL, HEX/TXT and static CSS palette interchange while preserving versioned JSON support.
- Added versioned offline `.drune` project files containing the original raster image and editable settings. Explicit save/open only; no auto-upload or cloud storage.

- Changed canonical website and Playground hostnames to the new DitherRune domains, preserved old-host aliases and existing editor storage keys, and removed the visible legacy editor label.

- Added the founder and maintainer contact details and official DitherRune community invitation to the landing page, README and editor help.
- Added contribution and responsible vulnerability reporting guidance; clarified development-only tooling and deployment checks.

## Existing baseline

- DitherRune branding and separate static landing/playground deployment targets, retaining the legacy editor URL.
- Nine monochrome and full-color algorithms, local palettes and extraction, browser workers, editor adjustments, batch conversion, and format-aware export.
- Historical screenshots reflect earlier branding; updated captures await maintainer review.

This changelog records the current source baseline, not a claim of a newly published release or completed production deployment. See Git history for earlier changes and the README for the future roadmap.
