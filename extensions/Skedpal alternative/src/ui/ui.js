import { FIFTY, MODAL_ACTIVE_ATTR, MODAL_FADE_OUT_ANIMATION, domRefs } from "./constants.js";
import { expandTaskModalNotesSection, expandTaskModalSection, resetTaskModalSections } from "./task-modal-sections.js";
import { setTaskFormPropertyLayout } from "./task-form-property-layout.js";
import { focusTaskNotesEditor } from "./tasks/task-notes.js";
import { closeTaskCustomSelectMenus } from "./tasks/task-custom-select.js";
import { clearTaskFormAttachmentThumbnails } from "./tasks/task-form-attachments.js";
import { syncTaskTitleParserPreviewLayout } from "./tasks/task-title-parser-preview.js";

const taskFormCloseCleanups = new WeakMap();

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

function focusNodeForTaskForm(node) {
  if (!node) {return false;}
  node.focus?.({ preventScroll: true });
  node.select?.();
  return true;
}

function focusTaskModalTimeMapsSection() {
  const section = expandTaskModalSection("task-modal-section-timemaps");
  if (!section) {return false;}
  const options = document.getElementById("task-timemap-options");
  const interactiveTarget = options?.querySelector?.("input, button, select, textarea, [tabindex]:not([tabindex='-1'])");
  const focusTarget = interactiveTarget || options || section;
  if (!interactiveTarget) {
    focusTarget.setAttribute?.("tabindex", "-1");
  }
  section.scrollIntoView?.({ block: "nearest" });
  return focusNodeForTaskForm(focusTarget);
}

function dispatchTaskFormChange(node) {
  if (!node?.dispatchEvent || typeof Event !== "function") {return;}
  node.dispatchEvent(new Event("change", { bubbles: true }));
}

function openTaskModalRepeatEditor() {
  const repeatSelect = document.getElementById("task-repeat");
  if (!repeatSelect) {return false;}
  focusNodeForTaskForm(repeatSelect);
  repeatSelect.value = "custom-new";
  dispatchTaskFormChange(repeatSelect);
  return true;
}

function focusTaskFormTarget(focusTarget) {
  if (focusTarget === "notes") {
    expandTaskModalNotesSection();
    if (focusTaskNotesEditor()) {
      return;
    }
  }
  if (focusTarget === "timemaps" && focusTaskModalTimeMapsSection()) {
    return;
  }
  if (focusTarget === "repeat" && openTaskModalRepeatEditor()) {
    return;
  }
  const focusTargetIdByName = {
    duration: "task-duration",
    minBlock: "task-min-block"
  };
  const focusTargetId = focusTargetIdByName[focusTarget] || "";
  const focusTargetNode = focusTargetId ? document.getElementById(focusTargetId) : null;
  if (focusNodeForTaskForm(focusTargetNode)) {
    return;
  }
  document.getElementById("task-title")?.focus?.({ preventScroll: true });
}

export function openTaskForm(options = {}) {
  const { taskFormWrap, taskToggle } = getTaskFormRefs();
  if (!taskFormWrap) {return;}
  taskFormCloseCleanups.delete(taskFormWrap);
  const { focusTarget = "title", propertyLayout = false } = options;
  setTaskFormPropertyLayout(taskFormWrap, propertyLayout);
  setTaskFormOpenAnimationState(taskFormWrap, options);
  taskFormWrap.classList.remove("hidden");
  resetTaskModalSections();
  if (taskToggle) {
    taskToggle.textContent = "Add task";
  }
  setTaskFormBodyLockState(taskFormWrap, options);
  syncTaskTitleParserPreviewLayout(domRefs.taskTitleInput, domRefs.taskTitleConversionPreview);
  if (options.focusImmediately === true) {
    focusTaskFormTarget(focusTarget);
    return;
  }
  setTimeout(() => {
    if (!taskFormWrap.classList.contains("hidden")) {
      focusTaskFormTarget(focusTarget);
    }
  }, FIFTY);
}

function resetClosedTaskForm(taskFormWrap) {
  clearTaskFormAttachmentThumbnails();
  setTaskFormPropertyLayout(taskFormWrap, false);
}

function resetTaskFormAfterDismissal(taskFormWrap) {
  if (taskFormCloseCleanups.has(taskFormWrap)) {return;}
  if (!taskFormWrap.hasAttribute?.(MODAL_ACTIVE_ATTR) || !taskFormWrap.getAnimations) {
    resetClosedTaskForm(taskFormWrap);
    return;
  }

  function finish() {
    if (taskFormCloseCleanups.get(taskFormWrap) !== finish) {return;}
    taskFormCloseCleanups.delete(taskFormWrap);
    resetClosedTaskForm(taskFormWrap);
  }

  taskFormCloseCleanups.set(taskFormWrap, finish);
  // The modal stack observes the hidden class and starts the fade before this runs.
  queueMicrotask(() => {
    if (taskFormCloseCleanups.get(taskFormWrap) !== finish) {return;}
    const fade = taskFormWrap.getAnimations().find((animation) => animation.animationName === MODAL_FADE_OUT_ANIMATION);
    if (fade) {void fade.finished.then(finish, finish);}
    else {finish();}
  });
}

export function closeTaskForm() {
  const { taskFormWrap, taskToggle } = getTaskFormRefs();
  if (!taskFormWrap) {return;}
  closeTaskCustomSelectMenus();
  const skippedBodyLock = taskFormWrap.dataset.taskFormSkipBodyScrollLock === "true";
  taskFormWrap.classList.add("hidden");
  resetTaskFormAfterDismissal(taskFormWrap);
  delete taskFormWrap.dataset.taskFormSkipOpenAnimation;
  delete taskFormWrap.dataset.taskFormSkipBodyScrollLock;
  if (taskToggle) {
    taskToggle.textContent = "Add task";
  }
  if (!skippedBodyLock) {
    document.body.classList.remove("modal-open");
  }
}
