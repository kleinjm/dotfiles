---
name: task-cleanup
description: Move James's EscrowSafe/web tasks that have no actionable steps left to Done! on the Web project board. Checks In Progress issues that can be closed (every checklist item ticked, work landed) and QA issues whose merged PRs have no user-facing change, so there is nothing to QA. Use when James asks to clean up, close out or tidy his tasks, asks "can any of my in progress issues be closed", "which QA tasks can move to Done", or runs /task-cleanup.
---

# Task cleanup

Finds James's tasks on the Web project board (`PVT_kwDOCbpDA84Ag05e`) with nothing left to do, proposes the moves, and applies them only on James's yes. Never close an issue or change a Status without his answer to the proposal.

Constants:

- Status field: `PVTSSF_lADOCbpDA84Ag05ezgV6J9w`
- Status options: In Progress `47fc9ee4`, QA `98236657`, Done! `4ef28a91`
- James's login: `kleinjm`

## 1. List the tasks

One query covers both checks. It lists every board item assigned to James whose Status is In Progress or QA, along with its closing PRs and sub-issue progress:

```sh
gh api graphql --paginate -f query='query($endCursor:String){node(id:"PVT_kwDOCbpDA84Ag05e"){... on ProjectV2{items(first:100,after:$endCursor){pageInfo{hasNextPage endCursor} nodes{id fieldValueByName(name:"Status"){... on ProjectV2ItemFieldSingleSelectValue{name}} content{... on Issue{number title state url assignees(first:5){nodes{login}} closedByPullRequestsReferences(first:5,includeClosedPrs:true){nodes{number state title}} subIssuesSummary{total completed}}}}}}}}' \
  --jq '.data.node.items.nodes[] | select((.fieldValueByName.name=="In Progress" or .fieldValueByName.name=="QA") and ([.content.assignees.nodes[]?.login]|index("kleinjm")))'
```

## 2. In Progress: can it be closed?

Do this for each open In Progress issue.

- **Closing PR still open.** Not closable. The issue closes when that PR merges.
- **No closing PR.** Read `gh issue view <n> -R EscrowSafe/web --json body,comments`, and search merged PRs with `gh pr list -R EscrowSafe/web --search "<n> in:body" --state all`. The issue is closable only when all of these hold:
  - Every `- [ ]` item in the body is ticked.
  - No open question or proposed step is left undone. A PR body that says "Not in this PR: step 2" means step 2 is still open.
  - No sub-issue is open.
  - No backfill or data migration is still pending, unless a done todo covers it: `/workspace/dotfiles/locky/orchestrator/todos/todo list --all`.
- **Evaluation or decision issue.** It can close once the decision has landed in code. For example, an "evaluate alternatives to X" issue can close after a merged PR keeps X. Ask James to confirm the outcome, and close it with a one-line comment that records the decision.

On James's yes, run `gh issue close <n> -R EscrowSafe/web --reason completed [--comment '<decision>']`. Closing moves the item to QA, so carry on with step 3 for it.

## 3. QA: does anything need QA?

Do this for each QA item whose issue is closed. An issue that is still open stays where it is.

QA is for user-facing changes. An item with no user-facing change can move to Done!. To judge one, list the non-spec paths of every merged closing PR:

```sh
gh pr view <pr> -R EscrowSafe/web --json files --jq '[.files[].path|select(startswith("spec/")|not)]|map(split("/")[0:2]|join("/"))|unique'
```

**Not user-facing: propose Done!**
- The PR is only specs, docs, CI (`.github/`), lint config, migrations or schema constraints, `lib/` middleware, or headers.
- It is a background job or error-retry fix that changes no screen, copy or flow.
- It is an audit or evaluation with no PR.

**User-facing: leave in QA**
- Any change under `app/views`, `app/components`, `app/javascript`, `app/assets`, `app/pdfs`, `config/locales` or `config/routes`.
- Any change to what a user sees or can do, such as prices, redirects, task or form behavior, or authorization.

**Ask James.** Some items fall between the two lists:
- A parent or project issue with no PR of its own. Its sub-issues carry the QA.
- A guard or 500 fix where the only visible effect is that an error page no longer appears.

Show these separately rather than guessing.

## 4. Propose, then apply

Show one table: issue (linked), title, PRs (linked), the reason, and the proposed move. Ask with one numbered question per group. On a yes, comment `no-qa` on each issue moving to Done! (`gh issue comment <n> -R EscrowSafe/web --body no-qa`), then set its Status to Done!:

```sh
gh api graphql -f query='mutation { updateProjectV2ItemFieldValue(input: {
  projectId: "PVT_kwDOCbpDA84Ag05e", itemId: "<item id>",
  fieldId: "PVTSSF_lADOCbpDA84Ag05ezgV6J9w",
  value: { singleSelectOptionId: "4ef28a91" } }) { projectV2Item { id } } }'
```

Then re-run step 1 to confirm the moves, and report in one line which items moved.
