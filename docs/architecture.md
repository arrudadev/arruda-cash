# Architecture

How the code is organized and how each part works. [product.md](product.md) says what the app does and what was decided.

One Cloudflare Worker serves everything. Requests to `/api/*`, `/mcp` and `/.well-known/*` run the Hono app; every
other path is served from the static assets of the React SPA. The same Worker publishes and consumes a queue, for what does not fit
in a request.

```text
src/
  worker/                 API
    index.ts              Worker entrypoint
    app.ts                Composition root of the API: creates shared dependencies and mounts modules
    queue.ts              Composition root of the queue consumer
    platform/             Foundation shared by all modules
      config/             Environment validation
      database/           D1 connection and migrations
      http/               Router, error handling and input validation
      logger/             Pino, writing JSON lines to the console
      platform.ts         Builds the platform from the Worker bindings
    modules/<feature>/    One folder per domain
  web/                    React SPA
    main.tsx, routes.tsx  Entrypoint and route table
    global/               Components, hooks, lib and styles shared by features
    features/<feature>/   One folder per domain
scripts/                  Command-line tasks that run in Node.js
test/                     Test setup; the tests live next to the code
```

## Worker

### Modules

| Module         | Owns                                                                | Uses                                           |
| -------------- | ------------------------------------------------------------------- | ---------------------------------------------- |
| `auth`         | Users, sessions and sign-in, through Better Auth                    |                                                |
| `pluggy`       | The client of Pluggy. It has no tables or routes                    |                                                |
| `accounts`     | Banks, their accounts and which are on                              | `pluggy`                                       |
| `transactions` | Transactions, corrections, rules, totals and how a page is imported | `pluggy`, `accounts`, `categories`             |
| `categories`   | Categories                                                          | `transactions`, through `CategoryUsageService` |
| `sync`         | The runs of the synchronization and the queue                       | `accounts`, `transactions`                     |
| `commitments`  | Fixed bills and subscriptions                                       | `transactions`, through `InstallmentsService`  |
| `mcp`          | The MCP server that Claude reads from. It has no tables             | the services of the modules above              |

### Layers

Each module is split by responsibility, and each layer knows only the one below it.

| File                      | Responsibility                                                                |
| ------------------------- | ----------------------------------------------------------------------------- |
| `<feature>.routes.ts`     | Builds the layers, injects dependencies and maps paths to the controller      |
| `<feature>.controller.ts` | API entry point: validates input, calls the service, shapes the response      |
| `<feature>.consumer.ts`   | Queue entry point: validates a message, calls the service, says if it is done |
| `<feature>.service.ts`    | Business rules; knows nothing about HTTP or SQL                               |
| `<feature>.repository.ts` | Drizzle queries; the only layer that touches the database                     |
| `<feature>.schema.ts`     | Drizzle tables owned by the module                                            |

`platform` never imports from `modules`. A module uses another module through its service, never through
its repository or tables; the exception is a foreign key between `*.schema.ts` files. Biome enforces these
rules by restricting what each kind of file may import, so keep the file suffixes.

### Dependency injection

Dependencies are plain constructor or factory arguments; there is no container. `app.ts` creates what
modules share, and each `routes` file builds its own layers. `sync` uses services of other modules, so `queue.ts` builds
it for both the API and the consumer. This is the shape of a module, using a
hypothetical `notes` feature:

```ts
// notes.repository.ts
export class NotesRepository {
  constructor(private readonly database: Database) {}

  listByUser(userId: string) {
    return this.database.select().from(notes).where(eq(notes.userId, userId));
  }

  async delete(userId: string, id: string) {
    const deleted = await this.database
      .delete(notes)
      .where(and(eq(notes.id, id), eq(notes.userId, userId)))
      .returning({ id: notes.id });
    return deleted.length > 0;
  }
}

// notes.service.ts
export class NotesService {
  constructor(private readonly repository: NotesRepository) {}

  list(userId: string) {
    return this.repository.listByUser(userId);
  }

  async delete(userId: string, id: string) {
    if (!(await this.repository.delete(userId, id))) {
      throw new NotFoundError("Note not found");
    }
  }
}

// notes.controller.ts
export class NotesController {
  constructor(private readonly service: NotesService) {}

  list = async (c: Context<AuthenticatedEnv>) => c.json(await this.service.list(c.var.user.id));

  delete = async (c: Context<AuthenticatedEnv, "/:id">) => {
    await this.service.delete(c.var.user.id, c.req.param("id"));
    return c.body(null, 204);
  };
}

// notes.routes.ts
export function createNotesRoutes({ database }: NotesDependencies) {
  const controller = new NotesController(new NotesService(new NotesRepository(database)));

  return new Hono<AuthenticatedEnv>().get("/", controller.list).delete("/:id", controller.delete);
}

// app.ts, after the session check
app.route("/api/notes", createNotesRoutes({ database }));
```

### Outside services

A module that calls an outside API keeps its URLs and response formats in `<feature>.client.ts`, which receives
`fetch` as an argument, so that tests can stub it. `pluggy` is one: it has no routes or tables, and `accounts` and
`transactions` use it through `PluggyService`, which lets only the owner of the keys reach Pluggy. A client throws
a subclass of `ExternalServiceError`, which tells why the call failed: the service did not answer (`unavailable`),
does not know what was asked for (`not_found`), refused our keys (`unauthorized`) or our request (`rejected`), or
answered something unexpected (`invalid_response`). It carries the operation, the status and the fields that did
not match, never what was sent or received, because it reaches the logs.

A call that only reads may be made again, once, when the service failed for a moment: a network error or a `500`,
`502`, `503` or `504`. A timeout, a `429` or a refusal is not repeated. Count the repetitions against the limit of
subrequests of the request, as `PluggyClient` does.

A secret that the app can work without is declared in `cloudflare.config.ts` only in development mode, because a
declared secret that is missing blocks the deploy.

### HTTP

- Validate input with `validate(target, zodSchema)`. Failures become a `400` listing the invalid paths.
- Services throw `AppError` subclasses such as `NotFoundError`. The router turns them into
  `{ "error": { "code", "message", "requestId" } }`. Any other error is returned as a generic `500`. A `5xx`
  that wraps another error passes it as `cause`, which the logs show.
- Responses are never cached (`Cache-Control: no-store`) and carry security headers. The headers of the
  static files, including the Content Security Policy, are in `public/_headers`.

### Logs

Logs are for finding what is broken, so they hold little and always in the same shape:

- Each request is one `info` line, `request`, with the `requestId`, method, path, status and duration, the
  `userId` when there is a session and the error `code` when it failed.
- A failure worth investigating is one `failure` line with the error and its `source`: `app`, `database` or the
  name of the outside service. It is `warn` when there is nothing for us to fix, such as a service that is down,
  and `error` otherwise.
- The router writes that line for every `5xx`. A `4xx` is a mistake of the client and adds nothing.
- A queue consumer logs each failed attempt and lets no error escape, because Cloudflare would log its message as it is,
  with the parameters of a failed query.
- Code that handles a failure and carries on calls `logFailure`, or nobody will know about it. Code that throws
  does not log, so that each failure is logged once.

### Database

Modules own their tables in `*.schema.ts`. Drizzle Kit reads those files and writes SQL to
`platform/database/migrations`, which the `cf` CLI applies to local and remote databases.

D1 has no interactive transactions. Use `database.batch()` for writes that must succeed together.

A statement accepts 100 parameters. To write many rows at once, send them as one JSON parameter and read it with
`json_each`, as `TransactionsRepository` does.

In a batch, D1 gives each row by the names of its columns, so two columns written with the same SQL, which only differ in
their parameters, become one. Name them with `.as()`, as `OverviewRepository` does.

With this driver, a raw statement with parameters cannot go in a batch. One written in SQL that has to is built as
`insert().select(sql)`, with every column in the order that the `*.schema.ts` declares, as `applyRules` does. That may
not be the order of the table, where a column added later is the last one.

### Importing transactions

`TransactionImportService` reads one account in a run, identified by a `runId`: `importPage` for each page of
Pluggy, and `finish` after the last one. Workers Free allows 10 ms of CPU and 50 subrequests per execution, so each
step does little, and any of them can be repeated without changing the result.

- `import-rules.ts` decides what is imported, its sign and its day. The first installment is in the month of the
  purchase and each other one a month after the one before, on the day of the month that the bank sent but never before
  the purchase, so `date` may differ from `occurredAt`, which is the instant the bank sent.
- The payment of a card bill from a bank account is imported along with the purchases of the card, because Pluggy does
  not identify it there. The user leaves it out of the totals, as in [Corrections](#corrections).
- A page is saved in one batch with what the [rules](#rules) say about the transactions seen for the first time.
- `finish` looks at the saved transactions that the run did not see, although `occurredAt` is inside the period it
  read. One that is equal to another first saved after the last run that found it only changed its ID, and keeps its
  record. That run may have stopped before its `finish`. A correction by hand on the other record goes to the one that
  is kept, over what a rule said there, unless that one already has its own by hand. What a rule said on the other
  record goes with it. The [own description](#own-description) and the [own month](#own-month) of the other record move
  to the one that is kept, unless that one already has its own. The others are marked with `missingSince`, which puts
  them in review: the user removes or keeps them, and the mark clears itself if they come back.
- Nothing is marked before the oldest transaction received, nor when none was, because a bank may send less than it
  was asked for.

### First month

The month that the user wants to import from is in `import_start`, one row for each user, served at `/api/import-start`.
Its `preview` tells how many transactions a month would delete.

- `PUT /api/import-start` saves the month and deletes what is before it in one batch. One is before it when both its
  `date` and the `month` in which it counts are.
- The synchronization does not know about it. `savePage` compares each new transaction with it in the same statement that
  saves them, so a page that was being read when the month changed does not bring anything back.
- One that is already saved is updated whatever its date, as the user may have moved it to a month that is kept. With a
  new ID it would not be saved again, so `finish` never marks one from before the month as missing.

### Corrections

What was decided about a transaction is in `transaction_correction`, apart from what the bank sends, so importing
never overwrites it. A row has a category or a reason to leave the transaction out of the totals, and its `source`
says who decided: the `user`, or a `rule`, named in `ruleId` until it is deleted. A row of the user may have neither,
when they chose no category, so that no rule changes it. The web app saves nothing when a transaction is left as it
was, or looking at it would count as a correction by hand. It does save when the user asks for a [rule](#rules) from
it.

`transactions` asks `CategoriesService` whether a category is of the user. `categories` asks `CategoryUsageService`,
of `transactions`, how many transactions and rules use each one, and to move them before one is deleted. Without a
destination, the rules of the category are deleted with what they decided there, and what the user put there becomes
their choice of no category. That service does not use `categories`, so neither depends on the other in a circle.
Moving and deleting are two writes: if the second fails, the category is left empty, and can be deleted again.

Requests may overlap, so a category may be used or deleted after it was checked. The foreign key refuses the write
then, and the repository answers as if the service had seen it.

### Own description

The user may call a transaction something else than its `description`, which stays as Pluggy sends it because
`finish` compares it. `ownDescription` is shown in its place and `ownSearchText` is searched along with `searchText`.
Both are in `bank_transaction`, which importing updates without touching them, and not in the correction: a row there
with source `user` blocks the rules, and the rows of the rules are deleted with their category or on a new connection,
which would take the name with them. Rules compare only with the bank description, so renaming changes no category.

`PUT /api/transactions/:id/description` saves it, and `null`, an empty one or one equal to the bank description goes
back to that one. The web app sends the name apart from the correction, and only what changed.

A name given to an installment goes to every installment of its purchase. The bank does not send which purchase that
is, so `purchases.repository.ts` tells it, in SQL, by the account, the number of installments, the first month, worked out
from `date` and the number, the sign of the amount and the bank description without the number of the installment at its
end. When two have the same number, only the one of the request is named. What waits for review is not counted for that,
as it may be the old record of one that came back with another ID, but takes the name. `GET
/api/transactions/:id/purchase` tells the panel which of the two it is.

`inheritNames`, of the same file, gives an installment that has no name the one of its purchase, when it has only one
and no number twice. Importing runs it, in SQL, after saving a page, for what the page created, and again when the run
ends, for what the run first saw: beside a change of ID, what came again looked like an equal purchase until then.

### Own month

The user may count a transaction in another month than the one of its `date`, which stays as the import writes it. The
choice is `ownMonth`, in `bank_transaction` for the same reasons as the [own description](#own-description).

`month` is a column that SQLite generates from the two, virtual and indexed with `userId`. Everything of a month filters
and groups by it, through `countedIn`, and never by `date`, which only orders the lists.

`PUT /api/transactions/:id/month` saves it, and `null` or the month of the date goes back to that one. The web app sends
it after the name and before the correction, only when it changed.

### Rules

A rule gives a category, or a reason not to count, to the transactions whose description has its words. Rules are in
`transaction_rule`, of `transactions`, and served at `/api/rules`.

- `toMatchText` keeps only the words of a text, in lowercase, without accents or punctuation. Rules and transactions
  have it in `match_text`. A rule matches whole words in sequence, so `posto` does not match `imposto`. The longest
  one wins, and the oldest on a tie. A user has one rule for each `match_text`.
- The matching is SQL in D1, because an execution has not enough CPU to do it in the Worker.
- A rule acts when a transaction is imported for the first time. One that is read again is not changed, even with no
  category.
- Creating or editing a rule can also apply it to what was already imported. It changes only the transactions that it
  is the best rule for, and never what the user corrected or what waits for review. What it had categorized and no
  longer matches stays.
- What a rule decided is stored, so editing or deleting one changes nothing by itself.
- A rule can be made from the transaction being corrected: `POST /api/rules` with its `transactionId` gives it the
  result of the rule in the same batch, even over a correction by hand, because the user is choosing it then. Its
  `source` is `rule`, so a later bulk apply reaches it. When a better rule also has the words, it is saved as a
  correction by hand instead, or applying that rule would undo the choice. Nothing is saved when the transaction cannot
  be corrected or does not have the words.
- `GET /api/rules/matching/:transactionId` gives the IDs of the rules with words in a transaction, the one that wins
  first, with its category or reason, in one statement. `rule_id` does not answer that: a correction by hand loses it.
  The web app takes the rest of each rule from the list, so it has no copy of the matching.
- The panel of a transaction keeps only what was changed in it, so that the rest follows what `matching` says, such as
  after a rule was applied over it. The category and the reason are one choice, and one changed back to what was saved
  counts as not changed. Correcting, also by making a rule from the transaction, does not wait for the rules to load
  again, which may be slow or fail.
- `POST /api/rules/preview` tells what a rule would find and change before it is saved. With a `transactionId`, it also
  says whether that transaction has the words, counts as changes only the others and sends no recent transactions. The text of a rule only goes in
  request bodies.

### Totals

What was spent is the expenses less the refunds. A transaction left out by a correction, or waiting for review, does not
count. One with no category does. `POST /api/transactions/search` answers with two totals, in the same batch as the
list, so they never disagree with it:

- `monthSummary` covers the whole month, whatever the search, the filters, the tab or the page. It also says how many
  expenses and refunds it is made of, and how many were ignored or are waiting for review. One that is both is counted
  as ignored. The tab of what is to review is not only of the month, so it does not show it.
- `found` follows the search, the filters and the tab, of every page: the sum of what is in the totals among what is
  listed, and how many of those listed are not. The web app only shows it when something narrowed the list, and shows no
  sum when nothing listed counts.
- `dayTotals` is always empty. The app left open during a deploy still reads it, from when the list was divided by day,
  so the controller sends it until no such app may be open. Its texts are not kept right: until reloaded, it says that
  all of `counts.review` left the bank, although some may only have no category. Nothing is lost by it, because it opens
  those in the ordinary panel, and keeping the text would take a second count of the review in the API.

Both are negative when more came back than was spent, which the web app shows with the `+` of a refund.

### Review

`view: "review"` of `POST /api/transactions/search` is one condition with two sides: what has `missingSince`, of every
month, and what is in the totals of the month and has no category. So a row is never listed twice, and the two sides never
overlap. A `reviewReason`, `missing` or `uncategorized`, narrows it to one of them.

- `counts.review` follows the reason asked for, as `total` does. `counts.missing` does not, because it is for the notice
  above the list of the month, which is only of what vanished.
- The overview needs nothing of this: it already totals what has no category, and counts what vanished, and adds the two.

### Fixed and variable spending

A category has a `commitment` flag, and nothing about it is stored in the transactions, so changing it changes every month
at once. `ofType`, in `TransactionsRepository`, is the one definition of what is a commitment: an installment, or what is
in one of the marked categories. The list and the [overview](#overview) both take it from there. The code calls the fixed
spending `commitments` and the variable one `everyday`.

- `categories` owns the flag, so `transactions` asks `CategoriesService.listCommitmentIds`, and the repository receives the
  IDs in one JSON parameter.
- `POST /api/transactions/search` may receive a `type`: `everyday`, `commitments`, `installments` or `no_installments`. It
  filters like the category, and the tab of the ignored leaves both out.
- A category saved in the web app invalidates what shows transactions, through `refresh.ts`, of `transactions`.

### Sorting

`POST /api/transactions/search` may receive a `sort`, with a `key` of `date`, `description`, `category`, `account` or
`amount` and a `direction`. Without one, the list goes from the newest to the oldest.

- The whole list is sorted in SQL, before the page is cut. The newest goes first among the equal ones, so that pages
  do not repeat or skip any.
- By date, what has the same day goes by the instant that the bank sent, in the same direction.
- The description is the one shown, compared without accents, case or the blanks around it. Unlike in names, its
  digits are compared one by one. By amount, `desc` starts from the biggest
  expense and ends with the refunds, and `asc` is the opposite.
- The names of the categories and of the accounts belong to other modules, so their services give the IDs in the order
  of the names that the user sees, and the repository receives them in one JSON parameter. Numbers in a name count as
  numbers, and equal names are ordered by ID, so that every page is cut from the same order.
- By category, what has none goes after the others in both directions, and what is ignored after that.

### Commitments

A commitment is a fixed bill or a subscription that the user types, with an estimate of what it costs each month. It is
planning: it has no link with transactions, categories or rules, nothing says whether it was paid, and what is committed
in a month is never added to what was [spent](#totals). The card installments of the month, which come from the bank,
count in what is committed too.

- `commitment` has one row for each one, with a `startMonth` and an optional `endMonth`, so nothing is stored by month.
  `GET /api/commitments?month=` filters in SQL the ones that count in the month, and its `hasAny` tells a user without
  any from a month without any.
- Editing one changes the past months too, on purpose, as there is no history of amounts. Ending one is filling its last
  month: there is no disabled state, nor a list of the ended ones. Deleting takes it out of every month.
- The installments of a month are its expenses with an `installmentTotal`, without those [ignored](#corrections) or
  waiting for review. `InstallmentsService`, of `transactions`, lists them, and `app.ts` passes it to the commitments,
  so `transactions` does not know `commitments`. The same request answers with them in `installments`, apart from
  `hasAny`.
- Nothing is projected: the bank sends the future installments, and [importing](#importing-transactions) puts each in
  its own month. The last month of one is worked out from its date and number, as the month it is shown in may be one
  the user [moved it to](#own-month).
- They come as the items of the [list of transactions](#totals), built by the same function, so the web app opens them in
  the same panel, which also needs the accounts and the categories.
- A refund is a credit of its own, so it does not take out the installments of the purchase: the user marks each one
  as not counted.
- The total of the month counts every commitment and installment, whatever the tab. The month and the tab are in the
  address of the page, and the amounts of the commitments only go in request bodies.
- A change in the transactions also invalidates the commitments in the web app, through `refresh.ts`, of `transactions`.
- `GET /api/commitments/months?from=&until=` totals each month of a period of at most 13, apart for the installments and
  for the rest, for the chart of the [overview](#overview). It reads each side in one query, with the same conditions as a
  month of the list, which a test compares. The months that have nothing are filled in the service.

### Overview

`GET /api/overview?month=&until=&type=` answers with what the start page shows of the transactions of a month. It is in
`transactions`, which owns the tables, and reads them in one batch, so that its numbers agree with each other.

- The repository totals each category, in the month and in the one before, of everything and of the
  [variable spending](#fixed-and-variable-spending). The service sums those into the totals, which therefore cannot
  disagree with the categories, and are the ones of the [list of transactions](#totals). The fixed spending is the
  difference between the two, so that they always add up.
- With `type=everyday` or `type=commitments`, the categories, the months and the accounts are only of that side, while
  the three totals stay. The count of each month is always of everything, so that the history starts in the same month
  either way.
- It also totals each account of the month and each of the twelve months that end in `until`, all grouped in SQL with
  the same condition as the totals. The service adds the months with nothing.
- The [first month](#first-month) is read by the service. With one, the month before it is not asked for, and the history
  neither asks for the months before it nor sends them, but for the open one. The answer tells it in `importStart`, so
  that the web app hides what would compare.
- The web app works out `until`, so that the server does not depend on the clock. It goes from `month` to 11 months
  after it, and is `month` when missing, because the app left open during a deploy does not send it.
- `biggest` is always empty. The app left open during a deploy still reads it, from when the page listed the biggest
  expenses.
- It sends the IDs of the categories and of the accounts, not their names or colors, which the web app already has. The
  web app also adds the accounts that are on and have nothing.
- What is committed comes from [`GET /api/commitments`](#commitments), and the web app puts the two side by side, so
  `transactions` still does not know `commitments`. The page dims while either one loads another month.
- The panel of a category or of an account lists with `POST /api/transactions/search`, in pages of 100 that add up, and
  takes its total from the row, so it has no endpoint of its own. The list also has what waits for review, which the web
  app leaves out. Its query is under the key of the transactions, so a correction loads it again.
- The chart of commitments asks [`GET /api/commitments/months`](#commitments), only when it is chosen. The web app works
  out the period from the open month, the current one and `importStart`, with one month before the first bar to compare
  it with. An open month from before the first one takes its amount from the commitments already loaded.
- The bars are HTML elements with the colors of the theme, as a chart library would weigh on the start page. Each amount
  is also written, so the bars are hidden from screen readers.
- The two totals and the rows change with a container query and not with `md`, because the sidebar takes a width that
  the screen does not tell.
- The month and the type are in the address, and the end of the history is not, as it follows from the month. Which
  accounts are listed, and which chart is shown, are state of the page. A change in the transactions invalidates the overview, through `refresh.ts`.

### Synchronizing

A synchronization is a run on the server, which goes on if the browser closes. `POST /api/sync` starts one, or answers
with the one that is running, and `GET /api/sync` tells how it is going. It goes through the queue `arruda-cash-sync`,
one step for each message, for the limits of an execution described above:

| Message  | Step                                                                                    | Then sends                   |
| -------- | --------------------------------------------------------------------------------------- | ---------------------------- |
| `banks`  | Updates the banks and saves as `pending` every account that is on, in a bank that is ok | One `page` for each account  |
| `page`   | Imports one page of an account                                                          | The next `page`, or `finish` |
| `finish` | Looks for what is missing in the account and saves it as `done`                         | Nothing                      |

- `sync_run` has the current run of each user and `account_sync` how each account of it is going. The state is worked out
  when it is read: a run is finished when it is past the banks and no account is `pending`, and interrupted five minutes
  after its last step started. The slowest step takes about two, so it is over before another run may start.
- The stage of the banks ends only after the messages of the accounts are sent. Until then `banks` is done again, except
  for the accounts that the run already has, and after that a repeated one does nothing and cannot fail the run.
- The queue may deliver a message twice, late or out of order. A step does nothing if its run is not the current one, if
  the run failed or if its account is not `pending`, and then it does not count as progress. Any step can be repeated.
- An account is read from 12 months ago the first time, and also when the connection changed its `pluggyAccountId`. After
  that, it is read from 90 days before its last complete read started. The day does not change during a run, nor in the
  runs after a first read that did not end, because what it saved with new IDs would stay duplicated before a later day.
- An `AppError`, such as Pluggy not answering, is not tried again: it fails the run in `banks`, and only the account in
  the others. Any other error is tried again by the queue, ten seconds later, and fails the same way in the last attempt.
- `maxRetries` is in `cloudflare.config.ts` and in `sync.messages.ts`, and must be the same in both.

### User data

Data is isolated in every layer, so one mistake is not enough to expose it.

- `app.ts` requires a session for every `/api/*` route except `/api/auth`, so a new route is private even if
  its author forgets about it.
- [`/mcp`](#mcp-server) takes an access token instead of a session, and its `userId` is the subject of that token.
- A message of the queue has no session. Its `userId` is the one of the session that started the run, which
  `SyncService.start` puts in the first message and each step passes on. A message carries nothing else but IDs and the
  cursor of the page.
- Repositories filter by `userId`, as in the example above. A record of another user looks like a missing one.
- A table that points at another table of the same user references its ID and `userId` together, as
  `bank_account` does with `bank`, so a wrong ID cannot join the data of two users.
- The logger strips the parameters that Drizzle adds to the errors of failed queries, and Better Auth reports
  through that same logger.
- The web app drops all cached data, loaded or sent, when someone signs in or out.

### Authentication

The `auth` module wraps Better Auth, mounted at `/api/auth`. It departs from the standard layers because
Better Auth provides its own endpoints and queries through its Drizzle adapter.

- Sign-in uses email and password. The sign-up endpoint is disabled, and `scripts/create-user.ts` creates
  users through `UserProvisioningService`.
- `createRequireSession(auth)` protects the API and exposes `c.var.user` and `c.var.session`.
- Rate limiting counters live in D1 because Worker isolates do not share memory.
- `auth.schema.ts` is generated by `pnpm auth:schema`.

### Authorizing Claude

The app is the OAuth authorization server of its own MCP server, through the `mcp` plugin of Better Auth, which brings
its OAuth provider. The `jwt` plugin signs the access tokens, and `cimd` reads who a client is.

- `/.well-known/oauth-protected-resource/mcp` and `/.well-known/oauth-authorization-server/api/auth` are public, and are
  how a client finds the rest from the address of `/mcp`. A request there without a token is answered with a `401` that
  points at the first one.
- There is no registration. A client is identified by the URL of a document that it publishes, its
  [Client ID Metadata Document](https://datatracker.ietf.org/doc/draft-ietf-oauth-client-id-metadata-document/), and
  only the ones under `https://claude.ai/oauth/` are accepted. So the Worker only ever fetches that host, and no one
  else can ask the person for access.
- `@better-auth/cimd/node` does not run in Workers, which cannot pin the address that a name resolves to, so
  `claude.client.ts` fetches with `fetch`, without following redirects. Workers reaches no private address.
- The authorization code flow with PKCE goes through `/login` and `/consent`. The request is in the address of both,
  signed for a few minutes, and `oauthProviderClient` sends it back with each call.
- An access token is a JWT of one hour, meant for the `/mcp` of `BETTER_AUTH_URL`, which is why that has to be the
  address that the person adds to Claude. A refresh token lasts 30 days from its last use, and changes at each one.
- The scopes are `expenses:read`, which `/mcp` requires, and `offline_access`, for the refresh token. Endpoints of the
  plugins that the connection does not use, such as managing clients, are off.

### MCP server

`/mcp` is the Streamable HTTP transport of the [Model Context Protocol](https://modelcontextprotocol.io), without
sessions: each request builds its own server, which lasts until it is answered, so any isolate can take any request.

- `requireMcpAuth` checks the signature, issuer, audience, expiry and scope of the token, with the keys read from D1 in
  the same request. The tools receive the user of the token when the server is built, and take none as an argument.
- `mcp.routes.ts` builds the layers. `mcp.controller.ts` declares the tools and their inputs, `mcp.service.ts` answers
  them with names instead of IDs and amounts in reais, and `mcp.period.ts` says which months a question is about.
  `mcp.context.ts` is what every answer needs of the user first: the names and the first month.
- What was spent comes from `SpendingService`, of `transactions`, which totals and lists any period in SQL with the
  conditions of [the totals](#totals) and of the [fixed and variable spending](#fixed-and-variable-spending).
- Names and descriptions of transactions are sent in fields of their own, never inside a sentence, because they come
  from outside and a model reads them.
- The SDK answers with the message of any error thrown by a tool and logs nothing, so the controller catches them. It
  tells the client the message of a `4xx` and nothing of the rest, and [logs](#logs) that.

#### The view

`show_view` draws inside the conversation, with [MCP Apps](https://github.com/modelcontextprotocol/ext-apps). The tool
names a page in `_meta.ui.resourceUri`, which the client reads as a resource and shows in a frame, and then sends it the
result of the call. A client without MCP Apps gets the same data as text.

- The inputs, in `mcp.inputs.ts`, are up to six blocks, each a query. The schemas are strict, so an amount sent by the
  model is refused. `mcp-view.service.ts` answers each one, and six comparisons stay under the 50 queries of a request.
- The page is the same for everyone and has no data. `vite.view.config.ts` builds it from `mcp-view.html` and
  `src/web/mcp-view.tsx` into one file, `public/mcp-view.txt`, which `pnpm dev` and `pnpm build` make first. The Worker
  reads it from the assets, so it is not in its bundle. It is a `.txt` because the assets answer a `.html` at another
  address, and anyone may open it.
- It asks for nothing, so it declares no origin and the client gives it its narrowest policy. That policy refuses fonts
  in a `data:` address, so the page loads Geist from bytes, and refuses `eval`, so Zod is told not to try it.
- It draws with the components of the app, from `features/mcp-view`. Those that it shares with the screens take what
  needs the router or the API from whoever draws them, such as the link of a bar.
- Its theme is the one of the app, `global/styles/theme.css`, always dark. Outside the card it is transparent, and it
  takes the color scheme of the conversation, or the frame would be painted.
- `view-data.ts` repeats in the web app the shape that the worker answers, as the web app never imports from it.
- It has no width of the screen to go by, only its own, so the bars and the table measure themselves.

## Web

```text
features/<feature>/
  components/   Components used only by the feature
  hooks/        API access and feature logic
  lib/          Clients and helpers
  pages/        Route components
```

- Hooks are the only layer that talks to the API. They wrap calls in TanStack Query, so components get
  data, loading and error states without knowing where they come from. Biome keeps components and pages from
  importing the API client or TanStack Query.
- Hooks call the API with `apiRequest` from `global/lib/api-client.ts`. It throws `ApiError`, with a message
  ready for the user and the API error `code`. After a `401`, the session is checked again and the user goes
  back to the login page.
- The server owns the synchronization, and the browser only starts it and asks how it is going. `useSyncWatcher`, in
  `AppLayout`, asks once when the app opens and then every 3 seconds, only while it runs and the tab is visible. When
  it ends, it loads the accounts, the transactions, the categories, the rules, the commitments and the overview again
  and tells the result with a toast, on any page.
- The address says which month a screen shows, and one without `month` is the current one. `useKeptMonth`, in
  `AppLayout`, reads it from there and remembers the last one in memory, which the links of the sidebar and of the bottom
  bar put in the address of the screens that have a month.
- `useSearch`, in `transactions`, keeps the month, the page, the tab, the reason of the review, the category, the account,
  the type and the sort in the address, and the text of the search only in the state of the page. The search is a `POST`, so the text goes in the body. So
  does the size of the page, which may only be 25, 50 or 100, and is 25 when it is not sent.
- The headers of the table of transactions, or the filters on mobile, change the [sort](#sorting). Without one the list
  goes by date, so its header shows that direction, the `defaultDirection` of the column, and only the other one is
  asked for. Between `md` and `lg` the columns of the date and of the account are hidden, and their headers with them.
- The API sends the categories, the rules and the commitments of a month whole, so their lists search, sort and page in
  the browser, with `useListView` and `ListFrame`, from `global`. The commitments and the installments are one list
  there, and another tab or month goes back to the first page of it. The page and the sort are in the address, and the
  text of the search only in the state of the list. Text is compared without accents or case. Between `md` and `lg` the
  table of the rules has no column of the reason, which goes under the result.
- A list with a search has its tabs and, below them, `ListToolbar`, from `global`: the search field and, as its
  children, the filters from 768 px up or one icon button below that. `ListFrame` draws it for the lists above, and the
  transactions draw it themselves. It stays out of what waits for data, so that typing does not lose the focus; where it
  cannot, the skeleton has `ListToolbarSkeleton` in its place.
- The size of a page is a preference of the device, one for these lists and the transactions, in `localStorage`
  through `usePageSize`. It is not data of the user, so signing out keeps it.
- `ErrorPage` replaces any page that throws while rendering.
- A feature may use hooks and components of another feature. `global` never imports from `features`, and
  the web app never imports from the worker. Biome enforces both.
- Code moves to `global` when a second feature needs it.
- Routes that need a session are children of `RequireAuth` in `routes.tsx`. Under it, `AppLayout`, from the
  `navigation` feature, draws the sidebar from 768 px up around the page, and below that a header with the name of the app
  and the bottom bar.
- A page is a `Page` with its title. `EmptyPage` is what it shows when there is nothing to list, and `LoadError`
  when its data did not load. `Notice` is a warning above the content, which may have an action.
- A form that edits one item opens in `SidePanel`, beside the page or in a drawer on mobile. A failed action
  outside a form is reported with a toast, from the `Toaster` mounted in `routes.tsx`.
- Where the layout only changes size, use Tailwind's `md` variant. `useIsMobile`, at the same breakpoint, is for
  when the component changes, such as a dialog that becomes a drawer.
- The interface is dark only: `index.html` sets the `dark` class and shadcn/ui tokens provide the colors.

## Tests

Vitest runs two projects.

| Project  | Environment                                    | Covers                                            |
| -------- | ---------------------------------------------- | ------------------------------------------------- |
| `worker` | `workerd`, through `@cloudflare/vitest-plugin` | Repositories, services and HTTP                   |
| `web`    | jsdom with Testing Library                     | Features, from the page down to a stubbed `fetch` |

Repository tests use a local D1 database, not a mock. The Cloudflare plugin runs them inside the Workers
runtime and the setup file applies the real migrations, so queries, constraints and the Drizzle driver
behave as in production without Docker. Plain SQLite would use a different driver, and Testcontainers has
no D1 image to run.

A migration that rewrites data has a test that applies the earlier ones to a second database, `MIGRATION_DB`, fills
it and applies the rest, as `rules-migration.test.ts` does.

Storage is isolated per test file. Tests in the same file share data.

`pnpm test:coverage` fails below the minimums in `vitest.config.ts`, which are for the whole project. Files that no
test imports count as uncovered. The shadcn/ui components, the entrypoints and the table definitions are left out,
because they have no logic of ours to test.
