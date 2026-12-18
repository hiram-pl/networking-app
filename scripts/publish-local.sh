#!/bin/sh
# Build the real (passkey) app and copy it to the folder Tailscale serves to your devices.
# Never serves a dev build: VITE_AUTH and VITE_RELAY_URL are cleared for this build.
set -eu
ROOT=$(cd "$(dirname "$0")/.." && pwd)
DEST=${WEB_DIR:-"$HOME/Library/Application Support/networking-app-web"}
cd "$ROOT"
env -u VITE_AUTH -u VITE_RELAY_URL pnpm build
grep -q "networking-app-dev" apps/web/dist/assets/*.js && { echo "Refusing: this looks like a dev build" >&2; exit 1; }
mkdir -p "$DEST"
rsync -a --delete apps/web/dist/ "$DEST/"
echo "Published to $DEST"
