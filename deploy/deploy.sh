#!/usr/bin/env bash
set -euo pipefail

# Idempotent DitherRune deployment for the existing sid-home server layout.
# Builds from main, syncs static roots, restarts the local container, verifies.
# Does NOT touch DNS, Cloudflare credentials, or unrelated services.

REPO_DIR="${REPO_DIR:-$HOME/projects/js-image-dithering-converter-and-compression}"
DEPLOY_ROOT="${DEPLOY_ROOT:-$HOME/night-1228}"
PORT="${DITHERRUNE_PORT:-17651}"
COMPOSE_PROJECT="${COMPOSE_PROJECT:-ditherrune}"
LEGACY_WWW="${LEGACY_WWW:-/var/www/ditterlab}"

echo "== DitherRune deploy =="
cd "$REPO_DIR"
echo "repo: $(pwd)"
echo "before: $(git rev-parse --short HEAD)"

git fetch origin --prune
git checkout main
git pull --ff-only origin main
echo "after:  $(git rev-parse --short HEAD)"

npm ci --ignore-scripts
npm run check
npm test
npm run build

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
DITHERRUNE_PORT="$PORT" docker compose -p "$COMPOSE_PROJECT" -f deploy/compose.yml up -d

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
echo "OK: local container verified"

# Optional: sync legacy static dir only if it exists and is writable.
if [ -d "$LEGACY_WWW" ] && [ -w "$LEGACY_WWW" ]; then
  rsync -a --delete dist/landing/ "$LEGACY_WWW/"
  echo "legacy www synced: $LEGACY_WWW"
else
  echo "legacy www skipped (missing or not writable): $LEGACY_WWW"
fi

echo "deploy complete $(git -C "$REPO_DIR" rev-parse --short HEAD)"
