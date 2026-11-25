import { mountTaskViewportRow, syncTaskViewportRow } from "./task-viewport-rows.js";

const slots = new WeakMap();

export function registerTaskTitleActions(slot, build) {
  slots.set(slot, build);
}

export function mountTaskTitleActions(card) {
  mountTaskViewportRow(card);
  const slot = card?.querySelector?.('[data-test-skedpal="task-title-actions"]');
  const build = slots.get(slot);
  if (!build || slot.querySelector('[data-test-skedpal="task-title-hover-actions"]')) {return;}
  slot.appendChild(build());
}

function findTaskHeader(node) {
  return node?.closest?.('[data-test-skedpal="task-title-row"]');
}

export function releaseInactiveTaskTitleActions(header) {
  if (!header || header.matches?.(":hover, :focus-within, .task-actions-menu-open") ||
      header.closest?.('[data-test-skedpal="task-card"]')?.matches?.(":focus-within")) {return;}
  const slot = header.querySelector?.('[data-test-skedpal="task-title-actions"]');
  if (slots.has(slot)) {
    slot.querySelector('[data-test-skedpal="task-title-hover-actions"]')?.remove();
  }
}

export function initTaskTitleActions(root = document) {
  function handleTitleEntry(event) {
    const card = event.target?.closest?.('[data-test-skedpal="task-card"]');
    if (!card) {return;}
    if (event.type === "focusin") {
      mountTaskTitleActions(card);
      return;
    }
    const header = findTaskHeader(event.target);
    if (header && !header.contains(event.relatedTarget)) {mountTaskTitleActions(card);}
    if (card.dataset.taskViewportPlaceholder === "true") {mountTaskTitleActions(card);}
  }

  function handleTitleExit(event) {
    const card = event.target?.closest?.('[data-test-skedpal="task-card"]');
    if (!card || card.contains?.(event.relatedTarget)) {return;}
    const header = findTaskHeader(event.target) || card.querySelector('[data-test-skedpal="task-title-row"]');
    // Focus is updated after focusout dispatch.
    queueMicrotask(() => {
      releaseInactiveTaskTitleActions(header);
      if (event.type === "focusout") {syncTaskViewportRow(card);}
    });
  }

  root.addEventListener("pointerover", handleTitleEntry);
  root.addEventListener("pointerout", handleTitleExit);
  root.addEventListener("focusin", handleTitleEntry);
  root.addEventListener("focusout", handleTitleExit);
  return () => {
    root.removeEventListener("pointerover", handleTitleEntry);
    root.removeEventListener("pointerout", handleTitleExit);
    root.removeEventListener("focusin", handleTitleEntry);
    root.removeEventListener("focusout", handleTitleExit);
  };
}
