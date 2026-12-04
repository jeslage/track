# Compatibility

How versions of the track CLI, the menu bar app and a track server work together, and what you can rely on.

## The sync protocol version

Devices and servers speak a numbered protocol (`PROTOCOL_VERSION` in `packages/sync/src/protocol.ts`, today `1`). Every
request carries the device's number in the `x-track-protocol` header.

- **Same number: it works.** A release may add fields to the protocol (every one is optional on the receiving side) or
  new endpoints without changing the number. An older device ignores what it doesn't know, and an older server never
  gets the new fields.
- **Different number: the server refuses the request, and the older side is told to update.** The CLI says "This
  server is newer than your track. Update track." or "Your track is newer than this server. Update the server."
  Nothing is changed on either side, and the device keeps working locally; its changes are sent once both speak the
  same number again.
- **The number goes up only for a change that can't be made additively**, and such a release says so in its notes.
  For a team, update the server first and ask people to update their devices: until they do, their `track sync` says
  to update. Expect that gap, and don't bump the server in the middle of the working day.

## `--json` output and the menu bar

`track status --json`, `project list --json` and `start|switch|stop --json` are what the menu bar app (and your own
scripts) read. They change **additively only**: fields may be added, never renamed or removed. The menu bar app
ignores fields it doesn't know. `project list --json` gained `rateCents`, `currency` and `billable` this way, and later `properties`.

## Database

Each release carries the migrations it needs and applies them on first start, after writing a copy of the old database
next to it (`track.db.bak-v<N>`). Going back to an older release needs that copy, since an older release doesn't
understand a newer database. Take your own backup before upgrading a server ([self-hosting](self-hosting.md)).

## Versions

One version number covers the CLI, the dashboard, the menu bar app and the server image, in SemVer. Below 1.0 a new
minor number (0.3 to 0.4) may contain changes you have to act on; the changelog (`CHANGELOG.md`) says which. Releases
are made by Release Please from the Conventional Commits, see [CONTRIBUTING.md](../CONTRIBUTING.md#releases). The
protocol number above is separate: it changes only for a change that can't be additive, and then also raises the
version's minor (or major) number.

## Updating the CLI

`track update` (and `install.sh`) install a release file from GitHub after checking it against that release's
`SHA256SUMS`; nothing is replaced if a check fails. A CLI and a server need the same protocol number (above), not the
same version, so an older CLI keeps working with a server that has had additive updates. `track update --version X.Y.Z`
goes to a specific release, an older one included. Going back to an older CLI than the database it has used needs the
copy the newer release wrote before migrating (`track.db.bak-v<N>` next to the database).

## Versions of the image

`ghcr.io/jeslage/track` has the tags `X.Y.Z` (one release, never moved), `X.Y` (the latest patch of a minor) and
`latest` (the latest release that isn't a pre-release). Pin `X.Y.Z` or `X.Y` for a server you depend on.
