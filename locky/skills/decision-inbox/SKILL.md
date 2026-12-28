---
name: decision-inbox
description: Put a question for James into the shared decision inbox instead of leaving it only in this thread, and answer inbox items from the orchestrator. Use in any EscrowSafe/web worker thread and in the orchestrator for its own questions whenever it stops to ask James something (a major decision in cloud-handoff, a blocked land-pr), and in an Orchestrator thread when a message starts with "inbox answer".
---

# Decision inbox

James answers worker-thread questions from one card pinned in the orchestrator instead of visiting each thread. The inbox is one log, `/workspace/web/.bb/inbox/decisions.jsonl`, written only through the `inbox` helper beside this file (`~/.bb/skills/decision-inbox/inbox`). The helper also keeps `open.json`, the open questions the card reads.

The inbox is for decisions only. An action James must take himself (run a data migration, add a token or secret, flip a setting, click something in a third-party UI) is not a decision and never goes in the inbox: send it to the orchestrator thread in one `bb thread tell`, starting `todo:`, with what to do, where, the PR it belongs to, and when it becomes doable (for example "after #N deploys"). A `todo:` to run a data migration names the exact class as listed in Admin → Engineering → Data Migrations (e.g. `DataMigration::LowerOpeningPackageDefaultPriceService`) in its title and links its run page, `https://escrowsafe.com/admin/data_migrations/new?name=<class>`; the orchestrator looks the name up before adding the item when it is left out. The orchestrator puts it on James's to-do list and tells this thread when he marks it done. Keep working on everything that does not need it. Anything a turn would end with under **Blocked on me** goes out in that same turn, never only in this thread's chat, and to exactly one place. The test: once James answers, can this thread carry on by itself? Then it is an inbox question, never a `todo:`. A QA verdict, "should I land it?", a review or any "should I do X" is a question: ask it in the inbox and act on the answer. Only what James must still physically do after answering is a `todo:`.

## In a worker thread: asking

Every time this thread ends a turn to wait on James for a decision, add each question to the inbox as well as asking it in the thread:

    ~/.bb/skills/decision-inbox/inbox ask --task "<thread title>" \
      --question "<one decision, standing on its own>" \
      --option "<label>" --option "<label>" --recommend "<label>" \
      [--link '[#<n>](https://github.com/EscrowSafe/web/pull/<n>) (<what it is>)' ...]

- One decision per question, the same rule as the numbered list in the thread. Phrase it so it reads without the thread: name the PR, page or file it is about.
- Write every PR and issue as a Markdown link saying what it is, in `--task` and `--question` alike: `[#6627](https://github.com/EscrowSafe/web/pull/6627) (subscriptions crash fix)`. The same for any other external reference (a review app, a Figma frame, a Rollbar item): `[review app](https://...)`. Add the ones James needs to decide with as `--link '<Markdown link>'`, repeatable; the card lists them under the question. The helper turns Markdown links into real links for the card, and also links any bare `#N` or `PR N` it finds, but that link carries no description.
- Two to four short options; put the one you recommend in `--recommend` as well.
- Note each id it prints. If James answers in this thread instead, close the item with `inbox resolve <id>` so the card stops showing it.

Not for status updates, QA-ready notices or anything that needs no answer. Never ask whether to open a PR or leave a local commit for review: a finished change always goes up as a PR.

An answer from the inbox arrives as a `bb thread tell` from the orchestrator: `Inbox answer <id>: <answer>`. Treat it exactly as James's reply in this thread, and carry on.

## In an orchestrator thread: answering

The card is `inbox.iris` beside this file, copied on boot to `/workspace/web/.bb/cards/inbox.iris` and pinned from there with `iris_pin` by `file`, once per orchestrator thread; it re-reads `open.json` every 2 s. Its buttons send a message `inbox answer <id> "<option>"`, or James types `inbox answer <id> <free text>`. For each one:

    thread=$(~/.bb/skills/decision-inbox/inbox answer <id> '<answer>')

When `$thread` is the orchestrator's own id (`$BB_THREAD_ID`), the question was the orchestrator's: act on the answer here instead of relaying it.
    bb thread tell "$thread" --mode auto 'Inbox answer <id>: <answer>'

`--mode auto` starts an idle worker at once and queues behind a busy one. Reply to James in one line naming the task and the answer. Answering through the card is James's request to message that thread, so no further confirmation is needed.
