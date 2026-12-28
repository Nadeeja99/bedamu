# Bedamu

A simple web app for splitting shared bills: add people, add what was paid, see who pays whom. It is made for
phones first, and nobody needs an account.

Live: https://bedamu.nhplabs.workers.dev

## What it does

- Splits each expense equally between the people who shared it, or by exact amounts
- Shows who pays whom, everyone's balance, and which payments are marked as paid
- Shares a group with a link or a WhatsApp message, and saves it as an image or a PDF
- Keeps new expenses on the phone when there is no signal, and sends them later

## Who can see and edit a group

| Who              | How                                          | Can do                                                   |
| ---------------- | -------------------------------------------- | -------------------------------------------------------- |
| Friends          | The group link                               | See everything. Edit only if the owner allows it         |
| Owner            | The browser that started the group           | Edit, let friends edit, reset the link, delete the group |
| Owner, elsewhere | The private owner link, copied from the menu | The same as the owner                                    |

"Friends can edit" is off for new groups. The database checks this too, not only the screens. Whoever has the owner link
controls the group, so never share it.

## How it is built

TypeScript, React and Vite. The data is in Supabase (PostgreSQL), and Cloudflare delivers the web app. There is no
server of our own.

- Amounts are whole cents, never floating point. Shares always add up exactly to the total, and the database checks it.
- The tables are private. The browser can only call the database functions in `supabase/migrations`.
- Link codes and owner codes are stored only as hashes.

## Run it

You need Node.js 24 and pnpm.

```bash
pnpm install
pnpm dev
```

Open http://localhost:5173. It uses the online database, so groups you make there are real. Delete them when you are done.

## Commands

| Command             | What it does                                                                          |
| ------------------- | ------------------------------------------------------------------------------------- |
| `pnpm dev`          | Starts the web app and reloads when files change                                      |
| `pnpm check`        | Checks formatting, lint rules, types and tests at the same time                       |
| `pnpm format`       | Fixes formatting                                                                      |
| `pnpm test`         | Runs the tests again whenever files change                                            |
| `pnpm test:browser` | Runs the night out in Chrome on two devices. It needs a temporary database, see below |
| `pnpm test:load`    | Acts as 100 people for one minute. It needs a separate test project, see below        |
| `pnpm build`        | Builds the web app into `apps/web/dist`                                               |
| `pnpm db:push`      | Applies new database changes to the online database                                   |

## Database

The app uses an online Supabase project. Connect to it once:

```bash
pnpm exec supabase login
pnpm exec supabase link
```

To change the database, add a new file to `supabase/migrations`. Never edit one that is already online. People may still
have an older version of the app open, so a change must keep working with it.

The tests in `supabase/tests` run in the GitHub check, on a temporary database. Never run them on the online project. A
new function that the browser can call needs a permission test in `groups.test.sql`, or the check fails.

The browser test in `e2e` runs there too. It sends every request to `127.0.0.1:54321`, never to the online database.
`.github/workflows/check.yml` shows how to start one there.

`select * from private.beta_goals;` and `select * from private.metrics;` in the Supabase SQL editor show how the app is
used. They count only events without names or amounts.

## Load test

It checks that the app stays fast with 5,000 groups and 100 people at the same time: 95% of requests within 300 ms.
It refuses to run on the real project.

1. Create a second, empty Supabase project and apply the files in `supabase/migrations` to it. Do this from another copy
   of the repository, so that this one stays linked to the real project.
2. Run `load/seed.sql` once in the SQL editor of the test project. It stops if there is already a group.
3. Run the test with the address and the public key of the test project:

```bash
LOAD_TEST_URL=https://<test project>.supabase.co LOAD_TEST_KEY=<public key> pnpm test:load
```

Delete the test project afterwards.

## Releases and backups

- Work on a branch and open a pull request. Every merge to `main` puts the web app online at Cloudflare, if all checks pass. The settings are in `wrangler.jsonc`.
- Database changes are not part of that. Run `pnpm db:push` before merging code that needs them.
- `.github/workflows/backup.yml` saves an encrypted copy of the data every night. `supabase/backup.sh` opens it again.

## Folders

- `apps/web`: React screens
- `packages/shared`: money math, currencies and who pays whom
- `supabase`: database tables, rules and their tests
- `e2e`: the browser test
- `load`: the load test
