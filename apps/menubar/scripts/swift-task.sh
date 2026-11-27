#!/bin/sh
# Runs `swift <args>` in apps/menubar, or skips quietly where Swift isn't installed (so `bun run test` works anywhere).
cd "$(dirname "$0")/.." || exit 1
if ! command -v swift >/dev/null 2>&1; then
  echo "swift not found, skipping menubar: swift $*"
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
