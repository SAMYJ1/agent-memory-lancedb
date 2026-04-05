---
name: bootstrap-agent-memory
description: Use when working inside this repository and needing to initialize, repair, or verify the local agent-memory CLI plus Codex/Claude bundle installation for a machine or temporary HOME.
---

# Bootstrap Agent Memory

Use the repository bootstrap path instead of hand-editing install steps.

## Primary Flow

Run the setup script first:

```bash
npm run setup:local -- --json
```

Useful variants:

```bash
npm run setup:local -- --preset gemini --json
npm run setup:local -- --preset openai --json
node scripts/bootstrap-agent-memory.mjs --home /tmp/test-home --targets cli,codex --json
```

## What To Read From The Result

- `provider.status` says whether installation is ready or still pending endpoint/API key input.
- `codex.status` should be `installed` for a healthy local Codex setup.
- `claude.status` should be `enabled` and `claude.validation` should be `passed` for a healthy Claude setup.
- A healthy Claude setup means bootstrap completed marketplace registration and plugin installation, not just that `settings.json` contains the right entries.
- `warnings` includes PATH and `AGENT_MEMORY_EMBEDDING_API_KEY` gaps.
- `modifiedFiles` shows what the script touched under `~/.agents`, `~/.codex`, and `~/.claude`.

## Verification

- If the script used `--preset gemini` or `--preset openai` and `AGENT_MEMORY_EMBEDDING_API_KEY` is set, run:

```bash
agent-memory version --json
agent-memory check --json
```

- If the script used the neutral preset or the API key is missing, stop after installation and report the pending action instead of forcing `agent-memory check`.
- For Claude, treat `claude plugins list` showing `memory-distill@memory-distill` as `enabled` as the acceptance signal. A Claude-local project memory note does not prove the shared `agent-memory` path is working.

## Low-Noise Rules

- Prefer the script over manual config edits.
- Only patch files manually when the script output points to a specific gap.
- Keep the generated config on `embedding.provider = "openai-compatible"`. Gemini is only a preset endpoint, not a special provider mode.
