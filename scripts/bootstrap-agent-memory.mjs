#!/usr/bin/env node

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const localWrapperPath = path.join(repoRoot, "scripts", "agent-memory-local.mjs");
const REQUIRED_NODE_MAJOR = 20;
const DEFAULT_API_KEY_PLACEHOLDER = "${AGENT_MEMORY_EMBEDDING_API_KEY}";

function parseArgs(argv) {
  const options = {
    asJson: false,
    preset: "neutral",
    targets: new Set(["cli", "codex", "claude"]),
    home: os.homedir()
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--json") {
      options.asJson = true;
      continue;
    }
    if (arg === "--preset") {
      options.preset = argv[index + 1] || "";
      index += 1;
      continue;
    }
    if (arg === "--targets") {
      const value = argv[index + 1] || "all";
      index += 1;
      options.targets = value === "all"
        ? new Set(["cli", "codex", "claude"])
        : new Set(value.split(",").map((item) => item.trim()).filter(Boolean));
      continue;
    }
    if (arg === "--home") {
      options.home = path.resolve(argv[index + 1] || options.home);
      index += 1;
      continue;
    }
    throw new Error(`Unknown argument: ${arg}`);
  }

  return options;
}

function print(payload, asJson) {
  process.stdout.write(`${asJson ? JSON.stringify(payload) : JSON.stringify(payload, null, 2)}\n`);
}

function ensureNodeVersion() {
  const major = Number.parseInt(process.versions.node.split(".")[0], 10);
  if (major < REQUIRED_NODE_MAJOR) {
    throw new Error(`Node ${REQUIRED_NODE_MAJOR}+ is required. Current version: ${process.versions.node}`);
  }
}

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function ensureBackup(filePath, modifiedFiles) {
  if (!fs.existsSync(filePath)) {
    return;
  }
  const backupPath = `${filePath}.bak`;
  if (!fs.existsSync(backupPath)) {
    fs.copyFileSync(filePath, backupPath);
    modifiedFiles.push(backupPath);
  }
}

function writeFileIfChanged(filePath, contents, modifiedFiles) {
  const next = String(contents);
  if (fs.existsSync(filePath) && fs.readFileSync(filePath, "utf8") === next) {
    return;
  }
  ensureDir(path.dirname(filePath));
  ensureBackup(filePath, modifiedFiles);
  fs.writeFileSync(filePath, next, "utf8");
  modifiedFiles.push(filePath);
}

function ensureSymlink(linkPath, targetPath, modifiedFiles) {
  ensureDir(path.dirname(linkPath));
  try {
    const current = fs.readlinkSync(linkPath);
    if (current === targetPath) {
      return;
    }
    fs.unlinkSync(linkPath);
  } catch (error) {
    if (error?.code !== "ENOENT" && error?.code !== "EINVAL") {
      throw error;
    }
    if (fs.existsSync(linkPath)) {
      fs.rmSync(linkPath, { force: true, recursive: true });
    }
  }
  fs.symlinkSync(targetPath, linkPath);
  modifiedFiles.push(linkPath);
}

function ensureNodeModules() {
  if (fs.existsSync(path.join(repoRoot, "node_modules"))) {
    return;
  }
  const result = spawnSync("npm", ["install"], {
    cwd: repoRoot,
    stdio: "inherit",
    env: process.env
  });
  if (result.status !== 0) {
    throw new Error("npm install failed during bootstrap");
  }
}

function buildEmbeddingTemplate(preset) {
  switch (preset) {
    case "gemini":
      return {
        provider: "openai-compatible",
        apiKey: DEFAULT_API_KEY_PLACEHOLDER,
        baseURL: "https://generativelanguage.googleapis.com/v1beta/openai",
        model: "gemini-embedding-001",
        dimensions: 3072,
        queryOptions: {},
        documentOptions: {}
      };
    case "openai":
      return {
        provider: "openai-compatible",
        apiKey: DEFAULT_API_KEY_PLACEHOLDER,
        baseURL: "https://api.openai.com/v1",
        model: "text-embedding-3-large",
        dimensions: 3072,
        queryOptions: {},
        documentOptions: {}
      };
    case "neutral":
      return {
        provider: "openai-compatible",
        apiKey: DEFAULT_API_KEY_PLACEHOLDER,
        baseURL: "",
        model: "",
        dimensions: 3072,
        queryOptions: {},
        documentOptions: {}
      };
    default:
      throw new Error(`Unsupported preset: ${preset}`);
  }
}

function mergeRuntimeConfig(existingConfig, preset) {
  const template = buildEmbeddingTemplate(preset);
  return {
    ...existingConfig,
    storage: {
      ...(existingConfig.storage || {}),
      driver: "lancedb",
      path: existingConfig.storage?.path || "${HOME}/.agents/memory/lancedb"
    },
    embedding: {
      ...template,
      ...(existingConfig.embedding || {}),
      apiKey: existingConfig.embedding?.apiKey || template.apiKey,
      queryOptions: existingConfig.embedding?.queryOptions ?? template.queryOptions,
      documentOptions: existingConfig.embedding?.documentOptions ?? template.documentOptions
    },
    defaults: {
      recallLimit: Number(existingConfig.defaults?.recallLimit ?? 5),
      importance: Number(existingConfig.defaults?.importance ?? 0.7)
    }
  };
}

function copyBundle(sourcePath, targetPath, modifiedFiles) {
  ensureDir(path.dirname(targetPath));
  fs.rmSync(targetPath, { recursive: true, force: true });
  fs.cpSync(sourcePath, targetPath, { recursive: true });
  modifiedFiles.push(targetPath);
}

function upsertTomlBooleanSection(text, header, key) {
  const sectionPattern = new RegExp(`${header.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([\\s\\S]*?)(?=\\n\\[|$)`);

  if (!text.trim()) {
    return `${header}\n${key} = true\n`;
  }

  if (!sectionPattern.test(text)) {
    return `${text.replace(/\s*$/, "")}\n\n${header}\n${key} = true\n`;
  }

  return text.replace(sectionPattern, (_, body) => {
    if (new RegExp(`^\\s*${key}\\s*=\\s*true\\s*$`, "m").test(body)) {
      return `${header}${body}`;
    }
    if (new RegExp(`^\\s*${key}\\s*=\\s*false\\s*$`, "m").test(body)) {
      return `${header}${body.replace(new RegExp(`^\\s*${key}\\s*=\\s*false\\s*$`, "m"), `${key} = true`)}`;
    }
    return `${header}\n${key} = true${body}`;
  });
}

function upsertCodexConfig(text) {
  const withPlugin = upsertTomlBooleanSection(text, `[plugins."memory-distill@local-codex"]`, "enabled");
  return upsertTomlBooleanSection(withPlugin, "[features]", "codex_hooks");
}

function ensureCodexHooks(home, modifiedFiles) {
  const hooksPath = path.join(home, ".codex", "hooks.json");
  const current = readJsonIfExists(hooksPath);
  const next = {
    ...current,
    hooks: {
      ...(current.hooks || {}),
      Stop: [
        {
          hooks: [
            {
              type: "command",
              command: "node \"${CODEX_HOME:-$HOME/.codex}/plugins/memory-distill/hooks/stop-memory-distill.mjs\""
            }
          ]
        }
      ]
    }
  };
  writeFileIfChanged(hooksPath, JSON.stringify(next, null, 2), modifiedFiles);
}

function readJsonIfExists(filePath) {
  if (!fs.existsSync(filePath)) {
    return {};
  }
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function ensureCodexMarketplace(home, modifiedFiles) {
  const marketplacePath = path.join(home, ".codex", ".agents", "plugins", "marketplace.json");
  const current = readJsonIfExists(marketplacePath);
  const plugins = Array.isArray(current.plugins) ? current.plugins.filter((plugin) => plugin?.name !== "memory-distill") : [];
  plugins.push({
    name: "memory-distill",
    source: {
      source: "local",
      path: "./plugins/memory-distill"
    },
    policy: {
      installation: "AVAILABLE",
      authentication: "ON_INSTALL"
    },
    category: "Productivity"
  });

  const next = {
    name: current.name || "local-codex",
    interface: {
      displayName: current.interface?.displayName || "Local Codex Plugins"
    },
    plugins
  };

  writeFileIfChanged(marketplacePath, JSON.stringify(next, null, 2), modifiedFiles);
}

function ensureCodexDiscoveryBridges(home, modifiedFiles) {
  ensureSymlink(
    path.join(home, ".agents", "plugins", "marketplace.json"),
    path.join(home, ".codex", ".agents", "plugins", "marketplace.json"),
    modifiedFiles
  );
  ensureSymlink(
    path.join(home, "plugins", "memory-distill"),
    path.join(home, ".codex", "plugins", "memory-distill"),
    modifiedFiles
  );
}

function ensureCodexFiles(home, modifiedFiles) {
  const pluginTarget = path.join(home, ".codex", "plugins", "memory-distill");
  copyBundle(path.join(repoRoot, "bundles", "codex-memory-distill"), pluginTarget, modifiedFiles);
  ensureCodexMarketplace(home, modifiedFiles);
  ensureCodexDiscoveryBridges(home, modifiedFiles);
  ensureCodexHooks(home, modifiedFiles);

  const configPath = path.join(home, ".codex", "config.toml");
  const current = fs.existsSync(configPath) ? fs.readFileSync(configPath, "utf8") : "";
  writeFileIfChanged(configPath, upsertCodexConfig(current), modifiedFiles);
}

function createCodexEnv(home) {
  return {
    ...process.env,
    HOME: home,
    CODEX_HOME: path.join(home, ".codex")
  };
}

async function runCodexRpc(home, requests) {
  const child = spawn("codex", ["app-server", "--listen", "stdio://"], {
    env: createCodexEnv(home),
    stdio: ["pipe", "pipe", "pipe"]
  });

  const stderrChunks = [];
  child.stderr.on("data", (chunk) => {
    stderrChunks.push(String(chunk));
  });

  const pending = new Map();
  const lineReader = readline.createInterface({ input: child.stdout });
  lineReader.on("line", (line) => {
    const trimmed = line.trim();
    if (!trimmed) {
      return;
    }
    let payload;
    try {
      payload = JSON.parse(trimmed);
    } catch {
      return;
    }
    if (Object.prototype.hasOwnProperty.call(payload, "id") && pending.has(payload.id)) {
      const { resolve, reject } = pending.get(payload.id);
      pending.delete(payload.id);
      if (payload.error) {
        reject(new Error(payload.error.message || JSON.stringify(payload.error)));
        return;
      }
      resolve(payload.result);
    }
  });

  const exitPromise = new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(new Error(stderrChunks.join("").trim() || `codex app-server exited with code ${code}`));
    });
  });

  const sendRequest = (id, method, params) => new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
  });

  try {
    await sendRequest(1, "initialize", {
      clientInfo: {
        name: "agent-memory-bootstrap",
        version: "0.1.0"
      },
      capabilities: {
        experimentalApi: true
      }
    });

    const results = [];
    for (let index = 0; index < requests.length; index += 1) {
      const request = requests[index];
      results.push(await sendRequest(index + 2, request.method, request.params));
    }

    child.stdin.end();
    await exitPromise;
    return results;
  } catch (error) {
    child.stdin.end();
    try {
      await exitPromise;
    } catch {
      // ignore shutdown errors after the main failure
    }
    throw error;
  } finally {
    lineReader.close();
  }
}

async function installCodexPlugin(home, warnings, pendingActions) {
  const marketplacePath = path.join(home, ".agents", "plugins", "marketplace.json");
  const cwd = repoRoot;

  try {
    const [installResult, listResult] = await runCodexRpc(home, [
      {
        method: "plugin/install",
        params: {
          marketplacePath,
          pluginName: "memory-distill",
          forceRemoteSync: false
        }
      },
      {
        method: "plugin/list",
        params: {
          cwds: [cwd],
          forceRemoteSync: false
        }
      }
    ]);

    const localMarketplace = Array.isArray(listResult?.marketplaces)
      ? listResult.marketplaces.find((entry) => entry?.path === marketplacePath || entry?.name === "local-codex")
      : null;
    const plugin = Array.isArray(localMarketplace?.plugins)
      ? localMarketplace.plugins.find((entry) => entry?.name === "memory-distill")
      : null;

    if (plugin?.installed === true) {
      return {
        pluginId: plugin.id,
        status: "installed",
        authPolicy: installResult?.authPolicy || null
      };
    }

    warnings.push("Codex discovered the memory-distill plugin but did not mark it as installed.");
    pendingActions.push("Run Codex once and verify Memory Distill is installed from the local-codex marketplace.");
    return {
      pluginId: plugin?.id || "memory-distill@local-codex",
      status: "pending-install",
      authPolicy: installResult?.authPolicy || null
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/ENOENT/.test(message) || /spawn codex/i.test(message)) {
      warnings.push("Codex CLI is not available in PATH. The local plugin files were written, but plugin/install could not run.");
    } else {
      warnings.push(`Codex plugin/install failed: ${message}`);
    }
    pendingActions.push("Open Codex and install Memory Distill from the local-codex marketplace if it is not already installed.");
    return {
      pluginId: "memory-distill@local-codex",
      status: "pending-install",
      authPolicy: null
    };
  }
}

function ensureClaudeFiles(home, modifiedFiles) {
  const pluginTarget = path.join(home, ".claude", "plugins", "marketplaces", "memory-distill");
  copyBundle(path.join(repoRoot, "bundles", "claude-memory-distill"), pluginTarget, modifiedFiles);

  const settingsPath = path.join(home, ".claude", "settings.json");
  const current = readJsonIfExists(settingsPath);
  const next = {
    ...current,
    enabledPlugins: {
      ...(current.enabledPlugins || {}),
      "memory-distill@memory-distill": true
    },
    extraKnownMarketplaces: {
      ...(current.extraKnownMarketplaces || {}),
      "memory-distill": {
        ...(current.extraKnownMarketplaces?.["memory-distill"] || {}),
        source: {
          path: pluginTarget,
          source: "directory"
        }
      }
    }
  };
  writeFileIfChanged(settingsPath, JSON.stringify(next, null, 2), modifiedFiles);
}

function createClaudeEnv(home) {
  return {
    ...process.env,
    HOME: home
  };
}

function runClaudeCommand(home, args) {
  return spawnSync("claude", args, {
    env: createClaudeEnv(home),
    encoding: "utf8"
  });
}

function extractClaudePluginStatus(output) {
  const match = String(output || "").match(/memory-distill@memory-distill[\s\S]*?Status:\s*([^\n]+)/i);
  if (!match) {
    return null;
  }
  const statusLine = match[1].trim();
  if (/enabled/i.test(statusLine)) {
    return "enabled";
  }
  if (/failed to load/i.test(statusLine)) {
    return "failed";
  }
  return statusLine.toLowerCase().replace(/\s+/g, "-");
}

function inspectClaudePlugin(home, warnings, pendingActions) {
  const pluginTarget = path.join(home, ".claude", "plugins", "marketplaces", "memory-distill");
  const pluginId = "memory-distill@memory-distill";
  const validateResult = runClaudeCommand(home, ["plugins", "validate", pluginTarget]);

  if (validateResult.error) {
    warnings.push("Claude CLI is not available in PATH. The local plugin files were written, but plugin validation could not run.");
    pendingActions.push("Run `claude plugins list` and confirm memory-distill@memory-distill is enabled.");
    return {
      pluginId,
      status: "pending-verify",
      validation: "skipped"
    };
  }

  const validateText = `${validateResult.stdout || ""}${validateResult.stderr || ""}`.trim();
  const validation = validateResult.status === 0 ? "passed" : "failed";

  if (validateResult.status !== 0) {
    warnings.push(`Claude plugin validation failed: ${validateText || `exit ${validateResult.status}`}`);
    pendingActions.push(`Run \`claude plugins validate ${pluginTarget}\` and fix the Claude marketplace bundle until validation passes.`);
    return {
      pluginId,
      status: "failed",
      validation
    };
  }

  const marketplaceAddResult = runClaudeCommand(home, ["plugins", "marketplace", "add", pluginTarget]);
  if (marketplaceAddResult.error || marketplaceAddResult.status !== 0) {
    const output = `${marketplaceAddResult.stdout || ""}${marketplaceAddResult.stderr || ""}`.trim();
    warnings.push(`Claude marketplace registration failed: ${output || marketplaceAddResult.error?.message || `exit ${marketplaceAddResult.status}`}`);
    pendingActions.push(`Run \`claude plugins marketplace add ${pluginTarget}\` and rerun bootstrap.`);
    return {
      pluginId,
      status: "missing",
      validation
    };
  }

  const installResult = runClaudeCommand(home, ["plugins", "install", pluginId]);
  if (installResult.error || installResult.status !== 0) {
    const output = `${installResult.stdout || ""}${installResult.stderr || ""}`.trim();
    warnings.push(`Claude plugin install failed: ${output || installResult.error?.message || `exit ${installResult.status}`}`);
    pendingActions.push(`Run \`claude plugins install ${pluginId}\` and rerun bootstrap.`);
    return {
      pluginId,
      status: "missing",
      validation
    };
  }

  const listResult = runClaudeCommand(home, ["plugins", "list"]);
  if (listResult.error) {
    warnings.push("Claude CLI could not report installed plugin status after bootstrap.");
    pendingActions.push("Run `claude plugins list` and confirm memory-distill@memory-distill is enabled.");
    return {
      pluginId,
      status: validateResult.status === 0 ? "pending-enable" : "failed",
      validation
    };
  }

  const listText = `${listResult.stdout || ""}${listResult.stderr || ""}`;
  const status = extractClaudePluginStatus(listText);

  if (status === "enabled" && validation === "passed") {
    return {
      pluginId,
      status,
      validation
    };
  }

  if (status === "failed") {
    warnings.push("Claude discovered memory-distill but reported it as failed to load.");
    pendingActions.push("Run `claude plugins list` and fix the memory-distill marketplace entry until the plugin status is enabled.");
    return {
      pluginId,
      status,
      validation
    };
  }

  warnings.push("Claude did not report memory-distill as enabled after bootstrap.");
  pendingActions.push("Run `claude plugins list` and confirm memory-distill@memory-distill is enabled.");
  return {
    pluginId,
    status: status || "missing",
    validation
  };
}

function hasPathEntry(targetPath, pathValue) {
  return String(pathValue || "")
    .split(path.delimiter)
    .filter(Boolean)
    .includes(targetPath);
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  ensureNodeVersion();
  ensureNodeModules();

  const modifiedFiles = [];
  const warnings = [];
  const pendingActions = [];

  if (options.targets.has("cli")) {
    const localBin = path.join(options.home, ".local", "bin");
    ensureDir(localBin);
    ensureSymlink(path.join(localBin, "agent-memory"), localWrapperPath, modifiedFiles);

    const configPath = path.join(options.home, ".agents", "memory", "agent-memory.json");
    const currentConfig = readJsonIfExists(configPath);
    const nextConfig = mergeRuntimeConfig(currentConfig, options.preset);
    writeFileIfChanged(configPath, JSON.stringify(nextConfig, null, 2), modifiedFiles);

    if (!hasPathEntry(localBin, process.env.PATH)) {
      warnings.push(`PATH does not include ${localBin}. Add it before invoking agent-memory directly.`);
    }
  }

  let codex = null;
  let claude = null;

  if (options.targets.has("codex")) {
    ensureCodexFiles(options.home, modifiedFiles);
    codex = await installCodexPlugin(options.home, warnings, pendingActions);
  }

  if (options.targets.has("claude")) {
    ensureClaudeFiles(options.home, modifiedFiles);
    claude = inspectClaudePlugin(options.home, warnings, pendingActions);
  }

  const hasApiKey = Boolean(process.env.AGENT_MEMORY_EMBEDDING_API_KEY);
  let providerStatus = "configured";

  if (!hasApiKey) {
    providerStatus = "pending-api-key";
    warnings.push("AGENT_MEMORY_EMBEDDING_API_KEY is not set. Online embedding checks remain pending.");
    pendingActions.push("Export AGENT_MEMORY_EMBEDDING_API_KEY and rerun npm run setup:local -- --preset <vendor> --json");
  } else if (options.preset === "neutral") {
    providerStatus = "pending-endpoint";
    pendingActions.push("Fill embedding.baseURL and embedding.model, or rerun npm run setup:local -- --preset gemini|openai --json");
  }

  print({
    ok: true,
    action: "bootstrap",
    targets: [...options.targets],
    provider: {
      type: "openai-compatible",
      preset: options.preset,
      status: providerStatus
    },
    codex,
    claude,
    warnings,
    pendingActions,
    modifiedFiles
  }, options.asJson);
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  if (process.argv.includes("--json")) {
    print({ ok: false, action: "bootstrap", error: message }, true);
  } else {
    process.stderr.write(`${message}\n`);
  }
  process.exit(1);
});
