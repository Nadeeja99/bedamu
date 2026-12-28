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
| `pnpm db:test` | Tests the database rules there, then undoes everything it added |

## Database

The app uses an online Supabase project. Connect to it once:

```bash
pnpm exec supabase login
pnpm exec supabase link
```

`pnpm db:test` needs Docker running, because the test runner is a small container. Do not run it once real people use the
app: the GitHub check runs the same tests on a temporary database.

## Folders

- `apps/web`: React screens
- `packages/shared`: money math and currencies
- `supabase`: database tables, rules and their tests
