---
name: land-repo
description: Finish a thread that works in a repo other than EscrowSafe/web (mostly /workspace/dotfiles) - push its commits to that repo's main, then ask the orchestrator thread to archive this thread. Use when the work in a non-web thread is committed and done, when James says "land it" or "finish up" there, or runs /land-repo.
---

# Land repo

Run from a thread rooted outside `/workspace/web` and `/workspace/web-worktrees/`
(`bb status` shows the environment). Ends with the work on the repo's remote
`main` and one cleanup request sent to the orchestrator. Never archives this
thread itself: the orchestrator does that after checking the push.

**Pushing is approved for dotfiles.** James's own repo (kleinjm/dotfiles) gets
every commit pushed without asking; stop and ask only when a commit could leak a
secret or credential. For any other repo, ask James before pushing unless the
brief says to push.

## 1. Check the tree

    repo=$(git rev-parse --show-toplevel)
    git -C "$repo" status --short
    git -C "$repo" branch --show-current     # must be main

Commit the thread's own finished work first. Leave files this thread did not
touch alone and name them in the final reply. If the branch is not `main`, stop
and tell James.

## 2. Push to main

    git -C "$repo" fetch origin main
    git -C "$repo" pull --rebase origin main   # only if origin moved ahead
    git -C "$repo" push origin main

Never force push. On a rebase conflict in a file this thread did not change,
stop and ask James.

## 3. Verify and send the cleanup request

    sha=$(git -C "$repo" rev-parse HEAD)
    git -C "$repo" fetch origin main
    git -C "$repo" merge-base --is-ancestor "$sha" origin/main && echo pushed

Then send the Main Orchestrator exactly one message, and nothing else:

    bb thread tell "$(/workspace/dotfiles/locky/orchestrator/orchestrator-id)" "Cleanup request: $(basename "$repo"), thread $BB_THREAD_ID, commit $sha"

That request is James's approval for the orchestrator to archive this thread.
Do not send it while anything is unpushed, uncommitted work of this thread
remains, or a question to James is open: those leave the thread to be found by
the work card's idle flag instead.
