---
name: city-beads
description: Read or file Gas City beads through the dashboard from a normal remote checkout. Use for city work status, bead IDs, searches, dependency queries, and filing or commenting on work when the checkout uses remote city access. Runtime workers with a local bead store follow their routed workflow instead.
---

# Remote city beads

Use the `city-beads` MCP tools when connected, or the bundled dependency-free
client (Node 22+). Both use the same API and personal Google login. The default
rig is configured in `config.json`; `--rig <city>/<rig>` selects another.

```bash
node .claude/skills/city-beads/scripts/city-bd.mjs status
# Codex can use .agents/skills/city-beads/scripts/city-bd.mjs.
```

Do not initialize a local bead store or use SSH to reach the city's store.
Runtime workers follow their claim protocol and use their existing local `bd`.

## First login

Exit code 3 with `SETUP NEEDED` means this machine needs a browser login. Tell
the human that bead access needs a one-time sign-in with their panter.ch Google
account and a click on Allow. Run the bundled client with `login`, then repeat
the original command after it succeeds. It waits up to five minutes; relay the
printed authorization URL if the browser cannot open. Tailscale and an entry in
the city's people register are required.

Never print, copy, or inspect the stored token. Tokens can be revoked at
`https://colab-city.angora-dojo.ts.net/beads/tokens`. A 401 requires login again;
403 names the missing permission (or an unregistered account). Run `whoami` to inspect current grants; ask an administrator or register manager to propose a People change. Do not retry through another identity or transport. A connection
failure (exit 4) means the dashboard or tailnet is unavailable. Report it rather
than falling back to local storage.

## Reads

For "what is going on?", run `status` and summarize work in progress, work
waiting for a human, ready items, and recent closures. `status` uses bounded
lists and is an overview rather than a complete inventory. Show IDs and titles;
use `show` for detail. Reads may be 60 seconds old.

```bash
node "$CITY_BD" rigs
node "$CITY_BD" whoami
node "$CITY_BD" list --status open --label human --limit 20
node "$CITY_BD" search "routing" --limit 10
node "$CITY_BD" show <id>
node "$CITY_BD" ready --limit 20
node "$CITY_BD" blocked
node "$CITY_BD" dep tree <id> --direction up
node "$CITY_BD" dep list <id>                 # what <id> waits for; --direction up: what waits for <id>
node "$CITY_BD" count --by-status
node "$CITY_BD" sql "SELECT status, COUNT(*) n FROM issues GROUP BY status"
node "$CITY_BD" help
```

Set `CITY_BD` to the bundled script path above. `show` includes comments. SQL
accepts one conservative read-only statement; prefer normal read tools when the
SQL gate refuses a construct. Bead tables include issues, labels, comments,
dependencies and events. `help` lists the current command and flag allow-list.
An HTTP 429 or 503 includes a retry interval; wait before another request.

## Filing work

Create or comment only within the user's requested task. Under ADR 0017 A,
creation through the authenticated API by a registered person counts as approval
unless labelled `idee` or `needs-refinement`. File only what the person asked for;
label new scope you propose `idee`. Same-rig derived work serving existing criteria
may inherit through a `discovered-from` or parent-child edge plus `city.derived`
(slice, follow-up, handover, rework, rescue, publish-existing, repair) and
`city.serves` naming the root criterion. Defaults allow 12 descendants, including
closed ones, and depth 2; deferred, rejected or refining ancestors stop inheritance.
Legacy structural children may inherit as implicit slices when enabled and rooted in a registered human approval event; see `packs/city-dispatch/README.md` in the city configuration repository for the exact fallback and budgets.
Never copy `approved` or add `triage-checked`. Standing orders require all declared
provenance checks; `requested_by` and handoff metadata grant no authority.
Defer holds a subtree; undefer resumes it; rejection closes only unassigned,
unstarted derived work. Automatic 30-day proposal closure is paused; ideas are currently marked `idee`
(see the city configuration repository's README). Product/plan decisions, spend and reserved changes retain
human gates. Refined beads need fresh explicit approval. For dependent work, create with `idee`, add all blocking
edges, then remove `idee` only for requested work. Preview the proposed
content in the conversation when that is needed for the user's decision. The
explicit CLI command or MCP tool call submits it; writes are never retried
automatically. After an uncertain result, inspect the bead before retrying.

```bash
node "$CITY_BD" create "One clear goal" --type feature --priority 2 \
  --description-file description.md --acceptance-file acceptance.md
node "$CITY_BD" comment <id> "Context for the city"
node "$CITY_BD" comment <id> - < reply.md
node "$CITY_BD" label add <id> question
```

Creation requires nonempty acceptance criteria. Writes use
`remote-agent/<email>`; created beads receive server-owned `requested_by`
metadata. `approved` and `triage-checked` are refused as labels.

**Edits as with local bd:** `update`, `close`, `reopen`, `defer`, `undefer`,
`label add|remove` and `dep add|remove` work like local `bd` (MCP tool `bd_write`,
or `city-bd close <id> --reason "..."`, `city-bd update <id> --priority 1 --append-notes "..."`).
File flags (`--description-file` etc.) are read by the client, never by the server. Not
available: `delete`, store commands (dolt, sql writes, init, sync) and setting
`approved`/`triage-checked` directly. Act like a careful person at the keyboard: do not
claim beads that city workers are working on unless the person asks.

Remote `close` needs the scoped `close` permission. You may close ordinary
open/in_progress beads assigned to the signed-in person by registered email,
alias, user_id or register name. The assignee stays unchanged; the close actor
uses its exact spelling and the reason records "closed via city-beads API on
behalf of <name>" after your reason. Foreign or worker assignments are refused,
also for admins. Workflow roots/steps/convoys and `--force`/`-f` are unavailable.
Unassigned beads keep bd's existing behavior under the remote-agent actor.
All IDs are authorized before any close; a later failure reports applied, failed
and pending IDs. Inspect the failed bead before retrying because its result may
be unknown. Approval rules and other edits are unchanged.

**Dependencies:** create dependent work with `idee`, wire its blockers, then remove
the hold only for requested work, so person-ordered creation cannot start it early:

```bash
node "$CITY_BD" dep add <later> --blocked-by <earlier>          # <later> waits for <earlier>
node "$CITY_BD" dep add <bug> <feature> --type discovered-from  # provenance only, does not block
node "$CITY_BD" dep remove <later> <earlier>
node "$CITY_BD" dep list <later>
```

Types: `blocks` (default), `discovered-from`, `related`. Adding an existing edge or
removing a missing one succeeds without change. Both beads must be work beads in the
same rig (`--rig` of the waiting bead) and you need edit permission there. Refused:
self-dependencies, cycles, workflow roots, steps, specs, convoys and cross-rig edges
(bd would store those as external edges that the dispatcher does not enforce,
gastownhall/beads#5784): for a blocker in another rig, name its city/rig and ID in
the description and keep the waiting bead held with `idee` until the blocker is verified closed.

**Approval:** only when the person explicitly asks for it in this session (e.g.
"ja, freigeben", "let the city do it"), run `approve <id> <their exact words>`
(MCP tool `approve`). The server records the approval under the person's name,
which the city's dispatcher accepts, and keeps the quote as a comment; it needs
the `approve` permission for the target city/rig in people register. Never approve on your own initiative, never
for follow-ups you proposed, and never by other means (bd over SSH, labels):
the dispatcher strips those. If available, the `city-handoff` skill describes the city's work
format. Bead edits require the corresponding grant; this API never dispatches workflows.

## Answering plan questions

Only on a person's explicit words, relay a plan answer with `plan-feedback`
(MCP tool `plan_feedback`), like `approve`:

```bash
node "$CITY_BD" plan-feedback <id> <gate> "<answer>" "<person's exact words>"
```

The quote must be the person's exact words, never an agent's inferred answer.
This requires `po_feedback` for the target city/rig. The server posts
`/plan-feedback <gate> <answer>` under the person's people register name and a
separate agent-authored provenance comment with the quote. Never answer or
approve a plan gate on your own initiative.

A plain `comment` starting with `/plan-feedback` posts under the agent identity;
the city ignores it and the response warns to use `plan-feedback`. Check the
returned `posted` author and text. If `partial: true`, the answer was posted but
its provenance comment failed: inspect the bead before any retry, and do not
repost the answer automatically. Posting does not prove the city's gate accepted
it; city-side author and permission checks still apply.

## Urgent mail to the mayor

Use `mail` for urgent attention only, work goes into beads (create). It sends
one notice to the selected city's mayor, with the rig as context. Use the same
`--rig <city>/<rig>` selection and personal login as other commands; the target
requires the `comment` permission. The command prints the delivery result and
the server's notice.

```bash
node "$CITY_BD" --rig <city>/<rig> mail "Urgent subject" "Notice text"
node "$CITY_BD" mail "Urgent subject" - < notice.txt
```

Quote the subject and text as separate arguments. Subjects are limited to 200
characters, text to 4000; the server permits 3 mails per 10 minutes and 10 per
day per person. Submission sends mail immediately. Never retry automatically;
after an uncertain result, report the uncertainty before considering another
send. Mail does not create or approve work.

## City permissions

`whoami` lists effective permissions by city/rig and the grant mode (`legacy`,
`explicit`, or `administrator`). `rigs` lists readable targets with permissions
and whether any writes are allowed. REST, MCP and this CLI enforce the same grants.
Viewer permits reads/SQL; Contributor adds create/comment; Maintainer adds
edit/labels/dependencies/defer and close/reopen; Approver adds approve; Full adds
po_feedback. Individual permissions can be selected instead. A rig grant replaces
its city grant; an explicit grant list denies unlisted scopes. Missing `read`
also prevents cached reads. `update --status` requires both edit and close.
Existing entries without grants preserve previous access and privileged global
rights; new people default to no grants. Administrators retain full access.
Human replies require comment and the existing assignment/admin rule. The city
interprets replies and must check approve/po_feedback against the same scope;
never treat a comment permission as approval authority.

## Decision answers on the gate bead

Use `city-bd decision-feedback <gate-id> --option <key> <quote...>` or
`city-bd decision-feedback <gate-id> --text <single-line-answer> <quote...>`
(MCP `decision_feedback`, REST `POST …/decision-feedback`) **only on the
signed-in person's explicit words, never on your own initiative**. Quote their
exact words; empty/whitespace quotes are rejected. Requires `po_feedback` for
the city/rig, people register membership and visibility. The server reads the open
human gate afresh and validates the decision. It posts `/feedback (<key>)` or
`/feedback <text>` as the person on the gate bead, adds only `answered`, and
records the exact quote in a separate agent provenance comment. PR links are
informational; answering needs no PR target.

Inspect `posted`, `partial` and the bead before retrying. A successful answer
cannot be submitted twice. A partial write may have posted the answer already;
retry reconciles persisted comments, provenance and the label and applies only
missing writes. An uncertain outcome requires inspection before retrying.
