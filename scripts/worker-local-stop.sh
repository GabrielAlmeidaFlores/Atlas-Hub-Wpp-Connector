#!/usr/bin/env bash
set -euo pipefail

LABEL="com.atlas-hub.wpp-worker"
DOMAIN="gui/$(id -u)"

launchctl kill SIGTERM "$DOMAIN/$LABEL" 2>/dev/null || true
sleep 25
launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
echo "Worker local parado. O supervisor reabilita o Lambda em até 1 minuto."
