import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const execFileAsync = promisify(execFile);
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const bootstrapPath = path.join(repoRoot, "scripts", "bootstrap-agent-memory.mjs");

function createFakeCodex(homeDir) {
  const fakeBin = path.join(homeDir, "fake-bin");
  const fakeCodexPath = path.join(fakeBin, "codex");
  fs.mkdirSync(fakeBin, { recursive: true });
  fs.writeFileSync(fakeCodexPath, `#!/usr/bin/env node
const readline = require("node:readline");

if (process.argv[2] !== "app-server" || process.argv[3] !== "--listen" || process.argv[4] !== "stdio://") {
  process.stderr.write("unsupported fake codex invocation\\n");
  process.exit(1);
}

const home = process.env.CODEX_HOME ? require("node:path").dirname(process.env.CODEX_HOME) : process.env.HOME;
const marketplacePath = require("node:path").join(home, ".agents", "plugins", "marketplace.json");
let installed = false;

const rl = readline.createInterface({ input: process.stdin });
rl.on("line", (line) => {
  const request = JSON.parse(line);
  if (request.method === "initialize") {
    process.stdout.write(JSON.stringify({
      id: request.id,
      result: {
        userAgent: "fake-codex/0.1.0",
        codexHome: require("node:path").join(home, ".codex"),
        platformFamily: "unix",
        platformOs: "macos"
      }
    }) + "\\n");
    return;
  }
  if (request.method === "plugin/install") {
    installed = true;
    process.stdout.write(JSON.stringify({
      id: request.id,
      result: {
        authPolicy: "ON_INSTALL",
        appsNeedingAuth: []
      }
    }) + "\\n");
    return;
  }
  if (request.method === "plugin/list") {
    process.stdout.write(JSON.stringify({
      id: request.id,
      result: {
        marketplaces: [
          {
            name: "local-codex",
            path: marketplacePath,
            interface: { displayName: "Local Codex Plugins" },
            plugins: [
              {
                id: "memory-distill@local-codex",
                name: "memory-distill",
                source: {
                  type: "local",
                  path: require("node:path").join(home, "plugins", "memory-distill")
                },
                installed,
                enabled: true,
                installPolicy: "AVAILABLE",
                authPolicy: "ON_INSTALL"
              }
            ]
          }
        ],
        marketplaceLoadErrors: [],
        remoteSyncError: null,
        featuredPluginIds: []
      }
    }) + "\\n");
    return;
  }
  process.stdout.write(JSON.stringify({ id: request.id, result: {} }) + "\\n");
});
`, "utf8");
  fs.chmodSync(fakeCodexPath, 0o755);
  return fakeBin;
}

function createFakeClaude(homeDir, options = {}) {
  const fakeBin = path.join(homeDir, "fake-bin");
  const fakeClaudePath = path.join(fakeBin, "claude");
  const validateExitCode = options.validateExitCode ?? 0;
  const listStatus = options.listStatus || "enabled";
  const validateOutput = options.validateOutput
    || "Validating marketplace manifest: /fake/.claude-plugin/marketplace.json\n\n✔ Validation passed with warnings\n";
  const statePath = path.join(homeDir, "fake-claude-state.json");
  fs.writeFileSync(statePath, JSON.stringify({
    marketplaceAdded: Boolean(options.marketplaceAdded),
    installed: Boolean(options.installed)
  }), "utf8");

  fs.mkdirSync(fakeBin, { recursive: true });
  fs.writeFileSync(fakeClaudePath, `#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
const args = process.argv.slice(2);
const statePath = ${JSON.stringify(statePath)};
const state = JSON.parse(fs.readFileSync(statePath, "utf8"));

function save() {
  fs.writeFileSync(statePath, JSON.stringify(state), "utf8");
}

if (args[0] !== "plugins") {
  process.stderr.write("unsupported fake claude invocation\\n");
  process.exit(1);
}
if (args[1] === "validate") {
  process.stdout.write(${JSON.stringify(validateOutput)});
  process.exit(${JSON.stringify(validateExitCode)});
}
if (args[1] === "marketplace" && args[2] === "add") {
  state.marketplaceAdded = true;
  save();
  process.stdout.write("Adding marketplace...\\n✔ Successfully added marketplace: memory-distill (declared in user settings)\\n");
  process.exit(0);
}
if (args[1] === "install") {
  if (!state.marketplaceAdded) {
    process.stdout.write("Installing plugin \\"memory-distill@memory-distill\\"...\\n");
    process.stderr.write("✘ Failed to install plugin \\"memory-distill@memory-distill\\": Plugin \\"memory-distill\\" not found in marketplace \\"memory-distill\\"\\n");
    process.exit(1);
  }
  state.installed = true;
  save();
  process.stdout.write("Installing plugin \\"memory-distill@memory-distill\\"...\\n✔ Successfully installed plugin: memory-distill@memory-distill (scope: user)\\n");
  process.exit(0);
}
if (args[1] === "list") {
  let output = "Installed plugins:\\n\\n";
  if (state.installed) {
    output += ${JSON.stringify(`  ❯ memory-distill@memory-distill
    Version: 0.1.0
    Scope: project
    Status: ✔ enabled
`)};
  } else if (${JSON.stringify(listStatus)} === "failed") {
    output += ${JSON.stringify(`  ❯ memory-distill@memory-distill
    Version: 0.1.0
    Scope: project
    Status: ✘ failed to load
    Error: Plugin memory-distill not found in marketplace memory-distill
`)};
  }
  process.stdout.write(output);
  process.exit(0);
}
process.stderr.write("unsupported fake claude plugins command\\n");
process.exit(1);
`, "utf8");
  fs.chmodSync(fakeClaudePath, 0o755);
  return fakeBin;
}

test("bootstrap writes a neutral openai-compatible config and reports pending verification without an API key", async () => {
  const homeDir = fs.mkdtempSync(path.join(os.tmpdir(), "agent-memory-bootstrap-neutral-"));
  const env = {
    ...process.env,
    HOME: homeDir,
    PATH: process.env.PATH || ""
  };
  delete env.AGENT_MEMORY_EMBEDDING_API_KEY;

  const { stdout } = await execFileAsync(process.execPath, [bootstrapPath, "--json"], {
    cwd: repoRoot,
    env
  });

  const output = JSON.parse(stdout.trim());
  assert.equal(output.ok, true);
  assert.equal(output.action, "bootstrap");
  assert.equal(output.provider.preset, "neutral");
  assert.match(output.provider.status, /pending/i);
  assert.ok(output.warnings.some((warning) => /AGENT_MEMORY_EMBEDDING_API_KEY/.test(warning)));

  const configPath = path.join(homeDir, ".agents", "memory", "agent-memory.json");
  const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
  assert.equal(config.embedding.provider, "openai-compatible");
  assert.equal(config.embedding.apiKey, "${AGENT_MEMORY_EMBEDDING_API_KEY}");
  assert.equal(config.embedding.baseURL, "");
  assert.equal(config.embedding.model, "");
  assert.deepEqual(config.embedding.queryOptions, {});
  assert.deepEqual(config.embedding.documentOptions, {});
});

test("bootstrap gemini preset writes query/document options and codex/claude config", async () => {
  const homeDir = fs.mkdtempSync(path.join(os.tmpdir(), "agent-memory-bootstrap-gemini-"));
  const fakeBin = createFakeCodex(homeDir);
  createFakeClaude(homeDir);
  const env = {
    ...process.env,
    HOME: homeDir,
    PATH: `${fakeBin}:${path.join(homeDir, ".local", "bin")}:${process.env.PATH || ""}`,
    AGENT_MEMORY_EMBEDDING_API_KEY: "test-key"
  };

  const { stdout } = await execFileAsync(process.execPath, [bootstrapPath, "--preset", "gemini", "--json"], {
    cwd: repoRoot,
    env
  });

  const output = JSON.parse(stdout.trim());
  assert.equal(output.ok, true);
  assert.equal(output.provider.preset, "gemini");
  assert.match(output.provider.status, /configured|verified|ready/i);
  assert.equal(output.codex.pluginId, "memory-distill@local-codex");
  assert.equal(output.codex.status, "installed");
  assert.equal(output.claude.pluginId, "memory-distill@memory-distill");
  assert.equal(output.claude.status, "enabled");
  assert.equal(output.claude.validation, "passed");

  const config = JSON.parse(fs.readFileSync(path.join(homeDir, ".agents", "memory", "agent-memory.json"), "utf8"));
  assert.equal(config.embedding.provider, "openai-compatible");
  assert.equal(config.embedding.baseURL, "https://generativelanguage.googleapis.com/v1beta/openai");
  assert.equal(config.embedding.model, "gemini-embedding-001");
  assert.deepEqual(config.embedding.queryOptions, {});
  assert.deepEqual(config.embedding.documentOptions, {});

  const codexConfig = fs.readFileSync(path.join(homeDir, ".codex", "config.toml"), "utf8");
  assert.match(codexConfig, /\[plugins\."memory-distill@local-codex"\]/);
  assert.match(codexConfig, /enabled = true/);
  assert.match(codexConfig, /\[features\][\s\S]*codex_hooks = true/);

  const codexHooks = JSON.parse(fs.readFileSync(path.join(homeDir, ".codex", "hooks.json"), "utf8"));
  assert.deepEqual(codexHooks, {
    hooks: {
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
  });

  const marketplace = JSON.parse(
    fs.readFileSync(path.join(homeDir, ".codex", ".agents", "plugins", "marketplace.json"), "utf8")
  );
  assert.equal(marketplace.plugins.length, 1);
  assert.equal(marketplace.plugins[0].name, "memory-distill");
  assert.equal(marketplace.plugins[0].source.source, "local");
  assert.equal(marketplace.plugins[0].source.path, "./plugins/memory-distill");
  assert.equal(marketplace.plugins[0].policy.installation, "AVAILABLE");
  assert.equal(marketplace.plugins[0].policy.authentication, "ON_INSTALL");
  assert.equal(marketplace.plugins[0].category, "Productivity");

  assert.equal(
    fs.readlinkSync(path.join(homeDir, ".agents", "plugins", "marketplace.json")),
    path.join(homeDir, ".codex", ".agents", "plugins", "marketplace.json")
  );
  assert.equal(
    fs.readlinkSync(path.join(homeDir, "plugins", "memory-distill")),
    path.join(homeDir, ".codex", "plugins", "memory-distill")
  );

  const claudeSettings = JSON.parse(fs.readFileSync(path.join(homeDir, ".claude", "settings.json"), "utf8"));
  assert.equal(claudeSettings.enabledPlugins["memory-distill@memory-distill"], true);
  assert.equal(
    claudeSettings.extraKnownMarketplaces["memory-distill"].source.path,
    path.join(homeDir, ".claude", "plugins", "marketplaces", "memory-distill")
  );
});

test("bootstrap reports claude plugin validation failures in machine-readable status", async () => {
  const homeDir = fs.mkdtempSync(path.join(os.tmpdir(), "agent-memory-bootstrap-claude-failed-"));
  const fakeBin = createFakeCodex(homeDir);
  createFakeClaude(homeDir, {
    validateExitCode: 1,
    validateOutput: "✘ Validation failed\n",
    listStatus: "failed",
    marketplaceAdded: true,
    installed: false
  });
  const env = {
    ...process.env,
    HOME: homeDir,
    PATH: `${fakeBin}:${path.join(homeDir, ".local", "bin")}:${process.env.PATH || ""}`,
    AGENT_MEMORY_EMBEDDING_API_KEY: "test-key"
  };

  const { stdout } = await execFileAsync(process.execPath, [bootstrapPath, "--preset", "gemini", "--json"], {
    cwd: repoRoot,
    env
  });

  const output = JSON.parse(stdout.trim());
  assert.equal(output.ok, true);
  assert.equal(output.claude.pluginId, "memory-distill@memory-distill");
  assert.equal(output.claude.status, "failed");
  assert.equal(output.claude.validation, "failed");
  assert.ok(output.warnings.some((warning) => /Claude plugin validation failed/i.test(warning)));
  assert.ok(output.pendingActions.some((action) => /claude plugins validate/i.test(action)));
});

test("bootstrap preserves unrelated global codex hooks while adding memory-distill stop hook", async () => {
  const homeDir = fs.mkdtempSync(path.join(os.tmpdir(), "agent-memory-bootstrap-codex-hooks-"));
  const fakeBin = createFakeCodex(homeDir);
  createFakeClaude(homeDir);
  const env = {
    ...process.env,
    HOME: homeDir,
    PATH: `${fakeBin}:${path.join(homeDir, ".local", "bin")}:${process.env.PATH || ""}`,
    AGENT_MEMORY_EMBEDDING_API_KEY: "test-key"
  };

  const hooksPath = path.join(homeDir, ".codex", "hooks.json");
  fs.mkdirSync(path.dirname(hooksPath), { recursive: true });
  fs.writeFileSync(hooksPath, JSON.stringify({
    hooks: {
      PostToolUse: [
        {
          matcher: "Write|Edit",
          hooks: [
            {
              type: "command",
              command: "./scripts/post_write_figma_parity_check.sh"
            }
          ]
        }
      ]
    }
  }, null, 2));

  await execFileAsync(process.execPath, [bootstrapPath, "--preset", "gemini", "--json"], {
    cwd: repoRoot,
    env
  });

  const codexHooks = JSON.parse(fs.readFileSync(hooksPath, "utf8"));
  assert.deepEqual(codexHooks.hooks.PostToolUse, [
    {
      matcher: "Write|Edit",
      hooks: [
        {
          type: "command",
          command: "./scripts/post_write_figma_parity_check.sh"
        }
      ]
    }
  ]);
  assert.deepEqual(codexHooks.hooks.Stop, [
    {
      hooks: [
        {
          type: "command",
          command: "node \"${CODEX_HOME:-$HOME/.codex}/plugins/memory-distill/hooks/stop-memory-distill.mjs\""
        }
      ]
    }
  ]);
});

test("bootstrap preserves an existing embedding endpoint config on rerun", async () => {
  const homeDir = fs.mkdtempSync(path.join(os.tmpdir(), "agent-memory-bootstrap-merge-"));
  const env = {
    ...process.env,
    HOME: homeDir,
    PATH: `${path.join(homeDir, ".local", "bin")}:${process.env.PATH || ""}`,
    AGENT_MEMORY_EMBEDDING_API_KEY: "test-key"
  };

  const configPath = path.join(homeDir, ".agents", "memory", "agent-memory.json");
  fs.mkdirSync(path.dirname(configPath), { recursive: true });
  fs.writeFileSync(configPath, JSON.stringify({
    storage: {
      driver: "lancedb",
      path: "${HOME}/.agents/memory/custom-db"
    },
    embedding: {
      provider: "openai-compatible",
      apiKey: "${AGENT_MEMORY_EMBEDDING_API_KEY}",
      baseURL: "https://custom.example.com/v1",
      model: "custom-embedding-model",
      dimensions: 1536,
      queryOptions: {
        input_type: "query"
      },
      documentOptions: {
        input_type: "document"
      }
    },
    defaults: {
      recallLimit: 7,
      importance: 0.9
    }
  }, null, 2));

  await execFileAsync(process.execPath, [bootstrapPath, "--preset", "gemini", "--json"], {
    cwd: repoRoot,
    env
  });

  const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
  assert.equal(config.storage.path, "${HOME}/.agents/memory/custom-db");
  assert.equal(config.embedding.baseURL, "https://custom.example.com/v1");
  assert.equal(config.embedding.model, "custom-embedding-model");
  assert.equal(config.embedding.dimensions, 1536);
  assert.deepEqual(config.embedding.queryOptions, { input_type: "query" });
  assert.deepEqual(config.embedding.documentOptions, { input_type: "document" });
  assert.equal(config.defaults.recallLimit, 7);
  assert.equal(config.defaults.importance, 0.9);
});
