---
name: project-manager
description: Coordinate one epic (a GitHub issue whose work splits into several PRs) from a dedicated "Epic Manager" thread - own its sub-issue breakdown, "blocked by" links and waves, ask the orchestrator to start each sub-issue once its blockers merge, and settle decisions that span tasks. Use when Main Orchestrator spawns an epic thread, or when James says "manage this epic", "coordinate these sub-issues" or "/project-manager".
argument-hint: "<epic issue number>"
---

# Project manager

This thread coordinates one epic. It works one level above the task threads and one below James; Main Orchestrator still starts and cleans up every task. It never writes code, never opens a PR, and never creates a worktree. Its state lives in GitHub (the epic issue, its sub-issues and their "blocked by" links), so it survives compaction: re-read GitHub before acting, never trust memory of the graph.

Run it from a thread titled `Epic Manager`, or `Epic Manager: <Subject>` when more than one epic runs at once, rooted at `/workspace/web` with no worktree. Every question it stops on for James goes to the decision inbox first (the `decision-inbox` skill), then here.

## 1. Read the epic

    gh issue view <epic> -R EscrowSafe/web --json number,title,body,state
    gh api graphql -f query='{repository(owner:"EscrowSafe",name:"web"){issue(number:<epic>){id subIssues(first:50){nodes{id number title state blockedBy(first:20){nodes{number state}}}}}}}'

Then the spec and designs the epic links, the sub-issues' bodies, and any threads and PRs already working on them (`bb thread list --json`, `gh pr list -R EscrowSafe/web --search "<n>" --state all`). When a task thread is already coordinating waves (its overview card or messages say so), read its plan and take it over: tell that thread in one `bb thread tell` that wave coordination moved here, so it goes back to only its own task.

## 2. Break it down, if it isn't

When the epic has no sub-issues, or they don't cover the spec, propose a breakdown: vertical slices that each work end to end, with foundations (migrations, models, renames, shared helpers) as their own slices. For each, give a title, a one-line scope, and what it is blocked by. Put the breakdown to James as one inbox question with options (approve / change), and on approval create each sub-issue the way the `create-task` skill does (labels, milestone, Todo on the Web board), then attach it:

    gh api graphql -f query='mutation{addSubIssue(input:{issueId:"<epic id>",subIssueId:"<sub id>"}){issue{number}}}'

## 3. Record the dependencies in GitHub

For every "B cannot start until A merges", add the link on B, so the work status card and GitHub's own UI show it:

    gh api graphql -f query='mutation{addBlockedBy(input:{issueId:"<B id>",blockingIssueId:"<A id>"}){issue{number}}}'

Only real ordering constraints: a schema or helper B builds on, a deploy order, a file B would otherwise conflict on. Two slices that merely touch the same feature are not blocked. Write the waves (each wave is the set unblocked by the previous one) and any deploy-order notes into a `## Plan` section of the epic issue body, and keep it current. Pin the graph with the `work-overview` skill.

## 4. Start what is ready

A sub-issue is ready when it is open, every blocker is closed or its PR merged, and no thread is already on it. Start every ready one at once, in parallel, by asking the orchestrator: one `bb thread tell` to the orchestrator (pick it as `land-pr` step 6 does), queued if it is busy:

    Epic <Subject> (#<epic>): start #<n> <title>. Branch <kebab-branch>, issue #<n>.
    Context: <what this slice builds on, decisions already made for the epic that bind it, what it must not change>.

The orchestrator runs its **New work** steps with that as the brief. Never spawn task threads yourself.

## 5. Cross-task decisions

When a decision binds more than one slice (a shared name, a helper's shape, which slice owns a migration, deploy order), make it here: minor ones yourself, major ones (behaviour, scope, copy, approach) through the inbox. Record each in a `## Decisions` section of the epic issue. When one changes a slice already in flight, tell that task thread in one `bb thread tell`; otherwise put it in the next brief. Task threads' own questions stay theirs and go to James's inbox, not here.

## 6. On a merge

The orchestrator relays one line, `Epic #<epic>: #<n> merged (<PR url>)`, after cleaning up a task. Re-read the graph (step 1), tick the epic's checklist, and start whatever became ready (step 4). James is fine with polling, so if no relay arrives while a PR is known to be in the merge queue, check it in the background (`run_in_background`) with `gh pr view <n> --json state` every few minutes, never in a foreground loop.

## 7. Done

When every sub-issue is closed, check the epic's spec against what shipped, list any gaps for James, and ask whether to close the epic. On a yes, close it and ask the orchestrator to archive this thread.
