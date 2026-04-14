import { getTaskImagesByTaskId } from "../../data/db.js";
import {
  ESC_KEY,
  ONE,
  minusIconSvg,
  plusIconSvg,
  TASK_IMAGE_DELETED_ALL_LABEL,
  TASK_IMAGE_DELETED_LABEL,
  TASK_IMAGE_DELETE_ALL_LABEL,
  TASK_IMAGE_DELETE_LABEL,
  TASK_IMAGE_DELETING_ALL_LABEL,
  TASK_IMAGE_DELETING_LABEL,
  TASK_IMAGE_DOWNLOAD_LABEL,
  TASK_IMAGE_EXIT_FULL_PAGE_LABEL,
  TASK_IMAGE_FULL_PAGE_LABEL,
  TASK_IMAGE_VIEWER_DEFAULT_ZOOM,
  TASK_IMAGE_VIEWER_MAX_ZOOM,
  TASK_IMAGE_VIEWER_MIN_ZOOM,
  TASK_IMAGE_VIEWER_PERCENT_SCALE,
  TASK_IMAGE_VIEWER_ZOOM_PRECISION,
  TASK_IMAGE_VIEWER_ZOOM_STEP,
  TASK_IMAGE_ZOOM_IN_LABEL,
  TASK_IMAGE_ZOOM_OUT_LABEL,
  fullPageEnterIconSvg,
  fullPageExitIconSvg
} from "../constants.js";
import { showUndoBanner } from "../notifications.js";
import { state } from "../state/page-state.js";
import { buildTaskImageViewerDom } from "./task-image-viewer-dom.js";
import {
  buildTaskImageViewerSubtitle,
  clearTaskImageViewerThumbnails,
  renderTaskImageViewerThumbnails
} from "./task-image-viewer-render.js";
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
  zoomLevel: TASK_IMAGE_VIEWER_DEFAULT_ZOOM,
  isFullPage: false,
  isDeleting: false,
  deleteAction: ""
};

function ensureTaskImageViewerDom() {
  if (viewerState.refs) {return viewerState.refs;}

  viewerState.refs = buildTaskImageViewerDom();
  viewerState.cleanupFns = [];

  const listenerMap = [
    ["overlay", "click", handleTaskImageViewerOverlayClick],
    ["closeBtn", "click", handleTaskImageViewerCloseClick],
    ["zoomOutBtn", "click", handleTaskImageViewerZoomOutClick],
    ["zoomInBtn", "click", handleTaskImageViewerZoomInClick],
    ["fullPageBtn", "click", handleTaskImageViewerFullPageClick],
    ["downloadBtn", "click", handleTaskImageViewerDownloadClick],
    ["deleteBtn", "click", handleTaskImageViewerDeleteClick],
    ["deleteAllBtn", "click", handleTaskImageViewerDeleteAllClick],
    ["prevBtn", "click", handleTaskImageViewerPrevClick],
    ["nextBtn", "click", handleTaskImageViewerNextClick],
    ["thumbs", "click", handleTaskImageViewerThumbClick]
  ];

  listenerMap.forEach(([refName, eventName, handler]) => {
    viewerState.refs?.[refName]?.addEventListener(eventName, handler);
    viewerState.cleanupFns.push(() =>
      viewerState.refs?.[refName]?.removeEventListener(eventName, handler)
    );
  });

  return viewerState.refs;
}

function getActiveTaskImage() {
  return viewerState.taskImages[viewerState.activeIndex] || null;
}

function clampTaskImageViewerZoom(value) {
  const numericValue = Number(value);
  if (!Number.isFinite(numericValue)) {return TASK_IMAGE_VIEWER_DEFAULT_ZOOM;}
  return Math.min(
    TASK_IMAGE_VIEWER_MAX_ZOOM,
    Math.max(
      TASK_IMAGE_VIEWER_MIN_ZOOM,
      Number(numericValue.toFixed(TASK_IMAGE_VIEWER_ZOOM_PRECISION))
    )
  );
}

function hasActiveTaskImagePreview() {
  return Boolean(getActiveTaskImage()?.dataUrl);
}

function syncTaskImageViewerViewport() {
  const refs = viewerState.refs;
  if (!refs) {return;}

  const hasPreview = hasActiveTaskImagePreview();
  const isFullPage = viewerState.isFullPage && hasPreview;
  refs.panel.classList.toggle("task-image-viewer__panel--full-page", isFullPage);
  refs.imageWrap.classList.toggle("task-image-viewer__image-wrap--full-page", isFullPage);

  if (!hasPreview || viewerState.zoomLevel === TASK_IMAGE_VIEWER_DEFAULT_ZOOM) {
    refs.image.style.width = "";
    refs.image.style.maxWidth = "";
    refs.image.style.maxHeight = "";
    return;
  }

  refs.image.style.width =
    `${Math.round(viewerState.zoomLevel * TASK_IMAGE_VIEWER_PERCENT_SCALE)}%`;
  refs.image.style.maxWidth = "none";
  refs.image.style.maxHeight = "none";
}

function resetTaskImageViewerViewport() {
  viewerState.zoomLevel = TASK_IMAGE_VIEWER_DEFAULT_ZOOM;
  viewerState.isFullPage = false;

  if (viewerState.refs?.imageWrap) {
    viewerState.refs.imageWrap.scrollLeft = 0;
    viewerState.refs.imageWrap.scrollTop = 0;
  }

  syncTaskImageViewerViewport();
}

function setTaskImageViewerZoom(nextZoom) {
  const clampedZoom = clampTaskImageViewerZoom(nextZoom);
  if (clampedZoom === viewerState.zoomLevel) {return;}
  viewerState.zoomLevel = clampedZoom;
  syncTaskImageViewerViewport();
  syncTaskImageViewerButtons();
}

function toggleTaskImageViewerFullPage() {
  if (!hasActiveTaskImagePreview()) {return;}
  viewerState.isFullPage = !viewerState.isFullPage;
  syncTaskImageViewerViewport();
  syncTaskImageViewerButtons();
}

function getTaskImageViewerButtonState(current) {
  const hasPreview = Boolean(current?.dataUrl);
  const { isDeleting, taskImages, zoomLevel } = viewerState;

  return {
    disableNav: taskImages.length <= 1 || isDeleting,
    disableZoomOut: !hasPreview || isDeleting || zoomLevel <= TASK_IMAGE_VIEWER_MIN_ZOOM,
    disableZoomIn: !hasPreview || isDeleting || zoomLevel >= TASK_IMAGE_VIEWER_MAX_ZOOM,
    disableFullPage: !hasPreview || isDeleting,
    disableDownload: !hasPreview || isDeleting,
    disableDelete: !current || isDeleting,
    disableDeleteAll: !taskImages.length || isDeleting
  };
}

function syncTaskImageViewerButton(button, labelRef, disabled, label, iconRef, iconSvg = "") {
  button.disabled = disabled;
  button.classList.toggle("task-image-viewer__icon-btn--disabled", disabled);
  button.title = label;
  button.setAttribute("aria-label", label);
  if (labelRef) {labelRef.textContent = label;}
  if (iconRef) {iconRef.innerHTML = iconSvg;}
}

function syncTaskImageViewerButtons() {
  const refs = viewerState.refs;
  if (!refs) {return;}

  const current = getActiveTaskImage();
  const buttonState = getTaskImageViewerButtonState(current);
  const fullPageLabel = viewerState.isFullPage
    ? TASK_IMAGE_EXIT_FULL_PAGE_LABEL
    : TASK_IMAGE_FULL_PAGE_LABEL;
  const fullPageIcon = viewerState.isFullPage
    ? fullPageExitIconSvg
    : fullPageEnterIconSvg;

  refs.prevBtn.disabled = buttonState.disableNav;
  refs.nextBtn.disabled = buttonState.disableNav;
  refs.prevBtn.classList.toggle("task-image-viewer__icon-btn--disabled", buttonState.disableNav);
  refs.nextBtn.classList.toggle("task-image-viewer__icon-btn--disabled", buttonState.disableNav);

  syncTaskImageViewerButton(
    refs.zoomInBtn,
    refs.zoomInLabel,
    buttonState.disableZoomIn,
    TASK_IMAGE_ZOOM_IN_LABEL,
    refs.zoomInIcon,
    plusIconSvg
  );
  syncTaskImageViewerButton(
    refs.zoomOutBtn,
    refs.zoomOutLabel,
    buttonState.disableZoomOut,
    TASK_IMAGE_ZOOM_OUT_LABEL,
    refs.zoomOutIcon,
    minusIconSvg
  );
  syncTaskImageViewerButton(
    refs.fullPageBtn,
    refs.fullPageLabel,
    buttonState.disableFullPage,
    fullPageLabel,
    refs.fullPageIcon,
    fullPageIcon
  );
  syncTaskImageViewerButton(
    refs.downloadBtn,
    refs.downloadLabel,
    buttonState.disableDownload,
    TASK_IMAGE_DOWNLOAD_LABEL
  );
  syncTaskImageViewerButton(
    refs.deleteBtn,
    refs.deleteLabel,
    buttonState.disableDelete,
    viewerState.deleteAction === "single" ? TASK_IMAGE_DELETING_LABEL : TASK_IMAGE_DELETE_LABEL
  );
  syncTaskImageViewerButton(
    refs.deleteAllBtn,
    refs.deleteAllLabel,
    buttonState.disableDeleteAll,
    viewerState.deleteAction === "all" ? TASK_IMAGE_DELETING_ALL_LABEL : TASK_IMAGE_DELETE_ALL_LABEL
  );
}

function renderTaskImageViewer() {
  const refs = viewerState.refs;
  if (!refs) {return;}

  const current = getActiveTaskImage();
  refs.title.textContent = current?.name || "Attachment";
  refs.subtitle.textContent = buildTaskImageViewerSubtitle(current, viewerState);
  refs.image.src = current?.dataUrl || "";
  refs.image.alt =
    current?.name || viewerState.taskTitle
      ? `${current?.name || "Attachment"} preview`
      : "Task attachment preview";

  refs.imageWrap.classList.toggle("task-image-viewer__image-wrap--empty", !current?.dataUrl);
  syncTaskImageViewerViewport();
  renderTaskImageViewerThumbnails(refs, viewerState.taskImages, viewerState.activeIndex);
  syncTaskImageViewerButtons();
}

function stepTaskImageViewer(direction) {
  const total = viewerState.taskImages.length;
  if (total <= 1) {return;}
  viewerState.activeIndex = (viewerState.activeIndex + direction + total) % total;
  resetTaskImageViewerViewport();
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

function resetTaskImageViewerState() {
  viewerState.taskId = "";
  viewerState.taskTitle = "";
  viewerState.taskImages = [];
  viewerState.activeIndex = 0;
  viewerState.zoomLevel = TASK_IMAGE_VIEWER_DEFAULT_ZOOM;
  viewerState.isFullPage = false;
  viewerState.isDeleting = false;
  viewerState.deleteAction = "";
}

export function closeTaskImageViewer() {
  const refs = viewerState.refs;
  if (!refs) {return;}

  resetTaskImageViewerViewport();
  refs.overlay.classList.add("hidden");
  refs.overlay.classList.remove("flex");
  refs.overlay.setAttribute("aria-hidden", "true");
  refs.image.src = "";
  clearTaskImageViewerThumbnails(refs.thumbs);
  resetTaskImageViewerState();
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

function handleTaskImageViewerZoomOutClick() {
  setTaskImageViewerZoom(viewerState.zoomLevel - TASK_IMAGE_VIEWER_ZOOM_STEP);
}

function handleTaskImageViewerZoomInClick() {
  setTaskImageViewerZoom(viewerState.zoomLevel + TASK_IMAGE_VIEWER_ZOOM_STEP);
}

function handleTaskImageViewerFullPageClick() {
  toggleTaskImageViewerFullPage();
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
  if ((taskImages[viewerState.activeIndex]?.id || "") !== previousActiveTaskImageId) {
    resetTaskImageViewerViewport();
  }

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
  const restoredTaskImages = Array.isArray(taskImages)
    ? taskImages.filter((taskImage) => taskImage?.id)
    : [];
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
    const taskImageSnapshots = viewerState.taskImages.map((taskImage) =>
      JSON.parse(JSON.stringify(taskImage))
    );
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
  resetTaskImageViewerViewport();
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
  viewerState.zoomLevel = TASK_IMAGE_VIEWER_DEFAULT_ZOOM;
  viewerState.isFullPage = false;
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
  resetTaskImageViewerState();
}
