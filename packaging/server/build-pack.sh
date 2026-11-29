#!/usr/bin/env bash
# SwiftPOS Local Server pack assemble karta hai:
#   packaging/server/dist-pack/SwiftPOS-Server/  (app + server + scripts + README + VERSION)
# Aur ho sake to usi folder ka .zip bhi.
# NOTE: ye script sirf dist/ (production build output) ko COPY karti hai —
# app ke source ko haath nahi lagati.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
PACK="$ROOT/packaging/server"
OUT="$PACK/dist-pack/SwiftPOS-Server"

cd "$ROOT"
echo "→ Web build (npm run build)…"
npm run build >/dev/null

VERSION="$(node -p "require('$ROOT/package.json').version")"
HASH="$(git -C "$ROOT" rev-parse --short HEAD 2>/dev/null || echo nogit)"

rm -rf "$PACK/dist-pack"
mkdir -p "$OUT/server" "$OUT/app"
cp "$PACK/server.cjs" "$OUT/server/server.cjs"
cp "$PACK/start.sh" "$PACK/start.bat" "$PACK/README.md" "$OUT/"
cp -r "$ROOT/dist/." "$OUT/app/"
echo "$VERSION+$HASH" > "$OUT/VERSION"
chmod +x "$OUT/start.sh"
echo "✓ Pack taiyaar: $OUT (version $VERSION+$HASH)"

if command -v zip >/dev/null 2>&1; then
  (cd "$PACK/dist-pack" && zip -qr "SwiftPOS-Server-$VERSION.zip" SwiftPOS-Server)
  echo "✓ ZIP: $PACK/dist-pack/SwiftPOS-Server-$VERSION.zip"
fi
