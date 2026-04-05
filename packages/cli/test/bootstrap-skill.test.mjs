import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

test("bootstrap skill guides repo-local AI to use the setup script and verification flow", () => {
  const skillPath = path.join(repoRoot, "skills", "bootstrap-agent-memory", "SKILL.md");
  const skill = fs.readFileSync(skillPath, "utf8");

  assert.match(skill, /^---[\s\S]*name: bootstrap-agent-memory/m);
  assert.match(skill, /scripts\/bootstrap-agent-memory\.mjs/);
  assert.match(skill, /npm run setup:local|node scripts\/bootstrap-agent-memory\.mjs/);
  assert.match(skill, /AGENT_MEMORY_EMBEDDING_API_KEY/);
  assert.match(skill, /--preset gemini|--preset openai/);
});
