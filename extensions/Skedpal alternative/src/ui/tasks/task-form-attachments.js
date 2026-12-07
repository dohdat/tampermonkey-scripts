import { getTaskImagesByTaskId } from "../../data/db.js";
import {
  TASK_FILE_ATTACH_ERROR_LABEL,
  TASK_FILE_ATTACH_PARTIAL_LABEL,
  TASK_FILE_ATTACHING_LABEL,
  TASK_IMAGE_ATTACH_SUCCESS_LABEL,
  TASK_IMAGE_PREVIEW_LABEL,
  domRefs,
  paperclipIconSvg
} from "../constants.js";
import { state } from "../state/page-state.js";
import { attachTaskFiles, sortTaskImages } from "./task-images.js";
import { openTaskImageViewerForRecord } from "./task-image-viewer.js";
import {
  buildTaskImageViewerPlaceholderDataUrl,
  getTaskAttachmentMediaLabel
} from "./task-image-viewer-render.js";
import { openTemplateAttachments } from "../task-template-attachments.js";
import { attachTemplateFiles } from "./task-template-images.js";

let thumbnailRenderVersion = 0;
const pendingUploads = new Map();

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

function getTaskFormAttachmentTarget() {
  const id = getTaskFormTaskId();
  const mode = state.taskFormMode;
  if (!mode) {return { record: getTaskById(id), mode };}
  const template = state.taskTemplatesCache.find((entry) => entry.id === mode.templateId);
  const record = mode.type === "template-subtask"
    ? template?.subtasks?.find((entry) => entry.id === mode.subtaskId)
    : template;
  return { record: record?.id === id ? record : null, mode };
}

function getAttachmentUploadKey() {
  return state.taskFormMode?.templateId || getTaskFormTaskId();
}

export function getPendingTaskFormAttachmentUpload() {
  return pendingUploads.get(getAttachmentUploadKey());
}

function setTaskFormAttachmentStatus(message = "", variant = "info") {
  const status = domRefs.taskFormAttachmentsStatus;
  if (!status) {return;}
  status.textContent = message;
  status.dataset.variant = variant;
  status.classList.toggle("hidden", !message);
}

function setTaskFormAttachmentControlsLoading(isLoading, hasOwner = true) {
  const attachButton = domRefs.taskFormAttachImageBtn;
  const input = domRefs.taskFormAttachmentInput;
  if (attachButton) {
    attachButton.disabled = !hasOwner || isLoading;
    attachButton.setAttribute("aria-busy", isLoading ? "true" : "false");
  }
  if (input) {
    input.disabled = !hasOwner || isLoading;
  }
}

function dispatchAttachmentOwnerUpdated(mode) {
  if (typeof window === "undefined" || typeof window.dispatchEvent !== "function") {return;}
  const type = mode ? "skedpal:templates-updated" : "skedpal:tasks-updated";
  if (typeof Event === "function") {
    window.dispatchEvent(new Event(type));
    return;
  }
  window.dispatchEvent({ type });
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

function syncTaskFormAttachmentTaskControls(hasTask) {
  const isLoading = Boolean(getPendingTaskFormAttachmentUpload());
  if (domRefs.taskFormAttachImageBtn) {
    domRefs.taskFormAttachImageBtn.classList.toggle("hidden", !hasTask);
  }
  setTaskFormAttachmentControlsLoading(isLoading, hasTask);
}

export function clearTaskFormAttachmentThumbnails() {
  thumbnailRenderVersion += 1;
  domRefs.taskFormAttachmentThumbnails?.replaceChildren();
}

function buildTaskFormAttachmentThumbnailPlaceholder() {
  const placeholder = document.createElement("span");
  placeholder.className = "task-form-attachments__thumbnail";
  placeholder.setAttribute("aria-hidden", "true");
  placeholder.setAttribute("data-test-skedpal", "task-form-attachment-thumbnail-placeholder");
  return placeholder;
}

function buildTaskFormAttachmentThumbnailContent(taskImage) {
  const mediaLabel = getTaskAttachmentMediaLabel(taskImage);
  if (mediaLabel) {
    const badge = document.createElement("span");
    badge.className = "flex h-full items-center justify-center text-xs font-semibold";
    badge.textContent = mediaLabel;
    badge.setAttribute("data-test-skedpal", "task-form-attachment-thumbnail-type");
    return badge;
  }
  const image = document.createElement("img");
  image.src = taskImage.dataUrl || buildTaskImageViewerPlaceholderDataUrl(taskImage);
  image.alt = "";
  image.loading = "lazy";
  image.decoding = "async";
  image.setAttribute("data-test-skedpal", "task-form-attachment-thumbnail-image");
  return image;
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
  button.appendChild(buildTaskFormAttachmentThumbnailContent(taskImage));
  return button;
}

async function renderTaskFormAttachmentThumbnails(task, count) {
  const version = ++thumbnailRenderVersion;
  const container = domRefs.taskFormAttachmentThumbnails;
  if (!container) {return;}
  const slotCount = task?.id ? count : 0;
  container.replaceChildren(...Array.from({ length: slotCount }, buildTaskFormAttachmentThumbnailPlaceholder));
  if (!slotCount) {return;}
  try {
    const images = await getTaskImagesByTaskId(task.id);
    if (version !== thumbnailRenderVersion) {return;}
    container.replaceChildren(...sortTaskImages(task, images).map(buildTaskFormAttachmentThumbnail));
  } catch (error) {
    if (version === thumbnailRenderVersion) {container.replaceChildren();}
    console.error("Failed to load task attachment thumbnails.", error);
  }
}

export async function renderTaskFormAttachments(task = getTaskFormAttachmentTarget().record) {
  const section = domRefs.taskFormAttachments;
  if (!section) {return;}
  const hasTask = Boolean(task?.id);
  const count = getTaskFormAttachmentCount(task);
  section.classList.toggle("hidden", !hasTask);
  syncTaskFormAttachmentCounts(count);
  syncTaskFormAttachmentTaskControls(hasTask);
  if (!hasTask) {
    setTaskFormAttachmentStatus("");
  }
  await renderTaskFormAttachmentThumbnails(task, count);
}

async function handleTaskFormAttachmentThumbnailClick(event) {
  const button = event.target?.closest?.("button[data-task-image-id]");
  const { record, mode } = getTaskFormAttachmentTarget();
  if (!button || !record || mode?.isSaving || getPendingTaskFormAttachmentUpload()) {return;}
  const options = { imageId: button.dataset.taskImageId, returnFocusTo: button };
  try {
    if (mode) {
      await openTemplateAttachments(mode.templateId, mode.subtaskId, options);
    } else {
      await openTaskImageViewerForRecord(record, options);
    }
  } catch (error) {
    console.error("Failed to preview task attachment.", error);
  }
}

export function handleTaskFormAttachImageClick(event) {
  event?.preventDefault?.();
  const { record, mode } = getTaskFormAttachmentTarget();
  if (!record?.id || mode?.isSaving) {return;}
  const input = domRefs.taskFormAttachmentInput;
  if (!input) {return;}
  input.dataset.taskId = record.id;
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
  const { record, mode } = getTaskFormAttachmentTarget();
  return record?.id === taskId && files.length && !mode?.isSaving ? { files, record, mode } : null;
}

function isAttachmentFormOpen() {
  return !domRefs.taskFormWrap?.classList.contains("hidden");
}

async function uploadFormAttachments({ files, record, mode }) {
  setTaskFormAttachmentControlsLoading(true);
  setTaskFormAttachmentStatus(TASK_FILE_ATTACHING_LABEL, "loading");
  let count = 0;
  try {
    const records = mode
      ? await attachTemplateFiles(mode.templateId, mode.subtaskId, files)
      : await attachTaskFiles(record.id, files);
    count = records.length;
  } catch (error) {
    console.error("Failed to attach task files.", error);
  }
  if (record.id === getTaskFormTaskId() && mode === state.taskFormMode && isAttachmentFormOpen()) {
    const complete = count === files.length;
    const failureLabel = count ? TASK_FILE_ATTACH_PARTIAL_LABEL : TASK_FILE_ATTACH_ERROR_LABEL;
    setTaskFormAttachmentStatus(complete ? TASK_IMAGE_ATTACH_SUCCESS_LABEL : failureLabel, complete ? "success" : "error");
  }
  return count > 0;
}

export async function handleTaskFormAttachmentInputChange(event) {
  const attachment = resolveTaskFormAttachmentInputChange(event);
  const key = getAttachmentUploadKey();
  if (!attachment || pendingUploads.has(key)) {return;}
  const upload = uploadFormAttachments(attachment);
  pendingUploads.set(key, upload);
  let attached;
  try {
    attached = await upload;
  } finally {
    pendingUploads.delete(key);
    if (key === getAttachmentUploadKey() && isAttachmentFormOpen()) {
      syncTaskFormAttachmentTaskControls(Boolean(getTaskFormAttachmentTarget().record));
    }
  }
  if (attached) {dispatchAttachmentOwnerUpdated(attachment.mode);}
}

function handleTaskFormAttachmentOwnerUpdated() {
  if (!isAttachmentFormOpen()) {return;}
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
    window.addEventListener?.("skedpal:tasks-updated", handleTaskFormAttachmentOwnerUpdated);
    window.addEventListener?.("skedpal:templates-updated", handleTaskFormAttachmentOwnerUpdated);
  }
  cleanupFns.push(() => {
    if (typeof window === "undefined") {return;}
    window.removeEventListener?.("skedpal:tasks-updated", handleTaskFormAttachmentOwnerUpdated);
    window.removeEventListener?.("skedpal:templates-updated", handleTaskFormAttachmentOwnerUpdated);
  });
  return () => {
    cleanupFns.forEach((cleanup) => cleanup());
    clearTaskFormAttachmentThumbnails();
  };
}
