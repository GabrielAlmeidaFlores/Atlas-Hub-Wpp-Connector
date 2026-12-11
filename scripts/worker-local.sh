#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/../backend"

if [ ! -f .env.worker ]; then
  cp .env.worker.example .env.worker
  echo "Edite backend/.env.worker com STAGE e URLs do ambiente desejado."
  exit 1
fi

if [ -z "${AWS_PROFILE:-}" ]; then
  export AWS_PROFILE=default
fi

if command -v caffeinate >/dev/null 2>&1; then
  exec caffeinate -dimsu npm run worker:daemon:env
fi

exec npm run worker:daemon:env
