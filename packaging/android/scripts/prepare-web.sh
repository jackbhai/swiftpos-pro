#!/usr/bin/env bash
# Production dist ki COPY banakar packaged web/ taiyaar karta hai:
#   - dist → web/
#   - update-check.js + pack-version.json SIRF is copy me
#   - copy ki index.html me update-check script tag (asal site ki
#     index.html/dist ko haath nahi lagta — kaam copy par hota hai)
set -euo pipefail
HERE="$(cd "$(dirname "$0")/.." && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
if [ ! -f "$ROOT/dist/index.html" ]; then
  echo "dist/ nahi hai — pehle repo root me: npm run build" >&2; exit 1
fi
VERSION="$(node -p "require('$ROOT/package.json').version")"
rm -rf "$HERE/web"
mkdir -p "$HERE/web"
cp -r "$ROOT/dist/." "$HERE/web/"
cp "$HERE/assets/update-check.js" "$HERE/web/update-check.js"
printf '{ "version": "%s", "packaged": "android" }\n' "$VERSION" > "$HERE/web/pack-version.json"
# copy ki index.html me script jodo (sirf packaged copy me)
sed -i 's|</body>|<script src="./update-check.js" defer></script></body>|' "$HERE/web/index.html"
grep -q "update-check.js" "$HERE/web/index.html" || { echo "index.html patch fail" >&2; exit 1; }
echo "✓ web/ taiyaar (packaged copy, version $VERSION)"
