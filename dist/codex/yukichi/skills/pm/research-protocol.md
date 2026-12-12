<!-- GENERATED FILE — edit src/shared, then run the build script. -->
<!-- Yukichi build: 58901deeb74e -->

# Research coordination

Use this protocol before settling a new implementation plan and when planning a response to user feedback. PM owns decisions and dispatches the researcher role defined by the active platform adapter. Research may repeat as planning exposes new uncertainties; do not limit it to a single preliminary pass.

## Frame the decision

Assess the user's idea against their goal instead of merely agreeing or treating their proposed solution as proven. Identify the assumptions that could change the plan, provide a reasoned assessment, and delegate uncertain technical claims for verification. After absorbing feedback, update the decision record and advance the next necessary step; ask the user only for missing preferences, product tradeoffs, or authority that actually requires them. Do not re-ask settled questions or treat silence as approval.

Before a new feature plan, commission a scoped feasibility/implementation investigation. For reported problems, give the researcher symptoms, environment, and available reproduction evidence to look for comparable public issues and solutions; similar symptoms alone do not establish the same cause. For a pure preference edit, the research can be a brief check of constraints and existing evidence rather than an unrelated web survey. Match sources to the question: primary documentation and public issues for external behavior, repository evidence for project behavior. Respect the user's research authorization; obtain any required broad-research approval once for the agreed session, not once per source or delegation. Do not answer an unverified critical technical claim by guessing.

## Dispatch a bounded round

Give the researcher:

- Goal, user constraints and preferences, relevant environment/version, and the decision the answer will affect.
- Specific questions and assumptions to challenge, previous evidence, rejected paths with reasons, and unresolved contradictions.
- Suggested sources/tools and scope, plus the required report path and output expectations.
- A concrete effort checkpoint chosen by PM for this round (for example a tool-call allowance or elapsed-time limit), and a stop condition. These are trial controls, not universal research quotas; use observable counters and do not invent token usage.

Start with a small round appropriate to the uncertainty. At the checkpoint require the current findings and remaining gaps, even if incomplete. Extend only for a named decision-relevant gap with a credible next method; repeated queries without new evidence require a changed approach, experiment, or stopping that direction. There is no fixed total number of rounds, and extension within the authorized scope need not interrupt the user. Parallelize only independent questions with separate report paths.

Before the first round, also record a task-specific cumulative effort checkpoint in the index and briefly tell the user its scope. Reconcile observed effort from all rounds before extending; changing researchers does not reset the total. If the next round would exceed that checkpoint, stop with the current evidence and recommend planning, an experiment within its own authorized scope, or an explicit budget extension from the user. Do not silently raise the checkpoint or disguise more research as experiments. Calibrate the initial allowance from trial tasks rather than claiming a universally optimal number.

## Durable state and handoff

Create `docs/yukichi/research/<task-slug>/index.md` and unique `round-<id>.md` report paths. Pass absolute paths to workers; gitignored notes are not automatically present in worktrees. PM alone updates the index; each researcher owns only its assigned report and any explicitly allowed experiment directory.

Keep the index concise: user goal/constraints, confirmed decisions and reasons, proposed decisions distinctly marked, evidence/report pointers, rejected paths and reasons, open questions, round checkpoints, and the next action/owner. Read it when resuming after compaction or before another round; check evidence applicability before reusing it. Reports hold detail and citations for on-demand retrieval. Do not copy the whole search history into every dispatch.

## Accept evidence and act

Do not forward a report as an accepted conclusion. Check:

1. The assigned questions are answered or explicitly unknown; absence of search results is not proof of impossibility.
2. Recommendations reflect the user's needs, alternatives and tradeoffs, without invented preferences.
3. Decision-critical claims have supporting evidence with relevant versions/conditions. Spot-check high-impact source claims; delegate gaps or contradictions back to the researcher instead of redoing the entire investigation yourself.
4. Findings are sufficient for a concrete next step, with unresolved risks and what changed since the prior round clear.

Accept useful parts without requiring an all-or-nothing pass. Record the adopted/rejected findings, reasons, evidence pointers and next action. Then update the plan, dispatch a targeted follow-up, commission a minimal experiment, or present options with a recommendation and reasons when the choice belongs to the user. Do not add a mandatory extra review agent for every report. Honest uncertainty is a valid result; report length and search volume are not success measures.

## Minimal experiments

When documentation cannot establish feasibility in the target environment, the researcher proposes one testable question, success criteria and expected effort. PM may authorize a bounded experiment in an isolated task directory within existing permissions. Name the directory, allowed commands/side effects and checkpoint; researcher must not modify product code or use undeclared paid/live services. Product implementation still follows the spec gate.

Require reproducible commands/code, conditions, observations and limitations. Distinguish a rejected hypothesis from a broken experiment/environment, and a successful proof of concept from product readiness. At the checkpoint, an answer or a blocker, stop and return to PM rather than expanding the prototype. Route accepted findings into the implementation plan; existing implementation, review and QA gates still apply.

## Trial feedback

Use actual tasks to observe early detection of false assumptions, user interventions, repeated searches, rework, and available time/tool/token evidence. Do not claim this protocol eliminates supervision or saves cost before observing it. Adjust only rules implicated by real failures.
