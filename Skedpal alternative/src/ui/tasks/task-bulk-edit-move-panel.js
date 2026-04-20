import { EIGHT, TWELVE, grammarSuccessIconSvg } from "../constants.js";
import { themeColors } from "../theme.js";
import { buildBulkEditMoveOptionDefs } from "./task-bulk-edit-move.js";

function normalizeBulkEditMoveSearchText(value = "") {
  return String(value)
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function getBulkEditMoveOptionIndent(label = "") {
  const matches = String(label).match(/^(--\s)+/);
  if (!matches) {return 0;}
  return matches[0].trim().split(/\s+/).length;
}

function getBulkEditMoveOptionLabel(label = "") {
  return String(label).replace(/^(--\s)+/, "");
}

export function getBulkEditMoveSummaryText(settings = {}, value = "") {
  const match = buildBulkEditMoveOptionDefs(settings).find((optionDef) => optionDef.value === value);
  return getBulkEditMoveOptionLabel(match?.label || "Keep");
}

function clearBulkEditMoveChildren(container) {
  if (!container) {return;}
  container.innerHTML = "";
  if (Array.isArray(container.children)) {
    container.children.length = 0;
  }
}

function buildBulkEditMoveOptionContent(label, testId, active = false) {
  const content = document.createElement("span");
  content.className = "flex w-full items-center justify-between gap-2";

  const text = document.createElement("span");
  text.className = "min-w-0 flex-1";
  text.textContent = label;
  text.setAttribute("data-test-skedpal", `${testId}-label`);
  content.appendChild(text);

  if (!active) {return content;}

  const check = document.createElement("span");
  check.className = "inline-flex shrink-0 items-center justify-center";
  check.setAttribute("aria-hidden", "true");
  check.setAttribute("data-test-skedpal", `${testId}-check`);
  check.style.color = themeColors.slate100;
  check.innerHTML = grammarSuccessIconSvg;
  content.appendChild(check);
  return content;
}

function syncBulkEditMoveEmptyState(emptyState, hasMatches) {
  if (!emptyState?.classList?.toggle) {return;}
  emptyState.classList.toggle("hidden", hasMatches);
}

function getBulkEditMoveOptionButtons(optionsWrap) {
  return Array.from(optionsWrap?.children || []);
}

function syncBulkEditMovePanelSelection(optionsWrap, currentValue = "") {
  getBulkEditMoveOptionButtons(optionsWrap).forEach((option) => {
    const isActive = (option.dataset?.moveValue || "") === currentValue;
    option.setAttribute?.("aria-pressed", isActive ? "true" : "false");
    option.style.borderColor = isActive ? themeColors.lime400 : "";
    option.style.backgroundColor = isActive ? `${themeColors.slate800}d9` : "";
  });
}

function createBulkEditMoveOption(optionDef, currentValue = "") {
  const option = document.createElement("button");
  const label = getBulkEditMoveOptionLabel(optionDef.label);
  const indentLevel = getBulkEditMoveOptionIndent(optionDef.label);
  const isActive = optionDef.value === currentValue;
  option.type = "button";
  option.className =
    "flex w-full items-center rounded-lg border border-transparent px-2 py-1 text-left text-xs text-slate-200 hover:border-lime-400";
  option.dataset.bulkEditMoveOption = "true";
  option.dataset.moveValue = optionDef.value;
  option.dataset.bulkEditMoveSearchText = label;
  option.setAttribute("data-bulk-edit-move-option", "true");
  option.setAttribute("data-move-value", optionDef.value);
  option.setAttribute("data-bulk-edit-move-search-text", label);
  option.setAttribute("data-test-skedpal", optionDef.testId);
  option.style.paddingLeft = `${EIGHT + indentLevel * TWELVE}px`;
  option.disabled = Boolean(optionDef.disabled);
  option.textContent = "";
  option.appendChild(buildBulkEditMoveOptionContent(label, optionDef.testId, isActive));
  if (optionDef.disabled) {
    option.style.opacity = "0.5";
    option.style.cursor = "not-allowed";
  }
  if (isActive) {
    option.setAttribute("aria-pressed", "true");
    option.style.borderColor = themeColors.lime400;
    option.style.backgroundColor = `${themeColors.slate800}d9`;
  }
  return option;
}

export function filterBulkEditMovePanel(refs = {}, rawQuery = "") {
  const optionsWrap = refs.optionsWrap;
  if (!optionsWrap) {return false;}
  const currentValue = refs.valueInput?.value || "";
  const query = normalizeBulkEditMoveSearchText(rawQuery);
  let hasMatches = false;
  getBulkEditMoveOptionButtons(optionsWrap).forEach((option) => {
    const optionValue = option.dataset?.moveValue || "";
    const haystack = normalizeBulkEditMoveSearchText(option.dataset?.bulkEditMoveSearchText || "");
    const isMatch =
      !query ||
      optionValue === "" ||
      (currentValue && optionValue === currentValue) ||
      haystack.includes(query);
    option.classList?.toggle?.("hidden", !isMatch);
    hasMatches = hasMatches || isMatch;
  });
  syncBulkEditMoveEmptyState(refs.emptyState, hasMatches);
  return true;
}

export function setBulkEditMovePanelValue(refs = {}, value = "") {
  if (refs.valueInput) {
    refs.valueInput.value = value || "";
  }
  syncBulkEditMovePanelSelection(refs.optionsWrap, refs.valueInput?.value || "");
  return filterBulkEditMovePanel(refs, refs.searchInput?.value || "");
}

export function renderBulkEditMovePanel(refs = {}, settings = {}) {
  if (!refs.valueInput || !refs.optionsWrap) {return false;}
  const currentValue = refs.valueInput.value || "";
  const optionDefs = buildBulkEditMoveOptionDefs(settings);
  clearBulkEditMoveChildren(refs.optionsWrap);
  optionDefs.forEach((optionDef) => {
    refs.optionsWrap.appendChild(createBulkEditMoveOption(optionDef, currentValue));
  });
  const hasCurrentValue = optionDefs.some((optionDef) => optionDef.value === currentValue);
  refs.valueInput.value = hasCurrentValue ? currentValue : "";
  syncBulkEditMovePanelSelection(refs.optionsWrap, refs.valueInput.value || "");
  return filterBulkEditMovePanel(refs, refs.searchInput?.value || "");
}
