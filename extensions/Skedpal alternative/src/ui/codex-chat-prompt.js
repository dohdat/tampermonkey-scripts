const ACTION_FIRST_PATTERN = /\b(add|archive|change|complete|create|delete|edit|move|remove|rename|reschedule|schedule|set|update)\b/i;
const SKEDPAL_TARGET_PATTERN = /\b(section|subsection|task|tasks|priority|priorities|repeat|duration|timemap|time map|deadline|start)\b/i;

export function isCodexActionFirstPrompt(prompt = "") {
  const text = String(prompt || "").trim();
  return ACTION_FIRST_PATTERN.test(text) && SKEDPAL_TARGET_PATTERN.test(text);
}
