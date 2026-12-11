#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BACKEND="$ROOT/backend"
INSTALL_DIR="$HOME/Library/Application Support/atlas-hub-wpp-worker"
PLIST="$HOME/Library/LaunchAgents/com.atlas-hub.wpp-worker.plist"
LABEL="com.atlas-hub.wpp-worker"
DOMAIN="gui/$(id -u)"
NODE_BIN_DIR="$(dirname "$(command -v node)")"

if [ ! -f "$BACKEND/.env.worker" ]; then
  echo "Crie backend/.env.worker a partir de backend/.env.worker.example."
  exit 1
fi

mkdir -p "$INSTALL_DIR" "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"

cd "$BACKEND"
npx esbuild src/worker/daemon-main.ts \
  --bundle \
  --platform=node \
  --format=cjs \
  --target=node20 \
  --outfile="$INSTALL_DIR/daemon.cjs" \
  --alias:@=./src

cp "$BACKEND/.env.worker" "$INSTALL_DIR/env"

cat > "$INSTALL_DIR/run.sh" <<'RUN'
#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
set -a
source ./env
set +a
if command -v caffeinate >/dev/null 2>&1; then
  exec caffeinate -ims node ./daemon.cjs
fi
exec node ./daemon.cjs
RUN
chmod +x "$INSTALL_DIR/run.sh"

cat > "$PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/bash</string>
    <string>$INSTALL_DIR/run.sh</string>
  </array>
  <key>WorkingDirectory</key>
  <string>$INSTALL_DIR</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>$NODE_BIN_DIR:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
    <key>HOME</key>
    <string>$HOME</string>
    <key>AWS_REGION</key>
    <string>sa-east-1</string>
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>ThrottleInterval</key>
  <integer>60</integer>
  <key>StandardOutPath</key>
  <string>$HOME/Library/Logs/atlas-hub-wpp-worker.log</string>
  <key>StandardErrorPath</key>
  <string>$HOME/Library/Logs/atlas-hub-wpp-worker.error.log</string>
</dict>
</plist>
PLIST

launchctl kill SIGTERM "$DOMAIN/$LABEL" 2>/dev/null || true
sleep 35
launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
for attempt in 1 2 3 4 5; do
  if launchctl bootstrap "$DOMAIN" "$PLIST" 2>/dev/null; then
    break
  fi
  sleep 3
done
launchctl enable "$DOMAIN/$LABEL"

echo "Worker instalado em $INSTALL_DIR e iniciado."
echo "Logs: $HOME/Library/Logs/atlas-hub-wpp-worker.log"
