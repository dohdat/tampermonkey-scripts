import { buildCollapsedAncestorChecker, buildParentMap } from "./tasks-render-helpers.js";
import { syncRenderedTasksViewSignature } from "./task-view-signature.js";
import { mountDeferredTaskCard } from "./task-card.js";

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

export function applyFutureStartCollapseDomState(state, toggle) {
  const zoneId = toggle?.dataset?.toggleFutureStartCollapse || "";
  const collapsed = state.collapsedFutureTaskZones?.has?.(zoneId) === true;
  toggle?.setAttribute("aria-expanded", collapsed ? "false" : "true");
  const listId = toggle?.getAttribute("aria-controls");
  const list = listId ? toggle.ownerDocument?.getElementById(listId) : null;
  const parentById = buildParentMap(state.tasksCache);
  const hasCollapsedAncestor = buildCollapsedAncestorChecker(parentById, state.collapsedTasks);
  Array.from(list?.children || []).forEach((card) => {
    if (card.dataset?.taskFutureStartGroup !== "true") {return;}
    setFutureStartCardHidden(card, collapsed, hasCollapsedAncestor);
    mountDeferredTaskCard(card, state);
  });
  syncRenderedTasksViewSignature(state.tasksCache, state.tasksTimeMapsCache);
}
