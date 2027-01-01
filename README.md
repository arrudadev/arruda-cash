# Arruda Cash

An app to manage personal expenses. It imports them from banks and cards through [Pluggy](https://pluggy.ai), organizes
them in categories and shows how much was spent in each month. The interface is in Brazilian Portuguese.

- **Lançamentos**: the transactions of each month, with the total spent, search, filters and sorting. Each one can have a
  category, a better name, or be left out of the totals.
- **Categorias e regras**: rules give a category to what is imported, by the words of its description.
- **Compromissos**: fixed bills, subscriptions and card installments, to see how much of a month is already taken.
- **Bancos e cartões**: the connected banks and which of their accounts are imported.
- **Claude**: connected to the app, it answers questions about the expenses and shows them in the look of the app,
  without changing anything.

"Visão geral" is still an empty page.

## How it works

One Cloudflare Worker serves a Hono API and a React app, with D1 through Drizzle and sign-in by Better Auth.

1. The person presses "Sincronizar", and the API puts a message in a queue.
2. The same Worker consumes the queue in small steps: it updates the banks, then reads each account from Pluggy, page by
   page, keeping only what [counts as an expense or a refund](docs/product.md#what-is-imported).
3. Rules categorize the new transactions as they are saved. What the person corrects is kept apart from what the bank sent,
   so synchronizing again never overwrites it.
4. The totals are worked out in SQL on each request. None is stored.

| Document                                     | What it answers                                                 |
| -------------------------------------------- | --------------------------------------------------------------- |
| [docs/product.md](docs/product.md)           | What the app does, its vocabulary and what was decided, and why |
| [docs/architecture.md](docs/architecture.md) | How the code is organized and how each part works               |
| [docs/development.md](docs/development.md)   | How a change goes from request to `main`                        |
| [CLAUDE.md](CLAUDE.md)                       | The rules that every change follows                             |
| [REVIEW.md](REVIEW.md)                       | What a review reports, and what it leaves out                   |

## Local setup

Requires Node.js 22.18 or later and pnpm.

```bash
pnpm install
cp .dev.vars.example .dev.vars   # then fill in BETTER_AUTH_SECRET
pnpm db:migrate
pnpm user:create
pnpm secrets:install
pnpm dev
```

The first `pnpm install` also generates the Worker types (`Env`, `D1Database`) in `.cloudflare/types`. pnpm
skips this step when dependencies are up to date, so if that folder is deleted, run `pnpm cf workers types`.

The app runs at http://localhost:5173. There is no sign-up page: users are created only with
`pnpm user:create`. To add banks and cards, also set up [Pluggy](#banks-and-cards).

## Connecting Claude

It works with the deployed app, whose address has to be the `BETTER_AUTH_URL` secret, as Claude only reaches public
addresses. [What Claude can read](docs/product.md#asking-claude) goes into the conversation with it.

1. In Claude, open the settings, then "Connectors", and add a custom connector with the address of the app followed by
   `/mcp`, such as `https://example.com/mcp`.
2. Connect it. The app opens to sign in, when not signed in yet, and then to authorize.
3. In a conversation, turn the connector on and ask, for example, what was spent on average in the last 3 months, or
   for a view that compares the last month with the one before by category.

A new version of the app may add tools that a conversation already open does not have. Start a new one, and if they are
still missing, disconnect the connector and connect it again.

To disconnect, remove the connector in the same settings. The app has no screen for it: to cut every connection from its
side, run `DELETE FROM oauth_refresh_token; DELETE FROM oauth_consent;` in the console of the D1 database, in the
Cloudflare dashboard. An access token already given still works for up to an hour.

## Git hooks

[Lefthook](https://lefthook.dev) runs `pnpm check`, `pnpm typecheck` and `pnpm test:coverage` before each push and
blocks it if any of them fails. They run on the files in the working tree, including uncommitted changes.

It also scans the commits being pushed for secrets with [Gitleaks](https://github.com/gitleaks/gitleaks).
`pnpm secrets:install` downloads it to `.tools`, which Git ignores. Without it, every push fails.
`pnpm secrets:scan` checks the whole Git history at any time.

A smaller hook refuses commits made on `main`.

`pnpm install` sets the hooks up. If the repository was initialized after that, run `pnpm lefthook install`.

## First deploy

1. Sign in with both CLIs. `cf` deploys the app; the user script reaches the remote database through
   Wrangler, which keeps its own credentials.

   ```bash
   pnpm cf auth login
   pnpm wrangler login
   ```

2. Apply the migrations and create your user.

   ```bash
   pnpm db:migrate:remote
   pnpm user:create --remote
   ```

3. Put the production values of `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL` (the public URL of the app)
   in `.dev.vars.production`, which Git ignores, and deploy.

   ```bash
   pnpm run deploy --secrets-file .dev.vars.production
   ```

The production database already exists, and its ID is in `cloudflare.config.ts`. In another Cloudflare
account, create one with `pnpm cf d1 create --name arruda-cash` and replace the ID. The local database is tied
to it, so run `pnpm db:migrate` and `pnpm user:create` again afterwards.

The deploy also creates the queue `arruda-cash-sync`, which the synchronization uses, if the account does not have it.

Later deploys only need `pnpm db:migrate:remote`, when there are new migrations, and `pnpm run deploy`.
After setting up the next section, GitHub does both.

## Banks and cards

The app reads banks and cards from [Pluggy](https://pluggy.ai), through the connections authorized in
[Meu Pluggy](https://meu.pluggy.ai). It takes three values:

| Variable               | Value                                                       |
| ---------------------- | ----------------------------------------------------------- |
| `PLUGGY_CLIENT_ID`     | Client ID of the Pluggy API access                          |
| `PLUGGY_CLIENT_SECRET` | Client Secret of the Pluggy API access                      |
| `PLUGGY_OWNER_USER_ID` | ID, in this app, of the user that the connections belong to |

They are optional. Without them the app works, but nobody can add a bank or synchronize accounts. Only the owner
can, and to every other user the app behaves as if the values were not set.

1. In Meu Pluggy, connect your banks. Then open "Acesso à API", turn the API access on, select the connections and
   take the Client ID, the Client Secret and the ID of each connection (`itemId`). Pluggy has a
   [guide](https://docs.pluggy.ai/docs/guides/meu-pluggy-personal-use).

2. After creating your user, find its ID. In the local database:

   ```bash
   pnpm cf d1 raw d558ed67-4fc9-42f9-a2e1-2c22199cb6de --local --sql "SELECT id, email FROM user"
   ```

   The published database gives the same person another ID. Read it with the same command without `--local`,
   after `pnpm cf auth login`.

3. For `pnpm dev`, put the three values in `.dev.vars` and restart it.

4. For the published app, after the first deploy, add each value in the Cloudflare dashboard: Workers & Pages >
   `arruda-cash` > Settings > Variables and Secrets > Add, with the type Secret, and then Deploy. Later deploys
   keep them. `--secrets-file` cannot send them: it only uploads the secrets declared in `cloudflare.config.ts`,
   and these are declared only in development mode, because a declared secret that is missing blocks the deploy.

5. In the app, open "Bancos e cartões" and add each connection, with a name for the bank and its ID. If Pluggy
   changes the ID of a connection, edit the bank and replace it.

## Continuous integration and deployment

`.github/workflows/ci.yml` runs on every pull request and on every push to `main`: lint, types, tests,
missing migrations, build, secrets in the Git history and dependencies with known vulnerabilities.

On `main`, it can then apply the migrations and deploy. To turn that on, after the first manual deploy, open
the repository settings on GitHub, under Secrets and variables > Actions, and add:

| Kind     | Name                    | Value                                                     |
| -------- | ----------------------- | --------------------------------------------------------- |
| Secret   | `CLOUDFLARE_API_TOKEN`  | A token limited to editing Workers scripts, D1 and Queues |
| Secret   | `CLOUDFLARE_ACCOUNT_ID` | The ID of the Cloudflare account                          |
| Variable | `DEPLOY_ENABLED`        | `true`                                                    |

This deploy uses `--force`, because without it `cf` refuses to replace a Worker that was last edited in the
Cloudflare dashboard, as happens after adding a secret there. Secrets are kept, but any other setting changed in the
dashboard can be overwritten: change it in `cloudflare.config.ts` instead.

Claude reviews a pull request of the owner when it is opened or stops being a draft, unless it only changes `design/`,
and again when the owner comments `@claude review`. Nobody else can start it, not even with a pull request from a fork.
The skill in [.claude/skills/pr-review](.claude/skills/pr-review/SKILL.md) gathers the context, has the `/code-review`
of Claude Code find what may be wrong, with Opus in the first review and Sonnet in the ones asked for, and gives that to
a [separate evaluator](.claude/agents/review-evaluator.md) on Opus, which can only read, follows the
[REVIEW.md](REVIEW.md) of `main` and keeps only what is worth a comment. It needs the `CLAUDE_CODE_OAUTH_TOKEN` secret,
which `/install-github-app` creates from Claude Code, and uses the limits of that subscription.

Dependabot opens pull requests once a month with new versions of packages and actions, at least a week after
their release, and at any time for vulnerable ones. Claude does not review them. Read the release notes before
merging, because a merge goes to production. The Gitleaks version is updated by hand, in `ci.yml` and
`scripts/install-gitleaks.ts`.

Migrations run before the new version is live, so the previous version must keep working with them. To
remove or rename a column, first deploy code that no longer uses it.

## Finding a problem in production

The Cloudflare dashboard keeps the logs in **Workers & Pages → arruda-cash → Observability**, for seven days on
the Free plan. To follow them as they happen:

```sh
pnpm cf observability tail --worker arruda-cash
```

To see what needs a look, filter by `level` equal to `error` or `warn`, not by the message:

- A `failure` line was written by the app, and the table below reads it.
- A line with `source` equal to `auth` comes from Better Auth, with its own message.
- A Worker that is stopped, such as for exceeding the CPU limit, cannot write a line. Cloudflare still records the
  invocation: filter by `$workers.outcome` different from `ok`.

A synchronization runs in the queue, so its lines have no `requestId`: filter by `userId` or `accountId`. One that the app
calls interrupted may have been stopped by Cloudflare, which is the last case above.

Every error answer of the API has a `requestId`, also in the `X-Request-Id` header: filter by it to find that
request.

| `source`   | `kind`             | What happened                                                            |
| ---------- | ------------------ | ------------------------------------------------------------------------ |
| `app`      |                    | A bug in the app. The line has the stack                                 |
| `database` |                    | A query to D1 failed                                                     |
| `pluggy`   | `unavailable`      | Pluggy is down, slow or refusing calls for the moment                    |
| `pluggy`   | `not_found`        | A saved connection is not there anymore. Update its ID in the app        |
| `pluggy`   | `unauthorized`     | The keys were refused. Check the three `PLUGGY_*` secrets                |
| `pluggy`   | `rejected`         | Pluggy refused the request the app built                                 |
| `pluggy`   | `invalid_response` | The answer has another format than expected; `issues` names what differs |

## Workers Free plan

The Free plan allows 10 ms of CPU per request, and verifying a password with scrypt takes longer than
that. Cloudflare tolerates occasional excess, so sign-in may work, but if it starts failing with
error 1102, move to the Workers Paid plan.
