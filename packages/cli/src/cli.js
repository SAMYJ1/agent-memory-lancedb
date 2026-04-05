#!/usr/bin/env node

import { Command } from "commander";

import { MemoryStore } from "../../core/src/store.js";
import { createRetriever } from "../../core/src/retriever.js";
import { resolveScope } from "../../core/src/scope.js";
import { createOpenAICompatibleEmbeddingProvider } from "../../provider-openai-compatible/src/index.js";
import { loadConfig, DEFAULT_CONFIG_PATH } from "./config.js";
import { errorEnvelope, formatMemoryItem, okEnvelope } from "./contracts.js";

const VERSION = "0.1.0";

async function createRuntime(configPath) {
  const config = await loadConfig(configPath);
  const provider = createOpenAICompatibleEmbeddingProvider(config.embedding);
  const vectorDim = config.embedding.dimensions ?? provider.dimensions() ?? 3072;
  const store = new MemoryStore({
    dbPath: config.storage.path,
    vectorDim
  });
  const retriever = createRetriever({ store, provider });
  return { config, provider, store, retriever };
}

function print(payload, asJson) {
  if (asJson) {
    process.stdout.write(`${JSON.stringify(payload)}\n`);
    return;
  }
  process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
}

async function run() {
  const program = new Command();
  program
    .name("agent-memory")
    .option("--config <path>", "Path to config", DEFAULT_CONFIG_PATH);

  program
    .command("version")
    .option("--json", "Output JSON")
    .action((options) => {
      print(okEnvelope("version", { version: VERSION }), options.json);
    });

  program
    .command("check")
    .option("--json", "Output JSON")
    .action(async (options) => {
      const runtime = await createRuntime(program.opts().config);
      await runtime.store.ensureInitialized();
      const health = await runtime.provider.healthcheck();
      print(okEnvelope("check", {
        configPath: program.opts().config,
        storage: { driver: runtime.config.storage.driver, path: runtime.config.storage.path },
        provider: health
      }), options.json);
    });

  program
    .command("store")
    .requiredOption("--text <text>", "Memory text")
    .option("--kind <kind>", "Memory kind", "other")
    .option("--scope <scope>", "Write scope")
    .option("--importance <importance>", "Importance score", String(0.7))
    .option("--json", "Output JSON")
    .action(async (options) => {
      const runtime = await createRuntime(program.opts().config);
      const scope = resolveScope(options.scope, process.cwd());
      const [embedding] = await runtime.provider.embedDocument([options.text]);
      const item = await runtime.store.create({
        text: options.text,
        kind: options.kind,
        scope,
        importance: Number(options.importance),
        embedding,
        source: "manual",
        payload: {}
      });
      print(okEnvelope("created", { item: formatMemoryItem(item) }), options.json);
    });

  program
    .command("update <id>")
    .option("--text <text>", "Updated memory text")
    .option("--kind <kind>", "Updated kind")
    .option("--scope <scope>", "Scope filter")
    .option("--importance <importance>", "Updated importance")
    .option("--json", "Output JSON")
    .action(async (id, options) => {
      const runtime = await createRuntime(program.opts().config);
      const scope = resolveScope(options.scope, process.cwd());
      const updates = {};
      if (options.text) {
        updates.text = options.text;
        const [embedding] = await runtime.provider.embedDocument([options.text]);
        updates.embedding = embedding;
      }
      if (options.kind) updates.kind = options.kind;
      if (options.importance !== undefined) updates.importance = Number(options.importance);
      const item = await runtime.store.update(id, updates, [scope]);
      if (!item) {
        print(errorEnvelope("update", "not_found", { id }), options.json);
        process.exitCode = 1;
        return;
      }
      print(okEnvelope("updated", { item: formatMemoryItem(item) }), options.json);
    });

  program
    .command("recall <query>")
    .option("--scope <scope>", "Scope filter")
    .option("--limit <limit>", "Limit", String(5))
    .option("--json", "Output JSON")
    .action(async (query, options) => {
      const runtime = await createRuntime(program.opts().config);
      const scope = resolveScope(options.scope, process.cwd());
      const items = await runtime.retriever.recall(query, {
        limit: Number(options.limit),
        scopeFilter: [scope]
      });
      print(okEnvelope("recall", {
        query,
        count: items.length,
        items: items.map((item) => formatMemoryItem(item.item, { score: item.score }))
      }), options.json);
    });

  program
    .command("list")
    .option("--scope <scope>", "Scope filter")
    .option("--limit <limit>", "Limit", String(20))
    .option("--json", "Output JSON")
    .action(async (options) => {
      const runtime = await createRuntime(program.opts().config);
      const scope = resolveScope(options.scope, process.cwd());
      const items = await runtime.store.list([scope], Number(options.limit), 0);
      print(okEnvelope("list", {
        count: items.length,
        items: items.map((item) => formatMemoryItem(item))
      }), options.json);
    });

  program
    .command("stats")
    .option("--scope <scope>", "Scope filter")
    .option("--json", "Output JSON")
    .action(async (options) => {
      const runtime = await createRuntime(program.opts().config);
      const scope = resolveScope(options.scope, process.cwd());
      const stats = await runtime.store.stats([scope]);
      print(okEnvelope("stats", {
        scope,
        memory: stats
      }), options.json);
    });

  program
    .command("delete <id>")
    .option("--scope <scope>", "Scope filter")
    .option("--json", "Output JSON")
    .action(async (id, options) => {
      const runtime = await createRuntime(program.opts().config);
      const scope = resolveScope(options.scope, process.cwd());
      const deleted = await runtime.store.delete(id, [scope]);
      if (!deleted) {
        print(errorEnvelope("delete", "not_found", { id }), options.json);
        process.exitCode = 1;
        return;
      }
      print(okEnvelope("deleted", { id, scope }), options.json);
    });

  try {
    await program.parseAsync(process.argv);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  }
}

await run();
