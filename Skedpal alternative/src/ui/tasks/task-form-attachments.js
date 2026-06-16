import {
  TASK_IMAGE_ATTACH_ERROR_LABEL,
  TASK_IMAGE_ATTACH_SUCCESS_LABEL,
  TASK_IMAGE_ATTACHING_LABEL,
  domRefs,
  eyeIconSvg,
  paperclipIconSvg
} from "../constants.js";
import { state } from "../state/page-state.js";
import { attachTaskImages } from "./task-images.js";
import { openTaskImageViewer } from "./task-image-viewer.js";

function getTaskFormTaskId() {
  if (typeof document === "undefined") {return "";}
  return document.getElementById("task-id")?.value?.trim() || "";
}

export function getTaskFormAttachmentCount(task) {
  return Array.isArray(task?.imageIds) ? task.imageIds.filter(Boolean).length : 0;
}

function getTaskById(taskId) {
  return (state.tasksCache || []).find((task) => task?.id === taskId) || null;
}

function getTaskFormAttachmentTask() {
  return getTaskById(getTaskFormTaskId());
}

function setTaskFormAttachmentStatus(message = "", variant = "info") {
  const status = domRefs.taskFormAttachmentsStatus;
  if (!status) {return;}
  status.textContent = message;
  status.dataset.variant = variant;
  status.classList.toggle("hidden", !message);
}

function setTaskFormAttachmentControlsLoading(isLoading) {
  const attachButton = domRefs.taskFormAttachImageBtn;
  const viewButton = domRefs.taskFormViewAttachmentsBtn;
  const input = domRefs.taskFormAttachmentInput;
  if (attachButton) {
    attachButton.disabled = isLoading;
    attachButton.setAttribute("aria-busy", isLoading ? "true" : "false");
  }
  if (viewButton) {
    viewButton.disabled = isLoading || viewButton.classList.contains("hidden");
  }
  if (input) {
    input.disabled = isLoading;
  }
}

function dispatchTasksUpdated() {
  if (typeof window === "undefined" || typeof window.dispatchEvent !== "function") {return;}
  if (typeof Event === "function") {
    window.dispatchEvent(new Event("skedpal:tasks-updated"));
    return;
  }
  window.dispatchEvent({ type: "skedpal:tasks-updated" });
}

function setTaskFormAttachmentIcons() {
  if (domRefs.taskFormAttachImageIcon) {
    domRefs.taskFormAttachImageIcon.innerHTML = paperclipIconSvg;
  }
  if (domRefs.taskFormViewAttachmentsIcon) {
    domRefs.taskFormViewAttachmentsIcon.innerHTML = eyeIconSvg;
  }
}

function syncTaskFormAttachmentCounts(count) {
  if (domRefs.taskFormAttachmentsCount) {
    domRefs.taskFormAttachmentsCount.textContent = String(count);
  }
  if (domRefs.taskFormViewAttachmentsCount) {
    domRefs.taskFormViewAttachmentsCount.textContent = String(count);
  }
}

function syncTaskFormAttachmentTaskControls(task, hasTask) {
  if (domRefs.taskFormAttachImageBtn) {
    domRefs.taskFormAttachImageBtn.disabled = !hasTask;
  }
  if (domRefs.taskFormAttachmentInput) {
    domRefs.taskFormAttachmentInput.disabled = !hasTask;
    domRefs.taskFormAttachmentInput.dataset.taskId = hasTask ? task.id : "";
  }
}

function syncTaskFormAttachmentViewButton(hasTask, count) {
  if (domRefs.taskFormViewAttachmentsBtn) {
    const isHidden = !hasTask || !count;
    const label = `View ${count} attachment${count === 1 ? "" : "s"}`;
    domRefs.taskFormViewAttachmentsBtn.classList.toggle("hidden", isHidden);
    domRefs.taskFormViewAttachmentsBtn.disabled = isHidden;
    domRefs.taskFormViewAttachmentsBtn.setAttribute("aria-label", label);
    domRefs.taskFormViewAttachmentsBtn.setAttribute("data-skedpal-tooltip", label);
  }
}

export function renderTaskFormAttachments(task = getTaskFormAttachmentTask()) {
  const section = domRefs.taskFormAttachments;
  if (!section) {return;}
  const hasTask = Boolean(task?.id);
  const count = getTaskFormAttachmentCount(task);
  section.classList.toggle("hidden", !hasTask);
  syncTaskFormAttachmentCounts(count);
  syncTaskFormAttachmentTaskControls(task, hasTask);
  syncTaskFormAttachmentViewButton(hasTask, count);
  if (!hasTask) {
    setTaskFormAttachmentStatus("");
  }
}

export function handleTaskFormAttachImageClick(event) {
  event?.preventDefault?.();
  const task = getTaskFormAttachmentTask();
  if (!task?.id) {return;}
  const input = domRefs.taskFormAttachmentInput;
  if (!input) {return;}
  input.dataset.taskId = task.id;
  input.click?.();
}

export async function handleTaskFormViewAttachmentsClick(event) {
  event?.preventDefault?.();
  const taskId = getTaskFormTaskId();
  if (!taskId) {return;}
  await openTaskImageViewer(taskId);
}

function resolveTaskFormAttachmentInputChange(event) {
  const input = event?.currentTarget || event?.target || domRefs.taskFormAttachmentInput;
  const files = Array.from(input?.files || []);
  const taskId = input?.dataset?.taskId || getTaskFormTaskId();
  if (input) {
    input.value = "";
    input.dataset.taskId = "";
  }
  const task = getTaskById(taskId);
  return task?.id && files.length ? { files, task } : null;
}

function handleTaskFormAttachmentResult(result) {
  if (!(result.taskImages || []).length) {
    setTaskFormAttachmentStatus(TASK_IMAGE_ATTACH_ERROR_LABEL, "error");
    return;
  }
  renderTaskFormAttachments(result.updatedTask);
  setTaskFormAttachmentStatus(TASK_IMAGE_ATTACH_SUCCESS_LABEL, "success");
  dispatchTasksUpdated();
}

export async function handleTaskFormAttachmentInputChange(event) {
  const attachment = resolveTaskFormAttachmentInputChange(event);
  if (!attachment) {return;}
  setTaskFormAttachmentControlsLoading(true);
  setTaskFormAttachmentStatus(TASK_IMAGE_ATTACHING_LABEL, "loading");
  try {
    handleTaskFormAttachmentResult(await attachTaskImages(attachment.task, attachment.files));
  } catch (error) {
    console.error("Failed to attach task form image.", error);
    setTaskFormAttachmentStatus(TASK_IMAGE_ATTACH_ERROR_LABEL, "error");
  } finally {
    setTaskFormAttachmentControlsLoading(false);
  }
}

function handleTaskFormAttachmentsTasksUpdated() {
  renderTaskFormAttachments();
}

export function setupTaskFormAttachments() {
  setTaskFormAttachmentIcons();
  renderTaskFormAttachments(null);
  const cleanupFns = [];
  if (domRefs.taskFormAttachImageBtn) {
    domRefs.taskFormAttachImageBtn.addEventListener("click", handleTaskFormAttachImageClick);
    cleanupFns.push(() =>
      domRefs.taskFormAttachImageBtn?.removeEventListener("click", handleTaskFormAttachImageClick)
    );
  }
  if (domRefs.taskFormViewAttachmentsBtn) {
    domRefs.taskFormViewAttachmentsBtn.addEventListener("click", handleTaskFormViewAttachmentsClick);
    cleanupFns.push(() =>
      domRefs.taskFormViewAttachmentsBtn?.removeEventListener("click", handleTaskFormViewAttachmentsClick)
    );
  }
  if (domRefs.taskFormAttachmentInput) {
    domRefs.taskFormAttachmentInput.addEventListener("change", handleTaskFormAttachmentInputChange);
    cleanupFns.push(() =>
      domRefs.taskFormAttachmentInput?.removeEventListener("change", handleTaskFormAttachmentInputChange)
    );
  }
  if (typeof window !== "undefined") {
    window.addEventListener?.("skedpal:tasks-updated", handleTaskFormAttachmentsTasksUpdated);
  }
  cleanupFns.push(() =>
    typeof window !== "undefined"
      ? window.removeEventListener?.("skedpal:tasks-updated", handleTaskFormAttachmentsTasksUpdated)
      : undefined
  );
  return () => {
    cleanupFns.forEach((cleanup) => cleanup());
  };
}
