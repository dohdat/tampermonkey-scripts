import {
  checkboxCheckedIconSvg,
  TASK_COMPLETE_FEEDBACK_TITLE_DELAY_MS,
  TASK_COMPLETE_FEEDBACK_HOLD_MS
} from "../constants.js";
import { areAnimationsEnabled } from "../theme.js";

function addClass(node, className) {
  node?.classList?.add?.(className);
}

function setAttribute(node, name, value) {
  node?.setAttribute?.(name, value);
}

function removeAttribute(node, name) {
  node?.removeAttribute?.(name);
}

function setInnerHtml(node, value) {
  if (!node) {return;}
  node.innerHTML = value;
}

function resolveTaskCardFromCompleteButton(completeBtn) {
  return completeBtn?.closest?.('[data-test-skedpal="task-card"]') || null;
}

function resolveTaskTitleFromCard(taskCard) {
  return taskCard?.querySelector?.('[data-test-skedpal="task-title"]') || null;
}

export function applyCompletedTaskVisualState(taskCard, titleTextWrap, completeBtn) {
  addClass(taskCard, "task-card--completed");
  addClass(titleTextWrap, "task-title-text--completed");
  addClass(completeBtn, "task-complete-btn--checked");
}

function scheduleCompletedTaskTitleState(titleTextWrap) {
  if (!titleTextWrap) {return false;}
  if (prefersReducedMotion()) {
    addClass(titleTextWrap, "task-title-text--completed");
    return false;
  }
  if (typeof globalThis.setTimeout !== "function") {
    addClass(titleTextWrap, "task-title-text--completed");
    return false;
  }
  globalThis.setTimeout(() => {
    addClass(titleTextWrap, "task-title-text--completed");
  }, TASK_COMPLETE_FEEDBACK_TITLE_DELAY_MS);
  return true;
}

export function triggerTaskCompletionFeedback(completeBtn) {
  if (!completeBtn) {return false;}
  const taskCard = resolveTaskCardFromCompleteButton(completeBtn);
  const titleTextWrap = resolveTaskTitleFromCard(taskCard);
  addClass(taskCard, "task-card--completed");
  addClass(taskCard, "task-card--completing");
  addClass(titleTextWrap, "task-title-text--completing");
  scheduleCompletedTaskTitleState(titleTextWrap);
  addClass(completeBtn, "task-complete-btn--checked");
  addClass(completeBtn, "task-complete-btn--checking");
  setInnerHtml(completeBtn, checkboxCheckedIconSvg);
  setAttribute(completeBtn, "aria-pressed", "true");
  setAttribute(completeBtn, "aria-label", "Mark incomplete");
  setAttribute(completeBtn, "data-skedpal-tooltip", "Mark incomplete");
  removeAttribute(completeBtn, "title");
  return true;
}

function prefersReducedMotion() {
  if (!areAnimationsEnabled(globalThis.document?.documentElement || null)) {
    return true;
  }
  return globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;
}

export function waitForTaskCompletionFeedback(shouldWait = true) {
  if (!shouldWait) {return Promise.resolve(false);}
  if (prefersReducedMotion()) {return Promise.resolve(false);}
  if (!(TASK_COMPLETE_FEEDBACK_HOLD_MS > 0)) {return Promise.resolve(false);}
  if (typeof globalThis.setTimeout !== "function") {return Promise.resolve(false);}
  return new Promise((resolve) => {
    globalThis.setTimeout(() => resolve(true), TASK_COMPLETE_FEEDBACK_HOLD_MS);
  });
}

function resolveCalendarEventBlockFromCompleteButton(completeBtn) {
  return completeBtn?.closest?.(".calendar-event") || null;
}

function resolveCalendarEventTitle(eventBlock) {
  return (
    eventBlock?.querySelector?.('[data-test-skedpal="calendar-event-title"]') ||
    eventBlock?.querySelector?.('[data-test-skedpal="calendar-event-title-link"]') ||
    null
  );
}

export function applyCompletedCalendarEventVisualState(eventBlock, titleNode, completeBtn) {
  addClass(eventBlock, "calendar-event--completed");
  addClass(titleNode, "calendar-event-title--completed");
  addClass(completeBtn, "calendar-event-complete--checked");
}

export function triggerCalendarCompletionFeedback(completeBtn) {
  if (!completeBtn) {return false;}
  const eventBlock = resolveCalendarEventBlockFromCompleteButton(completeBtn);
  const titleNode = resolveCalendarEventTitle(eventBlock);
  applyCompletedCalendarEventVisualState(eventBlock, titleNode, completeBtn);
  addClass(eventBlock, "calendar-event--completing");
  addClass(titleNode, "calendar-event-title--completing");
  addClass(completeBtn, "calendar-event-complete--checking");
  setInnerHtml(completeBtn, checkboxCheckedIconSvg);
  setAttribute(completeBtn, "aria-pressed", "true");
  setAttribute(completeBtn, "aria-label", "Mark incomplete");
  setAttribute(completeBtn, "data-skedpal-tooltip", "Mark incomplete");
  removeAttribute(completeBtn, "title");
  return true;
}
