import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export const DEFAULT_CONFIG_PATH = path.join(os.homedir(), ".agents", "memory", "agent-memory.json");

function expandEnvVars(value) {
  return String(value).replace(/\$\{([^}]+)\}/g, (_, name) => {
    const envValue = process.env[name];
    if (envValue === undefined) {
      throw new Error(`Environment variable ${name} is not set`);
    }
    return envValue;
  });
}

function expandValue(value) {
  if (Array.isArray(value)) {
    return value.map(expandValue);
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, expandValue(item)]));
  }
  if (typeof value === "string") {
    return expandEnvVars(value);
  }
  return value;
}

export async function loadConfig(configPath = DEFAULT_CONFIG_PATH) {
  const raw = await fs.readFile(configPath, "utf8");
  const expanded = expandValue(JSON.parse(raw));
  if (expanded?.storage?.driver !== "lancedb") {
    throw new Error("storage.driver must be 'lancedb'");
  }
  if (expanded?.embedding?.provider !== "openai-compatible") {
    throw new Error("embedding.provider must be 'openai-compatible'");
  }
  if (!expanded.embedding.apiKey) {
    throw new Error("embedding.apiKey is required");
  }
  if (!expanded.embedding.baseURL) {
    throw new Error("embedding.baseURL is required");
  }
  if (!expanded.embedding.model) {
    throw new Error("embedding.model is required");
  }

  const storagePath = expanded.storage.path.startsWith("~/")
    ? path.join(os.homedir(), expanded.storage.path.slice(2))
    : path.isAbsolute(expanded.storage.path)
      ? expanded.storage.path
      : path.resolve(path.dirname(configPath), expanded.storage.path);

  return {
    storage: {
      driver: "lancedb",
      path: storagePath
    },
    embedding: {
      provider: "openai-compatible",
      apiKey: expanded.embedding.apiKey,
      baseURL: expanded.embedding.baseURL,
      model: expanded.embedding.model,
      dimensions: expanded.embedding.dimensions,
      queryOptions: expanded.embedding.queryOptions ?? {},
      documentOptions: expanded.embedding.documentOptions ?? {}
    },
    defaults: {
      recallLimit: Number(expanded?.defaults?.recallLimit ?? 5),
      importance: Number(expanded?.defaults?.importance ?? 0.7)
    }
  };
}
