# track

Track your time per project from the terminal.

```sh
track start "what I'm doing"   # project is detected from git origin / package.json / composer.json
track stop
track status                   # also: --short, --json
track log --week
track edit                     # fix an entry
track project list | add | edit | link | merge | remove
track client list | add | edit | remove
```

Data lives in `~/.local/share/track/track.db` (SQLite; override with `TRACK_DB`).

## Repo layout

Bun workspaces + Turborepo: `apps/cli` (the `track` binary), `packages/core` (logic), `packages/db` (schema, migrations, driver). See AGENTS.md.

```sh
bun install && bun run build && bun run install-bin
```
