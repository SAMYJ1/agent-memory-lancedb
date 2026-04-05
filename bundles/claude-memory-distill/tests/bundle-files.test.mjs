import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const bundleRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function read(relativePath) {
  return fs.readFileSync(path.join(bundleRoot, relativePath), "utf8");
}

test("Codex and Claude bundle files reference agent-memory runtime", () => {
  const codexSkill = fs.readFileSync(
    path.resolve(bundleRoot, "..", "codex-memory-distill", "skills", "memory-distill", "SKILL.md"),
    "utf8"
  );
  const claudeSkill = read("skills/memory-distill/SKILL.md");
  const claudeHook = read("hooks/hooks.json");

  assert.match(codexSkill, /agent-memory/);
  assert.match(codexSkill, /\.agents\/memory\/agent-memory\.json/);
  assert.match(claudeSkill, /agent-memory/);
  assert.match(claudeSkill, /\.agents\/memory\/agent-memory\.json/);
  assert.match(claudeHook, /memory-distill/);
});

test("Claude stop hook prioritizes shared agent-memory over local Claude memory", () => {
  const claudeSkill = read("skills/memory-distill/SKILL.md");
  const claudeHook = read("hooks/hooks.json");
  const claudeMarketplace = read(".claude-plugin/marketplace.json");

  assert.match(claudeHook, /shared `agent-memory` store/i);
  assert.match(claudeHook, /do not treat Claude(?: Code)? local|project memory/i);
  assert.match(claudeHook, /stable user preference/i);
  assert.match(claudeHook, /memory-distill:memory-distill/);
  assert.match(claudeSkill, /Do not use Claude(?: Code)? local|project memory/i);
  assert.match(claudeMarketplace, /"owner"\s*:/);
  assert.match(claudeMarketplace, /"plugins"\s*:\s*\[/);
  assert.match(claudeMarketplace, /"source"\s*:\s*"\.\/"/);
});
