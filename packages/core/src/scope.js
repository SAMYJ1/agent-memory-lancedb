import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import path from "node:path";

function slugify(value) {
  return String(value || "project")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/--+/g, "-") || "project";
}

function findGitRoot(cwd) {
  try {
    return execFileSync("git", ["rev-parse", "--show-toplevel"], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"]
    }).trim();
  } catch {
    return path.resolve(cwd);
  }
}

export function deriveProjectScope(cwd = process.cwd()) {
  const rootDir = findGitRoot(cwd);
  const slug = slugify(path.basename(rootDir));
  const hash = createHash("sha256").update(rootDir).digest("hex").slice(0, 8);
  const key = `${slug}-${hash}`;

  return {
    scope: `project:${key}`,
    key,
    rootDir
  };
}

export function resolveScope(inputScope, cwd = process.cwd()) {
  if (inputScope && String(inputScope).trim()) {
    return String(inputScope).trim();
  }
  return deriveProjectScope(cwd).scope;
}
