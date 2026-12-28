# Bedamu

A simple web app for splitting shared bills: add people, add what was paid, see who pays whom.

## Run it

You need Node.js 24 and pnpm.

```bash
pnpm install
pnpm dev
```

Open http://localhost:5173.

## Commands

| Command        | What it does                                                    |
| -------------- | --------------------------------------------------------------- |
| `pnpm dev`     | Starts the web app and reloads when files change                |
| `pnpm check`   | Checks formatting, lint rules, types and tests at the same time |
| `pnpm format`  | Fixes formatting                                                |
| `pnpm test`    | Runs the tests again whenever files change                      |
| `pnpm build`   | Builds the web app into `apps/web/dist`                         |
| `pnpm db:push` | Applies new database changes to the online database             |

## Database

The app uses an online Supabase project. Connect to it once:

```bash
pnpm exec supabase login
pnpm exec supabase link
```

The database tests in `supabase/tests` run in the GitHub check, on a temporary database. Never run them on the online
project.

## Releases and backups

- Every merge to `main` puts the web app online at Cloudflare, if all checks pass. The settings are in `wrangler.jsonc`.
- Database changes are not part of that. Run `pnpm db:push` before merging code that needs them.
- `.github/workflows/backup.yml` saves an encrypted copy of the data every night. `supabase/backup.sh` opens it again.

## Folders

- `apps/web`: React screens
- `packages/shared`: money math and currencies
- `supabase`: database tables, rules and their tests
