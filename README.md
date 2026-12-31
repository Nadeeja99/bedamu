# Bedamu

A simple web app for splitting shared bills: add people, add what was paid, see who pays whom. It is made for
phones first, and nobody needs an account.

**Try it: https://bedamu.nhplabs.workers.dev**

<p>
  <img src=".github/images/group.png" width="250" alt="A group on a phone: the total, who pays whom, and the expenses">
  <img src=".github/images/add-expense.png" width="250" alt="The form for a new expense, with the people who shared it">
  <img src=".github/images/share.png" width="250" alt="The message that friends get, with a WhatsApp button">
</p>

<details>
<summary>On a computer</summary>
<img src=".github/images/computer.png" alt="The same group on a wide screen, with who pays whom beside the expenses">
</details>

## Why I built it

On a night out, one person often pays for almost everything, but not everyone shares everything. One friend skips the
drinks, another takes no taxi. Working that out in a chat afterwards takes long and is easy to get wrong.

I wanted something that everyone at the table can use at once. You type the names, add what was paid, and send one
message. Friends open a link and see what they owe. They install nothing and do not sign up.

## What it does

- Splits each expense equally between the people who shared it, or by exact amounts
- Adds a service charge or tax in proportion to what each person ordered
- Shows who pays whom, everyone's balance, and which payments are marked as paid
- Shares a group with a link or a WhatsApp message, and saves it as an image or a PDF
- Sends one person only what they have to pay, with bank details if the owner added them
- Keeps new expenses on the phone when there is no signal, and sends them later

## The hardest problems

**The last cent.** LKR 5,500.00 between three people is not a whole number of cents each. Amounts are whole cents, never
floating point, and the leftover cents are handed out one by one. The ID of the expense decides who is first, so it is
not always the same person, and every phone gets the same answer. The database rejects shares that do not add up.
See [split.ts](packages/shared/src/split.ts).

**A list that stays still.** If the app worked out "who pays whom" again after every payment, a friend could suddenly
owe a different amount to a different person. So a payment only reduces its own line, until an expense changes. The
tests check this with random groups. See [settle.ts](packages/shared/src/settle.ts).

**Permissions without accounts.** The link of a group is the key to see it. A second, private code proves who owns it.
The database stores only hashes of both, and it checks the rights itself, so changing the web app gives nobody more
access. See [owner_editing.sql](supabase/migrations/20261228233000_owner_editing.sql).

**Bad signal.** Restaurants often have it. New expenses wait on the phone and are sent again later. Each one gets its ID
on the phone, so sending it twice does not save it twice. If two people edit the same expense, the second one is told
and sees the newer version first.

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

You need Node.js 24, pnpm, and your own free [Supabase](https://supabase.com) project. `pnpm dev` uses only the database
that you set in step 2, not the one behind the live app.

1. Install everything, and create the tables in your project:

   ```bash
   pnpm install
   pnpm exec supabase login
   pnpm exec supabase link
   pnpm db:push
   ```

2. Copy the settings file, and fill in the address and the public key of your project:

   ```bash
   cp apps/web/.env.example apps/web/.env.local
   ```

3. Start the app, and open http://localhost:5173:

   ```bash
   pnpm dev
   ```

To put your own copy online, also change the address and the key in `apps/web/src/config.ts`, and the address in
`apps/web/public/_headers`. A release ignores `.env.local`.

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
| `pnpm db:push`      | Applies new database changes to the project you linked                                |

## Database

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
- `supabase/backup.sh` saves an encrypted copy of the data and opens it again. The nightly job in
  `.github/workflows/backup.yml` is turned off. Use it only in a private repository, because everyone who can see a
  repository can download the files its jobs save.

## Folders

- `apps/web`: React screens
- `packages/shared`: money math, currencies and who pays whom
- `supabase`: database tables, rules and their tests
- `e2e`: the browser test
- `load`: the load test
