#!/bin/sh
# Serve the published app on localhost in the background on macOS, starting at login.
#   scripts/macos-web-service.sh install|uninstall|status
set -eu

LABEL="dev.networking-app.web"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG="$HOME/Library/Logs/networking-app-web.log"
HERE=$(cd "$(dirname "$0")" && pwd)
NODE=${NODE:-$(command -v node || true)}
[ -z "$NODE" ] && [ -x "$HOME/.local/share/node/bin/node" ] && NODE="$HOME/.local/share/node/bin/node"
PORT=${WEB_PORT:-4173}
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
  <array><string>$NODE</string><string>$HERE/serve-web.mjs</string></array>
  <key>EnvironmentVariables</key>
  <dict><key>WEB_PORT</key><string>$PORT</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict>
</plist>
PLIST
    launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
    launchctl bootstrap "$DOMAIN" "$PLIST"
    echo "Web app served on http://127.0.0.1:$PORT/ (log: $LOG)"
    ;;
  uninstall)
    launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
    rm -f "$PLIST"
    echo "Removed."
    ;;
  status)
    launchctl print "$DOMAIN/$LABEL" 2>/dev/null | grep -E "state|pid" || echo "not installed"
    tail -n 5 "$LOG" 2>/dev/null || true
    ;;
  *) echo "Usage: $0 install|uninstall|status" >&2; exit 1 ;;
esac
