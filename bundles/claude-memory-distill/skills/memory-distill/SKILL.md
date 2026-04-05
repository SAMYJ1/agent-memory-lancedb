---
name: memory-distill
description: Use when durable context may need to be recalled from or persisted to the shared agent-memory store, especially for stable preferences, explicit memory requests, project decisions, and reusable debugging conclusions.
tools: Bash, Read, Grep, Glob
---

# Memory Distill

Use this skill to interact with the shared `agent-memory` CLI at `~/.agents/memory/agent-memory.json`.

## Recall Strategy

- Recall only when remembered context will materially improve the task.
- Prefer focused keyword queries over long natural-language sentences.
- Default to project-scoped recall for repo conventions and `global` for user-wide preferences.

Examples:

```bash
agent-memory recall "project conventions naming decision" --json
agent-memory recall "Chinese response preference" --scope global --json
agent-memory list --scope global --json
agent-memory stats --json
```

## Store / Update Strategy

- Store durable, explicit information only.
- Update existing memory instead of writing duplicates when correcting the same fact.
- Do not store raw transcripts, temporary plans, TODOs, or secrets.
- Do not use Claude Code local/project memory files as a substitute for shared `agent-memory`.
- When this skill is triggered by a Stop hook, persist the durable context to `agent-memory` even if Claude already wrote a local memory note.

Examples:

```bash
agent-memory store --text "User prefers concise Chinese responses." --kind preference --scope global --json
agent-memory update <id> --text "Project uses agent-memory as the shared long-term memory CLI." --json
agent-memory delete <id> --json
```

## Low-Noise Behavior

- Mention memory work only briefly if the user asked for it.
- If nothing should be recalled or stored, say nothing about memory.
