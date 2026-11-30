#!/bin/sh
# Installs the `track` command line tool: downloads the release file for this machine, checks it against the release's
# SHA256SUMS, and puts it in ~/.local/bin.
#
#   curl -fsSL https://github.com/jeslage/track/releases/latest/download/install.sh | sh
#   curl -fsSL https://github.com/jeslage/track/releases/latest/download/install.sh | TRACK_VERSION=0.3.0 sh
#
# TRACK_VERSION      install this release (e.g. 0.3.0) instead of the latest
# TRACK_INSTALL_DIR  where to put it (default: $HOME/.local/bin)
# TRACK_RELEASE_BASE the releases address (default: https://github.com/jeslage/track/releases), for a mirror
set -eu

BASE="${TRACK_RELEASE_BASE:-https://github.com/jeslage/track/releases}"
BASE="${BASE%/}"
DIR="${TRACK_INSTALL_DIR:-$HOME/.local/bin}"

say() { printf '%s\n' "$*"; }
die() { printf 'track install: %s\n' "$*" >&2; exit 1; }
have() { command -v "$1" >/dev/null 2>&1; }

have curl || die "curl is needed."

case "$(uname -s)" in
  Darwin) os=darwin ;;
  Linux) os=linux ;;
  *) die "unsupported system: $(uname -s). track is built for macOS and Linux." ;;
esac
case "$(uname -m)" in
  arm64 | aarch64) cpu=arm64 ;;
  x86_64 | amd64) cpu=x64 ;;
  *) die "unsupported processor: $(uname -m)." ;;
esac
asset="track-$os-$cpu"

if [ -n "${TRACK_VERSION:-}" ]; then
  tag="v${TRACK_VERSION#v}"
else
  # the address /latest redirects to .../tag/vX.Y.Z (and answers 404 while there is no release)
  answer="$(curl -sS -o /dev/null -w '%{http_code} %{redirect_url}' "$BASE/latest")" || die "couldn't reach $BASE"
  case "${answer%% *}" in
    301 | 302 | 303 | 307 | 308) ;;
    404) die "there is no release yet at $BASE." ;;
    *) die "unexpected answer (${answer%% *}) from $BASE/latest." ;;
  esac
  tag="${answer#* }"
  tag="${tag##*/}"
  [ -n "$tag" ] || die "couldn't find the latest release."
fi

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT INT TERM

say "Installing track ${tag#v} ($os/$cpu)"
url="$BASE/download/$tag"
curl -fsSL -o "$tmp/SHA256SUMS" "$url/SHA256SUMS" || die "couldn't download $url/SHA256SUMS (is $tag a release?)"
curl -fSL --progress-bar -o "$tmp/$asset" "$url/$asset" || die "couldn't download $url/$asset"

expected="$(awk -v f="$asset" '{ n = $2; sub(/^\*/, "", n); if (n == f) print $1 }' "$tmp/SHA256SUMS")"
[ -n "$expected" ] || die "$asset isn't listed in the release's SHA256SUMS."
if have sha256sum; then
  actual="$(sha256sum "$tmp/$asset" | awk '{ print $1 }')"
elif have shasum; then
  actual="$(shasum -a 256 "$tmp/$asset" | awk '{ print $1 }')"
else
  die "sha256sum or shasum is needed to check the download."
fi
[ "$actual" = "$expected" ] || die "the download is damaged (checksum mismatch). Nothing was installed."

mkdir -p "$DIR"
chmod 755 "$tmp/$asset"
# next to the target, then renamed: an existing track that is running isn't overwritten in place
cp "$tmp/$asset" "$DIR/track.new"
mv -f "$DIR/track.new" "$DIR/track"

say "Installed $DIR/track"
case ":$PATH:" in
  *":$DIR:"*) ;;
  *) say "Add it to your PATH, e.g.: echo 'export PATH=\"$DIR:\$PATH\"' >> ~/.zshrc" ;;
esac
say "Check it with: track --version    Update later with: track update"
