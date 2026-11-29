#!/usr/bin/env bash
# SwiftPOS Pro — Local Server start (Linux / Mac)
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js nahi mila. Pehle https://nodejs.org se Node 18+ install karo, phir dobara chalao."
  exit 1
fi
PORT="${PORT:-8787}" node server/server.cjs
