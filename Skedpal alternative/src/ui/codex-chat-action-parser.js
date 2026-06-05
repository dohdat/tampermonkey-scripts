import {
  CODEX_CHATBOT_ACTIONS_CLOSE_TAG,
  CODEX_CHATBOT_ACTIONS_OPEN_TAG
} from "./constants.js";

function normalizeParsedActions(actions) {
  if (!Array.isArray(actions)) {return [];}
  return actions.filter((action) => action && typeof action === "object");
}

export function parseCodexChatActions(text = "") {
  const raw = String(text || "");
  const openIndex = raw.indexOf(CODEX_CHATBOT_ACTIONS_OPEN_TAG);
  const closeIndex = raw.indexOf(CODEX_CHATBOT_ACTIONS_CLOSE_TAG);
  if (openIndex < 0 || closeIndex <= openIndex) {
    return { reply: raw.trim(), actions: [] };
  }
  const before = raw.slice(0, openIndex);
  const actionText = raw.slice(openIndex + CODEX_CHATBOT_ACTIONS_OPEN_TAG.length, closeIndex);
  const after = raw.slice(closeIndex + CODEX_CHATBOT_ACTIONS_CLOSE_TAG.length);
  let parsed = [];
  try {
    const json = JSON.parse(actionText.trim());
    parsed = Array.isArray(json) ? json : json?.actions;
  } catch {
    parsed = [];
  }
  return {
    reply: `${before}${after}`.trim(),
    actions: normalizeParsedActions(parsed)
  };
}

export function formatCodexActionSummary(summary = {}) {
  const applied = summary.applied || [];
  const skipped = summary.skipped || [];
  const lines = [];
  if (applied.length) {
    lines.push(`Applied: ${applied.join(" ")}`);
  }
  if (skipped.length) {
    lines.push(`Skipped: ${skipped.join(" ")}`);
  }
  return lines.join("\n");
}
