# Config Reference

Runtime config path: `~/.agents/memory/agent-memory.json`

Base shape:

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

Preset examples:

OpenAI:

```json
{
  "embedding": {
    "provider": "openai-compatible",
    "apiKey": "${AGENT_MEMORY_EMBEDDING_API_KEY}",
    "baseURL": "https://api.openai.com/v1",
    "model": "text-embedding-3-large",
    "dimensions": 3072,
    "queryOptions": {},
    "documentOptions": {}
  }
}
```

Gemini:

```json
{
  "embedding": {
    "provider": "openai-compatible",
    "apiKey": "${AGENT_MEMORY_EMBEDDING_API_KEY}",
    "baseURL": "https://generativelanguage.googleapis.com/v1beta/openai",
    "model": "gemini-embedding-001",
    "dimensions": 3072,
    "queryOptions": {},
    "documentOptions": {}
  }
}
```

Notes:

- `storage.driver` is fixed to `lancedb` in v1.
- `embedding.provider` is fixed to `openai-compatible` in v1.
- `embedding.baseURL` must point at an OpenAI-compatible API root. The CLI appends `/embeddings`.
- `embedding.queryOptions` and `embedding.documentOptions` are merged into the request body for query/document embeddings. Use them for provider-specific request fields.
- Gemini's OpenAI-compatible embeddings endpoint does not accept `task_type`, so the default Gemini preset keeps both option objects empty.
- `AGENT_MEMORY_EMBEDDING_API_KEY` is the default environment variable placeholder produced by the bootstrap script.
- if `--scope` is omitted, the CLI derives `project:<slug>-<hash8>` from the current git root.
