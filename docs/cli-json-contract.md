# CLI JSON Contract

All commands support `--json`.

## `agent-memory version --json`

```json
{
  "ok": true,
  "action": "version",
  "version": "0.1.0"
}
```

## `agent-memory check --json`

```json
{
  "ok": true,
  "action": "check",
  "configPath": "string",
  "storage": {
    "driver": "lancedb",
    "path": "string"
  },
  "provider": {
    "ok": true,
    "provider": "openai-compatible",
    "baseURL": "string",
    "model": "string"
  }
}
```

## `agent-memory store --json`

```json
{
  "ok": true,
  "action": "created",
  "item": {
    "id": "string",
    "text": "string",
    "scope": "string",
    "kind": "preference",
    "importance": 0.7
  }
}
```

## `agent-memory recall --json`

```json
{
  "ok": true,
  "action": "recall",
  "query": "string",
  "count": 1,
  "items": [
    {
      "id": "string",
      "text": "string",
      "scope": "string",
      "kind": "preference",
      "score": 0.91
    }
  ]
}
```

## `agent-memory list --json`

```json
{
  "ok": true,
  "action": "list",
  "count": 2,
  "items": []
}
```

## `agent-memory stats --json`

```json
{
  "ok": true,
  "action": "stats",
  "scope": "project:demo-deadbeef",
  "memory": {
    "totalCount": 2,
    "scopeCounts": {},
    "kindCounts": {}
  }
}
```

## `agent-memory delete --json`

Success:

```json
{
  "ok": true,
  "action": "deleted",
  "id": "string"
}
```

Not found:

```json
{
  "ok": false,
  "action": "delete",
  "error": "not_found",
  "id": "string"
}
```

## `npm run setup:local -- --json`

```json
{
  "ok": true,
  "action": "bootstrap",
  "targets": [
    "cli",
    "codex",
    "claude"
  ],
  "provider": {
    "type": "openai-compatible",
    "preset": "neutral",
    "status": "pending-endpoint"
  },
  "codex": {
    "pluginId": "memory-distill@local-codex",
    "status": "installed",
    "authPolicy": "ON_INSTALL"
  },
  "claude": {
    "pluginId": "memory-distill@memory-distill",
    "status": "enabled",
    "validation": "passed"
  },
  "warnings": [],
  "pendingActions": [],
  "modifiedFiles": []
}
```
