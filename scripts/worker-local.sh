#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/../backend"

if [ ! -f .env.worker ]; then
  cp .env.worker.example .env.worker
  echo "Edite backend/.env.worker com STAGE e URLs do ambiente desejado."
  exit 1
fi

if ! command -v npm >/dev/null 2>&1; then
  NODE_BIN="$(ls -d "$HOME"/.nvm/versions/node/*/bin 2>/dev/null | tail -1 || true)"
  if [ -n "$NODE_BIN" ]; then
    export PATH="$NODE_BIN:$PATH"
  fi
fi

if ! command -v npm >/dev/null 2>&1; then
  echo "npm não encontrado. Instale Node.js 20+ ou ajuste o PATH."
  exit 1
fi

if command -v caffeinate >/dev/null 2>&1; then
  exec caffeinate -ims npm run worker:daemon:env
fi

exec npm run worker:daemon:env
