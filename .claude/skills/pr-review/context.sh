#!/usr/bin/env bash
set -euo pipefail

target="${1:?Usage: context.sh <pull request number | base...head>}"
cd "$(git rev-parse --show-toplevel)"

if [[ "$target" =~ ^[0-9]+$ ]]; then
  rm -rf .review
  mkdir .review
  read -r base head < <(gh pr view "$target" --json baseRefOid,headRefOid --jq '"\(.baseRefOid) \(.headRefOid)"')
  git cat-file -e "$head" 2>/dev/null || git fetch --quiet origin "refs/pull/$target/head"
  git cat-file -e "$base" 2>/dev/null || git fetch --quiet origin "$base"

  gh pr view "$target" --json title,body --jq '"# \(.title)\n\n\(.body)"' >.review/pull-request.md

  # Anyone can comment on a public repository, and what they write must not reach the review.
  trusted='select(.user.login == "claude[bot]" or .author_association == "OWNER")'
  {
    gh api "repos/{owner}/{repo}/pulls/$target/comments" --paginate --jq ".[] | $trusted |
      {id, in_reply_to_id, user: .user.login, commit: .original_commit_id, path, line: .original_line, body}"
    gh api "repos/{owner}/{repo}/issues/$target/comments" --paginate --jq ".[] | $trusted |
      {id, user: .user.login, created_at, body}"
  } >.review/earlier-comments.json
else
  [[ "$target" == *...* ]] || { echo "Not a pull request number nor a range: $target" >&2; exit 1; }
  mkdir -p .review
  base=$(git rev-parse --verify --quiet "${target%%...*}^{commit}")
  head=$(git rev-parse --verify --quiet "${target##*...}^{commit}")
fi

# From the base, so that a change cannot loosen the rules of its own review.
git show "$base:REVIEW.md" >.review/REVIEW.md

git diff "$base...$head" -- . ':!design' ':!pnpm-lock.yaml' ':!**/migrations/meta' >.review/change.diff

echo "Base: $base"
echo "Head: $head"
echo "Lines in .review/change.diff: $(wc -l <.review/change.diff)"
