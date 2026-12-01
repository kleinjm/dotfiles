# dev-context

Mods that surface the work in flight. One so far, the issue band.

```sh
/plugin install dev-context --marketplace kleinjm/dotfiles
```

Locally the mod is loaded straight off disk instead, through
`CLAUDE_CODE_PLUGIN_DIRS` in `shared/zsh/claude.zshenv`. Cloud sessions and
other machines need the marketplace install above, or the equivalent entry in a
project's committed `.claude/settings.json`.

## The issue band

Draws one line above the prompt for the GitHub issue the
session is working on: the issue number, the current branch, the repository, and
every pull request GitHub considers linked to that issue, each with a status.
The issue number and the pull request numbers are links.

The issue is picked up from your prompts — an issue URL, `issue 456`, or a bare
`#456`. The first one found is kept for the session and later mentions are
ignored, so quoting another number does not steal the band. It is replaced only
when a prompt also says you are switching ("now working on", "switching to",
"moving on to", and similar). `/issue 456` sets it by hand and `/issue` on its
own clears it.

Pull request status is derived from `state`, `isDraft`, `reviewDecision`,
`mergeStateStatus` and `autoMergeRequest`: Merged, Closed, Draft, Queued,
Conflicts, Behind, Changes requested, Checks failing, Blocked, Approved, Ready,
Open. GitHub computes `mergeStateStatus` lazily, so it is often `UNKNOWN` and
those rows fall back to Open.

Needs `gh` on the PATH and authenticated.

## Loading it

The mod is not installed through a marketplace. Point Claude Code at this
folder:

```sh
export CLAUDE_CODE_PLUGIN_DIRS="$DOTFILES_DIR/shared/claude-plugins"
```
