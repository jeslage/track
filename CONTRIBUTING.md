# Contributing

Thanks for looking. track is a small Bun + Turborepo monorepo (a CLI, a Next.js dashboard, a sync server, a Swift menu
bar app). [AGENTS.md](AGENTS.md) is the guide to how it fits together and the rules the code follows; the README has
the user-facing side.

## Setup

```sh
bun install
bun run test        # tests in every package
bun run typecheck   # must be clean
bun run lint        # Biome; `bun run format` fixes
bun run dev <args>  # run the CLI from source, e.g. bun run dev start
```

Tests use temporary databases and never touch yours.

## Changing things

- Work on a branch and open a pull request against `main`. Keep it to one thing.
- **Commits** follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, …). This is
  not only style: [Release Please](https://github.com/googleapis/release-please) reads them to pick the next version
  and write the changelog (below 1.0: `feat:` raises the minor number, `fix:` the patch number, `feat!:` or a
  `BREAKING CHANGE:` footer also the minor number). A change that bumps `PROTOCOL_VERSION` must say so in a
  `BREAKING CHANGE:` footer.
- **Tests** go with the change. A fix gets a test that fails without it. Where a rule decides who may see or change
  something (permissions, scoping, sync), test the refused case too.
- **Database changes**: edit `packages/db/src/schema.ts` and run `bun run db:generate`; commit the generated files.
- **Where code goes**: queries and rules in `@track/core`, tables and migrations in `@track/db`, prompts and printing in
  the app. A new app must not carry its own schema.
- **Security-relevant code** (accounts, sessions, scoping, sync): read the relevant parts of AGENTS.md first, and don't
  weaken a rule to make something work. Report vulnerabilities privately, see [SECURITY.md](SECURITY.md).

## Releases

There is one version for everything (the CLI, the dashboard, the menu bar app, the server image). Nobody bumps it by
hand: Release Please keeps a pull request titled "chore(main): release X.Y.Z" open on `main` with the version bump in
every `package.json` and `apps/menubar/Resources/Info.plist` and the new `CHANGELOG.md` entry. Merging it tags
`vX.Y.Z`, creates the GitHub release, and the same workflow publishes the Docker image and attaches the CLI binaries
(`track-darwin-arm64`, `track-darwin-x64`, `track-linux-x64`, `track-linux-arm64`, `SHA256SUMS` and `install.sh`),
built with `bun run --cwd apps/cli build:release`. Configuration:
`release-please-config.json` and `.release-please-manifest.json`.
The workflow uses a personal access token (repository secret `RELEASE_PLEASE_TOKEN`: contents, pull requests and issues,
read and write) so that CI runs on the release pull request; it expires, so renew it before then.

## Running a server while developing

`bun run dev:dashboard` runs the dashboard against a separate server database (see AGENTS.md), `bun run dev:mail`
starts a mail catcher. [docs/self-hosting.md](docs/self-hosting.md) covers Docker.

## License

By contributing you agree that your contribution is licensed under the [MIT License](LICENSE).
