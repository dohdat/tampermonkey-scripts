import { state } from "../state/page-state.js";
import { DEFAULT_FIX_GRAMMAR_PROMPT, TASK_NOTES_GRAMMAR } from "../constants.js";
import { parseChecklistTitleItem } from "./task-checklist-title.js";

export function isGrammarFixEnabled(settings = state.settingsCache) {
  return settings?.fixGrammarEnabled === true;
}

export function resolveFixGrammarPrompt(value) {
  const prompt = typeof value === "string" ? value.trim() : "";
  return prompt || DEFAULT_FIX_GRAMMAR_PROMPT;
}

export function splitTaskTitleGrammarNotes(notes) {
  const checklist = [];
  const context = [];
  for (const line of (typeof notes === "string" ? notes : "").split(/\r?\n/)) {
    const item = parseChecklistTitleItem(line);
    if (item) {checklist.push(item.text);}
    else {context.push(line);}
  }
  return { checklist, context: context.join("\n").replace(/\n{3,}/g, "\n\n").trim() };
}

function getTitleDetailWords(text) {
  return text.toLowerCase().match(/[\p{L}\p{M}\p{N}]{4,}/gu) || [];
}

function isSingleLetterRevision(source, revised) {
  const [shorter, longer] = source.length <= revised.length ? [source, revised] : [revised, source];
  if (longer.length - shorter.length > 1) {return false;}
  let offset = 0;
  while (offset < shorter.length && shorter[offset] === longer[offset]) {offset += 1;}
  if (shorter.length !== longer.length) {return shorter.slice(offset) === longer.slice(offset + 1);}
  return shorter.slice(offset + 1) === longer.slice(offset + 1);
}

function addsChecklistDetails(original, revised, checklist, context) {
  if (!checklist.length) {return false;}
  const originalWords = getTitleDetailWords(original);
  const knownWords = new Set([...originalWords, ...getTitleDetailWords(context)]);
  const checklistWords = new Set(getTitleDetailWords(checklist.join(" ")));
  return getTitleDetailWords(revised).some((word) => checklistWords.has(word) && !knownWords.has(word) &&
    !originalWords.some((originalWord) => isSingleLetterRevision(originalWord, word)));
}

export function preserveTaskTitleRewrite(original, revised, { checklist = [], context = "" } = {}) {
  if (/^(?:get|obtain)\b/iu.test(original.trim()) && /^(?:buy|purchase|shop)\b/iu.test(revised)) {return original;}
  const prep = original.trim().match(/^prep\b/iu)?.[0];
  const compact = prep ? revised.replace(/^prepare\b/iu, prep) : revised;
  if (addsChecklistDetails(original, compact, checklist, context)) {return original;}
  const withoutArticles = (title) => title.replace(/\bthe\s+/giu, "");
  return prep && compact.length > original.length && withoutArticles(compact) === withoutArticles(original) ? original : compact;
}

export function setGrammarButtonEnabled(button, enabled) {
  if (!button) {return;}
  button.hidden = !enabled;
  button.classList?.toggle?.("hidden", !enabled);
  if (!enabled) {
    button.disabled = true;
    return;
  }
  if (button.dataset?.loading !== "true") {
    button.disabled = false;
  }
}

export function syncTaskGrammarFeature(settings = state.settingsCache, root = document) {
  const enabled = isGrammarFixEnabled(settings);
  root?.querySelectorAll?.(
    "[data-test-skedpal='task-title-grammar-btn'], [data-test-skedpal='task-title-inline-grammar-btn'], [data-add-task-grammar-button], [data-test-skedpal='task-bulk-edit-fix-grammar'], " +
      `[data-test-skedpal='${TASK_NOTES_GRAMMAR.buttonTestId}']`
  )?.forEach((button) => setGrammarButtonEnabled(button, enabled));
  return enabled;
}
