# Review instructions

Each account holds one person's private data. Exposing it to anyone else is the worst thing a
change can do, so look for that first. The rules are in [CLAUDE.md](CLAUDE.md), the design is in
[docs/architecture.md](docs/architecture.md).

## What Important means here

- A query on user data that does not filter by `userId`, including lookups, updates and deletes by ID, joins
  and subqueries.
- A `userId` that comes from the request instead of `c.var.user.id`.
- An answer that tells someone else's record apart from a missing one.
- User data in logs or error messages, or a response with fields the screen does not use.
- Anything in a URL, of the API or of a page, beyond what CLAUDE.md allows, even when only its owner sees it.
- An `/api/*` route mounted before the session check, or a new public route.
- Data that stays in the browser after signing out.
- A repository method without a test in which a second user fails to read, change or delete the record, as
  CLAUDE.md describes. Report it as Important even when the method is correct, and separately from a missing
  filter.
- An edited migration that already exists on `main`, or one that breaks the version still running, since
  migrations run before the new code is live.
- Writes that must succeed together but do not use `database.batch()`.
- Wrong results: amounts, dates and time zones, empty states, repeated or concurrent requests, failed requests.
- New behavior without a test, or a test, lint rule or security header weakened to make a change pass.

Other violations of CLAUDE.md are Nits.

## How to review

- Read the code around the diff. Follow each new value from the request to the database and back.
- Check that tests would fail if the behavior broke, not only that they exist.
- Give a concrete scenario for each finding, with the file and line that prove it.
- Report at most five Nits.

## Do not report

- What CI already enforces: formatting, lint, types and import boundaries.
- Generated files: `pnpm-lock.yaml`, `auth.schema.ts`, `src/web/global/components/ui` and migration snapshots.
- Preferences with no effect on behavior, and abstractions for needs that do not exist yet.
