import test from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import { execFileSync } from "node:child_process";

import { deriveProjectScope } from "../src/scope.js";

function makeGitRepo(prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  execFileSync("git", ["init"], { cwd: dir, stdio: "ignore" });
  fs.writeFileSync(path.join(dir, "README.md"), "# test\n", "utf8");
  execFileSync("git", ["add", "README.md"], { cwd: dir, stdio: "ignore" });
  execFileSync("git", ["commit", "-m", "init"], {
    cwd: dir,
    stdio: "ignore",
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "Test",
      GIT_AUTHOR_EMAIL: "test@example.com",
      GIT_COMMITTER_NAME: "Test",
      GIT_COMMITTER_EMAIL: "test@example.com"
    }
  });
  return dir;
}

test("deriveProjectScope is stable within the same git repo", () => {
  const repo = makeGitRepo("agent-memory-scope-");
  const nested = path.join(repo, "nested", "dir");
  fs.mkdirSync(nested, { recursive: true });
  const resolvedRepo = fs.realpathSync(repo);

  const rootScope = deriveProjectScope(repo);
  const nestedScope = deriveProjectScope(nested);

  assert.equal(rootScope.scope, nestedScope.scope);
  assert.equal(rootScope.rootDir, resolvedRepo);
  assert.equal(nestedScope.rootDir, resolvedRepo);
  assert.match(rootScope.scope, /^project:[a-z0-9-]+-[a-f0-9]{8}$/);
});

test("deriveProjectScope differentiates same-name repos at different paths", () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "agent-memory-parent-"));
  const repoA = path.join(base, "demo");
  const repoBParent = path.join(base, "other");
  const repoB = path.join(repoBParent, "demo");
  fs.mkdirSync(repoA, { recursive: true });
  fs.mkdirSync(repoB, { recursive: true });

  execFileSync("git", ["init"], { cwd: repoA, stdio: "ignore" });
  execFileSync("git", ["init"], { cwd: repoB, stdio: "ignore" });

  const scopeA = deriveProjectScope(repoA);
  const scopeB = deriveProjectScope(repoB);

  assert.notEqual(scopeA.scope, scopeB.scope);
  assert.match(scopeA.scope, /^project:demo-[a-f0-9]{8}$/);
  assert.match(scopeB.scope, /^project:demo-[a-f0-9]{8}$/);
});
