# Security

Please report a vulnerability privately, not in a public issue: use GitHub's **Report a vulnerability** button on the
repository's Security tab (private vulnerability reporting). Include what you found, how to reproduce it and which
version you ran. You will get an answer within a few days.

What matters most is the server: accounts and sessions (`packages/auth`), who may see or change what (`packages/core`
scoping and permissions), and the sync API (`packages/server`). The rules are written down in [AGENTS.md](AGENTS.md).
Self-hosting advice is in [docs/self-hosting.md](docs/self-hosting.md).
