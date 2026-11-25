#!/bin/sh
# Runs `swift <args>` in apps/menubar, or skips quietly where Swift isn't installed (so `bun run test` works anywhere).
cd "$(dirname "$0")/.." || exit 1
if ! command -v swift >/dev/null 2>&1; then
  echo "swift not found, skipping menubar: swift $*"
  exit 0
fi
exec swift "$@"
