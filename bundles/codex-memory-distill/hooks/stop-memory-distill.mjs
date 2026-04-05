#!/usr/bin/env node

import fs from "node:fs";

const RULE_PATTERNS = [
  /以后默认/,
  /默认用/,
  /始终/,
  /统一/,
  /约定/,
  /规则/,
  /记住/,
  /长期记忆/,
  /默认使用中文/,
  /尽量简洁/
];
const DEBUG_USER_PATTERN = /(无法|不可达|报错|问题|原因|排查|修复|恢复|访问|失败|bug)/i;
const DEBUG_ASSISTANT_PATTERN = /(根因|原因已经定位|结论|验证结果|修复完成|恢复访问)/i;
const EXPLICIT_MEMORY_PATTERN = /(记住|长期记忆|agent-memory|remember)/i;

function readStdin() {
  return fs.readFileSync(0, "utf8");
}

function normalizeText(value) {
  return String(value || "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/`/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function extractTextParts(content) {
  if (!Array.isArray(content)) return [];
  return content
    .filter((item) => item && typeof item === "object" && typeof item.text === "string")
    .map((item) => item.text);
}

function isHookPromptText(text) {
  return /^<hook_prompt\b[^>]*>[\s\S]*<\/hook_prompt>$/.test(String(text || "").trim());
}

function parseTranscript(transcriptPath) {
  if (!transcriptPath || !fs.existsSync(transcriptPath)) return [];
  const lines = fs.readFileSync(transcriptPath, "utf8").split("\n").filter(Boolean);
  const messages = [];
  for (const line of lines) {
    try {
      const entry = JSON.parse(line);
      if (entry?.type === "response_item" && entry?.payload?.type === "message") {
        const rawText = extractTextParts(entry.payload.content).join("\n");
        const text = normalizeText(rawText);
        if (text) {
          messages.push({
            role: entry.payload.role,
            text,
            isHookPrompt: entry.payload.role === "user" && isHookPromptText(rawText)
          });
        }
      }
    } catch {
      // ignore malformed lines
    }
  }
  return messages;
}

function buildReason(candidate) {
  return `Use \`memory-distill\` only if this turn created durable context. ${candidate}`;
}

function reply(payload) {
  process.stdout.write(`${JSON.stringify(payload)}\n`);
}

try {
  const input = JSON.parse(readStdin() || "{}");
  const messages = parseTranscript(input.transcript_path);
  const hasPriorHookPrompt = messages.some((message) => message.isHookPrompt);
  const userTexts = messages.filter((message) => message.role === "user").map((message) => message.text);
  const assistantText = normalizeText(input.last_assistant_message || "");

  if (hasPriorHookPrompt) {
    reply({ continue: true });
    process.exit(0);
  }

  const candidate =
    userTexts.find((text) => RULE_PATTERNS.some((pattern) => pattern.test(text))) ||
    (userTexts.some((text) => EXPLICIT_MEMORY_PATTERN.test(text)) && assistantText) ||
    (userTexts.some((text) => DEBUG_USER_PATTERN.test(text)) && DEBUG_ASSISTANT_PATTERN.test(assistantText) && assistantText);

  if (!candidate) {
    reply({ continue: true });
  } else {
    reply({
      decision: "block",
      reason: buildReason(normalizeText(candidate))
    });
  }
} catch (error) {
  reply({
    continue: true,
    error: error instanceof Error ? error.message : String(error)
  });
}
