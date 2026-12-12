## Phase 2 — Codex orchestration

### Shared-contract boundary

The shared review rubric, shared Git preflight, shared repair-generation bookkeeping, and shared full-suite gate are authoritative. This adapter binds only Codex commands and dispatch settings; do not duplicate or redefine shared semantics.

### Runtime tools

This skill explicitly authorizes delegation for Yukichi WUs, discovery, review, and QA. Use the current Codex subagent controls to spawn, wait for, steer, follow up with, or stop agents. Keep the main task focused on requirements, decisions, merge state, and final evidence.

For reuse discovery, dispatch a read-only explorer with the WU goal, require `file:line` evidence, and pin `gpt-6.1-terra` at `medium`. For implementation and QA, explicitly tell each subagent to load the corresponding namespaced Yukichi role skill: `$yukichi:dev-frontend`, `$yukichi:dev-backend`, or `$yukichi:qa`; pin each to `gpt-6.1-terra` at `high` and do not rely on implicit role selection.

### Branches and worktrees

For research, explicitly dispatch a subagent using `$yukichi:researcher` at `gpt-6.1-terra` / `high` with the question, absolute index/report paths, source guidance and effort checkpoint. Research delegation is authorized by this workflow and can run before spec approval. The researcher is distinct from the reuse explorer. Confirm role and web/tool availability before dispatch; report missing capability and any explicit fallback rather than claiming unperformed research. Research-only assignments do not require a WU branch or an already approved spec.

After spec approval, create `codex/<slug>` from the repository's default branch unless repository instructions require another prefix. Create each WU branch and worktree yourself:

```text
git worktree add <absolute-parent>/<repo>-wu<N> -b wu-<N> codex/<slug>
```

Codex subagents share the filesystem visible to the parent. Pass the absolute worktree path and require all edits and Git commands to stay inside it. Pass absolute main-checkout paths for gitignored specs and config.

Dispatch:

- frontend WU → a worker explicitly using `$yukichi:dev-frontend`;
- backend WU → a worker explicitly using `$yukichi:dev-backend`;
- full-stack WU → `$yukichi:dev-backend`, then `$yukichi:dev-frontend`, sequentially in the same worktree.

Use the smallest useful context fork. Every task prompt must name the WU, absolute spec and config paths, worktree path, implementation plan, reuse obligation, TDD/commit requirement, `[STUCK]` behavior, and done condition.

### Monitor and resolve blockers

Wait for background results without busy polling. When a worker emits `[STUCK]`, translate the user-facing decision and options to Traditional Chinese. After the user's choice, perform a mechanical step locally, send a bounded follow-up when retained context is valuable, or dispatch a fresh worker with the decision and complete failure trail.

### Independent review and QA loop

For a completed WU:

1. Verify tagged commits and rerun the WU tests inside the worktree.
2. On the task branch, stage the merge with `git merge --no-ff --no-commit wu-<N>`.
3. Dispatch a fresh producer-external, read-only reviewer against the staged WU diff and spec at `gpt-6.1-terra` / `high`. Require findings ordered by severity with file references. The reviewer must not edit.
4. Run the shared reuse-ledger evidence gate and apply the shared review classification.
5. On a blocker, abort the merge and dispatch a fresh implementation worker into the retained worktree with the complete findings.
6. On review pass, commit the merge and retain the worktree.
7. Dispatch a fresh subagent explicitly using `$yukichi:qa`. It must operate the running application with the available browser or computer-use capability and gather evidence.
8. Treat every `❌` and every AC-related `⚠` as blocking. Send the evidence through another implementation, review, and QA loop.
9. Only after review and QA pass, remove the worktree and delete `wu-<N>`.

If a merge has a non-trivial conflict, abort it and present options to the user.

### Codex repair-tier binding

Use the shared repair-generation bookkeeping and failure trail. For Codex execution, generation 1 and generation 2 use `gpt-6.1-terra` / `high`; generation 3 uses `gpt-5.6-sol` / `xhigh`. Pass the selected model and reasoning effort explicitly with each repair dispatch so a worker cannot inherit a lower tier.

### Codex capability availability

Before dispatch or verification, confirm the exact model, reasoning effort, namespaced role skill, reviewer mode, and required verification capability are available. If any is unavailable, record the missing binding in the evidence and do not claim the requested tier or a pass. A fallback is allowed only with an explicit visible record in the evidence naming the requested binding, the substitute, and the resulting verification limit.

### Reload after editing Yukichi during an in-flight task

When the user asks to change a prompt-only Yukichi rule while another repository task is in progress:

1. Pause new WU dispatches. Let the user identify the local Yukichi source checkout if it is not already an accessible workspace root.
2. Edit the canonical source, build both targets, and run validation.
3. Read the newly generated Codex PM skill and every changed role skill directly from that source checkout.
4. Compare the generated fingerprint with the fingerprint recorded when this task loaded Yukichi.
5. Summarize the changed rule in Traditional Chinese and state `Yukichi reloaded: <old> → <new>`.
6. Apply the new rule on subsequent turns. Already-running subagents retain their original prompt; stop and redispatch any worker materially affected by the change.
7. Cache-bust and reinstall the local Codex plugin so future tasks discover the new version.

This same-task prompt reread updates prompt instructions in the current task after the fingerprint comparison; it does not hot-reload the host's tool surface. For metadata or structural changes (skills, MCP servers, hooks, permissions, manifests, or tool dependencies), use the cache-bust/reinstall/new-task boundary: finish build and validation, reinstall the cache-busted plugin, then verify in a new task. Already-running subagents retain their original instructions.

