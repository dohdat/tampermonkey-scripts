import { FIFTY, MODAL_ACTIVE_ATTR, MODAL_CLOSING_ATTR, domRefs } from "./constants.js";
import { afterModalExit } from "./modal-stack.js";
import { expandTaskModalNotesSection, expandTaskModalSection, resetTaskModalSections } from "./task-modal-sections.js";
import { setTaskFormPropertyLayout } from "./task-form-property-layout.js";
import { focusTaskNotesEditor } from "./tasks/task-notes.js";
import { closeTaskCustomSelectMenus } from "./tasks/task-custom-select.js";
import { clearTaskFormAttachmentThumbnails, getPendingTaskFormAttachmentUpload } from "./tasks/task-form-attachments.js";
import { readTaskFormDraft } from "./tasks/task-form-values.js";
import { stopWatchingEditorDraft, watchEditorDraft } from "./unsaved-changes.js";
import { syncTaskTitleParserPreviewLayout } from "./tasks/task-title-parser-preview.js";
import { restoreFocusWithoutTooltip } from "./tooltip.js";

const taskFormDismissals = new WeakMap();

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
  taskFormDismissals.delete(taskFormWrap);
  const { focusTarget = "title", propertyLayout = false, returnFocus } = options;
  restoreFocusWithoutTooltip(returnFocus);
  setTaskFormPropertyLayout(taskFormWrap, propertyLayout);
  setTaskFormOpenAnimationState(taskFormWrap, options);
  taskFormWrap.classList.remove("hidden");
  resetTaskModalSections();
  if (taskToggle) {
    taskToggle.textContent = "Add task";
  }
  setTaskFormBodyLockState(taskFormWrap, options);
  syncTaskTitleParserPreviewLayout(domRefs.taskTitleInput, domRefs.taskTitleConversionPreview);
  if (domRefs.taskForm?.elements) {
    watchEditorDraft(taskFormWrap, readTaskFormDraft, () => Boolean(getPendingTaskFormAttachmentUpload()));
  }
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

function cleanUpClosedTaskForm(taskFormWrap) {
  taskFormWrap.removeAttribute?.(MODAL_CLOSING_ATTR);
  clearTaskFormAttachmentThumbnails();
  setTaskFormPropertyLayout(taskFormWrap, false);
}

function cleanUpTaskFormAfterDismissal(taskFormWrap) {
  const pending = taskFormDismissals.get(taskFormWrap);
  if (pending) {return pending;}
  if (!taskFormWrap.hasAttribute?.(MODAL_ACTIVE_ATTR) || !taskFormWrap.getAnimations) {
    return cleanUpClosedTaskForm(taskFormWrap);
  }

  function finish() {
    if (taskFormDismissals.get(taskFormWrap) !== dismissal) {return;}
    taskFormDismissals.delete(taskFormWrap);
    cleanUpClosedTaskForm(taskFormWrap);
  }

  const dismissal = afterModalExit(taskFormWrap, finish);
  taskFormDismissals.set(taskFormWrap, dismissal);
  return dismissal;
}

export function closeTaskForm() {
  const { taskFormWrap, taskToggle } = getTaskFormRefs();
  if (!taskFormWrap) {return undefined;}
  stopWatchingEditorDraft(taskFormWrap);
  closeTaskCustomSelectMenus();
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
  return cleanUpTaskFormAfterDismissal(taskFormWrap);
}
