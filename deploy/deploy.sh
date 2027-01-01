#!/usr/bin/env bash
set -euo pipefail

# Idempotent DitherRune deployment for the existing sid-home server layout.
# Builds from main or an explicitly verified immutable SHA; syncs static roots,
# restarts the local container, and verifies both roots.
# Does NOT touch DNS, Cloudflare credentials, or unrelated services.

REPO_DIR="${REPO_DIR:-$HOME/projects/js-image-dithering-converter-and-compression}"
DEPLOY_ROOT="${DEPLOY_ROOT:-$HOME/night-1228}"
PORT="${DITHERRUNE_PORT:-17651}"
COMPOSE_PROJECT="${COMPOSE_PROJECT:-ditherrune}"
LEGACY_WWW="${LEGACY_WWW:-/var/www/ditterlab}"
EXPECTED_SHA="${EXPECTED_SHA:-}"

echo "== DitherRune deploy =="
cd "$REPO_DIR"
echo "repo: $(pwd)"
require_clean_checkout() {
  local status
  status=$(git status --porcelain --untracked-files=all)
  if [ -n "$status" ]; then
    echo "FAIL: deployment requires a clean checkout; preserve local changes in a separate worktree." >&2
    exit 1
  fi
}
require_clean_checkout
before=$(git rev-parse HEAD)
echo "before: $before"

if [ -n "$EXPECTED_SHA" ]; then
  if [[ ! "$EXPECTED_SHA" =~ ^[0-9a-f]{40}$ ]]; then
    echo "FAIL: EXPECTED_SHA must be a full, lowercase 40-character commit SHA." >&2
    exit 1
  fi
  if [ "$before" != "$EXPECTED_SHA" ]; then
    echo "FAIL: checkout HEAD ($before) differs from expected release ($EXPECTED_SHA)." >&2
    exit 1
  fi
  echo "Pinned checkout: $EXPECTED_SHA (no branch switch or pull)"
else
  git fetch origin --prune
  git checkout main
  git pull --ff-only origin main
fi
require_clean_checkout
release_sha=$(git rev-parse HEAD)
if [ -n "$EXPECTED_SHA" ] && [ "$release_sha" != "$EXPECTED_SHA" ]; then
  echo "FAIL: checkout changed from pinned release." >&2
  exit 1
fi
echo "after:  $release_sha"

npm ci --ignore-scripts
npm run check
npm test
npm run build

# Refuse deployment if anything changed the tracked/untracked source or HEAD
# during validation; generated ignored dist/ and node_modules/ are expected.
require_clean_checkout
if [ "$(git rev-parse HEAD)" != "$release_sha" ]; then
  echo "FAIL: checkout HEAD changed during validation." >&2
  exit 1
fi

# The generated revision-only marker must match the exact clean source before
# any backup/sync/restart. A tarball, dirty build or stale artifact fails closed.
expected_marker=$(printf '{"revision":"%s"}' "$release_sha")
for root in landing playground pages; do
  marker_path="$REPO_DIR/dist/$root/release.json"
  if [ ! -f "$marker_path" ] || [ "$(cat "$marker_path")" != "$expected_marker" ]; then
    echo "FAIL: built release marker for $root does not match $release_sha." >&2
    exit 1
  fi
done

ts=$(date +%Y%m%d-%H%M%S)
backup="$HOME/ditherrune-backups/$ts"
mkdir -p "$backup"
cp -a "$DEPLOY_ROOT/deploy" "$backup/deploy"
cp -a "$DEPLOY_ROOT/dist" "$backup/dist"
[ -d "$LEGACY_WWW" ] && cp -a "$LEGACY_WWW" "$backup/legacy-www"
echo "backup: $backup"

rsync -a --delete dist/ "$DEPLOY_ROOT/dist/"
rsync -a deploy/ "$DEPLOY_ROOT/deploy/"

cd "$DEPLOY_ROOT"
# A changed bind-mounted nginx.conf may keep the old inode/config in an
# existing container. Recreate only this explicitly named static service so
# the exact tested Nginx config is definitely loaded, never its dependencies.
if ! DITHERRUNE_PORT="$PORT" docker compose -p "$COMPOSE_PROJECT" -f deploy/compose.yml up -d --no-deps --force-recreate ditherrune; then
  echo "FAIL: DitherRune service recreation failed. Backup: $backup" >&2
  exit 1
fi

sleep 2
for host in ditherrune.sidalikharef.cc ditherrune-playground.sidalikharef.cc ditterlab.sidalikharef.cc ditterlab-playground.sidalikharef.cc; do
  code=$(curl -sS -o /dev/null -w "%{http_code}" -H "Host: $host" "http://127.0.0.1:${PORT}/" || true)
  echo "health $host => $code"
  [ "$code" = "200" ] || { echo "FAIL: $host"; exit 1; }
done
# Read the complete response before checking its contents; grep -q in a
# curl pipeline can exit early and make curl fail with SIGPIPE under pipefail.
landing_html=$(curl -fsS -H "Host: ditherrune.sidalikharef.cc" "http://127.0.0.1:${PORT}/")
playground_html=$(curl -fsS -H "Host: ditherrune-playground.sidalikharef.cc" "http://127.0.0.1:${PORT}/")
grep -q "DitherRune" <<< "$landing_html"
grep -q "DitherRune Playground" <<< "$playground_html"
grep -q 'studio-library-grid' <<< "$landing_html"
grep -q 'toolLauncherOpen' <<< "$playground_html"
launcher_module=$(curl -fsS -H "Host: ditherrune-playground.sidalikharef.cc" "http://127.0.0.1:${PORT}/src/editor/tool-launcher.mjs")
manifest=$(curl -fsS -H "Host: ditherrune-playground.sidalikharef.cc" "http://127.0.0.1:${PORT}/manifest.webmanifest")
worker=$(curl -fsS -H "Host: ditherrune-playground.sidalikharef.cc" "http://127.0.0.1:${PORT}/service-worker.js")
grep -q 'export const TOOL_GROUPS' <<< "$launcher_module"
grep -q 'DitherRune Studio' <<< "$manifest"
grep -q 'src/editor/tool-launcher.mjs' <<< "$worker"
# Check the marker bytes and the actual response's media/cache policy in the
# same local canonical request. Header names and directives are case-insensitive.
# Only a final HTTP header block counts; exact no-store token, not a substring.
marker_headers=$(mktemp)
trap 'rm -f -- "$marker_headers"' EXIT
marker_header_policy() {
  awk '
    { sub(/\r$/, ""); line=tolower($0) }
    line ~ /^http\// { json=0; badtype=0; nostore=0 }
    line ~ /^content-type:[[:space:]]*/ {
      sub(/^content-type:[[:space:]]*/, "", line); sub(/;.*/, "", line)
      gsub(/^[[:space:]]+|[[:space:]]+$/, "", line)
      if (line=="application/json") json=1; else badtype=1
    }
    line ~ /^cache-control:[[:space:]]*/ {
      sub(/^cache-control:[[:space:]]*/, "", line); n=split(line, directives, ",")
      for (i=1;i<=n;i++) {
        gsub(/^[[:space:]]+|[[:space:]]+$/, "", directives[i])
        if (directives[i]=="no-store") nostore=1
      }
    }
    END { exit !(json && !badtype && nostore) }
  ' "$1"
}
for host in ditherrune.sidalikharef.cc ditherrune-playground.sidalikharef.cc; do
  if ! served_marker=$(curl -fsS -D "$marker_headers" -H 'Cache-Control: no-cache' -H "Host: $host" "http://127.0.0.1:${PORT}/release.json"); then
    echo "FAIL: could not read $host release marker. Backup: $backup" >&2
    exit 1
  fi
  if [ "$served_marker" != "$expected_marker" ]; then
    echo "FAIL: $host served a release marker other than $release_sha. Backup: $backup" >&2
    exit 1
  fi
  if ! marker_header_policy "$marker_headers"; then
    echo "FAIL: $host release marker needs application/json and Cache-Control: no-store. Backup: $backup" >&2
    exit 1
  fi
  echo "verified release $host => $release_sha (JSON; no-store)"
done
echo "OK: local container verified"

# Optional: sync legacy static dir only if it exists and is writable.
if [ -d "$LEGACY_WWW" ] && [ -w "$LEGACY_WWW" ]; then
  rsync -a --delete dist/landing/ "$LEGACY_WWW/"
  echo "legacy www synced: $LEGACY_WWW"
else
  echo "legacy www skipped (missing or not writable): $LEGACY_WWW"
fi

echo "deploy complete $release_sha"
