# Review instructions

Each account holds one person's private data. Exposing it to anyone else is the worst thing a
change can do, so look for that first. The rules are in [CLAUDE.md](CLAUDE.md), the design is in
[docs/architecture.md](docs/architecture.md).

## What Important means here

- A query on user data that does not filter by `userId`, including lookups, updates and deletes by ID, joins
  and subqueries.
- A `userId` that comes from the request instead of `c.var.user.id`.
- An answer that tells someone else's record apart from a missing one.
- Real data in tests, seeds, fixtures or documentation.
- User data in logs or error messages, or a response with fields the screen does not use.
- In `src/worker`, a failure that would not show in the logs: a `catch` or `.catch()` that neither throws nor
  calls `logFailure`, a `5xx` thrown from one without the original error as `cause`, an outside client that
  throws something else than `ExternalServiceError`, or an error logged with `console` or the logger directly.
  The `.catch()` whose result is checked and thrown right after it is fine.
- Anything in a URL, of the API or of a page, beyond what CLAUDE.md allows, even when only its owner sees it.
- An `/api/*` route mounted before the session check, or a new public route.
- Data that stays in the browser after signing out.
- A repository method without a test in which a second user fails to read, change or delete the record, as
  CLAUDE.md describes. Report it as Important even when the method is correct, and separately from a missing
  filter.
- An edited migration that already exists on `main`, or one that breaks the version still running, since
  migrations run before the new code is live.
- Writes that must succeed together but do not use `database.batch()`.
- A change that does not deliver what "What and why" in the pull request description says, or that touches user
  data or migrations without saying so. Other changes beyond the description are Nits.
- Wrong results: amounts, dates and time zones, empty states, repeated or concurrent requests, failed requests.
- New behavior without a test, or a test, lint rule or security header weakened to make a change pass.
- A rule in CLAUDE.md, in this file or in `docs/` that is removed or becomes weaker, unless the description says so
  and why. For a rule that protects user data, always.

Other violations of CLAUDE.md are Nits.

## How to review

- Get the diff with `gh pr diff <number> --exclude 'design/*.pen'` and never open those files. They are Pencil
  documents of several MB, which say nothing as text.
- Read the code around the diff. Follow each new value from the request to the database and back.
- Check that tests would fail if the behavior broke, not only that they exist.
- Give a concrete scenario for each finding, with the file and line that prove it.
- Report at most five Nits, and none when the pull request only changes documentation.

## Later rounds

Findings are inline comments, which `gh pr view` does not show. Read them and their replies with
`gh api repos/<owner>/<repo>/pulls/<number>/comments`. If Claude already commented there, report only what is
Important. Report it again until it is fixed or an answer points to the code that proves it wrong; listing it under
"Not tested" does not settle it.

## Do not report

- What CI already enforces: formatting, lint, types and import boundaries.
- Anything in `design/`.
- Generated files: `pnpm-lock.yaml`, `auth.schema.ts`, `src/web/global/components/ui` and migration snapshots.
- Preferences with no effect on behavior, and abstractions for needs that do not exist yet.
