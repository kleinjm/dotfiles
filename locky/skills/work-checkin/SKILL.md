---
name: work-checkin
description: James's daily work check-in, for him and not posted anywhere. Shows the state of every task he is on or assigned, his PRs, what each engineer on the team has been working on, his due Slack reminders and his Gmail inbox, then leads with what needs him today. Use when James asks for a check-in, "what's on my plate", "where am I", or runs /work-checkin.
---

# Work check-in

A private status read for James, unlike `standup`, which writes for product people and leaves a Slack draft. Lead with what needs him today; drop anything that does not. Leave out the decision inbox and the to-do list: James manages those directly from their cards.

## 1. Gather, in parallel

**Tasks.** Issues assigned to him and open:

    gh issue list -R EscrowSafe/web --assignee @me --state open --json number,title,url,labels,updatedAt,projectItems

Read each one's Web project status from `projectItems`. Match each issue to its bb thread with `bb thread list`, by issue number in the title or brief, and to its worktree with `wtm list`.

**PRs.** His open PRs:

    gh pr list -R EscrowSafe/web --author @me --state open --json number,title,url,isDraft,mergeable,reviewDecision,statusCheckRollup,headRefName,updatedAt

**Team.** What each engineer has worked on over the last 3 working days and what they are on now. Take every human author (skip bots and apps) of PRs updated in that window, then their PRs and assigned in-progress issues:

    gh pr list -R EscrowSafe/web --state all --search "updated:>=<3 working days ago> -author:app/dependabot" --limit 100 --json number,title,url,author,state,mergedAt,isDraft,updatedAt
    gh issue list -R EscrowSafe/web --assignee <login> --state open --json number,title,url,projectItems

Summarize each engineer at the feature level, not per PR: what they shipped (merged), what is in review, and what they are on now (open drafts and In Progress issues). Leave James out of this section.

Also include any PR from a worker thread that is in the Trunk queue or waiting on James.

**Slack reminders.** The Slack connector has no reminders or "Later" API. Search instead for Slackbot reminder messages to him from the last 2 days (`slack_search_public_and_private`, query `from:@Slackbot Reminder`), and for messages that mention him and he has not answered (`to:me` and `@James` in the last day). List only reminders that are due or overdue. If the search tool is missing, say "Slack connector off in this session" and move on.

**Gmail.** Unread inbox threads from the last 2 days (`in:inbox is:unread newer_than:2d`), skipping automated GitHub, CI, Heroku and newsletter mail. For each, give the sender, the subject and one line on what it asks. If the connector needs authorization, say so in one line and move on; never ask for codes.

## 2. Show it

One Iris card, with sections in this order:

1. **Needs you today:** PRs blocked on James (QA verdict, approval, a red check he must decide on), due reminders, and emails asking him something. Each item has its link and one line on the action.
2. **Tasks:** a table with issue (linked), status, thread, PR and next step.
3. **PRs:** a table with PR (linked), CI, review, mergeable and age.
4. **Team:** one row per engineer, with columns for shipped, in review and current, each a short feature-level phrase with its links.
5. **Slack and Gmail:** only the items not already listed under Needs you.

Hyperlink every issue and PR, and write times in America/Denver. Say nothing about sections that are empty.

## 3. Do not

Send, reply to, archive or mark read any email or Slack message; comment on PRs; or start work. This skill only reads. Offer next steps as FollowUps.
