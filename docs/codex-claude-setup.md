# Codex / Claude Setup

## 1. Bootstrap the local install

```bash
npm install
npm run setup:local -- --json
```

That command:

- creates `~/.local/bin/agent-memory`
- writes or updates `~/.agents/memory/agent-memory.json`
- installs the Codex bundle under `~/.codex/plugins/memory-distill`
- installs the Claude bundle under `~/.claude/plugins/marketplaces/memory-distill`
- registers the Claude marketplace with `claude plugins marketplace add`
- installs `memory-distill@memory-distill` with `claude plugins install`
- enables `memory-distill@local-codex` in `~/.codex/config.toml`
- enables `features.codex_hooks = true` in `~/.codex/config.toml`
- writes the global Codex Stop hook to `~/.codex/hooks.json`
- calls Codex `plugin/install` so the local plugin is actually marked as installed
- enables the corresponding Claude config entries
- validates the Claude marketplace bundle
- checks that `memory-distill@memory-distill` is reported as enabled by Claude

## 2. Choose an embedding endpoint

Neutral template only:

```bash
npm run setup:local -- --json
```

OpenAI preset:

```bash
export AGENT_MEMORY_EMBEDDING_API_KEY=...
npm run setup:local -- --preset openai --json
```

Gemini preset:

```bash
export AGENT_MEMORY_EMBEDDING_API_KEY=...
npm run setup:local -- --preset gemini --json
```

Both presets keep `embedding.provider` on `openai-compatible` and only fill endpoint-specific `baseURL`, `model`, and request options.

## 3. Repo-local AI setup

If an AI collaborator is working inside this repo, point it at [skills/bootstrap-agent-memory/SKILL.md](../skills/bootstrap-agent-memory/SKILL.md). That skill tells the agent to prefer `scripts/bootstrap-agent-memory.mjs` over hand-written setup steps.

## 4. Verify

```bash
agent-memory version --json
agent-memory check --json
npm test
```

Bootstrap itself is the first acceptance check. A healthy `npm run setup:local -- --json` should report:

- `codex.status = "installed"`
- `claude.status = "enabled"`
- `claude.validation = "passed"`

For Claude, also confirm:

```bash
claude plugins list
claude plugins validate ~/.claude/plugins/marketplaces/memory-distill
```

The expected signal is that `memory-distill@memory-distill` is `enabled`. A Claude-local project memory note is not, by itself, evidence that the shared-memory plugin path is working. The intended path is that durable context gets routed through `memory-distill:memory-distill` and then persisted via `agent-memory`.

If you installed with the neutral template or skipped `AGENT_MEMORY_EMBEDDING_API_KEY`, run `agent-memory version --json`, then fill the endpoint config before running `agent-memory check --json`.
