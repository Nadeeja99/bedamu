# Bedamu

A simple web app for splitting shared bills: add people, add what was paid, see who pays whom.

## Run it

You need Node.js 24 and pnpm.

```bash
pnpm install
pnpm dev
```

Open http://localhost:5173. The API runs on http://localhost:3000.

## Commands

| Command                    | What it does                                                    |
| -------------------------- | --------------------------------------------------------------- |
| `pnpm dev`                 | Starts the web app and the API, and reloads when files change   |
| `pnpm check`               | Checks formatting, lint rules, types and tests at the same time |
| `pnpm format`              | Fixes formatting                                                |
| `pnpm test`                | Runs the tests again whenever files change                      |
| `pnpm build && pnpm start` | Runs the production version on http://localhost:3000            |

## Folders

- `apps/web`: React screens
- `apps/api`: Fastify server. It also delivers the built web app
- `packages/shared`: code used by both
