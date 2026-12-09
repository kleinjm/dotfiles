---
name: decision-inbox
description: Put a question for James into the shared decision inbox instead of leaving it only in this thread, and answer inbox items from the orchestrator. Use in any EscrowSafe/web worker thread whenever it stops to ask James something (a major decision in cloud-handoff, a best-of-N pick, a blocked land-pr), and in an Orchestrator thread when a message starts with "inbox answer".
---

# Decision inbox

James answers worker-thread questions from one card pinned in the orchestrator instead of visiting each thread. The inbox is one log, `/workspace/web/.bb/inbox/decisions.jsonl`, written only through the `inbox` helper beside this file (`~/.bb/skills/decision-inbox/inbox`). The helper also keeps `open.json`, the open questions the card reads.

The inbox is for decisions only. An action James must take himself (run a data migration, add a token or secret, flip a setting, click something in a third-party UI) is not a decision and never goes in the inbox: send it to the orchestrator thread in one `bb thread tell`, starting `todo:`, with what to do, where, the PR it belongs to, and when it becomes doable (for example "after #N deploys"). The orchestrator puts it on James's to-do list and tells this thread when he marks it done. Keep working on everything that does not need it.

## In a worker thread: asking

Every time this thread ends a turn to wait on James for a decision, add each question to the inbox as well as asking it in the thread:

    ~/.bb/skills/decision-inbox/inbox ask --task "<thread title>" \
      --question "<one decision, standing on its own>" \
      --option "<label>" --option "<label>" --recommend "<label>"

- One decision per question, the same rule as the numbered list in the thread. Phrase it so it reads without the thread: name the PR, page or file it is about.
- Two to four short options; put the one you recommend in `--recommend` as well.
- Note each id it prints. If James answers in this thread instead, close the item with `inbox resolve <id>` so the card stops showing it.

Not for status updates, QA-ready notices or anything that needs no answer.

An answer from the inbox arrives as a `bb thread tell` from the orchestrator: `Inbox answer <id>: <answer>`. Treat it exactly as James's reply in this thread, and carry on.

## In an orchestrator thread: answering

The card is `inbox.iris` beside this file, copied on boot to `/workspace/web/.bb/cards/inbox.iris` and pinned from there with `iris_pin` by `file`, once per orchestrator thread; it re-reads `open.json` every 2 s. Its buttons send a message `inbox answer <id> "<option>"`, or James types `inbox answer <id> <free text>`. For each one:

    thread=$(~/.bb/skills/decision-inbox/inbox answer <id> '<answer>')
    bb thread tell "$thread" --mode auto 'Inbox answer <id>: <answer>'

`--mode auto` starts an idle worker at once and queues behind a busy one. Reply to James in one line naming the task and the answer. Answering through the card is James's request to message that thread, so no further confirmation is needed.
