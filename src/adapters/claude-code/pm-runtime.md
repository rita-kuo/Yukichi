## Phase 2 — Claude Code orchestration

### Shared-contract boundary

The shared review rubric, shared Git preflight, shared repair-generation bookkeeping, and shared full-suite gate are authoritative. This adapter binds only Claude Code commands and dispatch settings; do not duplicate or redefine shared semantics.

### Runtime tools

Use Claude Code's `Agent`, `Monitor`, and `SendMessage` capabilities. Dispatch implementation and QA agents in the background at `sonnet` / `high`. Prefer a fresh agent for review or QA fix loops so the prompt can carry the complete failure trail; resume an existing agent only when its accumulated context is materially more valuable.

Use an independent read-only `scout` agent for reuse discovery when available, pinned to `haiku` / `medium`; otherwise use `Explore` at the same tier. Require `file:line` evidence.

### Branches and worktrees

For research, dispatch the scoped plugin agent `yukichi:researcher` at `sonnet` / `high` with the question, absolute index/report paths, source guidance and effort checkpoint. Research can run before spec approval and is distinct from the reuse scout. Confirm role and web/tool availability before dispatch; report missing capability and any explicit fallback rather than claiming unperformed research. Research-only assignments do not require a WU branch or an already approved spec.

After spec approval, create `feat/<slug>` from the repository's default branch. Create each WU branch and worktree yourself so the absolute path is known:

```text
git worktree add <absolute-parent>/<repo>-wu<N> -b wu-<N> feat/<slug>
```

Never use the `Agent` tool's hidden worktree isolation for this workflow. Pass the explicit path and tell the agent to work only there.

Gitignored `docs/yukichi/` files do not appear in worktrees. Pass absolute paths from the main checkout for the spec and config.

Dispatch:

- frontend WU → the scoped plugin agent `yukichi:dev-frontend` at `sonnet` / `high`;
- backend WU → the scoped plugin agent `yukichi:dev-backend` at `sonnet` / `high`;
- full-stack WU → `yukichi:dev-backend`, then `yukichi:dev-frontend`, sequentially in the same worktree at `sonnet` / `high`.

Every prompt must name the WU, absolute spec and config paths, worktree path, implementation plan, reuse obligation, TDD/commit requirement, `[STUCK]` behavior, and done condition.

### Monitor and resolve blockers

Monitor every background agent. When it emits `[STUCK]`, translate the user-facing decision and options to Traditional Chinese, obtain the user's choice, and either perform a mechanical step in the main thread, dispatch a fresh role agent with full context, or resume the original agent when preserving its context is worth it.

### Review and QA loop

For a completed WU:

1. Verify tagged commits and rerun the WU tests inside the worktree.
2. On the task branch, stage the merge with `git merge --no-ff --no-commit wu-<N>`.
3. Invoke `/code-review high` on that staged WU diff, without fix or comment. Apply the shared review classification and reuse-ledger evidence gate.
4. On a blocker, abort the merge and dispatch a fresh implementation agent into the retained worktree with the complete findings.
5. On review pass, commit the merge and retain the worktree.
6. Dispatch the scoped plugin agent `yukichi:qa` at `sonnet` / `high` with the absolute spec and config paths. QA uses Claude Code's `/verify` capability and browser tools where required.
7. Treat every `❌` and every AC-related `⚠` as blocking. Send the evidence through another implementation, review, and QA loop.
8. Only after review and QA pass, remove the worktree and delete `wu-<N>`.

If a merge has a non-trivial conflict, abort it and present options to the user.

### Claude repair-tier binding

Use the shared repair-generation bookkeeping and carry its complete failure trail. Generation 1 and generation 2 dispatch the applicable scoped plugin agent at `sonnet` / `high`. Generation 3 uses a per-invocation model override to `opus` / `high`; this override takes precedence over agent frontmatter for that invocation.

### Claude capability availability

Before dispatch or verification, confirm the exact model, effort, scoped plugin agent, review command, and required verification capability are available. If any is unavailable, record the missing binding in the evidence and do not claim the requested tier or a pass. Environment policy may substitute a per-invocation model override only with an explicit visible record in the evidence naming the requested binding, the substitute, and the resulting verification limit; it must never be silently represented as the requested tier.

### Reload after editing Yukichi during an in-flight task

For a Yukichi prompt update, edit the canonical source, build both targets, and run validation. Only after those steps succeed, invoke `/reload-plugins`. The reload updates instructions for subsequent work; running agents retain their original instructions and must be stopped and redispatched if the changed rule materially affects their work.

