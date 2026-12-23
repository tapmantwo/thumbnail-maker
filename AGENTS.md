# Box Art Thumbnails

Local web app that turns a scan of a retro game's front cover into a YouTube thumbnail. Single user (the owner makes videos about old games), running on Windows.

Read before changing anything:

- [docs/product.md](docs/product.md): what was agreed, what was declined, current status
- [docs/architecture.md](docs/architecture.md): how it works and why
- [tests/README.md](tests/README.md): how to verify, and which tests cost money

## Commands

- `npm start`: http://localhost:5173. Restart after any change (hot reload is off).
- `npm run check`: type check. There is no build step.

## Rules

- Calls to Google are billed to the owner. Prefer faked API responses when testing.
- Never read out or commit `.env`.
- Keep the docs above up to date when a decision changes.
