#!/bin/sh
# Run the relay in the background on macOS, starting at login (a LaunchAgent).
#   scripts/macos-service.sh install     install or update, and start
#   scripts/macos-service.sh uninstall   stop and remove (your relay data stays)
#   scripts/macos-service.sh status
set -eu

LABEL="dev.networking-app.relay"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG="$HOME/Library/Logs/networking-app-relay.log"
HERE=$(cd "$(dirname "$0")/.." && pwd)
NODE=${NODE:-$(command -v node || true)}
[ -z "$NODE" ] && [ -x "$HOME/.local/share/node/bin/node" ] && NODE="$HOME/.local/share/node/bin/node"
PORT=${RELAY_PORT:-4000}
DOMAIN="gui/$(id -u)"

case "${1:-}" in
  install)
    [ -n "$NODE" ] || { echo "node not found; set NODE=/path/to/node" >&2; exit 1; }
    mkdir -p "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"
    cat > "$PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array><string>$NODE</string><string>$HERE/src/index.ts</string></array>
  <key>WorkingDirectory</key><string>$HERE</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>RELAY_PORT</key><string>$PORT</string>
    <key>RELAY_HOST</key><string>127.0.0.1</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict>
</plist>
PLIST
    launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
    launchctl bootstrap "$DOMAIN" "$PLIST"
    echo "Relay running on ws://127.0.0.1:$PORT/ (log: $LOG)"
    ;;
  uninstall)
    launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
    rm -f "$PLIST"
    echo "Removed. Relay data is still in ~/Library/Application Support/networking-app-relay"
    ;;
  status)
    launchctl print "$DOMAIN/$LABEL" 2>/dev/null | grep -E "state|pid" || echo "not installed"
    tail -n 5 "$LOG" 2>/dev/null || true
    ;;
  *)
    echo "Usage: $0 install|uninstall|status" >&2; exit 1 ;;
esac
