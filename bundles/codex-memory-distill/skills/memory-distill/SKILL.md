---
name: memory-distill
description: Use when the current task depends on durable context not restated in the prompt, when the user explicitly asks to remember or recall long-term memory, or when a stop-hook continuation indicates the turn produced a durable preference, decision, fact, constraint, or reusable debugging conclusion.
---

# Memory Distill

Use this skill to read or write durable long-term memory through the shared `agent-memory` CLI.

## Preconditions

- `agent-memory` must be on `PATH`
- runtime config lives at `~/.agents/memory/agent-memory.json`

## When To Recall

Recall only when prior durable context is likely to change the response:

- user asks what was decided before
- task resumes repo work that depends on stable conventions
- prompt is underspecified without remembered context

Use focused queries and the shared project scope when possible:

```bash
agent-memory recall "project conventions naming decision" --json
agent-memory recall "Chinese response preference" --scope global --json
```

## When To Store Or Update

Persist only durable, explicit information:

- stable user preference or rule
- durable project decision
- confirmed reusable debugging conclusion

Examples:

```bash
agent-memory store --text "User prefers concise Chinese responses." --kind preference --scope global --json
agent-memory update <id> --text "Project uses agent-memory as the shared long-term memory CLI." --json
agent-memory delete <id> --json
```

## Low-Noise Rule

- Do not narrate memory operations unless the user asked.
- Skip writes for temporary status, TODOs, branch names, or speculative ideas.
- Prefer one clear durable memory over multiple paraphrases.
