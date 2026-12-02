# Claude Code cloud sessions

`setup.sh` installs the cloud-compatible part of my personal Claude Code config into `~/.claude` in claude.ai/code sessions for EscrowSafe/web. It is idempotent and holds no secrets; this repo is public, so it is fetched anonymously.

## What it installs

- Skills: `flaky-test`, `push-for-review`
- Mods: `dev-context`, copied into `~/.claude/skills/` as a plugin folder
- Agents: `context-fetcher`, `date-checker`, `file-creator`, `git-workflow`, `test-runner`
- `~/.claude/CLAUDE.md`: `CLAUDE.cloud.md` + `shared/.claude/CLAUDE.md` + `shared/.claude/project-local/web.CLAUDE.local.md`
- `settings.cloud.json` merged into `~/.claude/settings.json`

Left out, because they need bb, iris/genui, wtm or the locky container: `land-pr`, `standup`, `work-overview`, `wtm-cloud`, `locky/orchestrator`, the Agent OS commands (need `~/.agent-os`), and the rest of `settings.base.json` (local paths, wtm/bb permissions, statusline).

## Environment

Sessions run on my personal **Default** environment (`env_017wUKcppWXDBZS9c1ojhuzN`). **Org Default** is shared by the whole org: never put personal setup there.

`claude --cloud` (and so `bb wtm cloud start`) picks the environment from `remote.defaultEnvironmentId`, set with `/remote-env` and kept in `shared/.claude/settings.base.json`. Choosing an environment in the web UI does not change it.

Setup script in the personal Default environment:

```bash
#!/bin/bash
for d in "$PWD" "${CLAUDE_PROJECT_DIR:-}" "$HOME"/* /home/*/* /workspace/*; do
  if [ -f "$d/bin/setup_cloud.sh" ] || [ -f "$d/bin/setup_cloud_ruby.sh" ]; then
    cd "$d" || exit 1
    break
  fi
done
if [ -f bin/setup_cloud.sh ]; then
  bash bin/setup_cloud.sh || echo "Cloud provisioning failed — see output above."
elif [ -f bin/setup_cloud_ruby.sh ]; then
  bash bin/setup_cloud_ruby.sh || echo "Ruby provisioning failed — see output above."
else
  echo "No cloud setup script found in $PWD — skipping."
fi

curl -fsSL https://raw.githubusercontent.com/kleinjm/dotfiles/main/cloud/setup.sh | bash
```

The repo is cloned to `/home/user/web`, not `/workspace`. If the loop misses it, the repo setup is skipped silently and sessions start on the image's Ruby 3.3 and Node 22. Network access must allow `github.com` and `raw.githubusercontent.com`.

## A stale checkout looks like a missing feature

On 2026-12-01 a cloud session reported that `dev-context` did not exist in the
repo and that `cloud/setup.sh` had no plugin step. Both were true of what it
could see: its `~/.dotfiles` was `main` at `2c9660e`, eleven days old, while
`origin/main` carried the plugin and the step. The session read that as "local
and unpushed" and said so confidently.

`setup.sh` fetches and hard-resets to `origin/main` every run, so a checkout
that old means the script did not run that session — the environment was built
once and the result snapshotted. **Starting a new session is not enough; the
environment has to be rebuilt** for the clone to come down again.

The setup log now prints the commit date and the names under `skills/`, so
compare that date against `git log -1 --format=%cs origin/main` before
believing anything a session says about what is in the repo.

`settings.cloud.json` therefore adds a `SessionStart` hook that runs the same
`setup.sh` again at the start of every session, writing to
`/tmp/dotfiles-setup.log`. The environment snapshot only has to be rebuilt once
for that hook to exist; after that each session re-fetches `main` on its own and
a pushed change needs no rebuild. Read that log first when something looks
stale.

Confirmed on 2026-12-01: a session started with no rebuild reported
`~/.dotfiles` at `0caeeaa`, pushed minutes earlier, and
`/tmp/dotfiles-setup.log` carried that same commit. Push, start a session, and
the change is there.

## Verifying a change

`setup.sh` runs from `main`, so push first. Then start a read-only session and read its answer on claude.ai (the CLI can't read cloud transcripts):

```bash
cd /workspace/web
bb wtm cloud start --task 'Verification only: do not edit, commit, push or open a PR. Report ruby -v, node -v, the first 5 lines of ~/.claude/CLAUDE.md, ls ~/.claude/skills ~/.claude/agents, git -C ~/.dotfiles log --oneline -1, and the result of bundle exec rspec spec/models/vehicle_spec.rb.'
```
