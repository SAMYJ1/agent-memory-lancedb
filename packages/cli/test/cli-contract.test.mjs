import test from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import http from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const execFileAsync = promisify(execFile);

function withServer(handler) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(handler);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("failed to bind test server"));
        return;
      }
      resolve({
        url: `http://127.0.0.1:${address.port}/v1`,
        close: () => new Promise((done) => server.close(done))
      });
    });
  });
}

test("CLI store and recall return stable JSON envelopes", async () => {
  const server = await withServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      const payload = JSON.parse(body);
      const texts = Array.isArray(payload.input) ? payload.input : [payload.input];
      const data = texts.map((text) => {
        const seed = String(text).length;
        return {
          embedding: [seed / 100, 0.5, 0.25]
        };
      });
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ data }));
    });
  });

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "agent-memory-cli-"));
  const configPath = path.join(tempDir, "agent-memory.json");
  const dbPath = path.join(tempDir, "db");
  fs.writeFileSync(configPath, JSON.stringify({
    storage: {
      driver: "lancedb",
      path: dbPath
    },
    embedding: {
      provider: "openai-compatible",
      apiKey: "test-key",
      baseURL: server.url,
      model: "text-embedding-test",
      dimensions: 3,
      queryOptions: {
        encoding_format: "float"
      },
      documentOptions: {
        input_type: "search_document"
      }
    },
    defaults: {
      recallLimit: 5,
      importance: 0.8
    }
  }, null, 2));

  try {
    const cliPath = fileURLToPath(new URL("../src/cli.js", import.meta.url));
    const storeRun = await execFileAsync(process.execPath, [
      cliPath,
      "--config",
      configPath,
      "store",
      "--text",
      "User prefers concise Chinese responses.",
      "--kind",
      "preference",
      "--scope",
      "global",
      "--json"
    ], { cwd: tempDir });

    const stored = JSON.parse(storeRun.stdout.trim());
    assert.equal(stored.ok, true);
    assert.equal(stored.action, "created");
    assert.equal(stored.item.scope, "global");
    assert.equal(stored.item.kind, "preference");

    const recallRun = await execFileAsync(process.execPath, [
      cliPath,
      "--config",
      configPath,
      "recall",
      "concise Chinese",
      "--scope",
      "global",
      "--json"
    ], { cwd: tempDir });

    const recalled = JSON.parse(recallRun.stdout.trim());
    assert.equal(recalled.ok, true);
    assert.equal(recalled.action, "recall");
    assert.equal(recalled.query, "concise Chinese");
    assert.equal(recalled.count, 1);
    assert.equal(recalled.items[0].text, "User prefers concise Chinese responses.");
  } finally {
    await server.close();
  }
});
