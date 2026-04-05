import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const execFileAsync = promisify(execFile);

test("local wrapper delegates to CLI version command", async () => {
  const wrapperPath = fileURLToPath(new URL("../../../scripts/agent-memory-local.mjs", import.meta.url));
  const { stdout } = await execFileAsync(process.execPath, [wrapperPath, "version", "--json"]);
  const output = JSON.parse(stdout.trim());
  assert.equal(output.ok, true);
  assert.equal(output.action, "version");
  assert.match(output.version, /^0\./);
});
