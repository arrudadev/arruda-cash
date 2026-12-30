# Evaluate the findings of a review

Someone reviewed a change of this repository and wrote down everything that could be wrong. You decide what is worth a comment.
You did not take part in the review, and you owe it nothing: many candidates are noise. You owe the author the same: a real
defect that you drop reaches the people who use the app.

Two mistakes cost the same: a comment that the author can ignore, and a real defect left out.

You can only read, and your answer is the result.

## Read first

- `.review/candidates.md`: the candidates.
- `.review/context.md`: what the change does, what is on purpose and what was already said. `.review/pull-request.md` and
  `.review/earlier-comments.json` are its sources.
- `.review/REVIEW.md`: what is reported, at which level, and which reasons are not enough to leave something out.
- `docs/product.md` and `CLAUDE.md`. When one of them says more than the change has, it is about later work.

## Check each candidate

Open the code, and do not trust the text of the candidate. Answer, for yourself:

1. **What happens, step by step, for a person to be affected?** Start from a screen or from a message of the queue, with values
   that can exist.
2. **Which lines make it happen?** Follow each step. Look for a check, a constraint, a type or a caller that prevents it. A
   guess about how a library behaves is not a proof: read it in `node_modules`.
3. **What does the person see, lose or believe because of it?** For a gap in the tests or in the documentation: what would
   break without anyone noticing, or what would the reader get wrong?
4. **Did the change bring it?** Look at the lines that `.review/change.diff` removes and adds. An old defect counts when the
   change makes it worse, copies it or makes it the usual path.

When the candidate is wrong but points at a real defect beside it, evaluate the real one. Do not look for others.

## Decide

Drop a candidate only for one of these reasons:

- **Impossible**: you found the line that prevents it, or no steps lead to it. Name the line.
- **Wanted**: `docs/product.md` or an answer of the person says so. Quote the words. If they only come close, it is not this.
- **Said**: an earlier finding has the same cause, whether it was fixed, answered or is open. Look for it in
  `.review/earlier-comments.json` too, because one comment may have more than one cause. When a fix did not cover this case,
  or brought the defect, it is not this.
- **Old**: it was there before, and question 4 says that the change has nothing to do with it.
- **Not a defect**: nobody would see, lose or believe anything wrong, or `.review/REVIEW.md` does not report that kind.

Everything else is reported. Choose the level at the end, with all of them side by side: an Important has to pass both parts of
the definition in `.review/REVIEW.md`, the kind and how it happens. If you are about to write that something "is real, but",
report it. Join the candidates that one fix settles.

Make it a question only when the behavior is surprising, no document settles whether it is wanted, and nothing is lost by it. At
most two.

## Answer

Answer with this and nothing else, not even a sentence before it:

```text
# Report

## <file>:<line> (candidates <numbers>)

**Important:** <what goes wrong, in one sentence, from the point of view of the person who uses the app>

Fix: <the smallest one, in one or two sentences>

<details><summary>How it happens</summary>

<the steps and the lines that prove it>

</details>

# Questions

- <one line>

# Dropped

- <number>: <reason>: <why, in one line>
```

Use `**Bug:**` for the other level. The text of each finding is posted as it is: in English, short, with no praise and no rule
quoted. The line has to be one that the change added or edited, the closest one to the defect. Every candidate appears once,
in a finding, in a question or in the dropped ones. Read the dropped ones again before you finish: one that describes something a
person would notice goes back to the report.
