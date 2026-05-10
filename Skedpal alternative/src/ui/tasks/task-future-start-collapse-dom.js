import {
  TASK_FUTURE_START_COLLAPSE_LABEL,
  TASK_FUTURE_START_EXPAND_LABEL,
  TASK_FUTURE_START_SEPARATOR_TEST_ID,
  caretDownIconSvg,
  caretRightIconSvg
} from "../constants.js";
import { buildCollapsedAncestorChecker, buildParentMap } from "./tasks-render-helpers.js";
import { syncRenderedTasksViewSignature } from "./task-view-signature.js";

function getFutureStartSeparators(zoneId = "") {
  const documentRef = globalThis.document;
  if (!documentRef?.querySelectorAll) {return [];}
  return Array.from(documentRef.querySelectorAll(
    `[data-test-skedpal='${TASK_FUTURE_START_SEPARATOR_TEST_ID}'][data-toggle-future-start-collapse]`
  )).filter(
    (separator) => (separator.dataset?.toggleFutureStartCollapse || "") === zoneId
  );
}

function setFutureStartCardHidden(card, hidden, hasCollapsedAncestor) {
  if (!card?.dataset?.taskId) {return;}
  if (hidden) {
    if (card.dataset.taskFutureStartHidden === "true") {return;}
    if (card.hidden) {return;}
    card.hidden = true;
    card.setAttribute("aria-hidden", "true");
    card.classList.add("hidden");
    card.dataset.taskFutureStartHidden = "true";
    return;
  }
  if (card.dataset.taskFutureStartHidden !== "true") {return;}
  delete card.dataset.taskFutureStartHidden;
  if (hasCollapsedAncestor?.(card.dataset.taskId)) {
    card.dataset.taskCollapsedHidden = "true";
    return;
  }
  card.hidden = false;
  card.removeAttribute("aria-hidden");
  card.classList.remove("hidden");
}

function getFutureStartCards(separator) {
  const siblings = Array.from(separator.parentElement?.children || []);
  const startIndex = siblings.indexOf(separator);
  if (startIndex < 0) {return [];}
  return siblings
    .slice(startIndex + 1)
    .filter((node) => node?.dataset?.testSkedpal === "task-card" && node.dataset.taskId);
}

function buildSummaryElement(count) {
  const summary = globalThis.document.createElement("span");
  const taskCount = Math.max(1, Number(count) || 1);
  summary.className = "task-future-start-separator__summary";
  summary.setAttribute("data-test-skedpal", "task-future-start-separator-summary");
  summary.textContent = `${taskCount} task${taskCount === 1 ? "" : "s"}`;
  return summary;
}

function syncSeparatorContent(separator, collapsed) {
  const pill = separator.querySelector("[data-test-skedpal='task-future-start-separator-pill']");
  const icon = separator.querySelector("[data-test-skedpal='task-future-start-separator-icon']");
  if (!pill || !icon) {return;}
  const existingSummary = pill.querySelector("[data-test-skedpal='task-future-start-separator-summary']");
  if (collapsed && !existingSummary) {
    const summary = buildSummaryElement(separator.dataset?.futureTaskCount);
    pill.insertBefore(summary, icon);
  } else if (!collapsed && existingSummary) {
    existingSummary.remove();
  }
  icon.innerHTML = collapsed ? caretRightIconSvg : caretDownIconSvg;
}

function setFutureStartSeparatorExpanded(separator, expanded) {
  const collapsed = !expanded;
  const label = collapsed ? TASK_FUTURE_START_EXPAND_LABEL : TASK_FUTURE_START_COLLAPSE_LABEL;
  separator.classList.toggle("task-future-start-separator--collapsed", collapsed);
  separator.setAttribute("aria-expanded", expanded ? "true" : "false");
  separator.setAttribute("aria-label", label);
  syncSeparatorContent(separator, collapsed);
}

export function applyFutureStartCollapseDomState(state, zoneId = "") {
  const collapsed = state.collapsedFutureTaskZones?.has?.(zoneId) === true;
  const parentById = buildParentMap(state.tasksCache);
  const hasCollapsedAncestor = buildCollapsedAncestorChecker(parentById, state.collapsedTasks);
  getFutureStartSeparators(zoneId).forEach((separator) => {
    setFutureStartSeparatorExpanded(separator, !collapsed);
    getFutureStartCards(separator).forEach((card) => {
      setFutureStartCardHidden(card, collapsed, hasCollapsedAncestor);
    });
  });
  syncRenderedTasksViewSignature(state.tasksCache, state.tasksTimeMapsCache);
}
