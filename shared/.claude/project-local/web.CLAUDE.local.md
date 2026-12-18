# Personal Claude Code Instructions — web

Generic preferences (communication, code style, git basics) live in
`dotfiles/shared/.claude/CLAUDE.md` and load in every session. This file is
only what is specific to this repository: its review bots, its PR workflow and
its test commands.

## Git and PRs

- **Open PRs ready for review, not as a draft.** This overrides the draft default in `.agents/skills/create-pr/SKILL.md` (step 8's `gh pr create --draft` and step 9's "leave the PR as a draft"). Drop `--draft`, and do not ask whether to mark it ready.
- **Bot reviews are pre-approved for me — never block on asking.** This overrides the per-request yes in `create-pr` steps 8, 9 and 10 and in `cr-feedback-review`:
  - **CodeRabbit** reviews automatically once the PR is open and ready, so do not post `@coderabbitai review` on the first round. Post it only to ask for a re-review after a fix push, and `@coderabbitai full review` only after a base merge or a rewrite. I cannot approve PRs I authored, so post `@coderabbitai approve` yourself once I have approved it for that PR (usually an inbox answer), CodeRabbit has used its review rounds, no CodeRabbit thread is unresolved, and CI is green. Never post `@coderabbitai resolve`. Before then, once the rounds are used and the feedback is addressed, post `@coderabbitai review` for a fresh review; when CodeRabbit is out of reviews (hourly allowance or spending cap), retry with exponential backoff in a background wait rather than stopping. Check review status with `bin/coderabbit-review-status` (CodeRabbit API), not by polling PR comments.
  - **Copilot**: request it without asking (`gh pr edit <PR-NUMBER> --add-reviewer @copilot`, as me, never with `GH_TOKEN`) whenever the `Risk` tags include `auth`, `pii`, or `credentials` — the bottom row of the step 8 table. For any other tag set, skip Copilot and say which tags decided it, as the table already specifies. Re-request on later rounds under the same rule.
  - Report each request and its outcome; I will override in one line when I want the other call.
- Exception to the global "never comment on a PR thread unless asked": top-level PR comments that are commands to CodeRabbit (`@coderabbitai review` and the like) are fine unprompted, and on bot-authored review threads (CodeRabbit, Copilot) reply and resolve without asking, as `cr-feedback-review` does — a short reply saying what changed or why a finding is declined, then resolve. Human-authored threads stay untouched.
- **PR description approval is waived for me.** This overrides the approval gate in `AGENTS.md`, `CLAUDE.md`, and `.agents/skills/create-pr/SKILL.md` (Phase 6 and the checklist line). Once I have told you to open a PR, write the title and body and open it without pausing for sign-off, then print what you used so I can edit it. This waives the description review only — "never push or open a PR until told" still stands.
- Issue and PR links for this repo: `[#5841](https://github.com/EscrowSafe/web/pull/5841)`.

## Testing

- Never run the full suite locally; CI does that. Run targeted specs for the files in play.
- Run those targeted specs before pushing, so CI cycles are not spent on a known failure.
- Never skip or re-run a flaky test to get it green. Diagnose the root cause and fix it, even when the flake is pre-existing and unrelated to the current work.
- Wait on CI with a background command (`gh pr checks <n> --watch` with `run_in_background`), which re-invokes the thread when it exits. Never poll CI in a foreground loop: it fills the chat history. No background agents for it.

## Code

- Write logic belongs in an `ApplicationService`, not in `before_save` / `after_save` callbacks.

## QA videos

- A QA walk recorded with `playwright-cli` or a Playwright script writes `steps.json` (`[{ "t": <seconds from recording start>, "text": "<the action, one spoken sentence>", "expected": "<the result the PR's QA step expects, one spoken sentence>" }]`) as it goes, waits 2 s on each result and again before closing the context (closing at once loses the final result), and is published through `/workspace/dotfiles/locky/bin/qa-narrate <video> steps.json pr-<n>-<branch>.mp4`, then copied to the host with `/workspace/dotfiles/locky/bin/qa-video-save pr-<n>-<branch>.mp4`, which captions and speaks the action, then the expected result. `cloud-handoff` step 5 has the details.

## Rollbar

- Call the Rollbar API directly rather than through the MCP server. The production project token (read and write) is `ROLLBAR_ACCESS_TOKEN` in `/workspace/.secrets/rollbar.env`, bind-mounted so it survives rebuilds. Never print or `cat` it. Load it with `set -a; . /workspace/.secrets/rollbar.env; set +a`, then e.g. `curl -sL -H "X-Rollbar-Access-Token: $ROLLBAR_ACCESS_TOKEN" https://api.rollbar.com/api/1/item_by_counter/<counter>` (verified for production item 675).
