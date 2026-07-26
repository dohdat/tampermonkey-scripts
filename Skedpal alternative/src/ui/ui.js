import { FIFTY, domRefs } from "./constants.js";
import { expandTaskModalNotesSection, resetTaskModalSections } from "./task-modal-sections.js";
import { focusTaskNotesEditor } from "./tasks/task-notes.js";

function getTaskFormRefs() {
  return {
    taskFormWrap: domRefs.taskFormWrap,
    taskToggle: domRefs.taskToggle
  };
}

function setTaskFormOpenAnimationState(taskFormWrap, options = {}) {
  if (!taskFormWrap?.dataset) {return;}
  const isOpeningHidden = taskFormWrap.classList?.contains?.("hidden");
  if (!isOpeningHidden) {return;}
  if (options.skipOpenAnimation === true) {
    taskFormWrap.dataset.taskFormSkipOpenAnimation = "true";
    return;
  }
  delete taskFormWrap.dataset.taskFormSkipOpenAnimation;
}

function setTaskFormBodyLockState(taskFormWrap, options = {}) {
  if (!taskFormWrap?.dataset) {return;}
  if (options.skipBodyScrollLock === true) {
    taskFormWrap.dataset.taskFormSkipBodyScrollLock = "true";
    return;
  }
  delete taskFormWrap.dataset.taskFormSkipBodyScrollLock;
  document.body.classList.add("modal-open");
}

export function openTaskForm(options = {}) {
  const { taskFormWrap, taskToggle } = getTaskFormRefs();
  if (!taskFormWrap) {return;}
  const { focusTarget = "title" } = options;
  setTaskFormOpenAnimationState(taskFormWrap, options);
  taskFormWrap.classList.remove("hidden");
  resetTaskModalSections();
  if (taskToggle) {
    taskToggle.textContent = "Add task";
  }
  setTaskFormBodyLockState(taskFormWrap, options);
  setTimeout(() => {
    if (focusTarget === "notes") {
      expandTaskModalNotesSection();
      if (focusTaskNotesEditor()) {
        return;
      }
    }
    const focusTargetIdByName = {
      duration: "task-duration",
      minBlock: "task-min-block"
    };
    const focusTargetId = focusTargetIdByName[focusTarget] || "";
    const focusTargetNode = focusTargetId ? document.getElementById(focusTargetId) : null;
    if (focusTargetNode) {
      focusTargetNode.focus?.({ preventScroll: true });
      focusTargetNode.select?.();
      return;
    }
    document.getElementById("task-title")?.focus({ preventScroll: true });
  }, FIFTY);
}

export function closeTaskForm() {
  const { taskFormWrap, taskToggle } = getTaskFormRefs();
  if (!taskFormWrap) {return;}
  const skippedBodyLock = taskFormWrap.dataset.taskFormSkipBodyScrollLock === "true";
  taskFormWrap.classList.add("hidden");
  delete taskFormWrap.dataset.taskFormSkipOpenAnimation;
  delete taskFormWrap.dataset.taskFormSkipBodyScrollLock;
  if (taskToggle) {
    taskToggle.textContent = "Add task";
  }
  if (!skippedBodyLock) {
    document.body.classList.remove("modal-open");
  }
}
