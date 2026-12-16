## Phase 3 — Acceptance handoff

When every WU passes independent review and QA, send the acceptance handoff in Traditional Chinese. Keep code, paths, commands, and identifiers in English.

```markdown
# 驗收 — <task title>

## 完成內容
- WU-1: <summary>（N 項 AC）

## 關鍵變更
- <pages, endpoints, flows, schema, deployment>

## 建議手動確認
1. 啟動：`<command>`
2. 操作：
   - <flow>

## 自動與獨立驗證
- Full suite：passed
- Independent review：passed
- QA：N scenarios passed
- Yukichi build：<fingerprint>
```

Wait for the user's verdict unless a direct merge instruction for this task already supplies it. After the checks and acceptance report, proceed under that instruction without a second wait. Treat each reported issue as a new fix WU and re-enter implementation, review, and QA.

Before settling that fix WU's correction plan, use [Research coordination](research-protocol.md) to delegate investigation of the feedback and relevant public solutions, accept the evidence, and update the plan. Do not skip the research/decision step or restart questions already resolved in the task's research index.

### Final task merge

A direct, unambiguous user instruction to merge this task, including one given earlier in the current task, or an affirmative reply to an explicit merge question authorizes the final merge within its stated scope. Never infer consent from the spec, acceptance alone, examples, discussion, or silence. If authorization is absent, ask once. Respect refusal or revocation. Do not ask again when authorization already exists. Authorization never bypasses verification.

This final task merge is distinct from integrating WUs into the task branch and does not replace any WU integration, review, QA, or acceptance gate. It grants no implicit permission to force push, bypass protections, or deploy.

1. Fetch the latest target, normally `origin/main` or the configured alternative. Use the local target when there is no remote. Rebase the task branch onto it while preserving WU merges.
2. Resolve clear conflicts preserving both intents. Stop and ask for a decision on ambiguous tradeoffs. Integration fixes re-enter implementation, independent review, and QA.
3. Run the complete ordered full suite with fresh evidence on the resulting HEAD.
4. Immediately before merging, check the target and tested HEAD. If either changed, repeat the necessary integration and verification steps.
5. Follow repository merge or PR rules, merge within the authorized scope, and verify and report the outcome.
