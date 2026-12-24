# AGENTS.md

This file provides guidance to AI coding agents (Codex, Claude Code) when working with code in this repository. `CLAUDE.md` is a symlink to this file, so both agents read the same instructions.

## Project Overview

Catladder is a TypeScript framework by Panter that generates GitLab CI/CD pipelines from TypeScript configuration. It automates pipeline generation, cloud deployments (Kubernetes, Cloud Run), and DevOps workflows.

## Repository Structure

**pnpm monorepo** orchestrated with **Turborepo** (`turbo run`), workspaces under `packages/*` and `apps/*`:

- **`packages/pipeline`** (`@catladder/pipeline`, private) — Core framework: pipeline generation, build/deploy types, environment management, agent integration. Not published; compiled from source into the cli.
- **`packages/bash`** (`@catladder/bash`, private) — Type-safe bash script generation primitives (`BashExpression`, escaping, `VariableValue`). Internal just-in-time package: `main` points at `src/index.ts`.
- **`apps/cli`** (`@catladder/cli`) — the only published npm package: `catladder` (environment/secret management), `catenv` (pipeline/env file generation via direnv). Its tsc compiles the pipeline+bash sources via tsconfig `paths` + `tsc-alias`, then ncc bundles.
- **`apps/docs`** — Docusaurus documentation site

**pnpm does not hoist**, so every import must be declared in the
package that imports it. Two consequences worth knowing:

- `apps/cli` compiles the `packages/*` **sources** into its own `dist`,
  which then resolves from `apps/cli` — so anything the pipeline
  requires at runtime (`jiti`, `path-equal`, `slugify`, `zod`, …) has to
  be declared in `apps/cli` as well, or `bin/catenv-dev` fails with
  MODULE_NOT_FOUND (the ncc bundle used by the published cli inlines
  everything and hides this).
- a dependency with an install script needs an entry in `allowBuilds`
  in `pnpm-workspace.yaml`, otherwise pnpm silently skips it.

## Common Commands

```bash
# Build all workspaces (turbo graph, cached, excludes docs)
pnpm build

# Watch mode for all workspaces in parallel
pnpm dev

# Run tests (generates example tests first, then runs vitest)
pnpm test
pnpm test:watch
pnpm test:update               # update snapshots

# Lint
pnpm lint                      # all workspaces (turbo run lint)
pnpm exec turbo run lint:fix   # prefer turbo over `pnpm --filter <ws> lint`

# Format
pnpm pretty

# Run CLIs locally
pnpm catenv
pnpm catladder
```

### Workspace-specific builds

```bash
pnpm exec turbo run build --filter=@catladder/pipeline   # tsc + copy runner images
pnpm exec turbo run build --filter=@catladder/cli        # tsc + tsc-alias + ncc bundle (+ deps)
```

## Testing

- **Framework**: Vitest (globals enabled, node environment)
- **Test locations**: `**/__tests__/**/*.[jt]s?(x)` and `packages/pipeline/examples/*.test.ts`
- **Example tests**: Auto-generated from `packages/pipeline/examples/` via `turbo run generate:examples-test` — this runs automatically before `pnpm test`
- **Snapshots**: Example tests use snapshot testing for generated YAML output; update with `pnpm test:update`
- **Editing `runner-images/` changes snapshots**: job images are tagged by a content hash of their definition (see `customImages/`), and that tag is embedded throughout the generated YAML. So **any** edit under `runner-images/` (even a comment) changes the hash and requires `pnpm test:update` + committing the regenerated snapshots — otherwise CI's snapshot test fails on the changed image tag even though nothing behavioural changed.
- **Timeout**: 10 seconds per test
- **Editing `apps/cli/src` needs a regeneration**: this repo generates
  its own pipeline, and `.catladder-generated/catci/index.js` (plus
  `.claude/skills/`) is a **committed build artifact** — CI jobs run
  that bundle, not the sources. Nothing verifies it is in sync: the
  test suite never touches it and there is no drift check in CI, so a
  stale bundle silently keeps the old behaviour (it once swallowed a
  release fix for a whole release). After changing cli sources run
  `pnpm build && pnpm catenv` and commit the regenerated files.

## Architecture

### Pipeline Generation Flow

1. **Config** (`catladder.ts`) defines components, builds, deploys, agents, environments
2. **Context creation** (`packages/pipeline/src/context/`) builds runtime contexts per component/environment
3. **Job creation** (`packages/pipeline/src/pipeline/createAllJobs.ts`) generates GitLab CI jobs based on pipeline triggers
4. **YAML output** → `.catladder-generated/gitlab/` directory (must be checked in)
5. **GitLab CI** (`.gitlab-ci.yml`) includes generated files

### Key Concepts

- **Pipeline triggers**: `mainBranch` (push to main), `mr` (merge requests), `taggedRelease` (git tags)
- **Environments**: `dev` (mainBranch), `review` (mr), `stage`/`prod` (taggedRelease), `local` (direnv only)
- **Build types**: `node`, `rails`, `base`
- **Deploy types**: `kubernetes`, `cloudRun`, `dockerTag`, `custom`
- **Components**: Each component has a build config and deploy config; multiple components per project

### Key source modules in `packages/pipeline/src/`

- `types/` — Config schema, GitLab CI types, job types, context types
- `pipeline/` — Job creation, pipeline orchestration, GitLab integration
- `build/` — Build strategies (node, rails, base, docker, caching)
- `deploy/` — Deploy strategies (kubernetes, cloudRun, dockerTag, custom)
- `context/` — Runtime context (component context, environment resolution)
- `bash/` — pipeline-coupled bash helpers (CI variables per backend); the core primitives (`BashExpression`, `VariableValue`) live in `packages/bash`
- `rules/` — GitLab job rule generation
- `catenv/` — Environment file generation for direnv

### CLI structure (`apps/cli/src/`)

- `apps/cli/` — Commander-based CLI (`catladder` command; command defs in `commands/`, registered in `cli.ts`)
- `apps/catenv/` — Environment/pipeline generation (`catenv` command)

## Agent skills (`skills/`)

`skills/` contains the agent skills catladder ships to consumer
projects: pipeline generation materializes them into `.claude/skills/`
as `catladder-*` directories, so AI coding agents working in a consumer
repo get usage knowledge matching the installed catladder version (see
`packages/pipeline/src/agentSkills/`). The cross-agent `.agents/skills/` location
is opt-in via `agentSkills: { targets: ["claude-code", "agents"] }`.
This repo enables both targets in its own `catladder.ts`, so Claude Code
(`.claude/skills/`) and Codex (`.agents/skills/`) see the same skills.

**When you change user-facing behavior — config options, CLI commands,
generated pipeline behavior, workflows — update the affected skill in
`skills/` in the same change.** The skills are catladder's agent-facing
documentation; a stale skill actively misleads agents in every consumer
project.

`skills/catladder-cli/references/commands.md` is generated from the
command definitions by the cli build (`build:skill-cli-reference`) —
never edit it, rebuild instead and commit the result.

For the full how-to on adding a new skill or updating an existing one
(frontmatter/description conventions, generated references, regenerate +
test + commit), see the repo-internal `authoring-catladder-skills` skill
in `.claude/skills/` (it is not shipped to consumers; `.agents/skills/`
links to it for Codex).

## Code Style

- **TypeScript strict mode** enabled
- **ESLint**: Flat config (v9.x) with `@typescript-eslint/consistent-type-imports` enforced as error — always use `import type` for type-only imports
- **Prettier** for formatting
- **Pre-commit**: Husky + lint-staged runs `eslint --cache --fix` on staged `.ts` files
- `no-unused-vars` and `no-explicit-any` are intentionally disabled

<!-- city-beads:begin -->

## City work in a normal checkout

The city implements work handed over through the committed `city-handoff` skill.
Use `city-beads` (MCP tools or `node .claude/skills/city-beads/scripts/city-bd.mjs`)
to read, create and comment on beads. Its first use guides browser login.
If the `city-beads` MCP server is not connected or asks for authentication, use
the bundled CLI (same API and login) instead of asking the person to run `/mcp`.
For city-city work, put `--rig maw-city/<rig>` before the subcommand; rigs are
`city`, `zue-city`, `evermore-city`, `lumen-city`, `city-dashboard`, `catladder`.
Link the triggering bead's ID and city/rig in the description. Set same-rig
dependencies with `dep add <later> --blocked-by <earlier>` (or `--type discovered-from`)
before eligibility (hold dependent creations with `idee`). Cross-rig dependencies are refused (beads#5784): name the predecessor's
city/rig and ID in the description and release the hold only after verifying it closed in its rig.
Urgent notices use `mail "<subject>" "<text>"`; work requests need beads.
Requested API creations by registered people are person-ordered unless labelled
`idee` or `needs-refinement`; file only requested work. Same-rig derived work may
inherit through structural provenance, `city.derived` and `city.serves` under the
dispatcher's budgets. New agent scope stays an `idee` proposal. Refinement needs
fresh human approval; defer holds a subtree. Only explicitly approve existing
work when the person requests it, using `city-bd approve`
with their exact words; never add the `approved` label as an agent.

Local checkouts are Git checkouts only: never run `bd` or `gc` there to file work.
Do not initialize or read a local `.beads/` store in a normal checkout, and do
not use SSH or legacy `beads-sync` commands to access the city. Any local `bd`
examples elsewhere in this file apply only to routed Gas City workers.
Routed workers follow their existing startup claim, local store and closure
protocols; this section does not replace those protocols.

<!-- city-beads:end -->
