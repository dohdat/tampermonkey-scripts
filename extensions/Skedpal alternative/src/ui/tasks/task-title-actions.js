import { TASK_TITLE_HOVER_SCROLL_IDLE_MS } from "../constants.js";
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

function mountPointerActions(target, relatedTarget) {
  const card = target?.closest?.('[data-test-skedpal="task-card"]');
  if (!card) {return null;}
  const header = findTaskHeader(target);
  if ((header && !header.contains(relatedTarget)) || card.dataset.taskViewportPlaceholder === "true") {
    mountTaskTitleActions(card);
    return header || card.querySelector('[data-test-skedpal="task-title-row"]');
  }
  return null;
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
  let scrollTimer;
  let scrollPoint;
  let hoveredHeader;

  function resumePointerActions(target) {
    clearTimeout(scrollTimer);
    scrollTimer = undefined;
    scrollPoint = undefined;
    const previousHeader = hoveredHeader;
    hoveredHeader = mountPointerActions(target);
    if (previousHeader !== hoveredHeader) {releaseInactiveTaskTitleActions(previousHeader);}
  }

  function finishScroll() {
    resumePointerActions(scrollPoint ? root.elementFromPoint(...scrollPoint) : null);
  }

  function scheduleScrollEnd() {
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(finishScroll, TASK_TITLE_HOVER_SCROLL_IDLE_MS);
  }

  function handleWheel(event) {
    if (event.ctrlKey || !event.deltaY || !event.target?.closest?.("#task-list")) {return;}
    // Chrome retargets hover as rows move beneath a stationary pointer.
    scrollPoint = [event.clientX, event.clientY];
    scheduleScrollEnd();
  }

  function handleScroll() {
    if (scrollTimer !== undefined) {scheduleScrollEnd();}
  }

  function handlePointerMove(event) {
    if (scrollTimer !== undefined && (event.movementX || event.movementY)) {
      resumePointerActions(event.target);
    }
  }

  function handleTitleEntry(event) {
    if (event.type === "focusin") {
      mountTaskTitleActions(event.target?.closest?.('[data-test-skedpal="task-card"]'));
    } else if (scrollTimer === undefined) {
      hoveredHeader = mountPointerActions(event.target, event.relatedTarget) || hoveredHeader;
    } else {
      scrollPoint = [event.clientX, event.clientY];
    }
  }

  function handleTitleExit(event) {
    if (event.type === "pointerout" && scrollTimer !== undefined) {
      if (!event.relatedTarget) {scrollPoint = undefined;}
      return;
    }
    const card = event.target?.closest?.('[data-test-skedpal="task-card"]');
    if (!card || card.contains?.(event.relatedTarget)) {return;}
    const header = findTaskHeader(event.target) || card.querySelector('[data-test-skedpal="task-title-row"]');
    if (event.type === "pointerout" && hoveredHeader === header) {hoveredHeader = undefined;}
    // Focus is updated after focusout dispatch.
    queueMicrotask(() => {
      releaseInactiveTaskTitleActions(header);
      if (event.type === "focusout") {syncTaskViewportRow(card);}
    });
  }

  root.addEventListener("pointerover", handleTitleEntry);
  root.addEventListener("pointerout", handleTitleExit);
  root.addEventListener("pointermove", handlePointerMove);
  root.addEventListener("focusin", handleTitleEntry);
  root.addEventListener("focusout", handleTitleExit);
  root.addEventListener("wheel", handleWheel, { passive: true });
  root.addEventListener("scroll", handleScroll, { passive: true });
  return () => {
    root.removeEventListener("pointerover", handleTitleEntry);
    root.removeEventListener("pointerout", handleTitleExit);
    root.removeEventListener("pointermove", handlePointerMove);
    root.removeEventListener("focusin", handleTitleEntry);
    root.removeEventListener("focusout", handleTitleExit);
    root.removeEventListener("wheel", handleWheel);
    root.removeEventListener("scroll", handleScroll);
    clearTimeout(scrollTimer);
  };
}
