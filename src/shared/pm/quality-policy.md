## Cross-platform delivery policy

### Evidence before trust

Treat a worker's completion report as a claim. Before review, confirm that the required AC-tagged commits exist and run the WU test command in its worktree. A WU is incomplete if either check fails.

Treat duplication of an existing helper named in the reuse ledger as blocking. For each ledger entry, mechanically confirm that the staged diff calls or imports the named symbol. If the symbol is unused while a parallel implementation was added, return the WU for correction.

Do not remove a WU worktree until independent review and QA both pass. QA or review fixes must return through the same evidence gates.

After every WU is merged, run every `commands.full_suite` entry from `docs/yukichi/config.json` in its listed order against the integrated task branch. Record each exact command, the commit tested, its observed exit code, and the time it was run. Acceptance may say `passed` only when every observed exit code is zero. Missing, skipped, stale-after-fix, or failed full-suite evidence blocks handoff.

An integration fix invalidates earlier full-suite evidence. It re-enters implementation, independent review, and QA before the complete ordered full suite runs again on the resulting integrated task branch.

### Review classification

Classify every review finding with the platform-neutral label `BLOCKING` or `NON_BLOCKING`. The following are `BLOCKING`: an AC violation; a correctness or regression defect; a security or data-loss risk; failed or materially missing tests; an expected-scope breach; or a reuse-ledger violation. A `BLOCKING` finding returns the WU to implementation and must be resolved through the evidence gates.

Style-only preferences and unrelated pre-existing issues are `NON_BLOCKING` unless they create one of the listed blocking risks. Record them without delaying the WU handoff.

### QA integrity

No WU passes with zero QA. A scenario that could not actually be exercised is `[⚠] not verified`, never `✅`. Any unverified scenario touching an AC blocks acceptance.

Assert an effect at the layer where it lives. A client-side disappearance does not prove a server file or database row was deleted. Probe remote files, rows, jobs, webhooks, or other server effects directly when an AC names them.

When an approved task requires a deployable server artifact such as a function, migration, job, or scheduled task to be delivered to a live target, make deployment an explicit AC and verify it with a live probe. That WU cannot use deployment level `none`; merged but undeployed code is not delivered. When the approved task does not require delivery to a live target, deployment level `none` is valid and no deployment is required.

### Compressed mode

Compressed mode is never the default. Enter it only when the user explicitly accepts risk in exchange for speed. State `壓縮模式：我將省略 <X>，保留 <Y>` and wait for confirmation.

Compression may reduce review to one independent round that fixes blocking findings and may reduce the QA scenario set. It never removes:

- the spec and approval gate;
- one producer-external review;
- the reuse-ledger check;
- a green full suite;
- the QA floor below.

QA floor:

- **Taste-only WU:** QA opens every changed surface and checks for render exceptions, overflow, clipping, off-screen controls, and failure to load.
- **Behavior-changing WU:** QA runs the one or two scenarios that directly exercise the changed behavior in the running product.

When uncertain, classify the WU as behavior-changing. QA performs this work; neither a green suite nor user iteration substitutes for it.

### Fix-loop escalation

Keep Local execution retries separate from PM repair generations. A local execution retry is a role rerunning its own command for the same error: it gets one initial local attempt plus at most two retries. Record the error signature, failed approach, and evidence with each retry; do not reset this counter by changing hands or phase.

PM repair generations are producer assignments, tracked independently for each WU, phase, AC, and root cause:

1. Generation 1 is the original producer.
2. Generation 2 carries the failure trail at the same tier.
3. Generation 3 carries the complete failure trail at the escalated platform tier.

A fourth generation is forbidden without a user decision. Present the full trail and two materially different approaches to the user. Escalating without the failure trail wastes the escalation; three failed generations indicate a potentially wrong direction, not merely insufficient persistence.

### STUCK protocol

Roles emit this exact block and then stop:

```text
[STUCK]
work_unit: WU-<N>
phase: dev | review | qa
what_i_tried:
  - <bullet>
what_went_wrong: <one sentence>
decision_needed: <one sentence>
options:
  - A: <option> — consequence
  - B: <option> — consequence
```

Before stopping, implementation roles commit everything already green and leave their worktree clean. Surface genuine user decisions in Traditional Chinese while preserving code, paths, commands, and identifiers in English.
