import {
  TASK_DROP_SETTLE_CLASS,
  TASK_DROP_SETTLE_HIGHLIGHT_MS
} from "../constants.js";

const TASK_DROP_SETTLE_ATTR = "data-task-drop-settle";
const settleTimersByTaskId = new Map();

function getTaskCards(taskIds) {
  const idSet = new Set((taskIds || []).filter(Boolean));
  if (!idSet.size) {return [];}
  return [...(globalThis.document?.querySelectorAll?.("[data-task-id]") || [])]
    .filter((node) => idSet.has(node?.dataset?.taskId || ""));
}

function clearTaskDropSettleHighlight(taskId) {
  if (!taskId) {return;}
  const timerId = settleTimersByTaskId.get(taskId);
  if (timerId) {
    globalThis.clearTimeout?.(timerId);
    settleTimersByTaskId.delete(taskId);
  }
  getTaskCards([taskId]).forEach((card) => {
    card.classList?.remove?.(TASK_DROP_SETTLE_CLASS);
    card.removeAttribute?.(TASK_DROP_SETTLE_ATTR);
  });
}

export function clearTaskDropSettleHighlights() {
  [...settleTimersByTaskId.keys()].forEach(clearTaskDropSettleHighlight);
  [...(globalThis.document?.querySelectorAll?.(`[${TASK_DROP_SETTLE_ATTR}]`) || [])]
    .forEach((card) => {
      card.classList?.remove?.(TASK_DROP_SETTLE_CLASS);
      card.removeAttribute?.(TASK_DROP_SETTLE_ATTR);
    });
}

export function flashTaskDropSettle(taskIds) {
  const ids = [...new Set((taskIds || []).filter(Boolean))];
  if (!ids.length) {return;}
  ids.forEach(clearTaskDropSettleHighlight);
  const cards = getTaskCards(ids);
  cards.forEach((card) => {
    card.classList?.add?.(TASK_DROP_SETTLE_CLASS);
    card.setAttribute?.(TASK_DROP_SETTLE_ATTR, "true");
  });
  ids.forEach((taskId) => {
    const timerId = globalThis.setTimeout?.(
      () => clearTaskDropSettleHighlight(taskId),
      TASK_DROP_SETTLE_HIGHLIGHT_MS
    );
    if (timerId) {
      settleTimersByTaskId.set(taskId, timerId);
    }
  });
}
