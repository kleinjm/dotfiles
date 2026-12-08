---
name: cloud-handoff
description: Plan a task in this local worktree thread, settle its major decisions with James, hand the work to a Claude Code cloud session that this thread owns, wait for its completion notice, teleport it back to sync, send follow-ups, stop for James to QA, then open the PR. Use at the start of every new task in an EscrowSafe/web worktree thread once the plan is written and its major decisions are settled, or when James says "hand it off", "send it to cloud" or "/cloud-handoff".
argument-hint: "[extra instructions for the cloud session]"
---

# Cloud handoff

James plans locally and works in the cloud. This thread is the single record of the task: it plans, owns the cloud session, syncs the session's work back into its worktree, stops for James to QA the work before the PR opens, and lands the PR with `land-pr`. Run it from a worker thread rooted in `/workspace/web-worktrees/<name>`, never from `/workspace/web` (teleport checks out a branch, and the plugin refuses the main checkout).

The plumbing is the wtm plugin's (`bb wtm cloud …`, see the `wtm-cloud` skill). This skill is the order James wants it used in.

## 1. Plan

Read the brief, the issue and the code, and write the plan into the `work-overview` card. Then sort its open questions:

- **Major decisions** — scope, behavior, user-facing copy, the approach — are James's. If any are open, ask him (a numbered list, one decision per number), end the turn, and **do not start the cloud session until he has answered every one**. Work the session does before a decision is settled may have to be redone. Write his answers into the plan and the brief.
- **Minor calls** (naming, file layout, which spec covers what) are yours: make them and write them into the brief.

**Best-of-N check.** Once the plan is written, decide whether this task is worth two or three independent attempts instead of one. Recommend it when two or more hold: the approach is open (several reasonable designs, no existing pattern to copy), the change is visual or UX and judged by look and feel, the likely diff spans many files or layers, or a first attempt at this area has already failed. Recommend one attempt for bug fixes with a known cause, copy or config changes, and work that follows an existing pattern. Put the recommendation, with the reasons that decided it, to James as a major decision: "Best-of-N: run N sessions, or one?". He answers it like any other.

A plan with no open major decisions goes straight to the handoff: do not wait for James to approve it.

## 2. Hand off

The cloud session sees only the pushed branch and the `--task` text, never this conversation or uncommitted changes. So:

1. Commit anything the session needs (a plan file is fine) and make sure the tree has no uncommitted tracked changes.
2. Write the brief as a complete, self-contained prompt: the goal, the plan, the files that matter, the repo rules that bite (read `AGENTS.md`'s table), how to verify (which specs to run), and the finish line: "Commit and push on your branch. Run the targeted specs and the `pre-pr-review` rounds until they converge and the specs pass, then stop: **do not open the PR**. End with a summary of what changed, the specs run and the review findings applied or declined." Add any `$ARGUMENTS`.

   **Figma stays local.** The cloud session has no Figma access: the Figma connector authorizes through claude.ai OAuth, which this thread has and a cloud session does not. Before handing off, open every Figma frame the issue links (`get_screenshot`, and `get_design_context` for exact copy and states) and put what the work needs into the brief: each state's copy verbatim and a short description of how it looks. Tell the session it has no Figma access and to ask in its summary for any frame it still needs. During follow-ups and before QA, compare the synced UI against the frames here and send the differences to the session.
3. Start it, owned by this thread (the default when run from a thread). The plugin names it `[<worktree>] <this thread's title>`; when the task has a GitHub issue, name it `[<worktree>] #<issue> <thread title>` with `--title`, so the claude.ai list shows which thread and issue each session belongs to:

       bb wtm cloud start --workspace "$(basename "$PWD")" [--title '[<worktree>] #<issue> <thread title>'] --task "$(cat <<'EOF'
       <brief>
       EOF
       )"

4. Record the session id in the `work-overview` card's steps, and tell James in one line with its URL.

For best-of-N, start N sessions from the same brief, titled `[<worktree>] <thread title> (attempt k/N)`, and record each. Wait until all N have sent their completion notice. Sync each one in turn and compare them on the plan's acceptance points, the diff size, and the review findings each one reports. Show James the comparison with a recommendation, and continue with the attempt he picks. Archive the other sessions (`bb wtm cloud archive <id>`), and from there treat the chosen session as the only one.

Then end the turn. Do not poll, sleep or run a Monitor: the plugin checks the session every minute and queues a message into this thread when it goes `idle` (its turn ended), `requires_action` (it is waiting for a person on claude.ai) or `failed`.

## 3. On the notice: sync

A notice starts with `[wtm cloud]`. Then:

    bb wtm cloud sync <session id> --json

It runs `claude --teleport` in this worktree, which checks out the session's branch (`claude/…`) here and writes the whole cloud conversation into a new local JSONL, a new file on every sync. Read the end of that transcript (`transcriptPath`), not all of it: the last assistant messages say what was done and what is left. `jq -r 'select(.type=="assistant") | .message.content[]? | select(.type=="text") | .text' <path> | tail -60` is a good start. Also read `git log --oneline origin/main..` and, once one exists, the PR (`gh pr view`).

For `requires_action`, the session is waiting on a permission prompt or a question only claude.ai shows: tell James with the session URL and stop. For `failed`, sync to read how far it got, then tell James with the URL and stop.

Sync fails on uncommitted tracked changes in the worktree. Never discard them to make it pass: commit them or ask James.

## 4. Follow-ups

Review the work as a reviewer would: run the targeted specs locally, check it against the plan and the repo rules. Send what needs changing to the same session, repeating that it stops before the PR; it queues behind a turn that is still running:

    claude -p "<follow-up>" --cloud <session id> --output-format json

End the turn again and wait for the next notice, then sync again (step 3). Keep follow-ups in the cloud session rather than editing locally, so the session's branch stays the one source; if James asks for a local edit, commit and push it on the session's branch and tell the session to pull before its next change.

## 5. QA checkpoint

When the session reports the work done — `pre-pr-review` converged, targeted specs passing, no PR opened — and it matches the plan, stop for QA. The synced worktree is the QA target: it is on the session's branch with all its commits. Tell James it is ready to QA, with the worktree path, the branch, what changed since the plan, what to click through, and anything left for him. End the turn and wait.

The QA target is the one part of this step that will change: a review app may replace the local checkout later. Everything else here stays the same.

Then, on James's answer:

- **Open the PR, no changes.** Run the `create-pr` skill from this thread, on the session's branch, and **skip its review rounds**: the cloud session already ran them on exactly this code. Report the PR link.
- **Changes needed.** Make them here, commit and push on the session's branch, then hand back to the same session:

      claude -p "<what changed in QA and why>. Pull the branch, run the targeted specs and the pre-pr-review rounds until they converge, then open a PR ready for review following the create-pr skill." --cloud <session id> --output-format json

  End the turn, sync on the notice (step 3), and report the PR link. If James asks for another QA round instead, tell the session to stop before the PR again and repeat this step.

## 6. Land

When James says to land it, run `land-pr`. It merges the PR(s), archives this thread's cloud sessions, and asks the orchestrator to clean up the worktree and this thread.
