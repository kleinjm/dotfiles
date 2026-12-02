---
name: cloud-handoff
description: Plan a task in this local worktree thread, hand the work to a Claude Code cloud session that this thread owns, wait for its completion notice, teleport it back to sync, and send follow-ups until it is done. Use at the start of every new task in an EscrowSafe/web worktree thread once the plan is written, or when James says "hand it off", "send it to cloud" or "/cloud-handoff".
argument-hint: "[extra instructions for the cloud session]"
---

# Cloud handoff

James plans locally and works in the cloud. This thread is the single record of the task: it plans, owns the cloud session, syncs the session's work back into its worktree, and lands the PR with `land-pr`. Run it from a worker thread rooted in `/workspace/web-worktrees/<name>`, never from `/workspace/web` (teleport checks out a branch, and the plugin refuses the main checkout).

The plumbing is the wtm plugin's (`bb wtm cloud …`, see the `wtm-cloud` skill). This skill is the order James wants it used in.

## 1. Plan

Read the brief, the issue and the code, and write the plan into the `work-overview` card. **Do not wait for James to approve it**: the handoff is the next step. Stop and ask only when the brief is missing something only James can supply (a design, wording for user-facing copy, a product decision); otherwise make the call, and write it into the brief so the cloud session follows it.

## 2. Hand off

The cloud session sees only the pushed branch and the `--task` text, never this conversation or uncommitted changes. So:

1. Commit anything the session needs (a plan file is fine) and make sure the tree has no uncommitted tracked changes.
2. Write the brief as a complete, self-contained prompt: the goal, the plan, the files that matter, the repo rules that bite (read `AGENTS.md`'s table), how to verify (which specs to run), and "commit and push on your branch, then open a PR ready for review following the `create-pr` skill". Add any `$ARGUMENTS`.
3. Start it, owned by this thread (the default when run from a thread). The plugin names it `[<worktree>] <this thread's title>`; when the task has a GitHub issue, name it `[<worktree>] #<issue> <thread title>` with `--title`, so the claude.ai list shows which thread and issue each session belongs to:

       bb wtm cloud start --workspace "$(basename "$PWD")" [--title '[<worktree>] #<issue> <thread title>'] --task "$(cat <<'EOF'
       <brief>
       EOF
       )"

4. Record the session id in the `work-overview` card's steps, and tell James in one line with its URL.

Then end the turn. Do not poll, sleep or run a Monitor: the plugin checks the session every minute and queues a message into this thread when it goes `idle` (its turn ended), `requires_action` (it is waiting for a person on claude.ai) or `failed`.

## 3. On the notice: sync

A notice starts with `[wtm cloud]`. Then:

    bb wtm cloud sync <session id> --json

It runs `claude --teleport` in this worktree, which checks out the session's branch (`claude/…`) here and writes the whole cloud conversation into a new local JSONL, a new file on every sync. Read the end of that transcript (`transcriptPath`), not all of it: the last assistant messages say what was done and what is left. `jq -r 'select(.type=="assistant") | .message.content[]? | select(.type=="text") | .text' <path> | tail -60` is a good start. Also read `git log --oneline origin/main..` and the PR (`gh pr view`).

For `requires_action`, the session is waiting on a permission prompt or a question only claude.ai shows: tell James with the session URL and stop. For `failed`, sync to read how far it got, then tell James with the URL and stop.

Sync fails on uncommitted tracked changes in the worktree. Never discard them to make it pass: commit them or ask James.

## 4. Follow-ups

Review the work as a reviewer would: run the targeted specs locally, check it against the plan and the repo rules. Send what needs changing to the same session; it queues behind a turn that is still running:

    claude -p "<follow-up>" --cloud <session id> --output-format json

End the turn again and wait for the next notice, then sync again (step 3). Keep follow-ups in the cloud session rather than editing locally, so the session's branch stays the one source; if James asks for a local edit, commit and push it on the session's branch and tell the session to pull before its next change.

Report to James when the PR is up and the work matches the plan: the PR link, what changed since the plan, anything left for him.

## 5. Land

When James says to land it, run `land-pr`. It merges the PR(s), archives this thread's cloud sessions, and asks the orchestrator to clean up the worktree and this thread.
