# Yukichi

Yukichi is a spec-driven, multi-role development workflow for a one-person software studio. The user owns product direction and final acceptance; Yukichi owns requirements, work-unit decomposition, implementation coordination, independent review, evidence-based QA, and acceptance handoff.

The repository builds two platform targets from one shared behavioral source:

- **Claude Code:** the repository root remains an installable Claude plugin for backward compatibility.
- **Codex:** `dist/codex/yukichi/` is the generated Codex plugin.

## Architecture

```text
src/shared/                 platform-neutral behavior contracts
src/adapters/claude-code/   Claude Code runtime bindings
src/adapters/codex/         Codex runtime bindings
src/targets/                platform templates and manifests
scripts/build-variants.mjs  deterministic renderer

repository root             generated Claude Code plugin
dist/codex/yukichi/         generated Codex plugin
```

Shared source defines what must happen: approval gates, WU and AC semantics, TDD, reuse, design quality, QA integrity, escalation, and acceptance. Adapters define how each host dispatches agents, reviews changes, operates the product, and reloads updates.

Do not edit generated prompts directly. They contain a `GENERATED FILE` marker and a shared build fingerprint.

## Build and verify

Requires Node.js 18 or newer.

```powershell
node scripts/build-variants.mjs
node scripts/build-variants.mjs --check
node scripts/test-architecture.mjs
claude plugin validate .
```

The build command renders both targets. `--check` fails when a committed output no longer matches its canonical source. The architecture test checks frontmatter placement, fingerprints, adapter separation, shared frontend-role identity, the Codex reload protocol, and manifest basics. Equivalent `npm run build`, `npm run check`, and `npm test` aliases are provided when npm is available.

Before release, additionally run the official Codex Skill validator on every generated skill and the official Codex plugin validator on `dist/codex/yukichi/`.

## Add a shared rule

For a platform-neutral rule such as a new QA gate or frontend design requirement:

1. Edit the appropriate file under `src/shared/`.
2. Edit an adapter only if the rule needs a new platform-specific mechanism.
3. Run `node scripts/build-variants.mjs`.
4. Review both generated diffs.
5. Run the generated-output check, architecture test, and platform validators.
6. Commit the source and both generated targets together.

One feature issue should cover the shared contract, any adapter work, and cross-platform validation. Create a platform-only issue only when the host capability genuinely differs.

## Update Yukichi while developing another repository in Codex

Example: a Codex task is using Yukichi to develop repo A, and the user asks to add prompt rule B to Yukichi.

1. Pause new repo A WU dispatches.
2. Ensure the local Yukichi source checkout is an accessible writable workspace root; otherwise request access or its path.
3. Edit canonical Yukichi source, build, and validate.
4. In the same Codex task, read the newly generated Codex PM skill and every changed role skill directly from `dist/codex/yukichi/`.
5. Compare fingerprints and report `Yukichi reloaded: <old> → <new>`.
6. Apply rule B on subsequent turns. Stop and redispatch any running subagent materially affected by B.
7. Cache-bust and reinstall the local Codex plugin so future tasks discover the update.

This same-task reload works for prompt-only behavior because the task explicitly reads the new generated instructions. It is not a host-level hot reload. Changes to skill inventory, manifests, MCP servers, hooks, permissions, or tool dependencies require reinstalling and starting a new task.

For an existing local Codex marketplace installation, use the built-in `$plugin-creator` update flow: stage the generated plugin at the marketplace's configured local source, apply its cachebuster helper, reinstall `yukichi@<marketplace>`, and use a new task to verify structural changes.

## Components

| Component | Responsibility |
|---|---|
| PM / TPM | Requirements, spec, approval, decomposition, orchestration, evidence gates, acceptance |
| Frontend | TDD, UI implementation, interaction design, motion, consistency, polish, accessibility, responsive QA |
| Backend | TDD, contracts, validation, security, server-effect and deployment verification |
| QA | Operate the running product and report per-AC evidence without fixing code |

Historical design and implementation notes remain under `docs/superpowers/`; generated runtime behavior is governed by `src/shared/` and `src/adapters/`.
