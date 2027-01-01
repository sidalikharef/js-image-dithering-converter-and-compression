# Simultaneous palette swap

Open **Simultaneous palette swap** from Pixel tools or the Color studio group in the searchable Tools launcher. Choose 1–16 exact source/replacement RGB pairs, using typed six-digit hex, a browser color picker, or current palette candidate suggestions. Candidate colors are not claims of actual occurrence: matches are measured on the **full-resolution processed result**, not the reduced preview or original encoded file.

Each original RGB may appear once; replacements may repeat, and a source cannot replace itself. The rules all read original visible RGB values, so A → B and B → C never cascade (an original A becomes B, not C). Only alpha > 0 pixels match; exact alpha bytes, alpha-zero browser-read RGB, and unmatched pixels remain unchanged. Source decode and processed Canvas may normalize original hidden RGB or color profiles; no claim is made about raw original encoded bytes.

Build an explicit local preview to measure per-rule exact matches, partial-alpha matches and unmatched rules. The separate regular lossless RGBA PNG has the same dimensions as the full processed source, with no indexed 256-color limit. Source and output are bounded to 4 MP / 8,192 px per side, and exact PNG requires local deflate support. If there are no matches, no replacement PNG is generated; the match report remains available. A browser without deflate can still measure/report and display the result, without falsely claiming PNG encoding.

The versioned `palette-swap-processed-rgba` JSON stores source dimensions, original/replacement RGB rules in the chosen order and exact match/partial counts, total matched/partial/unchanged pixel counts and unmatched rule count. Download PNG or report explicitly. Rule changes clear any previous result; source/settings changes close and invalidate an open snapshot; cancel discards unfinished work. No current palette, history, project, source, or normal export is changed.

### Portable rule presets

Use **Export rules JSON** to download only the current valid rules in a deterministic version 1 preset, without any source image, dimensions, match counts or report. Import a local `.json` preset (maximum 64 KiB UTF-8) to review its exact original → replacement colors before explicitly replacing the current rule table. Cancelling the review leaves the current rules and any measured result intact. Replacing the table invalidates the previous result; build a new preview explicitly. No preset is auto-applied to an image. These rules-only presets use the same strict schema as the [CLI](./cli.md#simultaneous-raw-rgb-palette-swap-and-read-only-map). A measured match report is not a rules-only preset.

[Actual desktop review capture](../assets/screenshots/swap-preset-review.webp) · [Actual offline mobile review capture](../assets/screenshots/swap-preset-review-mobile.webp).
