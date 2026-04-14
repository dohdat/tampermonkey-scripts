import { getTaskImagesByTaskId } from "../../data/db.js";
import {
  ESC_KEY,
  ONE,
  TASK_IMAGE_DELETED_LABEL,
  TASK_IMAGE_DELETED_ALL_LABEL,
  TASK_IMAGE_DOWNLOAD_LABEL,
  TASK_IMAGE_DELETE_ALL_LABEL,
  TASK_IMAGE_DELETE_LABEL,
  TASK_IMAGE_DELETING_ALL_LABEL,
  TASK_IMAGE_DELETING_LABEL,
  caretLeftIconSvg,
  caretRightIconSvg,
  closeIconSvg,
  downloadIconSvg,
  removeAllIconSvg,
  removeIconSvg
} from "../constants.js";
import { showUndoBanner } from "../notifications.js";
import { state } from "../state/page-state.js";
import {
  removeAllTaskImageAttachments,
  removeTaskImageAttachment,
  restoreTaskImageAttachments,
  restoreTaskImageAttachment,
  sortTaskImages
} from "./task-images.js";

const viewerState = {
  cleanupFns: [],
  keydownCleanup: null,
  refs: null,
  taskId: "",
  taskTitle: "",
  taskImages: [],
  activeIndex: 0,
  isDeleting: false,
  deleteAction: ""
};

function createViewerIconButton({ testId, label, iconSvg, className = "" }) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `task-image-viewer__icon-btn ${className}`.trim();
  button.setAttribute("data-test-skedpal", testId);
  button.setAttribute("aria-label", label);
  button.title = label;
  const icon = document.createElement("span");
  icon.className = "task-image-viewer__icon";
  icon.innerHTML = iconSvg || "";
  icon.setAttribute("data-test-skedpal", `${testId}-icon`);
  const srLabel = document.createElement("span");
  srLabel.className = "sr-only";
  srLabel.textContent = label;
  srLabel.setAttribute("data-test-skedpal", `${testId}-label`);
  button.appendChild(icon);
  button.appendChild(srLabel);
  return { button, srLabel };
}

function buildTaskImageViewerHeader() {
  const header = document.createElement("div");
  header.className = "task-image-viewer__header";
  header.setAttribute("data-test-skedpal", "task-image-viewer-header");
  const titleWrap = document.createElement("div");
  titleWrap.className = "task-image-viewer__title-wrap";
  titleWrap.setAttribute("data-test-skedpal", "task-image-viewer-title-wrap");
  const title = document.createElement("div");
  title.className = "task-image-viewer__title";
  title.setAttribute("data-test-skedpal", "task-image-viewer-title");
  const subtitle = document.createElement("div");
  subtitle.className = "task-image-viewer__subtitle";
  subtitle.setAttribute("data-test-skedpal", "task-image-viewer-subtitle");
  const actionWrap = document.createElement("div");
  actionWrap.className = "task-image-viewer__actions";
  actionWrap.setAttribute("data-test-skedpal", "task-image-viewer-actions");
  const { button: downloadBtn, srLabel: downloadLabel } = createViewerIconButton({
    testId: "task-image-viewer-download",
    label: TASK_IMAGE_DOWNLOAD_LABEL,
    iconSvg: downloadIconSvg
  });
  const { button: deleteBtn, srLabel: deleteLabel } = createViewerIconButton({
    testId: "task-image-viewer-delete",
    label: TASK_IMAGE_DELETE_LABEL,
    iconSvg: removeIconSvg,
    className: "task-image-viewer__icon-btn--danger"
  });
  const { button: deleteAllBtn, srLabel: deleteAllLabel } = createViewerIconButton({
    testId: "task-image-viewer-delete-all",
    label: TASK_IMAGE_DELETE_ALL_LABEL,
    iconSvg: removeAllIconSvg,
    className: "task-image-viewer__icon-btn--danger"
  });
  const { button: closeBtn } = createViewerIconButton({
    testId: "task-image-viewer-close",
    label: "Close attachment viewer",
    iconSvg: closeIconSvg
  });
  titleWrap.appendChild(title);
  titleWrap.appendChild(subtitle);
  actionWrap.appendChild(downloadBtn);
  actionWrap.appendChild(deleteBtn);
  actionWrap.appendChild(deleteAllBtn);
  actionWrap.appendChild(closeBtn);
  header.appendChild(titleWrap);
  header.appendChild(actionWrap);
  return { header, title, subtitle, downloadBtn, downloadLabel, deleteBtn, deleteLabel, deleteAllBtn, deleteAllLabel, closeBtn };
}

function buildTaskImageViewerStage() {
  const stage = document.createElement("div");
  stage.className = "task-image-viewer__stage";
  stage.setAttribute("data-test-skedpal", "task-image-viewer-stage");
  const { button: prevBtn } = createViewerIconButton({
    testId: "task-image-viewer-prev",
    label: "Previous attachment",
    iconSvg: caretLeftIconSvg,
    className: "task-image-viewer__nav-btn task-image-viewer__nav-btn--prev"
  });
  const { button: nextBtn } = createViewerIconButton({
    testId: "task-image-viewer-next",
    label: "Next attachment",
    iconSvg: caretRightIconSvg,
    className: "task-image-viewer__nav-btn task-image-viewer__nav-btn--next"
  });
  const canvas = document.createElement("div");
  canvas.className = "task-image-viewer__canvas";
  canvas.setAttribute("data-test-skedpal", "task-image-viewer-canvas");
  const imageWrap = document.createElement("div");
  imageWrap.className = "task-image-viewer__image-wrap";
  imageWrap.setAttribute("data-test-skedpal", "task-image-viewer-image-wrap");
  const image = document.createElement("img");
  image.className = "task-image-viewer__image";
  image.setAttribute("data-test-skedpal", "task-image-viewer-image");
  imageWrap.appendChild(image);
  canvas.appendChild(imageWrap);
  stage.appendChild(prevBtn);
  stage.appendChild(canvas);
  stage.appendChild(nextBtn);

  return { stage, prevBtn, nextBtn, imageWrap, image };
}

function buildTaskImageViewerFilmstrip() {
  const filmstrip = document.createElement("div");
  filmstrip.className = "task-image-viewer__filmstrip";
  filmstrip.setAttribute("data-test-skedpal", "task-image-viewer-filmstrip");
  const thumbs = document.createElement("div");
  thumbs.className = "task-image-viewer__thumbs";
  thumbs.setAttribute("data-test-skedpal", "task-image-viewer-thumbs");
  filmstrip.appendChild(thumbs);
  return { filmstrip, thumbs };
}

function buildTaskImageViewerDom() {
  const overlay = document.createElement("div");
  overlay.className = "task-image-viewer fixed inset-0 z-50 hidden items-center justify-center";
  overlay.setAttribute("aria-hidden", "true");
  overlay.setAttribute("data-test-skedpal", "task-image-viewer");

  const panel = document.createElement("div");
  panel.className = "task-image-viewer__panel";
  panel.setAttribute("data-test-skedpal", "task-image-viewer-panel");

  const headerRefs = buildTaskImageViewerHeader();
  const stageRefs = buildTaskImageViewerStage();
  const filmstripRefs = buildTaskImageViewerFilmstrip();

  panel.appendChild(headerRefs.header);
  panel.appendChild(stageRefs.stage);
  panel.appendChild(filmstripRefs.filmstrip);
  overlay.appendChild(panel);
  document.body?.appendChild(overlay);

  return {
    overlay, panel, title: headerRefs.title, subtitle: headerRefs.subtitle,
    downloadBtn: headerRefs.downloadBtn, downloadLabel: headerRefs.downloadLabel,
    deleteBtn: headerRefs.deleteBtn, deleteLabel: headerRefs.deleteLabel,
    deleteAllBtn: headerRefs.deleteAllBtn, deleteAllLabel: headerRefs.deleteAllLabel,
    closeBtn: headerRefs.closeBtn, prevBtn: stageRefs.prevBtn, nextBtn: stageRefs.nextBtn,
    imageWrap: stageRefs.imageWrap, image: stageRefs.image, filmstrip: filmstripRefs.filmstrip,
    thumbs: filmstripRefs.thumbs
  };
}

function ensureTaskImageViewerDom() {
  if (viewerState.refs) {return viewerState.refs;}
  viewerState.refs = buildTaskImageViewerDom();
  viewerState.cleanupFns = [];

  viewerState.refs.overlay.addEventListener("click", handleTaskImageViewerOverlayClick);
  viewerState.cleanupFns.push(() =>
    viewerState.refs?.overlay?.removeEventListener("click", handleTaskImageViewerOverlayClick)
  );

  viewerState.refs.closeBtn.addEventListener("click", handleTaskImageViewerCloseClick);
  viewerState.cleanupFns.push(() =>
    viewerState.refs?.closeBtn?.removeEventListener("click", handleTaskImageViewerCloseClick)
  );

  viewerState.refs.downloadBtn.addEventListener("click", handleTaskImageViewerDownloadClick);
  viewerState.cleanupFns.push(() =>
    viewerState.refs?.downloadBtn?.removeEventListener("click", handleTaskImageViewerDownloadClick)
  );

  viewerState.refs.deleteBtn.addEventListener("click", handleTaskImageViewerDeleteClick);
  viewerState.cleanupFns.push(() =>
    viewerState.refs?.deleteBtn?.removeEventListener("click", handleTaskImageViewerDeleteClick)
  );

  viewerState.refs.deleteAllBtn.addEventListener("click", handleTaskImageViewerDeleteAllClick);
  viewerState.cleanupFns.push(() =>
    viewerState.refs?.deleteAllBtn?.removeEventListener("click", handleTaskImageViewerDeleteAllClick)
  );

  viewerState.refs.prevBtn.addEventListener("click", handleTaskImageViewerPrevClick);
  viewerState.cleanupFns.push(() =>
    viewerState.refs?.prevBtn?.removeEventListener("click", handleTaskImageViewerPrevClick)
  );

  viewerState.refs.nextBtn.addEventListener("click", handleTaskImageViewerNextClick);
  viewerState.cleanupFns.push(() =>
    viewerState.refs?.nextBtn?.removeEventListener("click", handleTaskImageViewerNextClick)
  );

  viewerState.refs.thumbs.addEventListener("click", handleTaskImageViewerThumbClick);
  viewerState.cleanupFns.push(() =>
    viewerState.refs?.thumbs?.removeEventListener("click", handleTaskImageViewerThumbClick)
  );

  return viewerState.refs;
}

function getActiveTaskImage() {
  return viewerState.taskImages[viewerState.activeIndex] || null;
}

function formatTaskImageViewerTimestamp(value) {
  const date = value ? new Date(value) : null;
  if (!(date instanceof Date) || Number.isNaN(date?.getTime?.())) {return "";}
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit"
  });
}

function buildTaskImageViewerSubtitle(taskImage) {
  if (!taskImage) {return "No attachments";}
  const countLabel = `${viewerState.activeIndex + 1} of ${viewerState.taskImages.length}`;
  const titleLabel = viewerState.taskTitle || "Task attachment";
  const timestampLabel = formatTaskImageViewerTimestamp(taskImage.createdAt);
  return timestampLabel
    ? `${countLabel} • ${titleLabel} • ${timestampLabel}`
    : `${countLabel} • ${titleLabel}`;
}

function clearTaskImageViewerThumbnails() {
  const thumbs = viewerState.refs?.thumbs;
  if (!thumbs?.children?.length) {return;}
  [...thumbs.children].forEach((child) => child?.remove?.());
}

function buildTaskImageViewerThumbnail(taskImage, index, activeIndex) {
  const button = document.createElement("button");
  button.type = "button";
  button.className =
    index === activeIndex
      ? "task-image-viewer__thumb task-image-viewer__thumb--active"
      : "task-image-viewer__thumb";
  button.setAttribute("data-test-skedpal", `task-image-viewer-thumb-${index}`);
  button.setAttribute("data-task-image-viewer-thumb-index", String(index));
  button.setAttribute("aria-label", `Open attachment ${index + 1}`);
  button.title = taskImage?.name || `Attachment ${index + 1}`;
  if (index === activeIndex) {
    button.setAttribute("aria-current", "true");
  }

  if (taskImage?.dataUrl) {
    const image = document.createElement("img");
    image.className = "task-image-viewer__thumb-image";
    image.src = taskImage.dataUrl;
    image.alt = taskImage?.name || `Attachment ${index + 1}`;
    image.setAttribute("data-test-skedpal", `task-image-viewer-thumb-image-${index}`);
    button.appendChild(image);
  } else {
    const placeholder = document.createElement("span");
    placeholder.className = "task-image-viewer__thumb-placeholder";
    placeholder.textContent = "No preview";
    placeholder.setAttribute("data-test-skedpal", `task-image-viewer-thumb-placeholder-${index}`);
    button.appendChild(placeholder);
  }

  return button;
}

function renderTaskImageViewerThumbnails() {
  const refs = viewerState.refs;
  if (!refs?.thumbs) {return;}
  clearTaskImageViewerThumbnails();
  viewerState.taskImages.forEach((taskImage, index) => {
    refs.thumbs.appendChild(
      buildTaskImageViewerThumbnail(taskImage, index, viewerState.activeIndex)
    );
  });
}

function getTaskImageViewerButtonState(current) {
  const isDeleting = viewerState.isDeleting;
  return {
    disableNav: viewerState.taskImages.length <= 1 || isDeleting,
    disableDownload: !current?.dataUrl || isDeleting,
    disableDelete: !current || isDeleting,
    disableDeleteAll: !viewerState.taskImages.length || isDeleting
  };
}

function syncTaskImageViewerButton(button, labelRef, disabled, label) {
  button.disabled = disabled;
  button.classList.toggle("task-image-viewer__icon-btn--disabled", disabled);
  button.title = label;
  button.setAttribute("aria-label", label);
  if (labelRef) {labelRef.textContent = label;}
}

function syncTaskImageViewerButtons() {
  const refs = viewerState.refs;
  if (!refs) {return;}
  const current = getActiveTaskImage();
  const { disableNav, disableDownload, disableDelete, disableDeleteAll } =
    getTaskImageViewerButtonState(current);
  refs.prevBtn.disabled = disableNav;
  refs.nextBtn.disabled = disableNav;
  refs.prevBtn.classList.toggle("task-image-viewer__icon-btn--disabled", disableNav);
  refs.nextBtn.classList.toggle("task-image-viewer__icon-btn--disabled", disableNav);
  syncTaskImageViewerButton(refs.downloadBtn, refs.downloadLabel, disableDownload, TASK_IMAGE_DOWNLOAD_LABEL);
  syncTaskImageViewerButton(
    refs.deleteBtn,
    refs.deleteLabel,
    disableDelete,
    viewerState.deleteAction === "single" ? TASK_IMAGE_DELETING_LABEL : TASK_IMAGE_DELETE_LABEL
  );
  syncTaskImageViewerButton(
    refs.deleteAllBtn,
    refs.deleteAllLabel,
    disableDeleteAll,
    viewerState.deleteAction === "all" ? TASK_IMAGE_DELETING_ALL_LABEL : TASK_IMAGE_DELETE_ALL_LABEL
  );
}

function renderTaskImageViewer() {
  const refs = viewerState.refs;
  if (!refs) {return;}
  const current = getActiveTaskImage();

  refs.title.textContent = current?.name || "Attachment";
  refs.subtitle.textContent = buildTaskImageViewerSubtitle(current);
  refs.image.src = current?.dataUrl || "";
  refs.image.alt =
    current?.name || viewerState.taskTitle
      ? `${current?.name || "Attachment"} preview`
      : "Task attachment preview";

  refs.imageWrap.classList.toggle("task-image-viewer__image-wrap--empty", !current?.dataUrl);
  renderTaskImageViewerThumbnails();
  syncTaskImageViewerButtons();
}

function stepTaskImageViewer(direction) {
  const total = viewerState.taskImages.length;
  if (total <= 1) {return;}
  viewerState.activeIndex = (viewerState.activeIndex + direction + total) % total;
  renderTaskImageViewer();
}

function attachTaskImageViewerKeydown() {
  if (viewerState.keydownCleanup) {return;}
  window.addEventListener("keydown", handleTaskImageViewerKeydown);
  viewerState.keydownCleanup = () => {
    window.removeEventListener("keydown", handleTaskImageViewerKeydown);
    viewerState.keydownCleanup = null;
  };
}

function detachTaskImageViewerKeydown() {
  if (typeof viewerState.keydownCleanup === "function") {
    viewerState.keydownCleanup();
  }
}

export function closeTaskImageViewer() {
  const refs = viewerState.refs;
  if (!refs) {return;}
  refs.overlay.classList.add("hidden");
  refs.overlay.classList.remove("flex");
  refs.overlay.setAttribute("aria-hidden", "true");
  refs.image.src = "";
  clearTaskImageViewerThumbnails();
  viewerState.taskId = "";
  viewerState.taskTitle = "";
  viewerState.taskImages = [];
  viewerState.activeIndex = 0;
  viewerState.isDeleting = false;
  viewerState.deleteAction = "";
  document.body?.classList?.remove("modal-open");
  detachTaskImageViewerKeydown();
}

function handleTaskImageViewerOverlayClick(event) {
  if (event.target !== viewerState.refs?.overlay) {return;}
  closeTaskImageViewer();
}

function handleTaskImageViewerCloseClick() {
  closeTaskImageViewer();
}

function handleTaskImageViewerPrevClick() {
  stepTaskImageViewer(-ONE);
}

function handleTaskImageViewerNextClick() {
  stepTaskImageViewer(1);
}

function sanitizeTaskImageDownloadName(name) {
  const trimmed = String(name || "").trim();
  if (!trimmed) {return "task-attachment";}
  return trimmed.replace(/[\\/:*?"<>|]+/g, "-");
}

function buildTaskImageDownloadName(taskImage) {
  return sanitizeTaskImageDownloadName(taskImage?.name || "task-attachment");
}

function triggerTaskImageDownload(taskImage) {
  if (!taskImage?.dataUrl) {return false;}
  const link = document.createElement("a");
  link.href = taskImage.dataUrl;
  link.download = buildTaskImageDownloadName(taskImage);
  link.setAttribute("data-test-skedpal", "task-image-viewer-download-link");
  document.body?.appendChild(link);
  if (typeof link.click === "function") {
    link.click();
  }
  link.remove?.();
  return true;
}

function handleTaskImageViewerDownloadClick() {
  triggerTaskImageDownload(getActiveTaskImage());
}

function buildViewerFallbackTask() {
  return {
    id: viewerState.taskId,
    title: viewerState.taskTitle,
    imageIds: viewerState.taskImages.map((taskImage) => taskImage?.id).filter(Boolean)
  };
}

function dispatchTaskImageViewerTaskUpdate() {
  if (typeof window?.dispatchEvent !== "function") {return;}
  window.dispatchEvent(new Event("skedpal:tasks-updated"));
}

async function syncTaskImageViewerStateFromStorage(options = {}) {
  const { preferredTaskImageId = "" } = options;
  if (!viewerState.taskId || !viewerState.refs) {return;}
  const task =
    state.tasksCache.find((entry) => entry?.id === viewerState.taskId) || buildViewerFallbackTask();
  const previousActiveTaskImageId = getActiveTaskImage()?.id || "";
  const taskImages = sortTaskImages(task, await getTaskImagesByTaskId(viewerState.taskId));
  /* c8 ignore next 3 */
  if (!taskImages.length) {
    closeTaskImageViewer();
    return;
  }
  /* c8 ignore next */
  viewerState.taskTitle = task.title || viewerState.taskTitle;
  viewerState.taskImages = taskImages;
  const nextActiveTaskImageId = [preferredTaskImageId, previousActiveTaskImageId].find((id) =>
    taskImages.some((taskImage) => taskImage?.id === id)
  );
  const nextActiveIndex = taskImages.findIndex(
    (taskImage) => taskImage?.id === nextActiveTaskImageId
  );
  viewerState.activeIndex = nextActiveIndex >= 0 ? nextActiveIndex : 0;
  renderTaskImageViewer();
}

function showTaskImageDeleteUndo(taskSnapshot, taskImage) {
  if (!taskSnapshot?.id || !taskImage?.id) {return;}
  showUndoBanner(TASK_IMAGE_DELETED_LABEL, async () => {
    const restore = await restoreTaskImageAttachment(taskSnapshot, taskImage);
    dispatchTaskImageViewerTaskUpdate();
    /* c8 ignore next 5 */
  if (viewerState.taskId === taskSnapshot.id) {
      await syncTaskImageViewerStateFromStorage({
        preferredTaskImageId: restore?.restoredTaskImage?.id || taskImage.id
      });
    }
  });
}

function showTaskImagesDeleteUndo(taskSnapshot, taskImages) {
  const restoredTaskImages = Array.isArray(taskImages) ? taskImages.filter((taskImage) => taskImage?.id) : [];
  if (!taskSnapshot?.id || !restoredTaskImages.length) {return;}
  showUndoBanner(TASK_IMAGE_DELETED_ALL_LABEL, async () => {
    await restoreTaskImageAttachments(taskSnapshot, restoredTaskImages);
    dispatchTaskImageViewerTaskUpdate();
  });
}

async function handleTaskImageViewerDeleteClick() {
  const current = getActiveTaskImage();
  if (!current?.id || viewerState.isDeleting) {return;}
  viewerState.isDeleting = true;
  viewerState.deleteAction = "single";
  renderTaskImageViewer();
  try {
    const task =
      state.tasksCache.find((entry) => entry?.id === viewerState.taskId) || buildViewerFallbackTask();
    const taskSnapshot = JSON.parse(JSON.stringify(task));
    const taskImageSnapshot = JSON.parse(JSON.stringify(current));
    const result = await removeTaskImageAttachment(task, current.id);
    viewerState.taskTitle = result?.updatedTask?.title || viewerState.taskTitle;
    viewerState.taskImages = viewerState.taskImages.filter((taskImage) => taskImage?.id !== current.id);
    if (!viewerState.taskImages.length) {
      closeTaskImageViewer();
      dispatchTaskImageViewerTaskUpdate();
      showTaskImageDeleteUndo(taskSnapshot, taskImageSnapshot);
      return;
    }
    viewerState.activeIndex = Math.min(viewerState.activeIndex, viewerState.taskImages.length - 1);
    dispatchTaskImageViewerTaskUpdate();
    showTaskImageDeleteUndo(taskSnapshot, taskImageSnapshot);
  } catch (error) {
    console.error("Failed to delete task attachment.", error);
  } finally {
    viewerState.isDeleting = false;
    viewerState.deleteAction = "";
    if (viewerState.refs && !viewerState.refs.overlay.classList.contains("hidden")) {
      renderTaskImageViewer();
    }
  }
}

async function handleTaskImageViewerDeleteAllClick() {
  if (!viewerState.taskImages.length || viewerState.isDeleting) {return;}
  viewerState.isDeleting = true;
  viewerState.deleteAction = "all";
  renderTaskImageViewer();
  try {
    const task =
      state.tasksCache.find((entry) => entry?.id === viewerState.taskId) || buildViewerFallbackTask();
    const taskSnapshot = JSON.parse(JSON.stringify(task));
    const taskImageSnapshots = viewerState.taskImages.map((taskImage) => JSON.parse(JSON.stringify(taskImage)));
    const result = await removeAllTaskImageAttachments(task);
    viewerState.taskTitle = result?.updatedTask?.title || viewerState.taskTitle;
    closeTaskImageViewer();
    dispatchTaskImageViewerTaskUpdate();
    showTaskImagesDeleteUndo(taskSnapshot, taskImageSnapshots);
  } catch (error) {
    console.error("Failed to delete all task attachments.", error);
  } finally {
    viewerState.isDeleting = false;
    viewerState.deleteAction = "";
    if (viewerState.refs && !viewerState.refs.overlay.classList.contains("hidden")) {
      renderTaskImageViewer();
    }
  }
}

function findTaskImageViewerThumbnailTarget(target) {
  let node = target || null;
  while (node) {
    if (node?.dataset?.taskImageViewerThumbIndex !== undefined) {return node;}
    node = node.parentElement || null;
  }
  return null;
}

function handleTaskImageViewerThumbClick(event) {
  const target = findTaskImageViewerThumbnailTarget(event.target);
  const index = Number.parseInt(target?.dataset?.taskImageViewerThumbIndex || "", 10);
  if (!Number.isInteger(index) || index < 0 || index >= viewerState.taskImages.length) {return;}
  if (index === viewerState.activeIndex) {return;}
  viewerState.activeIndex = index;
  renderTaskImageViewer();
}

function handleTaskImageViewerKeydown(event) {
  if (viewerState.refs?.overlay?.classList?.contains("hidden")) {return;}
  if (event.key === ESC_KEY) {
    event.preventDefault();
    closeTaskImageViewer();
    return;
  }
  if (event.key === "ArrowLeft") {
    event.preventDefault();
    stepTaskImageViewer(-ONE);
    return;
  }
  if (event.key === "ArrowRight") {
    event.preventDefault();
    stepTaskImageViewer(1);
  }
}

export async function openTaskImageViewer(taskId) {
  if (!taskId) {return false;}
  const task = state.tasksCache.find((entry) => entry?.id === taskId);
  if (!task) {return false;}
  const refs = ensureTaskImageViewerDom();
  const taskImages = sortTaskImages(task, await getTaskImagesByTaskId(taskId));
  if (!taskImages.length) {return false;}
  viewerState.taskId = taskId;
  viewerState.taskTitle = task.title || "Task attachment";
  viewerState.taskImages = taskImages;
  viewerState.activeIndex = 0;
  viewerState.isDeleting = false;
  viewerState.deleteAction = "";
  renderTaskImageViewer();
  refs.overlay.classList.remove("hidden");
  refs.overlay.classList.add("flex");
  refs.overlay.setAttribute("aria-hidden", "false");
  document.body?.classList?.add("modal-open");
  attachTaskImageViewerKeydown();
  return true;
}

export function cleanupTaskImageViewer() {
  closeTaskImageViewer();
  viewerState.cleanupFns.forEach((cleanup) => cleanup());
  viewerState.cleanupFns = [];
  viewerState.refs?.overlay?.remove?.();
  viewerState.refs = null;
  viewerState.taskId = "";
  viewerState.taskTitle = "";
  viewerState.taskImages = [];
  viewerState.activeIndex = 0;
  viewerState.isDeleting = false;
  viewerState.deleteAction = "";
}
