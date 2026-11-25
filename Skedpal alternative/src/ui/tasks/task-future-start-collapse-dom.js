import { TASK_FUTURE_START_SEPARATOR_TEST_ID } from "../constants.js";
import { buildCollapsedAncestorChecker, buildParentMap } from "./tasks-render-helpers.js";
import { syncRenderedTasksViewSignature } from "./task-view-signature.js";
import { mountDeferredTaskCard } from "./task-card.js";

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
    if (card.hidden && card.dataset.taskCollapsedHidden !== "true") {return;}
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

export function applyFutureStartCollapseDomState(state, zoneId = "") {
  const collapsed = state.collapsedFutureTaskZones?.has?.(zoneId) === true;
  const parentById = buildParentMap(state.tasksCache);
  const hasCollapsedAncestor = buildCollapsedAncestorChecker(parentById, state.collapsedTasks);
  getFutureStartSeparators(zoneId).forEach((separator) => {
    separator.setAttribute("aria-expanded", collapsed ? "false" : "true");
    getFutureStartCards(separator).forEach((card) => {
      setFutureStartCardHidden(card, collapsed, hasCollapsedAncestor);
      mountDeferredTaskCard(card, state);
    });
  });
  syncRenderedTasksViewSignature(state.tasksCache, state.tasksTimeMapsCache);
}
