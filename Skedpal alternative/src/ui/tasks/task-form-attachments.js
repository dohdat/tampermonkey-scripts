import { getTaskImagesByTaskId } from "../../data/db.js";
import {
  TASK_IMAGE_ATTACH_ERROR_LABEL,
  TASK_IMAGE_ATTACH_SUCCESS_LABEL,
  TASK_IMAGE_ATTACHING_LABEL,
  TASK_IMAGE_PREVIEW_LABEL,
  domRefs,
  paperclipIconSvg
} from "../constants.js";
import { state } from "../state/page-state.js";
import { attachTaskImages, sortTaskImages } from "./task-images.js";
import { openTaskImageViewerForRecord } from "./task-image-viewer.js";
import { buildTaskImageViewerPlaceholderDataUrl } from "./task-image-viewer-render.js";

let thumbnailRenderVersion = 0;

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
  const input = domRefs.taskFormAttachmentInput;
  if (attachButton) {
    attachButton.disabled = isLoading;
    attachButton.setAttribute("aria-busy", isLoading ? "true" : "false");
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
}

function syncTaskFormAttachmentCounts(count) {
  if (domRefs.taskFormAttachmentsCount) {
    domRefs.taskFormAttachmentsCount.textContent = String(count);
  }
}

function syncTaskFormAttachmentTaskControls(task, hasTask) {
  if (domRefs.taskFormAttachImageBtn) {
    domRefs.taskFormAttachImageBtn.disabled = !hasTask;
    domRefs.taskFormAttachImageBtn.classList.toggle("hidden", !hasTask);
  }
  if (domRefs.taskFormAttachmentInput) {
    domRefs.taskFormAttachmentInput.disabled = !hasTask;
    domRefs.taskFormAttachmentInput.dataset.taskId = hasTask ? task.id : "";
  }
}

export function clearTaskFormAttachmentThumbnails() {
  thumbnailRenderVersion += 1;
  domRefs.taskFormAttachmentThumbnails?.replaceChildren();
}

function buildTaskFormAttachmentThumbnail(taskImage) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "task-form-attachments__thumbnail";
  button.dataset.taskImageId = taskImage.id;
  const label = taskImage.name ? `${TASK_IMAGE_PREVIEW_LABEL}: ${taskImage.name}` : TASK_IMAGE_PREVIEW_LABEL;
  button.setAttribute("aria-label", label);
  button.setAttribute("data-skedpal-tooltip", label);
  button.setAttribute("data-test-skedpal", "task-form-attachment-thumbnail");

  const image = document.createElement("img");
  image.src = taskImage.dataUrl || buildTaskImageViewerPlaceholderDataUrl(taskImage);
  image.alt = "";
  image.loading = "lazy";
  image.decoding = "async";
  image.setAttribute("data-test-skedpal", "task-form-attachment-thumbnail-image");
  button.appendChild(image);
  return button;
}

async function renderTaskFormAttachmentThumbnails(task, count) {
  clearTaskFormAttachmentThumbnails();
  const container = domRefs.taskFormAttachmentThumbnails;
  if (!container || !task?.id || !count) {return;}
  const version = thumbnailRenderVersion;
  try {
    const images = await getTaskImagesByTaskId(task.id);
    if (version !== thumbnailRenderVersion) {return;}
    container.replaceChildren(...sortTaskImages(task, images).map(buildTaskFormAttachmentThumbnail));
  } catch (error) {
    console.error("Failed to load task attachment thumbnails.", error);
  }
}

export async function renderTaskFormAttachments(task = getTaskFormAttachmentTask()) {
  const section = domRefs.taskFormAttachments;
  if (!section) {return;}
  const hasTask = Boolean(task?.id);
  const count = getTaskFormAttachmentCount(task);
  section.classList.toggle("hidden", !hasTask);
  syncTaskFormAttachmentCounts(count);
  syncTaskFormAttachmentTaskControls(task, hasTask);
  if (!hasTask) {
    setTaskFormAttachmentStatus("");
  }
  await renderTaskFormAttachmentThumbnails(task, count);
}

async function handleTaskFormAttachmentThumbnailClick(event) {
  const button = event.target?.closest?.("button[data-task-image-id]");
  const task = getTaskFormAttachmentTask();
  if (!button || !task) {return;}
  try {
    await openTaskImageViewerForRecord(task, { imageId: button.dataset.taskImageId, returnFocusTo: button });
  } catch (error) {
    console.error("Failed to preview task attachment.", error);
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
  if (domRefs.taskFormWrap?.classList.contains("hidden")) {return;}
  void renderTaskFormAttachments();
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
  if (domRefs.taskFormAttachmentInput) {
    domRefs.taskFormAttachmentInput.addEventListener("change", handleTaskFormAttachmentInputChange);
    cleanupFns.push(() =>
      domRefs.taskFormAttachmentInput?.removeEventListener("change", handleTaskFormAttachmentInputChange)
    );
  }
  const thumbnails = domRefs.taskFormAttachmentThumbnails;
  thumbnails?.addEventListener("click", handleTaskFormAttachmentThumbnailClick);
  cleanupFns.push(() => thumbnails?.removeEventListener("click", handleTaskFormAttachmentThumbnailClick));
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
    clearTaskFormAttachmentThumbnails();
  };
}
