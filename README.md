# agent-memory-lancedb

Shared long-term memory for Codex and Claude Code, backed by LanceDB.

This repository provides:

- a shared `agent-memory` CLI
- a LanceDB-backed memory engine
- an OpenAI-compatible embedding provider
- Codex and Claude Code `memory-distill` bundles

## Features

- Explicit long-term memory operations: `store`, `update`, `recall`, `list`, `stats`, `delete`
- Default project-scoped sharing across Codex and Claude Code
- Local bootstrap through `scripts/bootstrap-agent-memory.mjs`
- Stable JSON CLI envelopes for agent/plugin automation

## Quick Start

```bash
npm install
npm run setup:local -- --json
```

Requirements:

- Node 20+
- `AGENT_MEMORY_EMBEDDING_API_KEY` if you want `agent-memory check` to verify a live embedding endpoint

The bootstrap script installs the local CLI link, writes `~/.agents/memory/agent-memory.json`, installs the Codex / Claude bundles, enables `memory-distill@local-codex`, turns on `features.codex_hooks`, writes the global Codex Stop hook to `~/.codex/hooks.json`, asks Codex to mark the local plugin as installed, registers the Claude marketplace bundle, installs `memory-distill@memory-distill`, validates the Claude marketplace bundle, and checks that `memory-distill@memory-distill` is actually enabled in Claude.

Successful bootstrap should produce machine-readable plugin health:

```json
{
  "codex": {
    "pluginId": "memory-distill@local-codex",
    "status": "installed"
  },
  "claude": {
    "pluginId": "memory-distill@memory-distill",
    "status": "enabled",
    "validation": "passed"
  }
}
```

For Claude, the install is not considered healthy just because a local project-memory file exists. The intended success path is: the plugin loads, the Stop hook routes durable context through `memory-distill:memory-distill`, and that skill writes to shared `agent-memory`.

Generated config uses an OpenAI-compatible embedding endpoint:

```json
{
  "storage": {
    "driver": "lancedb",
    "path": "${HOME}/.agents/memory/lancedb"
  },
  "embedding": {
    "provider": "openai-compatible",
    "apiKey": "${AGENT_MEMORY_EMBEDDING_API_KEY}",
    "baseURL": "https://api.example.com/v1",
    "model": "text-embedding-3-large",
    "dimensions": 3072,
    "queryOptions": {},
    "documentOptions": {}
  },
  "defaults": {
    "recallLimit": 5,
    "importance": 0.7
  }
}
```

Core usage:

```bash
agent-memory version --json
agent-memory check --json
agent-memory store --text "User prefers concise Chinese responses." --kind preference --scope global --json
agent-memory recall "Chinese response preference" --scope global --json
```

Preset shortcuts:

- `npm run setup:local -- --preset openai --json`
- `npm run setup:local -- --preset gemini --json`

Without a preset, bootstrap writes a neutral template and reports the pending endpoint fields instead of failing installation.

## Repo Layout

- `packages/core`: LanceDB store, project scope resolution, hybrid recall
- `packages/provider-openai-compatible`: OpenAI-compatible embedding provider
- `packages/cli`: `agent-memory` CLI and config loader
- `bundles/codex-memory-distill`: Codex plugin bundle
- `bundles/claude-memory-distill`: Claude Code plugin bundle
- `skills/bootstrap-agent-memory`: Repo-local setup skill for AI collaborators

## Docs

- [Config Reference](docs/config.md)
- [CLI JSON Contract](docs/cli-json-contract.md)
- [Codex / Claude Setup](docs/codex-claude-setup.md)
