#!/bin/sh
# Builds dist/Track.app (ad-hoc signed, local use only). With --install it also replaces /Applications/Track.app
# (or $TRACK_APP_DIR/Track.app) via rename, so a running copy isn't overwritten in place.
# With --helper it builds dist/Track Menu.app instead: the same app with the bundle id of the combined app's helper,
# which apps/desktop packs into Track.app/Contents/Library/LoginItems (electron-builder.yml).
set -e
cd "$(dirname "$0")/.."
if ! command -v swift >/dev/null 2>&1; then
  echo "swift not found, skipping menubar build"
  exit 0
fi

swift build -c release
BIN="$(swift build -c release --show-bin-path)/TrackMenubar"

if [ "$1" = "--helper" ]; then
  APP="dist/Track Menu.app"
  PLIST="Resources/Info-helper.plist"
else
  APP="dist/Track.app"
  PLIST="Resources/Info.plist"
fi
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp "$BIN" "$APP/Contents/MacOS/TrackMenubar"
cp "$PLIST" "$APP/Contents/Info.plist"
cp Resources/AppIcon.icns "$APP/Contents/Resources/AppIcon.icns"
# Translations: one <lang>.lproj per language (English is the key text itself, so it has no folder)
for lproj in Resources/*.lproj; do cp -R "$lproj" "$APP/Contents/Resources/"; done
codesign --force --sign - "$APP" >/dev/null
echo "Built $PWD/$APP"

if [ "$1" = "--install" ]; then
  TARGET="${TRACK_APP_DIR:-/Applications}"
  mkdir -p "$TARGET"
  rm -rf "$TARGET/Track.app.new"
  cp -R "$APP" "$TARGET/Track.app.new"
  # Finder's "bundle" bit: without it the Dock's folder stacks show the app as a plain folder
  command -v SetFile >/dev/null 2>&1 && SetFile -a B "$TARGET/Track.app.new"
  rm -rf "$TARGET/Track.app"
  mv "$TARGET/Track.app.new" "$TARGET/Track.app"
  echo "Installed $TARGET/Track.app (quit a running copy first, then: open $TARGET/Track.app)"
fi
