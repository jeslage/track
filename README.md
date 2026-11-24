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

Every project has a key like `MA-1` (client code + number per client), usable anywhere a project name is: `track start -p MA-1`.

Data lives in `~/.local/share/track/track.db` (SQLite; override with `TRACK_DB`).

## Repo layout

Bun workspaces + Turborepo: `apps/cli` (the `track` binary), `packages/core` (logic), `packages/db` (schema, migrations, driver). See AGENTS.md.

```sh
bun install && bun run build && bun run install-bin
```
