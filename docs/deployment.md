# DitherRune deployment

Production topology:

| Host | Static root | Entry |
|---|---|---|
| `https://ditherrune.sidalikharef.cc/` | `dist/landing` | Marketing and real sample demo |
| `https://ditherrune-playground.sidalikharef.cc/` | `dist/playground` | Editor at root, `/?sample=1` |
| New landing `/editor.html` | `dist/landing/editor.html` | Working legacy editor with opt-in new playground link |
| Playground `/editor.html` | `dist/playground/editor.html` | Working compatibility alias |
| Former `ditterlab.sidalikharef.cc` and `ditterlab-playground.sidalikharef.cc` | Corresponding static roots | Optional compatibility aliases; no automatic redirect or data migration |
| GitHub Pages source/fallback | repository source or `dist/pages` | Same-origin landing and `editor.html?sample=1` |

Both production roots are complete static copies (assets, editor engine, native ES module workers), so no CORS configuration, backend, login, credentials, shared cookies, or external runtime dependencies are required. The legacy editor intentionally remains at its old origin: no silent redirection or browser-data migration. Browser storage is scoped to each origin. Users can export/import presets or custom palettes and explicitly save a `.drune` project file with the source image and settings, then reopen it on another origin. No images or storage records are transferred automatically. The sample link contains only a boolean `sample=1`, not private data. Keep the same hostname and scheme to retain stored preferences on each origin. The repository path and relative asset paths remain unchanged. The new canonical hostnames replace the old DitherLab branding. The supplied Nginx configuration accepts the old hosts as aliases; preserve their existing Cloudflare routes if desired for browser data continuity, but route the two new hosts explicitly. Do not redirect an old editor origin before users have exported any stored presets or palettes.

## Build and check

```sh
npm ci
npm run check
npm test
npm run build
npx playwright install chromium  # if a suitable browser is not installed
npm run test:browser
```

Alternatively, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/absolute/path/to/chromium` for testing. The distribution builder deliberately excludes development dependencies, tests, Git metadata and documentation. It regenerates only ignored `dist/` under this checkout.

## Offline editor delivery

The build generates each static root’s manifest and content-versioned service worker. Serve over HTTPS (localhost is sufficient for testing), return the correct JavaScript and manifest MIME types, and do not cache the service-worker script at the CDN. Do not rewrite asset errors to HTML. The offline install verifies every shell asset against its build digest before activation. No user files enter the service-worker cache. Test disconnect/reload and export on the installed editor before announcing offline availability.

## Deploy to an existing SSH server

Use the actual approved branch and deployed SHA, not a guessed branch or root folder. Discover the existing DitherRune project/tunnel and examine compose/port bindings, Nginx config, and Cloudflare hostname routes read-only first. No current server path or port has been verified in this repository. Do not remove or repoint an existing hostname until both new static roots and compatibility path checks pass.

A single static server may serve two virtual hosts. An optional Docker Compose and Nginx configuration is supplied in [deploy](../deploy/) and requires a deliberately selected available loopback port. Choose it only after verifying conflicts (e.g. `ss -lnt`); preserve existing tunnel/other services. If the existing server can serve both roots, reuse that instead of installing a parallel stack.

```sh
# On the intended deployment checkout with Docker Compose available:
# Set DITHERRUNE_PORT to an actually unoccupied approved local port.
export DITHERRUNE_PORT='<FREE_LOOPBACK_PORT>'
docker compose -f deploy/compose.yml config
docker compose -f deploy/compose.yml up -d
docker compose -f deploy/compose.yml ps
# Verify specific hosts using Host headers before touching any ingress:
curl -fsS -H 'Host: ditherrune.sidalikharef.cc' "http://127.0.0.1:$DITHERRUNE_PORT/" | grep 'Every pixel,'
curl -fsS -H 'Host: ditherrune-playground.sidalikharef.cc' "http://127.0.0.1:$DITHERRUNE_PORT/"
curl -fsS -H 'Host: ditherrune.sidalikharef.cc' "http://127.0.0.1:$DITHERRUNE_PORT/editor.html?sample=1"
curl -fsS -H 'Host: ditherrune-playground.sidalikharef.cc' "http://127.0.0.1:$DITHERRUNE_PORT/src/workers/image-worker.mjs"
```

Check JavaScript module MIME type (including `.mjs`), PNG assets, and actual browser processing from the built directories. Configure each approved Cloudflare Tunnel public hostname to the chosen loopback origin with its specific Host header preserved. Keep default unknown-host response 404. If adding a route requires account access or conflict resolution, stop and report the exact action required. Do not enable unrelated paid settings, origin exposure, blanket authentication, or alter other DNS/Cloudflare routes.

### Rebuild both production roots together

The existing `deploy/deploy.sh` is intended only for the owner’s already configured
server; check its deployment paths and loopback port against the running stack first.
From a clean checkout of the repository on that server, either use the existing
main-update workflow below, or prefer the pinned workflow for an already
verified CI-green release. Neither mode accepts dirty source files.

```sh
git fetch origin
git switch main
git pull --ff-only
REPO_DIR="$PWD" DEPLOY_ROOT="/path/to/existing/deployment" \
  DITHERRUNE_PORT="<existing-loopback-port>" bash deploy/deploy.sh
```

For an exact release, first fetch the approved commit and use a new detached
worktree rather than replacing local changes or moving the production branch:

```bash
# From the existing repository; replace these values with verified server values.
SHA='<FULL_CI_VERIFIED_COMMIT_SHA>'
git fetch origin main
git cat-file -e "$SHA^{commit}"
RELEASE="$HOME/ditherrune-release-${SHA:0:8}"
git worktree add --detach "$RELEASE" "$SHA"
cd "$RELEASE"
EXPECTED_SHA="$SHA" REPO_DIR="$PWD" DEPLOY_ROOT="/path/to/existing/deployment" \
  DITHERRUNE_PORT="<existing-loopback-port>" bash deploy/deploy.sh
```

`EXPECTED_SHA` requires a full lowercase 40-character commit matching the clean
checkout. It deliberately does not fetch, check out main, or pull a newer commit.
If HEAD or source changes while validation runs, the script fails before syncing
or restarting any container. The default main-update workflow remains compatible.

Every generated root includes an unsigned revision-only `release.json` containing the exact clean checkout Git SHA; a dirty checkout or source archive emits `{"revision":null}` rather than falsely claiming an exact commit. No paths, dates, credentials or signed provenance claims. The marker is not cached by the editor PWA. The deployment script checks all generated marker files before sync/restart, then recreates only the explicitly named `ditherrune` Compose service with `up -d --no-deps --force-recreate ditherrune`. This ensures a changed bind-mounted Nginx configuration is reloaded; an ordinary `up -d` can leave an unchanged running container on the old configuration. It then reads each canonical landing and Playground marker via its distinct Host route, checking exact response bytes, `Content-Type: application/json` (optional parameters accepted), and the exact `Cache-Control: no-store` directive in the same response. A failure reports the existing backup and stops before optional legacy sync. Check both public HTTPS `/release.json` URLs and their JSON/no-store headers after deployment.

The owner-facing environment defaults are `REPO_DIR=$HOME/projects/js-image-dithering-converter-and-compression`, `DEPLOY_ROOT=$HOME/night-1228`, `DITHERRUNE_PORT=17651`, `COMPOSE_PROJECT=ditherrune`, and `LEGACY_WWW=/var/www/ditterlab`. They are defaults, not verified live server facts. Inspect the actual existing container/Compose project, loopback binding, mounts, checkout and tunnel before using them. The optional legacy directory is synced only when present and writable; explicitly select a verified nonexistent path to skip it if that is not part of the approved release scope. The printed `$HOME/ditherrune-backups/<timestamp>` contains the prior `deploy/`, `dist/`, and legacy directory if it existed. It is never automatically restored.

This checks the entire unit suite, regenerates both landing and Playground from
the same commit, backs up the existing static roots and config, and verifies
both host-header routes, current studio library HTML, launcher module, manifest, offline worker and exact served release revision. No Node CLI tooling is served to the browser; it remains
a local repository tool. Verify both public HTTPS origins afterward. The script
does not update Cloudflare or unrelated services.

## Production acceptance & rollback

1. Verify HTTPS for both domains; landing buttons target the Playground root, sample opens with `?sample=1`, and logo returns to the landing. Test the same-domain fallback at the old editor path.
2. Open sample, change palette/algorithm, compare, export at least PNG/WebP and batch ZIP. Open the Tools launcher, check all 29 actual routes (23 dialogs, 2 file choosers, 2 preview toggles and 2 downloads), and verify the [320px offline editor regression](../assets/screenshots/release-audit-mobile-offline.webp). Confirm image processing uses only local browser resources; test browser worker/module requests, mobile width, reduced motion.
3. Verify existing saved presets/palettes on the legacy origin. Verify new origin starts independently with no data sharing. Verify the DitherRune Discord link points to the approved invite, and the editor help dialog opens that link in a separate tab. Invite expires January 27, 2027; replace it with a new owner-approved DitherRune invite when needed.
4. Record exact SHA, actual server root/port, container health and both URLs. Keep previous deployment artifacts and configuration for rollback. Compare public marker bodies with the expected exact SHA and inspect both response headers (`curl -fsSI -H 'Cache-Control: no-cache' "https://$host/release.json"`). Do not announce success unless revision, JSON/no-store policy and browser verification pass.

If a deploy or smoke check fails, stop and retain the exact printed backup path. To roll back **only this deployment**, verify the selected old backup and actual existing roots before synchronizing its `dist/` and `deploy/` contents back, then recreate only the named DitherRune service with `DITHERRUNE_PORT="$DITHERRUNE_PORT" docker compose -p "$COMPOSE_PROJECT" -f "$DEPLOY_ROOT/deploy/compose.yml" up -d --no-deps --force-recreate ditherrune`. If optional legacy sync actually occurred, restore its corresponding `legacy-www/` only from that same backup to the verified legacy path. Do not restore or remove unrelated files/containers/volumes. Verify previous revision and browser behavior; an older pre-marker release may not have `release.json`.

No DNS or tunnel changes are performed by the builder. The current live deployment is untouched until the owner explicitly approves deployment.
