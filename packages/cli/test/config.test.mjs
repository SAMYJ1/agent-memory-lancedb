import test from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";

import { loadConfig } from "../src/config.js";

test("loadConfig expands env vars and keeps openai-compatible provider shape", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "agent-memory-config-"));
  const configPath = path.join(dir, "agent-memory.json");
  process.env.AGENT_MEMORY_TEST_KEY = "embedding-secret";

  fs.writeFileSync(configPath, JSON.stringify({
    storage: {
      driver: "lancedb",
      path: "${HOME}/.agents/memory/test-db"
    },
    embedding: {
      provider: "openai-compatible",
      apiKey: "${AGENT_MEMORY_TEST_KEY}",
      baseURL: "https://api.example.invalid/v1",
      model: "text-embedding-test",
      queryOptions: {
        encoding_format: "float"
      },
      documentOptions: {
        input_type: "search_document"
      }
    },
    defaults: {
      recallLimit: 6,
      importance: 0.75
    }
  }, null, 2));

  const config = await loadConfig(configPath);

  assert.equal(config.storage.driver, "lancedb");
  assert.equal(config.embedding.provider, "openai-compatible");
  assert.equal(config.embedding.apiKey, "embedding-secret");
  assert.equal(config.embedding.baseURL, "https://api.example.invalid/v1");
  assert.equal(config.embedding.model, "text-embedding-test");
  assert.deepEqual(config.embedding.queryOptions, { encoding_format: "float" });
  assert.deepEqual(config.embedding.documentOptions, { input_type: "search_document" });
  assert.equal(config.defaults.recallLimit, 6);
  assert.equal(config.defaults.importance, 0.75);
  assert.ok(config.storage.path.startsWith(os.homedir()));
});

test("loadConfig rejects non-openai-compatible provider configs", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "agent-memory-config-legacy-"));
  const configPath = path.join(dir, "agent-memory.json");
  fs.writeFileSync(configPath, JSON.stringify({
    storage: {
      driver: "lancedb",
      path: "./db"
    },
    embedding: {
      provider: "gemini",
      apiKey: "legacy-key",
      baseURL: "https://generativelanguage.googleapis.com/v1beta/openai",
      model: "gemini-embedding-001"
    }
  }, null, 2));

  await assert.rejects(
    () => loadConfig(configPath),
    /embedding\.provider must be 'openai-compatible'/
  );
});
