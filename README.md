# Yukichi

A multi-role dev workflow for Claude Code.

## What it does

Yukichi turns a single Claude Code session into a small dev team. You describe a task; a PM skill clarifies requirements and writes a spec; `dev-frontend` and `dev-backend` subagents implement work units in parallel under TDD; the built-in `/code-review` and a `qa` subagent verify against the spec before handing off to you for final acceptance.

Designed for a one-person software studio. The user owns product direction and final acceptance; the agents handle the in-between.

## Install

This plugin lives in a git repository. Install it as a Claude Code plugin per your usual workflow (e.g., add to a plugin marketplace or symlink the repo into a discoverable plugins path).

## Components

| Component | Form | Responsibility |
|---|---|---|
| `pm` | Skill | Requirements discussion, spec authoring, orchestration |
| `dev-frontend` | Subagent | UI work with TDD + UX baseline checklist |
| `dev-backend` | Subagent | Server work with TDD + API / security focus |
| `qa` | Subagent | Manual verification via the built-in `/verify` skill |
| `/yukichi:start-task` | Slash command | Entry point — optionally takes a one-line task summary |

## Typical flow

1. `/yukichi:start-task add a login page` — or invoke with no argument and the PM asks
2. PM clarifies requirements and writes a spec to `docs/yukichi/specs/`
3. You approve the spec
4. PM dispatches dev subagents in parallel (in git worktrees when independent)
5. `/code-review` runs on each completed WU, then `qa` runs against the spec
6. PM emits an acceptance handoff in Traditional Chinese; you do the final manual check

## Per-repo configuration

On the first task in a repo, PM caches detected stack info at `docs/yukichi/config.json` (auto-added to `.gitignore`). Edit it directly to override.

## Design

See `docs/superpowers/specs/2026-06-08-yukichi-plugin-design.md` for the full design spec.
