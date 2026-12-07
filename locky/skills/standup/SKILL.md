---
name: standup
description: Write James's daily standup — one bullet per task he is on or finished, plus one line for untracked work — and leave it as an unsent Slack draft in #daily-updates. Use when he asks for a standup, a daily update, or "what did I do yesterday".
---

# Standup

Produce a Slack-ready standup and leave it as a **draft**. Never send it.

The readers are product people. They want to know which tasks James is on and
which he finished, not which PRs moved, so the standup is a list of **tasks**,
not PRs. PRs and branches only decide a task's icon, or appear on the untracked
line when no task covers them.

## 1. The window

Cover the previous working day — Friday, on a Monday — through **now**. James
regularly works past midnight, so the tail of a working day carries the next
date; place work by which working session it belonged to, not by date, and say
so if you move something across the boundary. Work finished before the window
was in the last standup: leave it out.

## 2. Gather

`bin/standup.rb` is the starting point, not the output:

    cd /workspace/web && bin/standup.rb

Takes ~60s. Its PR list gives the PRs that moved in the window and the tasks
each links; its `*Today*` list gives the tasks assigned to him. Then sweep for
what it misses — plugin and container config, audits posted as issue comments,
investigations that end in an artifact, branches with no PR yet:

    # Commits across every worktree and branch
    cd /workspace/web && git log --all --since="<window start> 00:00" --format='%h %cI %an %s'

    # James's PRs in web and infra that moved in the window
    gh pr list -R EscrowSafe/<repo> --author @me --state all --search "updated:>=<window start>" \
      --json number,title,state,mergedAt,headRefName

    # Audits and long comments posted to his tasks
    gh api repos/EscrowSafe/web/issues/<n>/comments \
      --jq '.[] | select(.created_at >= "<window start>") | "\(.created_at) \(.user.login) \(.body[0:80])"'

    # Threads, for branches with no PR
    bb thread list
    bb thread show <id> --work-status --json | jq -c '{branch:.environment.branchName, work:.workStatus.mergeBase}'

Investigations produce conclusions that live only in a thread's transcript.
Check the task's issue comments first; if the conclusion is not there, ask the
thread:

    bb thread tell <id> --message-file - <<'EOF2'
    Send a short status summary to thread <this thread id> with:
        bb thread tell <this thread id> --message-file - <<'SUMMARY'
        ...
        SUMMARY
    Under 200 words: what you concluded, what you could NOT determine and what
    James must check, and your branch state. Facts only. Do not start new work.
    EOF2

Wait for replies before writing; `idle` does not mean a thread did nothing.

## 3. Map work to tasks

For every task in play, read its state, project status and parent:

    gh api graphql -f query='{ repository(owner:"EscrowSafe", name:"web") {
      issue(number: <n>) { number title state
        parent { number }
        projectItems(first: 5) { nodes {
          status: fieldValueByName(name: "Status") {
            ... on ProjectV2ItemFieldSingleSelectValue { name } } } } } } }'

- **Sub-issues roll up.** A sub-issue of a listed task gets no bullet of its
  own; it counts in the parent's sub-issue breakdown (below).
- **PRs and branches belong to the task they link**, or the one their thread's
  title or branch names. An infra PR or branch for a web task rolls into that
  task.
- The tasks to list: those assigned to him and open, plus those that closed or
  reached QA or Done in the window. A task that was already Done before the
  window is left out.

Icon from the task's project status:

| Status | Icon |
| --- | --- |
| Closed, QA or Done (in the window) | `:ship:` |
| Ready to Deploy | `:merge:` |
| Needs CR | `:eyes:` |
| In Progress, or anything else open | `:construction:` |

**Sub-issue breakdown.** For a task with sub-issues, count each once: **done**
when closed or its status is QA or Done, **in progress** when In Progress,
Needs CR or Ready to Deploy, **remaining** otherwise. Append
` - Sub-issues (<total>): <d> done, <p> in progress, <r> remaining`, dropping
any zero count:

    gh api graphql -f query='{ repository(owner:"EscrowSafe", name:"web") {
      issue(number: <n>) { subIssues(first: 50) { totalCount nodes {
        state projectItems(first: 5) { nodes {
          status: fieldValueByName(name: "Status") {
            ... on ProjectV2ItemFieldSingleSelectValue { name } } } } } } } } }'

## 4. Write it

No headings: one flat list, `:ship:` first, then `:merge:`, `:eyes:` and
`:construction:`. One bullet per task — icon, then the task as a link with its
**exact** issue title:

    - :ship: [\[Task #5740\] Capture screen resolution to UserDevices table (or elsewhere)](https://github.com/EscrowSafe/web/issues/5740)
    - :construction: [\[Task #6429\] Preview apps - Add short-lived Heroku review apps for PR verification](https://github.com/EscrowSafe/web/issues/6429) - Sub-issues (7): 6 done, 1 remaining
    - :construction: [\[Task #6384\] Investigate open Snowflake Trust Center security violations](https://github.com/EscrowSafe/web/issues/6384) - blocked on Trust Center's next scan

**Untracked work** — PRs, branches and investigations no task covers — goes on
ONE line per icon, `Untracked:` then each item linked by its PR title, or named
by branch when there is no PR (never invent a link). Include it even when it
looks like tooling: it shows his time went to more than the listed tasks.

    - :ship: Untracked: [PR approvals - Accept a bot approval for every PR](https://github.com/EscrowSafe/web/pull/6529), [QA steps skill - Pin the steps as an Iris checklist card](https://github.com/EscrowSafe/web/pull/6546)
    - :construction: Untracked: branch `some-branch`, no PR yet

Link syntax is STANDARD MARKDOWN, `[text](url)`. The draft tool does not
convert Slack's `<url|text>`; it lands as raw text. Escape the brackets around
`Task #NNNN` (`\[Task #NNNN\]`) so they do not break the link. Bold is `**x**`.

Rules that matter:

- A bullet is the task's name, its sub-issue breakdown, and — only when it is
  blocked — a short ` - blocked on <what or whom>`. Nothing else: no progress
  notes, no what-is-left.
- Leave out findings that belong on an audit checklist rather than in standup.
- NEVER mention James's personal dotfiles. Work in /workspace/dotfiles — agent
  guidance, skills, shell and editor config, bb plugin backups — is his own
  setup, not team work, and does not belong in standup in any form. Do not
  gather it and do not describe it in other words.

**Friday only:** end the message with a blank line and an empty `**Weekend**:`
heading. James fills it in himself before sending. Never add it another day or
guess at its contents.

## 5. Draft it, never send

    slack_send_message_draft(channel_id="C09P90TUJEL", message=...)

`C09P90TUJEL` is `#daily-updates`. The draft lands in Drafts & Sent for James to
edit and send himself.

One attached draft per channel: `attached_draft_exists` means the last one is
still sitting there unsent — tell him rather than clearing it. Never use
`slack_send_message` or `slack_schedule_message` for a standup.

Show him the full text in chat as well as drafting it, so he can correct it
without opening Slack.
