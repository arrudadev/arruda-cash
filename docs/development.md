# Development workflow

How a change goes from request to `main`. It applies to people and agents alike.

## 1. Understand

- Read [product.md](product.md), [architecture.md](architecture.md) and the module closest to the change.
- If a business rule, a field or the expected behavior is missing or ambiguous, ask before writing code. Do
  not invent it. Write the answer in `product.md`, in the same branch.
- Keep to what was asked. Report other problems you find instead of fixing them in the same branch.

## 2. Branch

`main` is always deployable: every push to it can go to production. Never commit to it; a Git hook refuses
the attempt. Start each change from an updated `main`, in its own branch:

```bash
git switch main
git pull --ff-only
git switch -c feat/recurring-notes
```

If the working tree has changes that are not yours, stop and ask. Do not stash, commit or discard them.

Branches are named `<type>/<short-description>`, in English, lowercase and with hyphens:

| Type       | Use it for                                       |
| ---------- | ------------------------------------------------ |
| `feat`     | Something new for the user                       |
| `fix`      | A bug                                            |
| `refactor` | Restructuring that keeps the behavior            |
| `docs`     | Documentation only                               |
| `test`     | Tests only                                       |
| `chore`    | Dependencies, configuration, CI and other upkeep |

One branch holds one change. If the description needs an "and", it is probably two branches.

## 3. Build

For a feature that crosses the whole stack, work from the data outwards. Each step can be reviewed on its own:

1. Schema and its migration, generated with `pnpm db:generate --name <name>`
2. Repository, with tests against D1, including access by a second user
3. Service, with tests for the business rules
4. Controller and routes, mounted in `app.ts`, with tests over HTTP
5. Web hooks, components and pages, with tests from the page down

For a bug, first write a test that fails because of it, then fix it.

Update the documentation in the same branch when a change makes it wrong: `product.md` for what the app does and what was
decided, `architecture.md` for how it does it.

## 4. Commit

Commits are atomic: each one is a single logical change, with its tests, and passes `pnpm check`,
`pnpm typecheck` and `pnpm test` by itself. Commit when a step is complete, not all at once at the end, and do
not mix formatting or refactoring with a change in behavior.

Messages follow [Conventional Commits](https://www.conventionalcommits.org), with the same types as the
branches and the module as the scope:

```text
feat(notes): let users pin a note

Pinned notes stay at the top of the list, so the repository now sorts by
pin date before creation date.
```

- The first line is in the imperative, up to 72 characters, without a final period.
- The body is optional. Use it to explain why, not to describe the diff.
- Stage files by name and review `git diff --staged` before each commit. Delete the comments that only describe the code.

## 5. Verify

Before calling a change done:

- `pnpm check`, `pnpm typecheck` and `pnpm test:coverage` pass.
- Changes to the interface were exercised in the running app, not only in tests.
- The user data rules in [CLAUDE.md](../CLAUDE.md#user-data) hold.
- Anything that was not tested is stated.

Never skip the hooks with `--no-verify`, and never weaken a test or a lint rule, lower the minimum coverage or leave
a file out of it to make a change pass. If one of them is wrong, say so.

## 6. Integrate

Push the branch and open a pull request against `main`. Agents do this only when asked, and never merge.

- The title follows the commit format. The description uses the sections below.
- Claude reviews a pull request once, when it is opened or stops being a draft, unless it only changes `design/`. Open it as a
  draft while it is unfinished. After fixing what matters, comment `@claude review` for another review before the merge.
- Check each finding against the code before acting on it.
- To run the same review here without posting anything, use `claude --setting-sources project "/pr-review <number>"`. The
  option leaves personal skills out, because one called `code-review` would take the place of the one of Claude Code. What
  each step wrote stays in `.review/`.
- An **Important** has a comment on its line, and is fixed or answered before the merge, with its conversation resolved. An
  answer says why it stays. If the reason is a decision, write it in [product.md](product.md), or the next review will not know
  it.
- The **Bugs** are together in one comment. Fix the ones that are worth it. The others can stay without an answer: a reviewer
  always finds something, and fixing everything adds code that nobody needs.
- CI must pass. Merge with "Create a merge commit", the only method that GitHub accepts here. It keeps the atomic commits
  and lets a whole pull request be reverted at once. GitHub deletes the remote branch. To delete the local one, switch to
  `main`, run `git pull --prune` and then `git branch -d <branch>`, which refuses if a commit did not reach `main`.
- A branch does not have to be up to date with `main` to be merged, so a merge does not force the other pull requests to
  run CI again. Two of them may pass alone and fail together. CI runs again on `main` and only deploys if it passes, so
  fix `main` before merging anything else.
- Pick up changes from `main` when there is a conflict or the branch needs them: rebase it and push it with
  `--force-with-lease`. Never force-push `main`.
- If `main` gained a migration in the meantime, keep the one from `main`, delete yours and generate it again.
  This is safe only because an unmerged migration has not reached production.

Pull request descriptions are in English and have these sections:

| Section                  | Content                                                                      |
| ------------------------ | ---------------------------------------------------------------------------- |
| `## What and why`        | What was asked, what changes for the user or the code, and the reason        |
| `## How it was verified` | What was run or exercised, and the result                                    |
| `## Not tested`          | What was not tested or was left out, and why. Write "Nothing" if it is empty |
| `## User data`           | Only if it touches user data: how it is isolated and which tests prove it    |
| `## Migration`           | Only if there is one: why the version still running keeps working            |

Keep it short and do not list the files or repeat the diff. Update it when later commits make it wrong.
