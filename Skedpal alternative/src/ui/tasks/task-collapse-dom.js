import { caretDownIconSvg, caretRightIconSvg } from "../constants.js";
import { buildParentMap, buildCollapsedAncestorChecker } from "./tasks-render-helpers.js";
import { syncRenderedTasksViewSignature } from "./task-view-signature.js";

function getTaskCards() {
  const cards = globalThis.document?.querySelectorAll?.("[data-test-skedpal='task-card'][data-task-id]") || [];
  return Array.from(cards);
}

function setCardCollapsedHidden(card, hidden) {
  if (!card) {return;}
  if (hidden) {
    if (card.dataset?.taskCollapsedHidden === "true") {return;}
    if (card.hidden) {return;}
    card.hidden = true;
    card.setAttribute?.("aria-hidden", "true");
    card.classList?.add?.("hidden");
    card.dataset.taskCollapsedHidden = "true";
    return;
  }
  if (card.dataset?.taskCollapsedHidden === "true") {
    card.hidden = false;
    card.removeAttribute?.("aria-hidden");
    card.classList?.remove?.("hidden");
    delete card.dataset.taskCollapsedHidden;
  }
}

function setTaskCollapseButtonExpanded(btn, expanded) {
  if (!btn) {return;}
  const expandedValue = expanded ? "true" : "false";
  if (btn.getAttribute?.("aria-expanded") === expandedValue) {return;}
  const tooltipText = expanded ? "Collapse subtasks" : "Expand subtasks";
  btn.setAttribute("aria-expanded", expandedValue);
  btn.setAttribute("aria-label", tooltipText);
  btn.setAttribute("data-skedpal-tooltip", tooltipText);
  btn.innerHTML = expanded ? caretDownIconSvg : caretRightIconSvg;
}

export function applyCollapsedTaskDomState(state) {
  const parentById = buildParentMap(state.tasksCache);
  const hasCollapsedAncestor = buildCollapsedAncestorChecker(parentById, state.collapsedTasks);
  getTaskCards().forEach((card) => {
    setCardCollapsedHidden(card, hasCollapsedAncestor(card.dataset.taskId));
    const btn = card.querySelector?.("[data-toggle-task-collapse]");
    if (btn) {
      setTaskCollapseButtonExpanded(btn, !state.collapsedTasks.has(card.dataset.taskId));
    }
  });
  syncRenderedTasksViewSignature(state.tasksCache, state.tasksTimeMapsCache);
}
