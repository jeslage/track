#!/bin/sh
# Builds dist/Track.app (ad-hoc signed, local use only). With --install it also replaces ~/Applications/Track.app
# via rename, so a running copy isn't overwritten in place.
set -e
cd "$(dirname "$0")/.."
if ! command -v swift >/dev/null 2>&1; then
  echo "swift not found, skipping menubar build"
  exit 0
fi

swift build -c release
BIN="$(swift build -c release --show-bin-path)/TrackMenubar"

APP="dist/Track.app"
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS"
cp "$BIN" "$APP/Contents/MacOS/TrackMenubar"
cp Resources/Info.plist "$APP/Contents/Info.plist"
codesign --force --sign - "$APP" >/dev/null
echo "Built $PWD/$APP"

if [ "$1" = "--install" ]; then
  TARGET="$HOME/Applications"
  mkdir -p "$TARGET"
  rm -rf "$TARGET/Track.app.new"
  cp -R "$APP" "$TARGET/Track.app.new"
  rm -rf "$TARGET/Track.app"
  mv "$TARGET/Track.app.new" "$TARGET/Track.app"
  echo "Installed $TARGET/Track.app (quit a running copy first, then: open $TARGET/Track.app)"
fi
