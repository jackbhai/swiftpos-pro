#!/usr/bin/env bash
# Production web build (repo root ki dist/) ko desktop pack ke app/ me copy
# karta hai + icon taiyaar karta hai. App source ko haath nahi lagata.
set -euo pipefail
HERE="$(cd "$(dirname "$0")/.." && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
if [ ! -f "$ROOT/dist/index.html" ]; then
  echo "dist/ nahi hai — pehle repo root me: npm run build" >&2; exit 1
fi
rm -rf "$HERE/app"
mkdir -p "$HERE/app" "$HERE/build"
cp -r "$ROOT/dist/." "$HERE/app/"
cp "$ROOT/public/icons/icon-512.png" "$HERE/build/icon.png"
echo "✓ app/ taiyaar ($(du -sh "$HERE/app" | cut -f1)) + build/icon.png"
