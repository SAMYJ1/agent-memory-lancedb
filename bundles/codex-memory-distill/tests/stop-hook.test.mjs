import test from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

function writeTranscript(messages) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "codex-memory-hook-"));
  const transcriptPath = path.join(dir, "transcript.jsonl");
  const lines = messages.map((message) => JSON.stringify({
    type: "response_item",
    payload: {
      type: "message",
      role: message.role,
      content: [{ type: "text", text: message.text }]
    }
  }));
  fs.writeFileSync(transcriptPath, `${lines.join("\n")}\n`, "utf8");
  return transcriptPath;
}

test("Codex stop hook blocks only on durable memory-worthy context", async () => {
  const scriptPath = fileURLToPath(new URL("../hooks/stop-memory-distill.mjs", import.meta.url));
  const transcriptPath = writeTranscript([
    { role: "user", text: "以后默认使用中文，而且回答尽量简洁。" },
    { role: "assistant", text: "我会默认使用中文并保持简洁。" }
  ]);

  const run = spawnSync(process.execPath, [scriptPath], {
    input: JSON.stringify({
      transcript_path: transcriptPath,
      last_assistant_message: "我会默认使用中文并保持简洁。"
    }),
    encoding: "utf8"
  });
  assert.equal(run.status, 0, run.stderr);

  const output = JSON.parse(run.stdout.trim());
  assert.equal(output.decision, "block");
  assert.match(output.reason, /memory-distill/);
  assert.match(output.reason, /durable context/i);
});

test("Codex stop hook does not re-block after a hook prompt was already injected for the turn", async () => {
  const scriptPath = fileURLToPath(new URL("../hooks/stop-memory-distill.mjs", import.meta.url));
  const transcriptPath = writeTranscript([
    { role: "user", text: "以后默认使用中文，而且回答尽量简洁。" },
    { role: "assistant", text: "已记住，后续我会默认用中文并尽量简洁回复。" },
    {
      role: "user",
      text: "<hook_prompt hook_run_id=\"stop:0:/Users/example/.codex/hooks.json\">Use `memory-distill` only if this turn created durable context. 以后默认使用中文，而且回答尽量简洁。</hook_prompt>"
    },
    { role: "assistant", text: "已按该偏好处理并写入长期记忆。" }
  ]);

  const run = spawnSync(process.execPath, [scriptPath], {
    input: JSON.stringify({
      transcript_path: transcriptPath,
      last_assistant_message: "已按该偏好处理并写入长期记忆。"
    }),
    encoding: "utf8"
  });
  assert.equal(run.status, 0, run.stderr);

  const output = JSON.parse(run.stdout.trim());
  assert.equal(output.continue, true);
  assert.equal(output.decision, undefined);
});
