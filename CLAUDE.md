# Arruda Cash

Shows how much one person spent in a month, from the banks and cards that Pluggy reads. A single Cloudflare Worker has the
Hono API, the React SPA and the consumer of the synchronization queue, with D1 through Drizzle and Better Auth.

- [docs/product.md](docs/product.md): what the app does, its vocabulary and what was decided. Read it before changing
  behavior.
- [docs/architecture.md](docs/architecture.md): how each part works. Read it before adding or moving code.

## Product

- What `docs/product.md` says is on purpose. Do not "fix" it, and do not contradict it without asking.
- When the user decides how something behaves, write it there in the same branch, with the reason when it is not obvious.
  Do the same with a limit that was accepted. A decision that is only in a conversation or in a pull request is lost.
- Never write there who the user is, nor anything about their banks, purchases or amounts. The repository is public.

What is easy to get wrong:

- Amounts are integers in cents. In a transaction a negative one is an expense, and a positive one a refund.
- `date` is the day of a transaction, in São Paulo. `occurredAt` is the instant the bank sent. They may differ.
- The month a transaction counts in is `month`, not the one of `date`: the user may move it. Filter and total with
  `countedIn`.
- A transaction counts when it is not ignored and does not wait for review. Use `inTotals` instead of writing that again.
- Pluggy may give a new ID to a transaction that is already saved. What the user said about it has to survive that.
- Any step of a synchronization may run twice, late or out of order, and has to give the same result.
- D1 takes 100 parameters in a statement and has no interactive transactions, and Workers Free gives 10 ms of CPU.

## Workflow

Follow [docs/development.md](docs/development.md) for every change. In short:

- Never commit to `main`. Start from an updated `main` in a new `<type>/<short-description>` branch, such as
  `feat/recurring-notes` or `fix/session-expiry`.
- Ask when a requirement is missing or ambiguous instead of inventing it.
- Make atomic commits as each step is complete: one logical change with its tests, passing every check.
- Write commit messages as Conventional Commits, such as `feat(notes): let users pin a note`.
- Push and open pull requests only when asked. Never merge, and never use `--no-verify`.

## Language

- Everything in the repository is in English: identifiers, comments, tests, logs, API error messages,
  commit messages and documentation.
- The only exception is text rendered to the user, which is in Brazilian Portuguese (pt-BR).

## Comments

Do not add comments by default. Write one only when the code cannot show the reason by itself, such as
a platform limitation or a non-obvious constraint. Never describe what the code does.

Before each commit, read the comments that `git diff --staged` adds and delete the ones that only describe the code,
including JSDoc and the ones in tests. The review does not look for them.

## Rules

- Dependencies are injected through constructors or factory arguments. Only `*.routes.ts` files and
  `src/worker/app.ts` and `src/worker/queue.ts` build them.
- Only repositories query the database. The exception is Better Auth, which owns the auth tables.
- Every repository has tests that run its queries against D1.
- Components never call the API. They use hooks from their feature.
- Use shadcn/ui components and theme tokens (`bg-background`, `text-muted-foreground`). The app is
  dark only; do not add a light theme or raw palette colors.
- Do not edit `src/web/global/components/ui` by hand unless needed; add components with
  `pnpm dlx shadcn@latest add <name>`.
- Forms and mutations that call the API use `apiRequest` inside a hook. Handle specific failures by
  `ApiError.code`; its `message` is already in Portuguese.
- Never edit an applied migration. Change the schema and generate a new one.
- Every failure of the API has to be in the logs, once. Code that catches an error and carries on, answering with
  a fallback or a status, calls `logFailure`. Code that throws does not log, because the router does. A `5xx`
  keeps the original error as `cause`, unless that error quotes what was sent or received. An outside client
  throws an `ExternalServiceError`. See [Logs](docs/architecture.md#logs).

## User data

All domain data belongs to one user and must never reach another person. These rules have no exceptions:

- Every domain table has a `userId`. Every repository method takes the `userId` and filters by it, in
  reads, updates and deletes, including lookups by ID.
- The `userId` comes from `c.var.user.id`, never from the request body, path or query. In a queue consumer it comes from
  the message, and the first message of a run takes it from `c.var.user.id`.
- A queue message carries only IDs and cursors, and its consumer lets no error escape, because Cloudflare logs it as it is.
- Someone else's record is a `NotFoundError`, the same answer as a record that does not exist.
- Every repository method has a test in which a second user cannot read, change or delete the record. For one
  that creates or totals, the test shows that the second user's list or total does not include it.
- Mount new modules in `app.ts` after the `/api/*` session check. Do not add public routes unasked.
- Never put user data in logs or error messages. Log IDs instead.
- URLs, of the API or of a page, may only carry IDs, enums, dates, page numbers and sort orders. Send anything
  else, such as the text of a search or an amount, in the body of a `POST`, and keep it in component state on
  the page.
- Return only the fields the screen needs, never a whole row by default.
- Never use real data in tests, seeds, fixtures or documentation.

## Commands

| Command                          | Purpose                                                            |
| -------------------------------- | ------------------------------------------------------------------ |
| `pnpm dev`                       | Run the app at http://localhost:5173                               |
| `pnpm check:fix`                 | Format, lint and sort imports and Tailwind classes                 |
| `pnpm typecheck`                 | Generate the Worker types and type-check                           |
| `pnpm test`                      | Run all tests; add `--project worker` or `--project web` to narrow |
| `pnpm test:coverage`             | Run all tests and fail below the minimum coverage                  |
| `pnpm db:generate --name <name>` | Generate a migration from the `*.schema.ts` files                  |
| `pnpm db:migrate`                | Apply migrations to the local database                             |
| `pnpm auth:schema`               | Regenerate `auth.schema.ts` after changing the Better Auth options |
| `pnpm user:create`               | Create a user (sign-up is disabled in the app)                     |
| `pnpm secrets:install`           | Download Gitleaks, which the pre-push hook needs                   |

Before finishing a change, run `pnpm check`, `pnpm typecheck` and `pnpm test:coverage`.
