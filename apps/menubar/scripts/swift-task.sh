#!/bin/sh
# Runs `swift <args>` in apps/menubar, or skips quietly where Swift isn't installed or this isn't macOS (so `bun run test`
# works anywhere: the app uses AppKit and Apple's Dispatch file-system sources, which a Linux toolchain doesn't have).
cd "$(dirname "$0")/.." || exit 1
if [ "$(uname -s)" != "Darwin" ] || ! command -v swift >/dev/null 2>&1; then
  echo "not macOS or swift not found, skipping menubar: swift $*"
  exit 0
fi

# Swift Testing's macro plugin lives in a `testing` folder that, with only the Command Line Tools (no Xcode), the build
# doesn't search by itself ("plugin for module 'TestingMacros' not found"). Point the compiler at it when it exists.
if [ "$1" = "test" ]; then
  SWIFT_BIN="$(xcrun --find swift 2>/dev/null || command -v swift)"
  PLUGINS="$(dirname "$SWIFT_BIN")/../lib/swift/host/plugins/testing"
  if [ -d "$PLUGINS" ]; then
    exec swift "$@" -Xswiftc -plugin-path -Xswiftc "$PLUGINS"
  fi
fi
exec swift "$@"
