import {
  RESCHEDULE_SHORTCUT_KEY,
  domRefs
} from "../constants.js";
import { isTypingTarget } from "../notifications.js";
import { handleReschedule } from "./tasks-actions.js";

function isShortcutEvent(event) {
  if (!event) {return false;}
  if (event.altKey || event.ctrlKey || event.metaKey) {return false;}
  if (!event.shiftKey || event.repeat) {return false;}
  return String(event.key || "").toLowerCase() === RESCHEDULE_SHORTCUT_KEY;
}

function isTaskFormOpen(taskFormWrap) {
  return Boolean(taskFormWrap && !taskFormWrap.classList.contains("hidden"));
}

function hasEnabledRescheduleButton(rescheduleButtons) {
  return (rescheduleButtons || []).some((button) =>
    button &&
    !button.disabled &&
    button.dataset?.loading !== "true"
  );
}

export function initTaskRescheduleShortcut(options = {}) {
  const {
    documentNode = document,
    handleRescheduleFn = handleReschedule,
    isTypingTargetFn = isTypingTarget,
    rescheduleButtons = domRefs.rescheduleButtons,
    taskFormWrap = domRefs.taskFormWrap,
    windowNode = window
  } = options;

  async function handleRescheduleKeydown(event) {
    if (!isShortcutEvent(event)) {return;}
    if (isTypingTargetFn(event.target)) {return;}
    if (isTaskFormOpen(taskFormWrap)) {return;}
    if (!hasEnabledRescheduleButton(rescheduleButtons)) {return;}
    event.preventDefault();
    event.stopPropagation();
    await handleRescheduleFn();
  }

  function handlePageHide() {
    documentNode.removeEventListener("keydown", handleRescheduleKeydown);
    windowNode.removeEventListener("pagehide", handlePageHide);
  }

  documentNode.addEventListener("keydown", handleRescheduleKeydown);
  windowNode.addEventListener("pagehide", handlePageHide);

  return () => {
    documentNode.removeEventListener("keydown", handleRescheduleKeydown);
    windowNode.removeEventListener("pagehide", handlePageHide);
  };
}
