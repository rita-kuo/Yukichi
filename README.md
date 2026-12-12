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
scripts/test-build-variants.mjs  renderer and generated-inventory safety checks

repository root             generated Claude Code plugin
dist/codex/yukichi/         generated Codex plugin
.yukichi-generated.json     generated-path inventory for the Claude target
dist/codex/yukichi/.yukichi-generated.json  generated-path inventory for Codex
```

Shared source defines what must happen: approval gates, WU and AC semantics, TDD, reuse, design quality, QA integrity, escalation, and acceptance. Adapters define how each host dispatches agents, reviews changes, operates the product, and reloads updates.

Do not edit generated prompts directly. They contain a `GENERATED FILE` marker and a shared build fingerprint.

## Build and verify

Requires Node.js 18 or newer.

```powershell
node scripts/build-variants.mjs
node scripts/build-variants.mjs --check
node scripts/test-build-variants.mjs
node scripts/test-architecture.mjs
claude plugin validate .
```

The build command renders both targets and writes a deterministic per-target generated inventory. `--check` fails when an inventory is missing or changed, a generated output is missing or changed, or an output retired from the prior inventory still exists. A normal build removes only retired paths recorded in that target's prior inventory after validating both a target-managed ownership boundary and real-path containment; it preserves unrelated files such as repository documentation and Git metadata. `test-build-variants.mjs` covers those renderer and path-safety cases. The architecture test checks every Claude and Codex role artifact, shared-role and STUCK embedding, fingerprints, adapter separation, generated inventories, Codex namespaced metadata, reload behavior, and manifest identity. Equivalent `npm run build`, `npm run check`, and `npm test` aliases are provided when npm is available.

Before release, run `node scripts/build-variants.mjs`, `node scripts/build-variants.mjs --check`, `node scripts/test-build-variants.mjs`, and `node scripts/test-architecture.mjs`. Additionally run the official Codex Skill validator on every generated skill and the official Codex plugin validator on `dist/codex/yukichi/`.

## Add a shared rule

For a platform-neutral rule such as a new QA gate or frontend design requirement:

1. Edit the appropriate file under `src/shared/`.
2. Edit an adapter only if the rule needs a new platform-specific mechanism.
3. Run `node scripts/build-variants.mjs`.
4. Review both generated diffs.
5. Run the generated-output check, architecture test, and platform validators.
6. Commit the source and both generated targets together.

One feature issue should cover the shared contract, any adapter work, and cross-platform validation. Create a platform-only issue only when the host capability genuinely differs.

## Reload Yukichi in Claude Code

1. Edit the canonical files under `src/shared/`, `src/adapters/`, or `src/targets/`.
2. Run `node scripts/build-variants.mjs` to build both the Claude Code and Codex targets.
3. Run `node scripts/build-variants.mjs --check`, `node scripts/test-build-variants.mjs`, `node scripts/test-architecture.mjs`, and `claude plugin validate .`.
4. Only after the build and validation commands succeed, invoke `/reload-plugins`.
5. Use the reloaded instructions for subsequent work. Already-running agents retain their original instructions; stop and redispatch any agent materially affected by the change.

`/reload-plugins` is an explicit reload after a successful build and validation. It is not automatic hot reload and does not replace instructions already loaded by running agents.

## Update Yukichi while developing another repository in Codex

Example: a Codex task is using Yukichi to develop repo A, and the user asks to add prompt rule B to Yukichi.

1. Pause new repo A WU dispatches.
2. Ensure the local Yukichi source checkout is an accessible writable workspace root; otherwise request access or its path.
3. Edit canonical Yukichi source, build, and validate.
4. In the same Codex task, read the newly generated Codex PM skill and every changed role skill directly from `dist/codex/yukichi/`.
5. Compare fingerprints and report `Yukichi reloaded: <old> → <new>`.
6. Apply rule B on subsequent turns. Stop and redispatch any running subagent materially affected by B.
7. Cache-bust and reinstall the local Codex plugin so future tasks discover the update. Start a new task to verify structural changes.

This same-task reload works for prompt-only behavior because the task explicitly reads the new generated instructions. It is not a host-level hot reload. Changes to skill inventory, manifests, MCP servers, hooks, permissions, or tool dependencies require reinstalling and starting a new task.

For an existing local Codex marketplace installation, use the built-in `$plugin-creator` update flow: stage the generated plugin at the marketplace's configured local source, apply its cachebuster helper, reinstall `yukichi@<marketplace>`, and use a new task to verify structural changes. Codex role dispatches use namespaced skill references: `$yukichi:dev-frontend`, `$yukichi:dev-backend`, and `$yukichi:qa`.

## Components

The PM delegates new-plan and feedback investigations to `$yukichi:researcher` in Codex or `yukichi:researcher` in Claude Code. Research can iterate before implementation, with scoped rounds, a cumulative effort checkpoint, evidence-based recommendations and PM acceptance. Research notes live under `docs/yukichi/research/<task-slug>/`; PM owns the index and researchers own separate round reports. The PM skill loads `research-protocol.md` when planning. Small experiments require a scoped PM assignment within existing permissions and do not replace implementation review or QA. This is a trial workflow; effectiveness must be assessed on actual tasks.

| Component | Responsibility |
|---|---|
| PM / TPM | Requirements, spec, approval, decomposition, orchestration, evidence gates, acceptance |
| Researcher | Verify assumptions, investigate options and reported problems, recommend based on user needs, preserve evidence, and run only scoped authorized experiments |
| Frontend | TDD, UI implementation, interaction design, motion, consistency, polish, accessibility, responsive QA |
| Backend | TDD, contracts, validation, security, server-effect and deployment verification |
| QA | Operate the running product and report per-AC evidence without fixing code |

Historical design and implementation notes remain under `docs/superpowers/`; generated runtime behavior is governed by `src/shared/` and `src/adapters/`.
