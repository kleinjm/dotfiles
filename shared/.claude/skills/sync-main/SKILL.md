---
name: sync-main
description: Merge the latest origin/main into the current branch, resolve any conflicts, and verify the merged state. If the branch is stacked on another branch, syncs the whole stack from main upwards. Pass "push" to push the branches afterwards. Use when a branch has fallen behind main, when a PR shows CONFLICTING, or before opening a PR on a long-lived branch.
arguments: "[push]"
---

You're bringing the current branch up to date with `origin/main` and resolving whatever conflicts that surfaces.

If the current branch is **stacked** — its PR targets a branch other than `main` — you're syncing the entire stack: main into the bottom branch, then each branch into the one above it, up to the current branch. A sync that only touches the top branch is useless there: it pulls main's commits in past the branches below, so every PR in the stack shows a diff full of main's changes.

Always **merge** — never rebase. The branch may already be pushed and shared, and a merge keeps every published SHA intact.

## PHASE 0: Parse arguments

- `push` (any case) — push each branch you touched when the merges are done and verification passes.
- No argument — merge, resolve, verify, and stop. Leave the push to the user.

Read these from the arguments supplied with the skill invocation (Claude exposes them as `$ARGUMENTS`). Anything else: treat it as the name of the root branch to merge from (e.g. `develop`) and say which one you used. Everywhere below that says `main`, use that branch instead.

## PHASE 1: Preflight

Run in a **single parallel batch**:
- `git branch --show-current`
- `git status --short --untracked-files=no`

**If tracked files have uncommitted changes**, stop and ask before doing anything; untracked files do not block the merge. A merge on top of uncommitted work makes conflicts nearly impossible to reason about — you can't tell which side a hunk came from. Offer to commit the changes first, as a WIP commit if they are not ready, and wait for the answer. Do not stash: the stash stack is shared with every other worktree.

**If already on `main`**, there is nothing to sync. Say so and stop.

## PHASE 1.5: Discover the stack

The current branch may be stacked on another branch rather than on `main`. Find out before merging anything.

```bash
gh pr view <branch> --json baseRefName,number,title -q '.baseRefName'
```

Walk downwards: ask for the current branch's base; if that base isn't `main`, ask for _its_ base; repeat until you reach `main` or a branch with no PR. Guard the walk — if you revisit a branch you've already seen, the chain is cyclic; stop and report it rather than looping.

Order the result bottom-up, so `main` is first and the branch you started on is last. That list is the **stack**.

- **No PR for the current branch, or its base is `main`** → the stack is just `[main, current]`. This is the ordinary case; the phases below collapse to a single merge.
- **A base branch exists only on the remote** (no local branch) → merging _from_ it needs nothing local: merge `origin/<base>` into the branch above it. When it also has to be merged _into_ (a middle branch of a longer stack), create it from the fetched ref after the fetch below, with `git switch -c <base> --track origin/<base>`, and say that you created it.

Fetch every branch in the stack in one go, and confirm each one is where you think it is:

```bash
git fetch origin main <base-1> <base-2> ...
```

If the fetch fails, stop and report it: every later phase reads these remote refs.

State the stack you found before you start merging — `main → feature-a → feature-b (current)` — so the user can stop you if it's wrong.

**If `main` is checked out in another worktree**, that is fine: Phase 3 reads `origin/main`, never the local branch. Every other branch in the stack is merged _into_, and a branch cannot be checked out here while another worktree owns it, so stop before merging anything and name the worktree (`git worktree list`) to run the sync from.

## PHASE 2: Fetch

Phase 1.5 already fetched every branch in the stack.

Fetch the remote refs only; the next phase merges `origin/main` and then local branches. Do **not** use the `main:main` refspec: in a git worktree — which this project uses heavily — updating a local branch fails outright when another worktree has it checked out.

Compare each local stack branch other than `main` with its remote, skipping any branch with no `origin/<branch>`: `git rev-list --left-right --count <branch>...origin/<branch>` prints ahead and behind counts. Only behind → it needs `git merge --ff-only origin/<branch>` once it is checked out in Phase 3, and counts as not up to date below. Diverged, on a branch below the current one → stop and ask, since merging a stale branch upward drops the remote's commits from everything above it; a diverged current branch is a question for Phase 6, not a reason to stop the merge.

For each pair, `git merge-base --is-ancestor <incoming> <upper>` tells you whether that merge is a no-op, with `<incoming>` the ref Phase 3 merges: `origin/main` for the bottom pair, the local `<lower>` above it (or `origin/<lower>` while it has no local branch). If **every** pair is already an ancestor, the whole stack is up to date. Report "already up to date" and stop (still push if `push` was passed and a branch is ahead of its upstream).

## PHASE 3: Merge

Work **bottom-up**, one pair at a time: merge each branch's base into it, finishing that branch completely (resolve and commit) before moving to the branch above it. Nothing is pushed until Phase 5 has verified the top branch.

For each step, with `<lower>` the branch below and `<upper>` the branch above:

```bash
git checkout <upper>          # skip if already there
git merge --ff-only origin/<upper>   # when Phase 2 found it behind
git merge origin/main       # the bottom pair
git merge <lower>             # every pair above it
```

The bottom pair merges `origin/main`. Every pair above it merges the local `<lower>` you just committed, so the next merge sees the resolved state without anything being pushed first.

Remember which branch you started on and `git checkout` back to it at the end, whatever happens.

**Clean merge** → next pair, then Phase 5.

**Conflicts** → Phase 4, then continue with the next pair.

## PHASE 4: Resolve conflicts

`git status --short` lists conflicted paths with `UU` (both modified), `AA` (both added), `DU`/`UD` (delete/modify).

For each conflicted file:

1. **Read the whole conflicted region, plus enough surrounding code to understand both sides.** `git log --oneline -3 <incoming> -- <path>`, with `<incoming>` the ref you merged (`origin/main` or the local `<lower>`), tells you what the other side was doing there and usually explains the other side's intent in one line.
2. **Preserve both intents.** This is the whole job. A conflict is two changes that touched the same lines, and the resolution almost always keeps _both_ — main's new method alongside your changed line, both new config entries, both test cases. Reaching for `--ours` or `--theirs` wholesale discards someone's work silently and is nearly always wrong.
3. **Never leave a conflict marker.** After resolving, grep the file for `<<<<<<<`, `=======`, `>>>>>>>`.
4. `git add <path>`.

**When you genuinely can't tell which side should win** — the two changes are semantically incompatible, not merely adjacent — stop and ask the user, showing both sides. Guessing here silently reverts someone's deliberate change.

Once every path is staged:

```bash
git commit --no-edit
```

Keep the default merge message. Do not add issue references (see the repo's commit conventions).

### If a pre-commit hook blocks the merge commit

Check _which file_ failed. A hook that fails on a file the merge merely dragged in from main — one you never touched, already failing on main — is not your commit's problem. `--no-verify` skips every check on every staged file, though, so first run the failing check on the files you resolved (the conflicted paths `git status --short` listed at the start of Phase 4); only when they pass and the inherited file is the sole failure, commit with `git commit --no-verify --no-edit`. Say you did it and why.

If the hook fails on a file **you resolved**, that's a real failure. Fix it and commit normally.

## PHASE 5: Verify the merged state

A merge that resolves cleanly can still be semantically broken — each side was tested alone, never together. Before reporting success (and always before pushing):

Verify **once, on the top branch**, after the whole stack is merged — that's the state that has to work. The lower branches are checkpoints on the way there, and re-running the suite at each level costs far more than it catches.

1. Run the tests covering **both** sides of every conflicted file, across every merge in the stack: your branches' specs for that code _and_ the specs main added or changed for it. `git diff HEAD~1 --stat` on each merge commit shows what came in.
2. For a clean merge with no conflicts, run the specs covering the files main changed that the stack also touches. If the two sets of changed files don't overlap at all, say so and skip.
3. Lint anything you hand-resolved.

Use the commands in `AGENTS.md`, `parallel_rspec` for several files. Run targeted specs only, never the full suite.

**If verification fails**, fix it before pushing. A failure caused by the merge is exactly what this phase exists to catch.

## PHASE 6: Push (only with the `push` argument)

```bash
git push origin <branch>
```

After Phase 5 passes, push each branch you merged into, bottom-up, naming the remote and branch so a branch tracking some other ref never publishes there. Never `--force` or `--force-with-lease` from this skill — a merge never needs it, and a rejected push means something you don't understand yet happened on the remote. Surface the rejection and stop.

If a branch has no upstream, use `git push -u origin <branch>`.

A rejected push part-way up the stack leaves it half-published. Stop there, don't push the branches above, and report which branches were pushed and which are merged locally only.

## PHASE 7: Report

Keep it short:
- The stack, if there was one: `main → feature-a → feature-b`.
- What came in from main (commit count, and the notable ones if any conflicted), per branch when the stack has more than one.
- Each conflict and how you resolved it — one line each, stating what you kept from both sides and which branch it was on.
- Verification result: what you ran, what passed.
- Which branches were pushed.

If a branch has an open PR whose CI never ran because GitHub reported it `CONFLICTING`, mention that the merge should let CI start now — that's the usual reason for running this.
