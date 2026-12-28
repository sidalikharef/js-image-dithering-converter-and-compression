# Contributing to DitherRune

Report bugs or propose a focused change in [GitHub issues](https://github.com/sidalikharef/js-image-dithering-converter-and-compression/issues). The [DitherRune Discord](https://discord.gg/FRwW8tH4k) is available for discussion. Keep sensitive images, credentials and private files out of reports. Use the repository sample artwork or a minimal synthetic fixture.

## Local development

Clone this repository, install Node.js and the development dependencies, and run:

```sh
npm ci
npm run check
npm test
npm run build
npx playwright install chromium
npm run test:browser
```

Serve the source locally using `python3 -m http.server 8000 --bind 127.0.0.1`. The landing is at `http://127.0.0.1:8000/` and editor at `/editor.html`. A static build places the landing, playground and Pages fallback in `dist/`; see [deployment](docs/deployment.md).

Keep processing local; do not introduce image uploads, hidden tracking, or external runtime dependencies. Add deterministic tests for engine changes, document any new limitations and verify real browser behavior for UI changes. Preserve existing storage keys and legacy URLs. Submit a focused pull request describing changes, tests and remaining limitations; avoid unlicensed imagery or generated screenshots presented as actual app output.

Respect the [MIT license](LICENSE) and existing notices. Report potential vulnerabilities privately following [SECURITY.md](SECURITY.md).
