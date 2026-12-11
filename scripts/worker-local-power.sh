#!/usr/bin/env bash
set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then
  echo "Execute com sudo: sudo $0"
  exit 1
fi

pmset -a sleep 0 disksleep 0 displaysleep 10 hibernatemode 0 standby 0 powernap 0
pmset -a disablesleep 1 2>/dev/null || true
pmset -a autopoweroff 0 2>/dev/null || true

echo "Mac configurado para não dormir nem hibernar."
echo "Para reverter: sudo pmset -a sleep 1 disksleep 10 hibernatemode 3 standby 1 powernap 1 disablesleep 0"
echo "Atenção: com a tampa fechada e na bateria, o consumo será alto."
