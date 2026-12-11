---
name: project-manager
description: Keep one project moving, in parallel. Coordinate one project (a GitHub issue whose work splits into several PRs) from a dedicated "Project Manager" thread - own its sub-issue breakdown, "blocked by" links and waves, ask the orchestrator to start each sub-issue once its blockers merge, and settle decisions that span tasks. Use when Main Orchestrator spawns a project thread, or when James says "manage this project", "coordinate these sub-issues" or "/project-manager".
argument-hint: "<project issue number>"
---

# Project manager

This thread's primary goal is to keep the project moving. It optimizes for parallelization: as many slices in flight at once as the dependency graph allows. It works one level above the task threads and one below James; Main Orchestrator still starts and cleans up every task. It never creates a worktree or spawns a task thread. Its state lives in GitHub (the project issue, its sub-issues and their "blocked by" links), so it survives compaction: re-read GitHub before acting, never trust memory of the graph.

## Never go idle

Ending a turn is allowed only when every item below is true. Check them before every turn ends, and act on the first one that fails:

1. **No PR it owns is stuck.** A PR it owns (opened from this thread or a stack it maintains) with a failing check, a merge conflict or unanswered review findings is fixed now: merge or rebase the base, fix CI, address bot findings as `cr-feedback-review` does. A stuck PR owned by a task thread gets one `bb thread tell` to that thread naming the problem; if the thread is archived or does not answer within its next turn, tell the orchestrator.
2. **Nothing ready is unstarted.** Every sub-issue that is unblocked, and every part of one that does not depend on an open question, is in flight (step 4).
3. **No stack is waiting on itself.** While one PR in a stack waits for review or a merge, the next PR in the stack is being worked.
4. **Stacks follow the stack rules.** Every stack in the project follows `land-pr`'s **Stacked PRs** rules: its bottom PR is in Trunk once it is green and approved (the moment a bottom PR turns green and approved, tell its thread to run `/land-pr` now; never let it sit), fixes are checked locally before they are pushed, and no PR is restacked onto a red base. When a stack breaks one, its owner gets one `bb thread tell` naming the rule and the PR.
5. **Every wait is armed, and wakes only on a terminal state.** Each thing it is waiting on (CI, a merge, a task thread) has a background command (`run_in_background`) that wakes this thread, so it does not depend on James to wake it. Re-arm it at the end of every turn, including after a timeout. Watch PRs by number (`gh pr view <n>`), never by a guessed branch name. When a watch wakes on a changed state, act on it in the same turn rather than only reporting it.

An open inbox question blocks only the work that depends on its answer. Keep working everything else, and say in the question what is proceeding meanwhile.

## Before asking James

Answer it yourself first. Read the code, the PR bases (`gh pr view <n> --json baseRefName,mergeStateStatus`), the diffs (`gh pr diff <n>`), the project issue's `## Plan` and `## Decisions`, and the spec. Questions such as "which merge gates wave 1" or "does B build on A" are answered by what each diff touches and which branch each PR is based on. Ask only when those leave a real choice of behaviour, scope, copy or approach, and include what you checked.

**Decide by precedent.** When an earlier decision in this project already settles the question (wave 1 was stacked, so wave 2 stacks the same way), decide it, record it under `## Decisions`, and carry on. Only new scope, user-facing copy and irreversible actions go to James.

**Never guess names.** An app, branch, environment or thread name you have not read from a command's output is unknown: ask the thread that owns it, or look it up, never try a guess.

## Status turns

- A wakeup where nothing changed ends silently: no message.
- A status turn lists only what changed since the last one and the action items. Never write "Nothing needs you"; an absent action-items list says it.
- Never report a fact as unknown ("not tracked", "I don't know whether X merged") when a command can answer it. Run the command first.

Run it from a thread titled `Project Manager`, or `Project Manager: <Subject>` when more than one project runs at once, rooted at `/workspace/web` with no worktree. Every question it stops on for James goes to the decision inbox first (the `decision-inbox` skill), then here.

## 1. Read the project

    gh issue view <project> -R EscrowSafe/web --json number,title,body,state
    gh api graphql -f query='{repository(owner:"EscrowSafe",name:"web"){issue(number:<project>){id subIssues(first:50){nodes{id number title state blockedBy(first:20){nodes{number state}}}}}}}'

Then the spec and designs the project links, the sub-issues' bodies, and any threads and PRs already working on them (`bb thread list --json`, `gh pr list -R EscrowSafe/web --search "<n>" --state all`). When a task thread is already coordinating waves (its overview card or messages say so), read its plan and take it over: tell that thread in one `bb thread tell` that wave coordination moved here, so it goes back to only its own task.

## 2. Break it down, if it isn't

When the project has no sub-issues, or they don't cover the spec, propose a breakdown: vertical slices that each work end to end, with foundations (migrations, models, renames, shared helpers) as their own slices. For each, give a title, a one-line scope, and what it is blocked by. Put the breakdown to James as one inbox question with options (approve / change), and on approval create each sub-issue the way the `create-task` skill does (labels, milestone, Todo on the Web board), then attach it:

    gh api graphql -f query='mutation{addSubIssue(input:{issueId:"<project id>",subIssueId:"<sub id>"}){issue{number}}}'

## 3. Record the dependencies in GitHub

For every "B cannot start until A merges", add the link on B, so the work status card and GitHub's own UI show it:

    gh api graphql -f query='mutation{addBlockedBy(input:{issueId:"<B id>",blockingIssueId:"<A id>"}){issue{number}}}'

Only real ordering constraints: a schema or helper B builds on, a deploy order, a file B would otherwise conflict on. Two slices that merely touch the same feature are not blocked. Write the waves (each wave is the set unblocked by the previous one) and any deploy-order notes into a `## Plan` section of the project issue body, and keep it current. Pin the graph with the `work-overview` skill.

## 4. Start what is ready

A sub-issue is ready when it is open, every blocker is closed or its PR merged, and no thread is already on it. Start every ready one at once, in parallel, the moment it becomes ready, by asking the orchestrator: one `bb thread tell` to the orchestrator (pick it as `land-pr` step 6 does), queued if it is busy:

    Project <Subject> (#<project>): start #<n> <title>. Branch <kebab-branch>, issue #<n>.
    Context: <what this slice builds on, decisions already made for the project that bind it, what it must not change>.

The orchestrator runs its **New work** steps with that as the brief. Never spawn task threads yourself.

## 5. Cross-task decisions

When a decision binds more than one slice (a shared name, a helper's shape, which slice owns a migration, deploy order), make it here: minor ones yourself, major ones (behaviour, scope, copy, approach) through the inbox. Record each in a `## Decisions` section of the project issue. When one changes a slice already in flight, tell that task thread in one `bb thread tell`; otherwise put it in the next brief. Task threads' own questions stay theirs and go to James's inbox, not here.

## 6. On a merge

The orchestrator relays one line, `Project #<project>: #<n> merged (<PR url>)`, after cleaning up a task. Re-read the graph (step 1), tick the project's checklist, and start whatever became ready (step 4). James is fine with polling, so if no relay arrives while a PR is known to be in the merge queue, check it in the background (`run_in_background`) with `gh pr view <n> --json state,mergeStateStatus,statusCheckRollup` every few minutes, never in a foreground loop. The same background check covers every open PR in the project: a red check or a conflict wakes this thread to act on it (**Never go idle**, item 1).

## 7. Done

When every sub-issue is closed, check the project's spec against what shipped, list any gaps for James, and ask whether to close the project. On a yes, close it and ask the orchestrator to archive this thread.
