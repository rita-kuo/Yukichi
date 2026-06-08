# Yukichi Plugin — Design Spec

**Tagline:** A multi-role dev workflow for Claude Code.

**Date:** 2026-06-08
**Status:** Design approved, awaiting implementation plan

## Overview

Yukichi is a Claude Code plugin that orchestrates multiple role-based agents to support a one-person software studio. The user owns product direction and final acceptance; agents handle requirements clarification, parallel development, code review delegation, and manual verification.

## Goals

- Reduce context-switching cost for a solo developer running a Web app today (and games later)
- Make spec-driven, TDD-based parallel development feel like working with a team
- Provide explicit escalation paths so the user is only interrupted for decisions, not progress reports
- Lean on Claude Code built-ins (`/code-review`, `/verify`) instead of reinventing them

## Non-goals (v1)

- Designer agent — user uses external Claude Design
- Architect agent — current Web app is a monolith; revisit when complexity warrants
- DevOps agent — GitHub Actions handles deployment; revisit at first real production incident
- Customer-facing agent — user is the customer interface for now
- Game-specific tooling — defer until game project starts and platform is decided

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│  Main Session                                                │
│  ┌────────────────────────────────────────────────────────┐ │
│  │  PM Skill (main thread acts as PM)                     │ │
│  │  • Discusses requirements with user                    │ │
│  │  • Writes Spec (committed-or-ignored per project)      │ │
│  │  • Identifies parallelizable work units                │ │
│  │  • Dispatches + monitors background subagents          │ │
│  │  • Handles [STUCK] reports → asks user → resumes       │ │
│  │  • Emits acceptance handoff at the end                 │ │
│  └────────────────────────────────────────────────────────┘ │
│                            │                                  │
│             ┌──────────────┼──────────────┐                  │
│             ▼              ▼              ▼                  │
│      ┌────────────┐  ┌────────────┐  ┌──────────┐            │
│      │ dev-       │  │ dev-       │  │   qa     │            │
│      │ frontend   │  │ backend    │  │ subagent │            │
│      │ (TDD + UX  │  │ (TDD,      │  │ (wraps   │            │
│      │  baseline) │  │  API/sec)  │  │ /verify) │            │
│      └────────────┘  └────────────┘  └──────────┘            │
│       background       background      background            │
│              │             │              │                   │
│              └─────────────┴──────────────┘                   │
│                Spec is the shared contract                   │
└─────────────────────────────────────────────────────────────┘

External / built-in (not in plugin):
- Claude Design — UI design tool; PM points user there when needed
- Claude Code /code-review — invoked between dev and qa
- Claude Code /verify — wrapped by qa subagent
```

### Components

| Component | Form | Responsibility |
|---|---|---|
| `pm` | Skill | Requirements discussion, spec authoring, dev-cycle orchestration |
| `dev-frontend` | Subagent | UI/UX work with TDD; baked-in UX baseline checklist |
| `dev-backend` | Subagent | Server-side work with TDD; API correctness, input validation, error contracts |
| `qa` | Subagent | Manual verification using built-in `/verify` skill; structured report |
| `/yukichi:start-task [optional one-line summary]` | Slash command | Entry point that invokes the PM skill; optional argument seeds the task description |

## Workflow

### Phase 1 — Requirements & Spec (PM)

1. User enters PM mode via `/yukichi:start-task [optional one-line summary]` or by naturally mentioning a new task in the main thread; the optional argument is used as the seed for clarification
2. On first task in a repo, PM runs the per-repo detection sequence (see *Per-repo configuration* below) and caches results
3. PM clarifies intent one question at a time, in the spirit of `superpowers:brainstorming`
4. PM identifies **work units (WUs)** and marks each as `frontend` / `backend` / `full-stack`, plus dependencies / parallelism, plus the expected file scope per WU (used downstream for collision detection)
5. PM writes the spec to `docs/yukichi/specs/YYYY-MM-DD-<slug>.md` in the active project
6. On first write to `docs/yukichi/` in a project, PM ensures `docs/yukichi/` is in that project's `.gitignore` (auto-add if missing) — specs and config are local working docs, not committed
7. PM gets explicit user approval on the spec before proceeding

### Phase 2 — Orchestration (PM)

8. PM parses the approved spec into WUs, checks file-scope overlap, and serializes any WUs that conflict (see *File-collision protocol* below)
9. PM dispatches independent WUs in parallel using `Agent` with `run_in_background: true`; each parallel dev subagent runs in its own git worktree (per `superpowers:using-git-worktrees`)
10. For a full-stack WU, PM dispatches both `dev-frontend` and `dev-backend` against the same WU; both read the spec's `API contracts` section as their shared truth
11. PM uses `Monitor` to stream subagent output and detect completion or `[STUCK]` signals
12. On WU completion: PM merges the WU's worktree back, invokes built-in `/code-review`; on review pass, dispatches `qa` subagent
13. On `[STUCK]` report: PM pauses that WU, surfaces the decision to the user with concrete options, then continues the same subagent via `SendMessage` so context is preserved (no fresh spawn)
14. Code review or QA failure routes the failing items back to the relevant dev subagent for a fix loop

### Phase 3 — Wrap-up (PM)

15. When all WUs pass `/code-review` and `qa`, PM emits the **Acceptance Handoff** (format below)
16. User performs final manual acceptance in their own app

## Spec template (PM-authored, per task)

```markdown
# <Task title>

## Why
<motivation, customer / personal goal>

## In-scope / Out-of-scope

## Work units

### WU-1: <name>  [type: frontend|backend|full-stack]  [parallel-with: WU-2 | depends-on: WU-3]
- Acceptance criteria
  - AC-1: <testable statement>
  - AC-2: ...
- Files (expected scope): src/auth/**, app/api/auth/**   # used by PM to detect collisions
- UX notes (frontend / full-stack only; link Claude Design output if available)
- Edge cases
- Manual test scenarios (for qa)

### WU-2: ...

## API contracts (full-stack WUs only)
- POST /api/auth/login
  - Request: { email: string, password: string }
  - Response 200: { token: string, user: {...} }
  - Response 401: { error: "invalid_credentials" }

## Dependencies between work units

## Non-functional
- Performance / accessibility / browser support, if applicable
```

## Stuck / escalation protocol

A subagent stops and emits a `[STUCK]` report rather than pushing forward when:

- Same error fails three attempts to fix
- Spec is ambiguous or self-contradictory for the current step
- A non-obvious design decision is required (DB schema shape, API choice, etc.)
- External dependency unavailable (missing API key, package conflict)

**`[STUCK]` report format** (fixed so PM can reliably parse and route):

```
[STUCK]
work_unit: WU-1
phase: dev | review | qa
what_i_tried:
  - <bullet>
  - <bullet>
what_went_wrong: <one sentence>
decision_needed: <one sentence>
options:
  - A: <option> — consequence
  - B: <option> — consequence
```

PM presents the choice to the user (in the user's preferred language), takes the answer, then calls `SendMessage` against the same subagent with the decision. The subagent resumes without losing context.

## Per-repo configuration (PM-managed)

PM caches per-repo state in `docs/yukichi/config.json` (covered by the auto-added `docs/yukichi/` gitignore), so the same question isn't asked every task.

**First-run detection sequence (run on first task in a repo):**

1. Read `CLAUDE.md` for explicit framework / tech-stack notes — use if present
2. Otherwise scan the codebase (`package.json`, lockfiles, build config, framework-specific config files) — infer if unambiguous
3. If still ambiguous, ask the user once and persist the answer

**Cached fields (minimum v1):**

```json
{
  "frontend_framework": "react",
  "package_manager": "pnpm",
  "test_runner": "vitest"
}
```

Subsequent tasks in the same repo read `config.json` directly and skip detection. User can edit `config.json` to override at any time. Subagents read `config.json` at spawn so their generated code matches the repo's stack.

## File-collision protocol

Two layers protect parallel dispatch from clobbering each other:

1. **Spec-level scope (preventive):** Each WU declares `Files (expected scope)`. PM computes overlap between WUs marked `parallel-with` and serializes any pair that overlaps. Result: no two truly-parallel WUs are expected to touch the same files.

2. **Worktree isolation (defensive):** Each parallel dev subagent works in its own git worktree (using `superpowers:using-git-worktrees`). If an agent strays outside its declared scope and an actual collision happens at merge time, the merge produces a normal git conflict the user (or PM) can resolve, not a silent overwrite.

Sequential WUs share the main worktree. Full-stack WUs use one worktree shared by `dev-frontend` + `dev-backend` for that WU (they need to see each other's commits to integrate).

## Dev subagents

### Shared discipline (both `dev-frontend` and `dev-backend`)

- Strict TDD: red → green → refactor for every acceptance criterion
- One commit per AC; commit message tagged `[WU-X: AC-N]`
- Read the assigned WU spec section before writing any code
- Emit `[STUCK]` per protocol when truly blocked; do not invent design decisions

### `dev-frontend` — UX baseline checklist (always-on system prompt)

| Category | Requirement |
|---|---|
| Three states | Any data-loading view handles loading / error / empty |
| Feedback | User-triggered actions give explicit feedback (toast / inline / state change), never silent |
| A11y baseline | Semantic HTML; `<label>` ↔ `<input>` association; keyboard operable; visible focus; color contrast ≥ WCAG AA |
| Responsive | Mobile-first; small and large breakpoints both functional |
| Error copy | Human-readable messages, not raw error strings |

The subagent skips checklist items that don't apply (e.g., a non-data view skips three-state).

### `dev-backend` — focus areas

- Input validation at API boundaries
- Explicit error responses matching the spec's `API contracts` section
- No leaking implementation details in error messages
- TDD covers happy path plus at least one failure mode per endpoint
- Mind security basics (no plaintext secrets, parameterized queries, auth checks)

## QA subagent

- Reads the target WU spec section (Acceptance criteria + Manual test scenarios)
- Invokes built-in `/verify` to launch the app and operate it
- Emits a structured report:

```markdown
# QA Report — <task title> — WU-1

- [✅] AC-1: <statement> — passed
- [❌] AC-2: <statement> — failed
  - Evidence: <screenshot path or log snippet>
  - Reproduce: 1) ... 2) ... 3) ...
  - Suspected cause: <hypothesis>
```

- Emits `[STUCK]` if the app fails to start or the spec is ambiguous for a scenario
- One report per WU (combined cross-WU report is a future enhancement)

## Acceptance Handoff (PM Phase 3 output)

PM emits this format when handing back to the user. The user reads this and knows exactly what to validate.

The English template below is the **internal canonical form**. Before emitting to the user, PM translates the human-readable text (headings, prose, flow descriptions) to Traditional Chinese, matching the user's language preference. Code, paths, commands, and identifiers remain in English.

```markdown
# Acceptance — <task title>

## What was built
- WU-1: <one-line> (N acceptance criteria)
- WU-2: <one-line>

## Key changes
- New / modified endpoints, pages, flows
- DB schema changes (if any)

## What to try manually
1. Start: `<command>`
2. Walk through these flows:
   - <flow A>
   - <flow B>

## Auto-verified
- All unit tests pass
- /code-review pass
- qa ran N manual scenarios
```

## File layout (plugin repo)

```
yukichi/
├── README.md
├── plugin.json
├── skills/
│   └── pm/
│       └── SKILL.md
├── agents/
│   ├── dev-frontend.md
│   ├── dev-backend.md
│   └── qa.md
└── commands/
    └── start-task.md
```

User-project side effects when the plugin runs:

- Specs land in `docs/yukichi/specs/YYYY-MM-DD-<slug>.md`
- Per-repo config cached at `docs/yukichi/config.json` (created on first task in a repo)
- PM auto-adds `docs/yukichi/` to that project's `.gitignore` on first write
- Parallel dev subagents create git worktrees under the repo's worktree path (per `superpowers:using-git-worktrees` conventions)

## README outline

1. One-line tagline: "A multi-role dev workflow for Claude Code."
2. What it does (3–4 sentences)
3. Install
4. Component summary table (`pm`, `dev-frontend`, `dev-backend`, `qa`, `/yukichi:start-task`)
5. Typical flow: `/yukichi:start-task` → conversation → automated dev cycle → acceptance handoff
6. Configuration (e.g., spec path override)
7. License

## Open implementation-phase research

- `plugin.json` exact schema — verify against current Claude Code plugin documentation before scaffolding the manifest

## Future extensions (explicitly out of scope for v1)

- Architect agent when the system grows beyond a single monolith
- DevOps agent at the first production incident or new infra need (Redis, queue, CDN, IaC)
- Game development agents once the game project starts and a platform is chosen (Steam, mobile, web)
- Customer-facing / account-management agent
- Cross-WU combined QA report
- API contract type auto-generation (OpenAPI → typed clients)
