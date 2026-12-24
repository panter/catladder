---
name: beads
description: Choose remote city-beads access in ordinary clones or local bd in routed city worker sessions.
---

# Bead access

In a normal checkout, use the committed `city-beads` skill and its MCP tools or
`node .claude/skills/city-beads/scripts/city-bd.mjs status`. Guide the person through
first browser login when requested. If the `city-beads` MCP server is not
connected or asks for authentication, use the CLI instead of asking the person
to run `/mcp`. Do not run `bd prime`, initialize a store,
or synchronize an old store. Person-ordered API creations count as approved (ADR 0017 A),
except `idee` or `needs-refinement`; file only requested work and label new agent scope `idee`.
Same-rig derived work may inherit through structural discovery/parent edges, `city.derived`
and `city.serves` under the dispatcher's budgets (12 descendants, depth 2 by default).
Legacy structural children may inherit as implicit slices when enabled and rooted in a registered human approval event; see `packs/city-dispatch/README.md` for the exact fallback and budgets.
Never copy `approved` or add `triage-checked`. Defer holds a subtree; undefer resumes it;
rejection closes only unassigned, unstarted derived work. Refinement requires fresh human
approval. Matching declared standing orders remain bounded by evidence and attempt budgets.
Automatic 30-day proposal closure is paused; the order currently marks ideas `idee` (see the root README). Product/plan decisions,
spend, credentials and reserved changes retain human gates. A person approves other work
in the dashboard; a session approves only on the person's explicit words with
`city-bd approve <id> "<their words>"`.

A routed Gas City worker on colab follows its startup claim protocol and uses
its existing local `bd` store. This skill does not change runtime or closure contracts.
