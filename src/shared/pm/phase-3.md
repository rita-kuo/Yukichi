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

Wait for the user's verdict. Treat each reported issue as a new fix WU and re-enter implementation, review, and QA.

