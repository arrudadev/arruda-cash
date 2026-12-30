# Review instructions

What a review of this repository reports. The rules of the code are in [CLAUDE.md](CLAUDE.md), and what the app does on purpose
is in [docs/product.md](docs/product.md).

A review is worth reading only if everything in it matters. Each comment that could be ignored makes the next one easier to
ignore. Finding nothing is a good result, and is said in one line.

## What is reported

Only real defects, in two levels. The level is about the damage, not about how sure you are: what is not certain is not
reported.

### Important

Has to be settled before the merge. It is one of the kinds below, **and** it happens in normal use, or what it does cannot be
undone, or it is about the data of another person. When it takes a coincidence, such as two copies of a message at the same
time, two tabs or a save in the same second, and the next synchronization, a reload or the person can put it right, it is a
Bug. If most of the findings of a review are Important, the level was used too much.

- **Data of one user reaching another person**, which is the worst thing that a change can do: a query without `userId`,
  including subqueries, joins and lookups by ID, even when another check makes it harmless today; a `userId` taken from
  the request; an answer that tells someone else's record apart from a missing one; an `/api/*` route before the session
  check, or a new public one; data that stays in the browser after signing out.
- **User data where it should not be**: logs, error messages, URLs beyond what CLAUDE.md allows, real data in tests or
  documentation, or a response with data of the user that the screen does not need.
- **Wrong results**: an amount, a total, a count, a date or a list that is wrong, or an empty state that is not true.
- **Lost or changed data**: what the user typed or decided is lost, overwritten or saved without being asked. Writes that
  must succeed together but do not use `database.batch()`.
- **Something that stops working**: a crash, an action that fails or does nothing in normal use, a run that never ends or
  that fails for a moment of trouble.
- **A migration** that was edited after reaching `main`, that loses data, or that breaks the version still running.
- **A failure that would not show in the logs**, as the rules in CLAUDE.md describe.
- **A repository method without the test of a second user** that CLAUDE.md asks for.
- **A protection that became weaker**: a test, a lint rule, a security header, or a rule in CLAUDE.md, in this file or in
  `docs/`, unless the description says so and why.
- **A promise that was not kept**: the app does not do what the description of the change or `docs/product.md` says. When it is
  the document that has to change, it is a Bug.

### Bug

A real defect with less damage. It is fixed or answered, but may be left for later. For example: a message that says
something untrue, a screen that stays outdated until it is reloaded, an action that cannot be done with the keyboard, new
behavior that no test would notice breaking, or documentation that now says something false about what the code does.

A real defect is never less than a Bug, however small it is.

A tool with other names for the levels uses its lowest one for a Bug.

## What is not reported

There is no level for suggestions. If the author could ignore it forever and nobody would notice, leave it out:

- Comments in the code, whether they describe it or not. The author takes care of them before the commit. The exception is
  one that says something false and would lead to a mistake.
- What a document does not say. Only a sentence that is now false is a defect, and all of them together are one finding.
- Style, names, wording, duplicated code, abstractions, and other ways to write the same thing.
- Performance, unless it goes over a limit of the platform with the volumes in `docs/product.md`.
- What CI enforces: formatting, lint, types, coverage and import boundaries.
- `design/` and generated files: `pnpm-lock.yaml`, `auth.schema.ts`, `src/web/global/components/ui` and migration snapshots.
- What `docs/product.md` says is on purpose or lists as a known gap, exactly as it is written there. If the change makes a gap
  worse, that is reported.
- Defects that were there before and that the change neither made worse nor put in the way of more people, unless they expose
  user data. New code that copies an old defect, or makes it the usual path, has the defect.
- What depends on something that nobody has seen an outside service do, or on a value that no screen and no message can
  produce.

These are not reasons to leave a real defect out. They may only make it a Bug instead of an Important:

- It is rare, or the moment is short. What a person can hit by typing fast, pressing a button at once or using two tabs does
  happen. So does a message of the queue that comes twice, late, out of order or at the same time as its copy.
- Trying again, reloading or waiting solves it.
- The description of the pull request, a test or `docs/architecture.md` says that it works that way. The author wrote them
  along with the code. Only `docs/product.md` and an answer of the person say that something is wanted.
- It is small, or the same thing happens in another place.
