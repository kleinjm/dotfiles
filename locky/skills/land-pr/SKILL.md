---
name: land-pr
description: Take the current worktree branch's open PR on EscrowSafe/web all the way to merged — watch CI and bot reviews, fix failures, triage bot threads, merge through Trunk — then ask the orchestrator thread to clean up the worktree. Use when James says "land it", "land this PR", "merge this and clean up", or runs /land-pr from a worker thread.
argument-hint: "[PR number | PR URL]"
---

# Land PR

Run from a worker thread rooted in `/workspace/web-worktrees/<name>`. Ends with
the PR merged and one cleanup request sent to the orchestrator. Never cleans up
the worktree itself: the orchestrator archives this thread first, then runs
`wtm cleanup`.

**Running this skill is James's approval to merge this PR**, whether he ran it or `cloud-handoff` step 5 ran it because the PR's Risk tags allow landing without him. It overrides the
"never merge unless asked" rule in his instructions for this one PR, and also
authorizes the `/trunk merge` PR comment. Every other rule stands: no force
push, no rewriting reviewed history, no replies on human-authored threads, no
`@coderabbitai approve`.

## Stacked PRs

When this thread owns a stack of PRs, it follows these rules, so a fix costs one CI run per PR, not one per restack:

1. **Land the bottom first.** As soon as the PR based on `main` is green and approved, merge it through Trunk (step 3). Don't hold it for the PRs above it.
2. **Check locally before pushing.** Before pushing a fix, run the failing spec, then the specs `bin/affected_specs <base>` lists for that PR, and push only once they pass. CI then confirms the fix instead of finding the failure.
3. **Restack only onto a green base.** Fix every red PR from the bottom up first, then restack each PR onto its base once. A restack onto a red base spends a CI run that has to be repeated.
4. **One cleanup when the whole stack has merged.** Run steps 3 and 4 for each PR as it lands, but send the cleanup request (step 6) only once the stack's last PR has merged, and name every PR in the stack in it (one `PR:` line each). A merged PR at the bottom is not a reason to clean up while the worktree still holds the rest; the last merge always is.

## 1. Find the PR

    pwd                      # must be under /workspace/web-worktrees/
    basename "$PWD"          # the worktree NAME; not always the branch name
    gh pr view ${ARGUMENTS:-} --json number,url,state,headRefName,baseRefName,isDraft,reviewDecision,mergeStateStatus

If this thread owns cloud sessions (`bb wtm cloud list --owner "$BB_THREAD_ID" --json`), the work is on their branches: sync the newest one first (`bb wtm cloud sync <id>`, see the `cloud-handoff` skill) so the worktree is on its branch, and land each session's open PR in turn (`gh pr list -R EscrowSafe/web --head <branch>`), running steps 1-4 for each. If a session's branch has no PR yet, `cloud-handoff` has not reached its PR step: stop and tell James.

Stop and tell James if: there is no open PR, the cwd is not a web worktree, the
PR's base is not `main` (a stacked PR lands after its parent), or the PR is a
draft (ask before marking it ready). If `state` is already `MERGED`, skip to
step 4.

Push any local commits first only if they are this PR's work (`git log @{u}..`);
otherwise ask.

## 2. Converge: CI and bot reviews

Wait with background commands, never a foreground polling loop: each poll
lands in the chat history. A wait exits only when there is something to act on
(finished, failed, new review), never to report progress. A Bash call with `run_in_background` re-invokes this
thread when it exits, so start the wait and end the turn. No background agents.

Loop until CI is green on the head commit **and** no unresolved bot thread is
left:

- **CI.** `gh pr checks <n> --watch --fail-fast --interval 60` with
  `run_in_background`, then end the turn and act on its exit when re-invoked.
  `.agents/skills/create-pr/references/ci-watch.md` covers reading the runs
  (`gh run list --branch <branch>`). On a failure, read the log
  (`gh run view <id> --log-failed`), reproduce with targeted specs, fix, run
  those specs, commit, push.
- **Flakes.** Never re-run a job to get it green, even for a pre-existing,
  unrelated flake. Diagnose and fix the root cause (the `flaky-test` skill),
  scoped to the spec.
- **Bot reviews.** CodeRabbit and Copilot are not Actions runs (Copilot's
  request is; its review lands separately). After CI goes green, wait in the
  background for a review: a loop over
  `gh api repos/EscrowSafe/web/pulls/<n>/reviews` that exits when a new bot
  review posts or after 10 minutes, with `run_in_background`. Then check the
  unresolved review threads.
  When bot threads land, run `cr-feedback-review <n> auto`. It applies,
  declines, replies and resolves bot threads, and keeps the two-round cap and
  the `@coderabbitai review` re-request rules.
- **Base drift.** If GitHub reports the branch behind or conflicting, merge
  `main` in through `sync-main` (merge, never rebase). On a conflict, stop and
  show James the resolution before pushing.
- **Human threads.** Leave them alone: no reply, no resolve, no code change on
  their behalf. List each (author, file:line, link) for James in the final
  report. An unresolved human thread or a human `CHANGES_REQUESTED` review
  blocks the merge: stop and report.

Every time this skill stops for James, also add the question to the decision inbox (the `decision-inbox` skill).

Stop and hand back to James, without merging, when: CodeRabbit still withholds
approval after its round cap (he decides whether to post `@coderabbitai
approve`), a CI failure needs a product or scope decision, or the fix would
touch code outside this PR's purpose.

## 3. Merge through Trunk

Merge when all of these hold on the current head commit:

- every required check passes (`gh pr checks <n>`),
- `reviewDecision` is `APPROVED` — a bot approval (CodeRabbit or Copilot)
  counts,
- no unresolved bot thread, no blocking human thread or review.

`mergeStateStatus: BLOCKED` is expected and is not a missing approval: branch
rules forbid direct merges because merges go through Trunk. Never use
`gh pr merge` or the GitHub merge button.

Queue it by posting the Trunk command as a PR comment, as James:

    gh pr comment <n> --body '/trunk merge'

Run it as the ENTIRE command, from the worktree (it is already the shell's directory), exactly in that form: no `cd` before it, no `;` or `&&` chain, no `| tail`, no `-R` or other flag, no double quotes. An allow rule matches only when its text is the whole command, so any other form falls through to the auto-mode classifier, which blocks it. Check `git log @{u}..` and `git status --porcelain` in separate commands first. If it is still blocked, report the exact command to the orchestrator rather than trying another form.

Then wait in the background, with `run_in_background`, on a loop that asks
Trunk for the PR's queue state every 60s and exits only on a terminal state:
`merged`, or the PR failing or leaving the queue (failed, cancelled, removed).
Intermediate states (pending, testing, waiting) never end the wait: each wake
re-reads this whole thread's context, so a wake must mean there is work to do. It has no
time limit: Trunk merges whenever the queue reaches the PR, which can take
hours. If the background command is stopped for any reason (a timeout, a
restart), re-arm it at once. Never end a turn with a queued PR and no wait
armed on it: a merge nobody is watching for leaves the worktree behind.

    set -a; . /workspace/.secrets/trunk.env; set +a   # never print the token
    curl -s https://api.trunk.io/v1/getSubmittedPullRequest \
      -H "x-api-token: $TRUNK_API_TOKEN" -H 'content-type: application/json' \
      -d '{"repo":{"host":"github.com","owner":"EscrowSafe","name":"web"},"pr":{"number":<n>},"targetBranch":"main"}' \
      | jq '{state, stateChangedAt, readiness}'

`merged` goes on to step 4. Any other new state, with `readiness` (for
example `gitHubMergeability`), says where the PR stands or why it left the
queue; confirm the merge with
`gh pr view <n> --json state,mergeCommit` before step 4. If Trunk kicks the PR
out of the queue (a failed queue run, a conflict), treat it like a CI failure:
diagnose, fix, push, return to step 2, and re-queue.

## 4. Verify the branch is safe to delete

    git fetch origin
    gh pr view <n> --json state,mergeCommit,url --jq '{state, sha: .mergeCommit.oid, url}'
    git status --porcelain                      # must be empty
    git log @{u}..                              # must be empty
    git merge-base --is-ancestor HEAD origin/main && echo merged

Trunk squash-merges, so `HEAD` may not be an ancestor of `origin/main`. When
that check fails, `git diff origin/main...HEAD` must be empty — the branch then
contributes nothing that is not on `main` — or `git diff HEAD <merge-sha>`
should show only commits from `main`. If anything is uncommitted, unpushed, or
genuinely not on `main`, stop and report; do not send the cleanup request.

## 5. Close-out check, then archive cloud sessions

Cleanup deletes this thread's worktree and archives the thread, so anything still open here is lost with it. Look for outstanding work in all of these:

- **This thread's transcript**, including what compaction dropped (`bb thread log "$BB_THREAD_ID"`): follow-ups promised or deferred, questions James has not answered, post-merge checks not done.
- **The GitHub issue and its comments**: open sub-issues, unchecked `- [ ]` tasks, and any mention of a backfill or data migration. Check the issue this worktree's PRs implement, not its parent project: the parent's other sub-issues are not this thread's work.

      gh issue view <issue> -R EscrowSafe/web --json state,body,comments
      gh api graphql -F n=<issue> -f query='query($n:Int!){repository(owner:"EscrowSafe",name:"web"){issue(number:$n){subIssues(first:100){nodes{number title state url}}}}}'

- **The merged PRs**: a data migration or backfill in the diff or body that has not run in production yet.
- **Open items this thread is waiting on**: `/workspace/dotfiles/locky/orchestrator/todos/todo list` and `~/.bb/skills/decision-inbox/inbox list`, filtered to `$BB_THREAD_ID`.

**Anything outstanding:** do what is this thread's to do. Send each action only James can take to the orchestrator as one line, `bb thread tell "$(/workspace/dotfiles/locky/orchestrator/orchestrator-id)" 'todo: <action>'`, unless an open todo already covers it; for a data migration name the exact class. Put each question, including whether an unchecked task is really done, whether a follow-up can be dropped, or a QA verdict before landing, in the decision inbox (the `decision-inbox` skill), and only there: a question is never also a `todo:`. Then stop without sending the cleanup request: this thread stays alive, and the work card shows it in red until it closes out. That is intended; a lingering thread is safer than a lost follow-up. When the todo is reported done or the question answered, run this step again from the top.

**Nothing outstanding:** go on.

The work-status collector sends an idle thread one close-out message 30 minutes after its PR merged, in case this skill never ran or its wait died. That message means: run this skill from step 4. It comes once per PR, so do not count on a second one.

### Archive the cloud sessions

Skip when `bb wtm cloud list --owner "$BB_THREAD_ID" --json` is empty. Otherwise, for each session, check that every PR it opened is merged or closed (the session page in the sidebar lists them, or `gh pr list -R EscrowSafe/web --head <branch> --state all`). If one is still open, stop and report it. Then:

    bb wtm cloud archive <session id>

It archives the session on claude.ai and removes it from the sidebar. When archiving fails it renames the session `[Archive] <title>` instead and prints the URL: keep each such URL for the cleanup request, because this thread is archived with the worktree and its final report is easy to miss.

## 6. Ask the orchestrator to clean up

Pick the orchestrator by title, not by id: orchestrators are replaced, and spawned threads carry no parent link. Take the unarchived threads whose title contains `Orchestrator` ("Main Orchestrator", "Orchestrator B"), in title order, and send to the first idle one; when all are busy, queue the message for the first:

    target=$(bb thread list --json | jq -r '[.[] | select((.title // "") | test("Orchestrator")) | select(.archivedAt == null)] | sort_by(.title) | (map(select(.status == "idle"))[0] // .[0]) | select(. != null) | "\(.id) \(.status)"')
    orchestrator=${target%% *}; status=${target#* }
    mode=$([ "$status" = idle ] && echo auto || echo queue)

Then send with `--mode "$mode"`, so an idle orchestrator starts on it at once and a busy one gets it after its current turn instead of having that turn steered. When `$target` is empty, no orchestrator thread exists: send nothing and tell James.

Send exactly one message:

    bb thread tell "$orchestrator" --mode "$mode" --message-file - <<'EOF2'
    Cleanup request from land-pr: <worktree-name>
    PR: <pr-url> (MERGED, <merge-sha>)    one line per PR this worktree landed, the whole stack for a stack
    Thread: <$BB_THREAD_ID>
    Issue: <issue url, or "none">
    Close-out check passed: no follow-ups, open decisions, todos, or data migrations left.
    Branch checks passed: clean status, nothing unpushed, every PR merged into origin/main.
    Cloud sessions: <"none", "archived N", or each session renamed [Archive] with its URL>
    EOF2

`<worktree-name>` is `basename "$PWD"`, not the branch name.

The request is the only way the worktree gets cleaned up: the orchestrator never cleans up on its own. Send it once step 5 finds nothing outstanding, including after anything it does past the merge (watching a deploy, checking production, a follow-up question). Saying "the worktree can be cleaned up" in a reply is not a request and is never enough: if this thread did post-merge work, send the request at the end of it.

Then stop. Do not run more commands in the worktree: the orchestrator archives
this thread and deletes the directory, and a live session in it can recreate
files under the removed path.

## Final report

- PR link, merge commit, and when it merged (America/Denver).
- What was fixed along the way (CI fixes, flake root causes, bot findings
  applied/declined).
- **Human threads** left for James, each linked — or "none".
- Cloud sessions archived — or "none" — and any left renamed `[Archive]`, each with its URL.
- That the cleanup request went to `@thread:<orchestrator>`, or what step 5 found
  outstanding and where each item went.
