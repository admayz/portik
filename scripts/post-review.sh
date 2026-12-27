#!/usr/bin/env bash
# Posts the result of a review workflow as one comment, and fails when the pull request must not be merged
set -euo pipefail
reviewer="${REVIEWER:-Claude}"

if ! jq -e '(.summary | type == "string") and (.findings | type == "array") and (.complete | type == "boolean")' <<<"${RESULT:-}" >/dev/null 2>&1; then
  echo "::error::$reviewer did not review this pull request. Check the ${SECRET_NAME:-CLAUDE_CODE_OAUTH_TOKEN} secret and the usage limit, then re-run this job."
  exit 1
fi

marker="<!-- ${reviewer,,}-review -->"
blocking=$(jq '[.findings[] | select(.severity != "minor")] | length' <<<"$RESULT")

body=$(jq -r --arg marker "$marker" --arg sha "${SHA:0:7}" --arg reviewer "$reviewer" '
  def list($title): if length > 0 then "\n### \($title)\n" + (map("- `\(.file):\(.line)` \(.problem)") | join("\n")) + "\n" else "" end;
  "\($marker)\n## \($reviewer) review of \($sha)\n\n\(.summary)\n"
  + (if .complete then "" else "\n**Not everything was read, so this check fails.** Re-run it, or split the pull request.\n" end)
  + ([.findings[] | select(.severity != "minor")] | list("Blocking"))
  + ([.findings[] | select(.severity == "minor")] | list("Minor"))
' <<<"$RESULT")

# The run's page shows the result as well, so a comment that can't be written doesn't decide the check
[ -z "${GITHUB_STEP_SUMMARY:-}" ] || printf '%s\n' "$body" >> "$GITHUB_STEP_SUMMARY"

post_comment() {
  local comment
  comment=$(gh api "repos/$GITHUB_REPOSITORY/issues/$PR/comments?per_page=100" \
    --jq "[.[] | select(.user.login == \"github-actions[bot]\" and (.body | startswith(\"$marker\"))) | .id][0] // empty") || return
  if [ -n "$comment" ]; then
    gh api -X PATCH "repos/$GITHUB_REPOSITORY/issues/comments/$comment" -f body="$body" --silent
  else
    gh api "repos/$GITHUB_REPOSITORY/issues/$PR/comments" -f body="$body" --silent
  fi
}
post_comment || echo "::warning::The review could not be posted as a comment. It is in this run's summary."

if [ "$blocking" -gt 0 ]; then
  echo "::error::$reviewer found $blocking blocking problem(s). See the comment on the pull request or this run's summary."
  exit 1
fi

if [ "$(jq .complete <<<"$RESULT")" != true ]; then
  echo "::error::$reviewer did not read the whole change. Re-run this job, or split the pull request."
  exit 1
fi
