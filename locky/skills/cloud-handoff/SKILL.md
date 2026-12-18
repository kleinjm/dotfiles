---
name: cloud-handoff
description: Plan a task in this local worktree thread, settle its major decisions with James, hand the work to a Claude Code cloud session that this thread owns, wait for its completion notice, teleport it back to sync, send follow-ups, open the PR, verify it on a review app, then land it or stop for James to QA. Use at the start of every new task in an EscrowSafe/web worktree thread once the plan is written and its major decisions are settled, or when James says "hand it off", "send it to cloud" or "/cloud-handoff".
argument-hint: "[extra instructions for the cloud session]"
---

# Cloud handoff

James plans locally and works in the cloud. This thread is the single record of the task: it plans, owns the cloud session, syncs the session's work back into its worktree, opens the PR, verifies it on a review app, and lands it with `land-pr`, without James when its Risk tags allow (step 5). Run it from a worker thread rooted in `/workspace/web-worktrees/<name>`, never from `/workspace/web` (teleport checks out a branch, and the plugin refuses the main checkout).

**Every question goes to the decision inbox.** Each time this thread ends a turn on a question for James, at any step, first run `~/.bb/skills/decision-inbox/inbox ask` for each numbered question (the `decision-inbox` skill), then ask it here as well. James answers from the inbox card in the orchestrator, so a question asked only here goes unseen. The same holds for anything else that waits on James: before a turn ends with an item under **Blocked on me** (local QA, a review, an action only he can take), send it to the orchestrator as a `todo:`, so it never sits only in this thread's chat.

**The worktree is light.** It is created with `wtm new --no-setup`: git and ports only, with no gems, node modules or databases, so nothing that needs Rails runs here until it is set up. Teleport sync needs only git. Before anything that does need Rails (local specs, `bin/dev`, the `qa-steps` skill), run `wtm adopt "$(basename "$PWD")"` once; it installs dependencies and creates the databases, and takes a few minutes. Check with `test -f .agents/port && bundle check` if unsure whether it has run.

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

   **Figma stays local.** The cloud session has no Figma access: the Figma connector authorizes through claude.ai OAuth, which this thread has and a cloud session does not. Before handing off, open every Figma frame the issue links (`get_screenshot`, and `get_design_context` for exact copy and states) and put what the work needs into the brief: each state's copy verbatim and a short description of how it looks. Tell the session it has no Figma access and to ask in its summary for any frame it still needs. During follow-ups and before the PR opens, compare the synced UI against the frames here and send the differences to the session.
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

Review the work as a reviewer would: read the diff, check it against the plan and the repo rules, and read which specs the session ran and their results. Do not run specs here unless the worktree has been set up; CI runs them again on the PR. Send what needs changing to the same session, repeating that it stops before the PR; it queues behind a turn that is still running:

    claude -p "<follow-up>" --cloud <session id> --output-format json

End the turn again and wait for the next notice, then sync again (step 3). Keep follow-ups in the cloud session rather than editing locally, so the session's branch stays the one source; if James asks for a local edit, commit and push it on the session's branch and tell the session to pull before its next change.

## 5. PR, review app and QA

A finished change always goes up as a PR. Never leave it as a local commit for James to review, and never ask him to choose between the two.

When the session reports the work done (`pre-pr-review` converged, targeted specs passing, no PR opened) and it matches the plan, open the PR. There is no local QA step: James QAs on a review app, or reads the code when the change has nothing to click. Local QA through the `qa-steps` skill happens only when James asks for it, after `wtm adopt` sets the worktree up.

1. **Open the PR.** Run the `create-pr` skill from this thread, on the session's branch, and **skip its review rounds and `optimize-tests`**: the cloud session already ran them on exactly this code, and the light worktree cannot run specs. Add a `## QA steps` section to the body, after **For reviewers**: numbered steps, each with an **Expect:** naming a specific state, written to the rules in `qa-steps` step 6 (window, account, action, expected state; every state the change touches). Write them for the review app: its staging seed data or the branch's preview scenario, signing in as the seeded QA admin (`review-app-qa@escrowsafe.com`, password and code from `heroku config:get REVIEW_APP_QA_PASSWORD` / `REVIEW_APP_QA_SIGN_IN_CODE`; never `heroku run`), and customers through the sign-in links and codes under **Admin → Emails** (`docs/operations/review-apps.md#signing-in-as-the-qa-admin`). A review app's database starts empty, so a data migration or backfill cannot be verified there. Leave the section out when nothing in the change can be clicked.

2. **Decide whether it needs a review app.** It does when the change has a page, flow or email a person would click through, or behavior that only shows on a deploy. It does not for backend-only, spec, docs or tooling changes. When it needs data the staging seed lacks, have the session add `db/seeds/previews/<branch>.rb` from the existing scenarios before the PR opens.

3. **Build and verify it.** `gh pr edit <n> --add-label preview`, then wait in the background (`run_in_background`) on that PR's `review-app.yml` run with `gh run watch <run id> --exit-status`. Read the app's URL from the run log. The QA admin signs in to walk the `## QA steps`. A review app created before its branch had the QA admin has no QA config vars: merge main in, then remove and re-add the `preview` label to recreate it. The app sits behind HTTP basic auth when staging's credentials set `basic_auth`: load `/workspace/.secrets/review-app.env` (`REVIEW_APP_BASIC_AUTH_USER`, `REVIEW_APP_BASIC_AUTH_PASSWORD`; never print them) and give them to the browser as `httpCredentials`, or in the URL as `https://user:password@host/` for the first navigation. When that file is missing, ask James to supply it with `bb secret request`; never read them from Rails credentials. On a failure, send it to the session as a follow-up (step 4) and verify again after the next push, which redeploys the app.

   **The cloud session records the QA by default.** Once the app is up, send the session a follow-up (step 4's mechanics) with the app URL, the PR number and the `## QA steps`, asking it to walk them with Playwright and record the whole main flow as a video; screenshots of each step's expected result are a bonus. The session has the QA notes, the browser and push access, and the media reaches this thread through git, not teleport: teleport carries only the transcript and the branch. The brief tells the session to:

   - drive the walk with the project's Playwright, run with `NODE_PATH` unset (`env -u NODE_PATH npx playwright ...`), since `NODE_PATH=$(npm root -g)` hides it in cloud sessions; but record video with the container's Playwright, leaving `NODE_PATH` set and running the script from outside the checkout: the project's version needs `ffmpeg-1013`, the container has only `ffmpeg-1011`, and even a symlink writes no `.webm`;
   - read the basic-auth credentials from the cloud environment's `REVIEW_APP_BASIC_AUTH_USER` and `REVIEW_APP_BASIC_AUTH_PASSWORD` and pass them as `httpCredentials`, never in a URL, a screenshot or the video;
   - record with a context opened with `recordVideo: { dir }`, and screenshot each expected result as `step-<k>.png`. At each expected result, wait for it to be visible and then `waitForTimeout(2000)` before the next mark, and do the same after the last step before `await context.close()`, which flushes the `.webm`. Playwright drops whatever painted just before the close, so closing straight after the last action loses the final result from the recording;
   - mark each QA step as it starts: `steps.push({ t: (Date.now() - t0) / 1000, text, expected })`, with `t0` taken right after `newContext`, and write the array to `steps.json`. `text` is the action and `expected` the result that should follow, one short spoken sentence each: `{ t: 12.4, text: "Click Resend.", expected: "The task should go back to Pending." }`. Take `expected` from that step's **Expect:** in `## QA steps`, never from what the recording shows, so a failed step is heard as a mismatch. Leave `expected` out only for setup such as signing in;
   - accept the Terms of Service modal in the script: it shows on each new user's first sign-in and renders late, so wait up to 8 s for it;
   - keep secrets out of frame: on a page that shows a full invitation or token URL (the email detail page), mask it before recording (`page.addStyleTag` hiding it) or end the clip before that page;
   - publish the files on the `qa-media` branch of EscrowSafe/web under `pr-<n>/` (the commands below), with `steps.json` beside them and the raw video as `walkthrough.webm` (the narrated mp4 is named `pr-<n>-<branch>.mp4`, slashes in the branch as dashes), and report the media URLs and each step's result in its completion message.

   If the session reports it cannot record or push (a permission prompt, missing credentials, no browser), send what blocked it to the orchestrator as a `todo:` when only James can fix it, and record the walk from this thread instead with `playwright-cli` (`video-start` and `video-show-actions` before the first step, `video-stop` after the last, `screenshot --filename=step-<k>.png` at each expected result, the same 2 s wait at each result and before `video-stop`, and the same `steps.json` marks timed from `video-start`), signed in as the QA admin and authenticated as above. Locally, `require('playwright')` needs `NODE_PATH=/wtm-cache/node_modules/<worktree>/node_modules`, and Playwright wants `ffmpeg-1013` while the image bakes `ffmpeg-1011`: point `PLAYWRIGHT_BROWSERS_PATH` at a directory holding links to the baked browsers plus `ffmpeg-1013/ffmpeg-linux` linked to `/usr/bin/ffmpeg` (not the baked 1011, which cannot read Playwright's matroska pipe, exits 8 and writes no video).

   GitHub has no API for PR attachments, so QA media lives on the `qa-media` branch, an orphan branch that holds only QA media under `pr-<n>/` and triggers no workflow:

       media=$(mktemp -d); origin=$(git remote get-url origin)
       git clone -q --depth 1 --branch qa-media --single-branch "$origin" "$media" \
         || { git init -q "$media" && git -C "$media" checkout -q --orphan qa-media && git -C "$media" remote add origin "$origin"; }
       video="pr-<n>-$(git branch --show-current | tr '/' '-').mp4"
       mkdir -p "$media/pr-<n>" && cp step-*.png "$media/pr-<n>/"
       /workspace/dotfiles/locky/bin/qa-narrate <recording>.webm steps.json "$media/pr-<n>/$video"
       /workspace/dotfiles/locky/bin/qa-video-save "$media/pr-<n>/$video"
       git -C "$media" add -A && git -C "$media" commit -qm "chore(qa): media for PR <n>" && git -C "$media" push -q origin qa-media

   `qa-narrate` burns each step's `text` and `expected` in as a two-line caption from its mark to the next one and speaks both, action first (files without `expected` still work): Piper (neural, offline, installed through mise; the first run downloads its 61 MB voice to `~/.local/share/piper-voices`), falling back to ffmpeg's built-in flite, or a hosted TTS through `QA_TTS_CMD` (gets the line on stdin, writes a WAV to `$1`); `--tts none` gives captions only. Cloud sessions lack it, so when the session published `walkthrough.webm` and `steps.json`, clone `qa-media` here, run it on them, commit the `pr-<n>-<branch>.mp4`, run `qa-video-save` on it and drop the `.webm`. When a line runs past the next step's mark, the video holds that step's last frame until the line ends, so only one voice speaks at a time and the walkthrough runs longer than the recording; each hold is reported on stderr. The last frame stays for 2 s after the last line and the recording have both ended. A warning that the last step is marked past the end of the recording means its result was not captured: record again. Shorten the line or wait longer on that step if a hold looks awkward.

   **This thread puts it on the PR.** Replace the `TODO: add screenshot or video` placeholder in the PR body (`gh pr view <n> --json body`, edit, `gh pr edit <n> --body-file`) with `[Walkthrough video](https://github.com/EscrowSafe/web/blob/qa-media/pr-<n>/pr-<n>-<branch>.mp4)`, and write a `## QA evidence` section after `## QA steps`: one line per QA step with its result and its screenshot embedded as `![Step <k>](https://github.com/EscrowSafe/web/blob/qa-media/pr-<n>/step-<k>.png?raw=true)`. Check the files exist before linking them with `gh api repos/EscrowSafe/web/contents/pr-<n>?ref=qa-media`; the repo is private, so an anonymous `curl` of the blob URL always 404s. GitHub plays video inline only for files uploaded through its web editor (`user-attachments`), which has no API, so the link opens the file instead of playing it in the body; James drags the `.mp4` into the editor when he wants an inline player. On a re-verify after a fix, overwrite the files and replace the section, so the PR shows only the latest run. When the description is not yours to rewrite (James edited it by hand since), post the same content as one PR comment instead. A PR with a review app is not ready for James until it carries the video.

4. **Tell James.** `bb push-notifications send --title "Ready to QA: <PR title>" --body "<app URL>" --thread "$BB_THREAD_ID"`, and the same in this thread with the PR link, the app URL, a one-line summary and a link to the PR's `## QA evidence` section. Leave the app running: the sweep deletes it three hours after it was created. When James wants to QA after that, remove and re-add the `preview` label and send the new URL once the rebuild finishes.

5. **Auto-land or wait.** Read the PR's `Risk:` line. It lands without James when its level is not `high` and every tag is on this list:

   - `docs-only`, `test-only`, `tooling`, `flag`, `csp`
   - `copy`, only when every new or changed string was approved by James in the plan or in this thread
   - `migration`, only when it can be rolled back: a `change` method Rails can reverse or a working `down`, and no data dropped or rewritten

   Then run `land-pr` at once and tell James in one line, with the PR link and the tags that allowed it. Otherwise ask James for the QA verdict (here and in the decision inbox) and end the turn. On his answer:

   - **Land it.** Run `land-pr`.
   - **Changes needed.** Make them here, or send them to the session as a follow-up, push on the session's branch, verify on the review app again (step 3), and ask again.

## 6. Land

When James says to land it, run `land-pr`. It merges the PR(s), archives this thread's cloud sessions, and asks the orchestrator to clean up the worktree and this thread.

## Keeping context small

Every wake re-reads this thread's whole context, so tokens scale with context size times wakes. Background waits exit only on a terminal state (CI finished, PR merged, failed, a new review), never on progress. Message the orchestrator only with a cleanup request (`land-pr`), a `todo:` action or an answer to its question: never status updates, which the work card already shows. After the PR opens, run `/compact` before the review and landing phase, so the planning and sync history is not carried through every CI wake.
