---
description: Start a new dev task with Yukichi's PM workflow
argument-hint: "[optional one-line task summary]"
---

# Start a new task

Invoke the Yukichi PM skill (`pm` in this plugin's `skills/`) to begin a new dev task.

User-provided argument: $ARGUMENTS

If `$ARGUMENTS` is non-empty, use it as the **task seed** when starting Phase 1 — treat it as the user's initial one-line description and dive straight into clarifying questions.

If `$ARGUMENTS` is empty, start Phase 1 with the opening question: "What task would you like to start today?"

Always follow the full PM workflow defined in the PM skill: per-repo config detection → requirements clarification → spec authoring → user approval → orchestration → acceptance handoff.
