import { getTaskImagesByTaskId } from "../../data/db.js";
import { isImageAttachment } from "../../data/task-attachment-files.js";
import {
  DIALOG_CLOSE_BUTTON_CLASS,
  MODAL_OPEN_ATTR,
  TASK_IMAGE_DELETED_ALL_LABEL,
  TASK_IMAGE_DELETED_LABEL,
  TASK_IMAGE_DELETE_ALL_LABEL,
  TASK_IMAGE_DELETE_LABEL,
  TASK_IMAGE_DELETING_LABEL,
  TASK_IMAGE_DOWNLOAD_LABEL,
  TASK_IMAGE_FULL_PAGE_LABEL,
  TASK_IMAGE_VIEWER_CLOSE_LABEL,
  TASK_IMAGE_VIEWER_NEXT_LABEL,
  TASK_IMAGE_VIEWER_PREVIOUS_LABEL,
  TASK_IMAGE_ZOOM_IN_LABEL,
  TASK_IMAGE_ZOOM_OUT_LABEL,
  domRefs,
  downloadIconSvg,
  removeAllIconSvg,
  removeIconSvg
} from "../constants.js";
import { applyDialogCloseButton } from "../icon-button.js";
import { showUndoBanner } from "../notifications.js";
import { state } from "../state/page-state.js";
import { restoreFocusWithoutTooltip } from "../tooltip.js";
import {
  createTaskImageViewerToolbarButton,
  findTaskImageViewerNodeByClass,
  findTaskImageViewerNodesByClass,
  findTaskImageViewerNodesByTestAttr
} from "./task-image-viewer-dom.js";
import {
  buildTaskImageViewerSettings,
  buildViewerFallbackTask,
  configureTaskImageViewerSession,
  dispatchTaskImageViewerTaskUpdate,
  isManagedTaskImage,
  readNotesImagesForViewer,
  releaseNotesImagePreview,
  showImageViewerOverNotes,
  syncTaskImageViewerStateFromTask,
  taskImageViewerDeleteAllLabel,
  triggerTaskImageDownload
} from "./task-image-viewer-helpers.js";
import {
  buildTaskImageViewerGalleryItems,
  getTaskAttachmentImagePreview
} from "./task-image-viewer-render.js";
import { createAttachmentVideoController } from "./task-image-viewer-video.js";
import { setupTaskImageViewerWheelZoom } from "./task-image-viewer-wheel-zoom.js";
import {
  removeAllTaskImageAttachments,
  removeTaskImageAttachment,
  restoreTaskImageAttachments,
  restoreTaskImageAttachment,
  sortTaskImages
} from "./task-images.js";

const TASK_IMAGE_VIEWER_HOST_TEST_ID = "task-image-viewer-host";
const TASK_IMAGE_VIEWER_SEPARATOR_TEST_ID = "task-image-viewer-action-separator";
const TASK_IMAGE_VIEWER_DELETE_ACTION_SINGLE = "single";
const TASK_IMAGE_VIEWER_DELETE_ACTION_ALL = "all";
const TASK_IMAGE_VIEWER_GLOBALS = ["lightGallery", "lgThumbnail", "lgZoom", "lgFullscreen"];
const attachmentVideo = createAttachmentVideoController();

const viewerState = {
  cleanupFns: [],
  host: null,
  instance: null,
  dom: null,
  controlRefs: null,
  isOpen: false,
  isDeleting: false,
  deleteAction: "",
  taskId: "",
  taskTitle: "",
  taskImages: [],
  imageObjectUrls: [],
  restoreNotesUnderlay: null,
  activeIndex: 0,
  returnFocusTo: null,
  canDelete: true,
  deleteSingleAttachmentFn: null,
  deleteAllAttachmentsFn: null,
  afterDeleteFn: null
};

function getTaskImageViewerGlobals() {
  const globals = Object.fromEntries(
    TASK_IMAGE_VIEWER_GLOBALS.map((name) => [name, window?.[name] || null])
  );
  return typeof globals.lightGallery === "function" ? globals : null;
}

function getActiveTaskImage() { return viewerState.taskImages[viewerState.activeIndex] || null; }

function resetTaskImageViewerState() {
  releaseNotesImagePreview(viewerState);
  viewerState.isDeleting = false;
  viewerState.deleteAction = "";
  viewerState.taskId = "";
  viewerState.taskTitle = "";
  viewerState.taskImages = [];
  viewerState.activeIndex = 0;
  viewerState.returnFocusTo = null;
  viewerState.canDelete = true;
  viewerState.deleteSingleAttachmentFn = null;
  viewerState.deleteAllAttachmentsFn = null;
  viewerState.afterDeleteFn = null;
}

function setTaskImageViewerButtonState(button, disabled, label, labelRef = null) {
  if (!button) {return;}
  button.disabled = disabled;
  button.setAttribute("aria-label", label);
  button.setAttribute("data-skedpal-tooltip", label);
  button.removeAttribute?.("title");
  button.classList?.toggle?.("task-image-viewer__custom-btn--disabled", disabled);
  button.classList?.toggle?.("disabled", disabled);
  if (labelRef) {
    labelRef.textContent = label;
  }
}

function setTaskImageViewerBuiltInButtonState(button, disabled, label) {
  if (!button) {return;}
  button.disabled = disabled;
  button.setAttribute("aria-label", label);
  button.setAttribute("data-skedpal-tooltip", label);
  button.removeAttribute?.("title");
  button.classList?.toggle?.("task-image-viewer__control--disabled", disabled);
  button.classList?.toggle?.("disabled", disabled);
}

function getTaskImageViewerDom() {
  const body = document.body;
  if (!body) {return null;}

  const containers = findTaskImageViewerNodesByClass(body, "lg-container");
  const container = containers[containers.length - 1] || null;
  const overlay = findTaskImageViewerNodeByClass(container, "lg-backdrop");
  const panel = findTaskImageViewerNodeByClass(container, "lg-outer");
  const stage = findTaskImageViewerNodeByClass(panel, "lg-content");
  const toolbar = findTaskImageViewerNodeByClass(panel, "lg-toolbar");
  const counter = findTaskImageViewerNodeByClass(toolbar, "lg-counter");
  const closeBtn = findTaskImageViewerNodeByClass(toolbar, "lg-close");
  const prevBtn = findTaskImageViewerNodeByClass(panel, "lg-prev");
  const nextBtn = findTaskImageViewerNodeByClass(panel, "lg-next");
  const zoomInBtn = findTaskImageViewerNodeByClass(toolbar, "lg-zoom-in");
  const zoomOutBtn = findTaskImageViewerNodeByClass(toolbar, "lg-zoom-out");
  const fullscreenBtn = findTaskImageViewerNodeByClass(toolbar, "lg-fullscreen");
  const thumbs = findTaskImageViewerNodeByClass(panel, "lg-thumb");
  const filmstrip = findTaskImageViewerNodeByClass(panel, "lg-thumb-outer");

  if (!container || !panel) {return null;}

  return {
    container,
    overlay,
    panel,
    stage,
    toolbar,
    counter,
    closeBtn,
    prevBtn,
    nextBtn,
    zoomInBtn,
    zoomOutBtn,
    fullscreenBtn,
    filmstrip,
    thumbs
  };
}

function applyTaskImageViewerDomTestAttrs(dom) {
  if (!dom) {return;}
  dom.container.setAttribute("data-test-skedpal", "task-image-viewer");
  dom.panel.setAttribute("data-test-skedpal", "task-image-viewer-panel");
  dom.stage?.setAttribute("data-test-skedpal", "task-image-viewer-stage");
  dom.toolbar?.setAttribute("data-test-skedpal", "task-image-viewer-actions");
  if (dom.closeBtn && !dom.closeBtn.classList.contains(DIALOG_CLOSE_BUTTON_CLASS)) {
    dom.closeBtn.setAttribute("data-test-skedpal", "task-image-viewer-close");
    applyDialogCloseButton(dom.closeBtn, TASK_IMAGE_VIEWER_CLOSE_LABEL);
  }
  dom.prevBtn?.setAttribute("data-test-skedpal", "task-image-viewer-prev");
  dom.nextBtn?.setAttribute("data-test-skedpal", "task-image-viewer-next");
  dom.zoomInBtn?.setAttribute("data-test-skedpal", "task-image-viewer-zoom-in");
  dom.zoomOutBtn?.setAttribute("data-test-skedpal", "task-image-viewer-zoom-out");
  dom.fullscreenBtn?.setAttribute("data-test-skedpal", "task-image-viewer-full-page");
  dom.filmstrip?.setAttribute("data-test-skedpal", "task-image-viewer-filmstrip");
  dom.thumbs?.setAttribute("data-test-skedpal", "task-image-viewer-thumbs");
}

function applyTaskImageViewerMediaTestAttrs(dom) {
  const panel = dom?.panel;
  if (!panel) {return;}

  findTaskImageViewerNodesByClass(panel, "lg-image").forEach((image) => {
    image.removeAttribute?.("data-test-skedpal");
  });

  findTaskImageViewerNodesByClass(panel, "lg-current").forEach((slide) => {
    const image = findTaskImageViewerNodeByClass(slide, "lg-image");
    image?.setAttribute("data-test-skedpal", "task-image-viewer-image");
  });
}

function applyTaskImageViewerThumbTestAttrs(dom) {
  const thumbItems = findTaskImageViewerNodesByClass(dom?.panel, "lg-thumb-item");
  thumbItems.forEach((thumb, index) => {
    thumb.setAttribute("data-test-skedpal", `task-image-viewer-thumb-${index}`);

    const thumbImage = findTaskImageViewerNodeByClass(thumb, "lg-thumb-item-image");
    if (thumbImage) {
      thumbImage.setAttribute("data-test-skedpal", `task-image-viewer-thumb-image-${index}`);
    }

    if (!getTaskAttachmentImagePreview(viewerState.taskImages[index])) {
      thumb.setAttribute("data-task-image-viewer-placeholder", "true");
    } else {
      thumb.removeAttribute?.("data-task-image-viewer-placeholder");
    }
  });
}

function insertTaskImageViewerToolbarNode(toolbar, node) {
  const closeBtn = findTaskImageViewerNodeByClass(toolbar, "lg-close");
  if (closeBtn?.parentElement === toolbar && typeof toolbar.insertBefore === "function") {
    toolbar.insertBefore(node, closeBtn);
    return;
  }

  toolbar.appendChild(node);
}

function teardownTaskImageViewerControls() {
  const refs = viewerState.controlRefs;
  if (!refs) {return;}
  refs.downloadBtn?.removeEventListener("click", handleTaskImageViewerDownloadClick);
  refs.deleteBtn?.removeEventListener("click", handleTaskImageViewerDeleteClick);
  refs.deleteAllBtn?.removeEventListener("click", handleTaskImageViewerDeleteAllClick);
  refs.cleanupWheelZoom?.();
  viewerState.controlRefs = null;
}

function cleanupTaskImageViewerToolbar(toolbar) {
  if (!toolbar) {return;}
  [TASK_IMAGE_VIEWER_SEPARATOR_TEST_ID, "task-image-viewer-download", "task-image-viewer-delete", "task-image-viewer-delete-all"].forEach((testId) => {
    findTaskImageViewerNodesByTestAttr(toolbar, testId).forEach((node) => node.remove?.());
  });
}
function hasAttachedTaskImageViewerControls({ toolbar, stage }, refs) {
  return Boolean(toolbar && refs && refs.toolbar === toolbar && refs.stage === stage &&
    refs.downloadBtn?.parentElement === toolbar &&
    refs.deleteBtn?.parentElement === toolbar &&
    refs.deleteAllBtn?.parentElement === toolbar &&
    refs.separator?.parentElement === toolbar);
}

function ensureTaskImageViewerControls(dom) {
  const toolbar = dom?.toolbar;
  if (!toolbar) {return null;}

  if (hasAttachedTaskImageViewerControls(dom, viewerState.controlRefs)) {
    return viewerState.controlRefs;
  }

  teardownTaskImageViewerControls();
  cleanupTaskImageViewerToolbar(toolbar);

  const separator = document.createElement("span");
  separator.className = "task-image-viewer__toolbar-separator";
  separator.setAttribute("aria-hidden", "true");
  separator.setAttribute("data-test-skedpal", TASK_IMAGE_VIEWER_SEPARATOR_TEST_ID);

  const downloadControl = createTaskImageViewerToolbarButton({
    testId: "task-image-viewer-download",
    label: TASK_IMAGE_DOWNLOAD_LABEL,
    iconSvg: downloadIconSvg,
    className: "task-image-viewer__custom-btn--download"
  });
  const deleteControl = createTaskImageViewerToolbarButton({
    testId: "task-image-viewer-delete",
    label: TASK_IMAGE_DELETE_LABEL,
    iconSvg: removeIconSvg,
    className: "task-image-viewer__custom-btn--danger task-image-viewer__custom-btn--delete"
  });
  const deleteAllControl = createTaskImageViewerToolbarButton({
    testId: "task-image-viewer-delete-all",
    label: TASK_IMAGE_DELETE_ALL_LABEL,
    iconSvg: removeAllIconSvg,
    className: "task-image-viewer__custom-btn--danger task-image-viewer__custom-btn--delete-all"
  });

  downloadControl.button.addEventListener("click", handleTaskImageViewerDownloadClick);
  deleteControl.button.addEventListener("click", handleTaskImageViewerDeleteClick);
  deleteAllControl.button.addEventListener("click", handleTaskImageViewerDeleteAllClick);

  insertTaskImageViewerToolbarNode(toolbar, separator);
  insertTaskImageViewerToolbarNode(toolbar, downloadControl.button);
  insertTaskImageViewerToolbarNode(toolbar, deleteControl.button);
  insertTaskImageViewerToolbarNode(toolbar, deleteAllControl.button);

  viewerState.controlRefs = {
    toolbar,
    stage: dom.stage,
    cleanupWheelZoom: setupTaskImageViewerWheelZoom(dom, viewerState.instance),
    separator,
    downloadBtn: downloadControl.button,
    downloadLabel: downloadControl.srLabel,
    deleteBtn: deleteControl.button,
    deleteLabel: deleteControl.srLabel,
    deleteAllBtn: deleteAllControl.button,
    deleteAllLabel: deleteAllControl.srLabel
  };

  return viewerState.controlRefs;
}

function syncTaskImageViewerBuiltInButtons(dom, disableNavigation, hasPreview) {
  setTaskImageViewerBuiltInButtonState(dom.prevBtn, disableNavigation, TASK_IMAGE_VIEWER_PREVIOUS_LABEL);
  setTaskImageViewerBuiltInButtonState(dom.nextBtn, disableNavigation, TASK_IMAGE_VIEWER_NEXT_LABEL);
  setTaskImageViewerBuiltInButtonState(dom.zoomInBtn, !hasPreview || viewerState.isDeleting, TASK_IMAGE_ZOOM_IN_LABEL);
  setTaskImageViewerBuiltInButtonState(dom.zoomOutBtn, !hasPreview || viewerState.isDeleting, TASK_IMAGE_ZOOM_OUT_LABEL);
  setTaskImageViewerBuiltInButtonState(dom.fullscreenBtn, !hasPreview || viewerState.isDeleting, TASK_IMAGE_FULL_PAGE_LABEL);
  setTaskImageViewerBuiltInButtonState(dom.closeBtn, false, TASK_IMAGE_VIEWER_CLOSE_LABEL);
}

function syncTaskImageViewerCustomButtons(controlRefs, current) {
  const canDownload = current?.blob instanceof Blob || Boolean(getTaskAttachmentImagePreview(current));
  setTaskImageViewerButtonState(controlRefs?.downloadBtn, !canDownload || viewerState.isDeleting, TASK_IMAGE_DOWNLOAD_LABEL, controlRefs?.downloadLabel);
  setTaskImageViewerButtonState(controlRefs?.deleteBtn, !viewerState.canDelete || !isManagedTaskImage(current) || viewerState.isDeleting, viewerState.deleteAction === TASK_IMAGE_VIEWER_DELETE_ACTION_SINGLE ? TASK_IMAGE_DELETING_LABEL : TASK_IMAGE_DELETE_LABEL, controlRefs?.deleteLabel);
  setTaskImageViewerButtonState(controlRefs?.deleteAllBtn, !viewerState.canDelete || !viewerState.taskImages.some(isManagedTaskImage) || viewerState.isDeleting, taskImageViewerDeleteAllLabel(viewerState.taskImages, viewerState.deleteAction === TASK_IMAGE_VIEWER_DELETE_ACTION_ALL), controlRefs?.deleteAllLabel);
}

function syncTaskImageViewerButtons() {
  const dom = viewerState.dom;
  if (!dom) {return;}

  const current = getActiveTaskImage();
  const hasPreview = Boolean(getTaskAttachmentImagePreview(current));
  const disableNavigation = viewerState.taskImages.length <= 1 || viewerState.isDeleting;
  const controlRefs = ensureTaskImageViewerControls(dom);

  syncTaskImageViewerBuiltInButtons(dom, disableNavigation, hasPreview);
  syncTaskImageViewerCustomButtons(controlRefs, current);
}

function syncTaskImageViewerDom() {
  viewerState.dom = getTaskImageViewerDom();
  attachmentVideo.sync(viewerState.dom?.stage, getActiveTaskImage());
  if (!viewerState.dom) {return;}
  applyTaskImageViewerDomTestAttrs(viewerState.dom);
  applyTaskImageViewerMediaTestAttrs(viewerState.dom);
  applyTaskImageViewerThumbTestAttrs(viewerState.dom);
  syncTaskImageViewerButtons();
}

function buildTaskImageViewerDynamicSlides() {
  return buildTaskImageViewerGalleryItems(viewerState.taskImages, viewerState);
}

function refreshTaskImageViewerSlides() {
  if (!viewerState.instance) {return;}
  viewerState.instance.refresh(buildTaskImageViewerDynamicSlides());
}

function updateTaskImageViewerSlides() {
  if (!viewerState.instance) {return;}
  viewerState.instance.updateSlides(buildTaskImageViewerDynamicSlides(), viewerState.activeIndex);
}

function handleTaskImageViewerInit(event) { viewerState.instance = event?.detail?.instance || viewerState.instance; }
function handleTaskImageViewerAfterOpen() {
  viewerState.isOpen = true;
  document.body?.classList?.add("modal-open");
  syncTaskImageViewerDom();
  if (viewerState.imageObjectUrls.length) {viewerState.restoreNotesUnderlay = showImageViewerOverNotes(viewerState.dom?.container, viewerState.returnFocusTo);}
  viewerState.dom?.container?.setAttribute(MODAL_OPEN_ATTR, "");
}
function handleTaskImageViewerBeforeSlide(event) {
  const nextIndex = Number(event?.detail?.index);
  if (!Number.isInteger(nextIndex) || nextIndex === viewerState.activeIndex) {return;}
  attachmentVideo.clear();
  viewerState.activeIndex = nextIndex;
}
function handleTaskImageViewerAfterSlide() { syncTaskImageViewerDom(); }
function handleTaskImageViewerAfterClose() {
  attachmentVideo.clear();
  viewerState.isOpen = false;
  viewerState.dom?.container?.removeAttribute(MODAL_OPEN_ATTR);
  viewerState.dom = null;
  teardownTaskImageViewerControls();
  viewerState.cleanupFns.forEach((cleanup) => cleanup());
  viewerState.cleanupFns = [];
  viewerState.instance?.destroyGallery?.();
  viewerState.instance = null;
  releaseNotesImagePreview(viewerState);
  const taskForm = domRefs.taskFormWrap;
  const taskFormLocksScroll = taskForm?.classList.contains("hidden") === false &&
    taskForm.dataset.taskFormSkipBodyScrollLock !== "true";
  if (!taskFormLocksScroll) {
    document.body?.classList?.remove("modal-open");
  }
  const trigger = viewerState.returnFocusTo;
  viewerState.returnFocusTo = null;
  if (trigger?.isConnected) {
    restoreFocusWithoutTooltip(trigger);
  }
}

function createTaskImageViewerHost() {
  const host = document.createElement("div");
  host.className = "hidden";
  host.setAttribute("data-test-skedpal", TASK_IMAGE_VIEWER_HOST_TEST_ID);
  document.body?.appendChild(host);
  return host;
}

function ensureTaskImageViewer() {
  if (viewerState.instance) {return viewerState.instance;}

  const globals = getTaskImageViewerGlobals();
  if (!globals) {return null;}

  viewerState.host = viewerState.host || createTaskImageViewerHost();

  viewerState.host.addEventListener("lgInit", handleTaskImageViewerInit);
  viewerState.host.addEventListener("lgAfterOpen", handleTaskImageViewerAfterOpen);
  viewerState.host.addEventListener("lgBeforeSlide", handleTaskImageViewerBeforeSlide);
  viewerState.host.addEventListener("lgAfterSlide", handleTaskImageViewerAfterSlide);
  viewerState.host.addEventListener("lgAfterClose", handleTaskImageViewerAfterClose);

  viewerState.cleanupFns.push(() =>
    viewerState.host?.removeEventListener("lgInit", handleTaskImageViewerInit)
  );
  viewerState.cleanupFns.push(() =>
    viewerState.host?.removeEventListener("lgAfterOpen", handleTaskImageViewerAfterOpen)
  );
  viewerState.cleanupFns.push(() =>
    viewerState.host?.removeEventListener("lgBeforeSlide", handleTaskImageViewerBeforeSlide)
  );
  viewerState.cleanupFns.push(() =>
    viewerState.host?.removeEventListener("lgAfterSlide", handleTaskImageViewerAfterSlide)
  );
  viewerState.cleanupFns.push(() =>
    viewerState.host?.removeEventListener("lgAfterClose", handleTaskImageViewerAfterClose)
  );

  viewerState.instance = globals.lightGallery(
    viewerState.host,
    buildTaskImageViewerSettings(globals)
  );

  return viewerState.instance;
}

async function syncTaskImageViewerStateFromStorage(options = {}) {
  const { preferredTaskImageId = "" } = options;
  if (!viewerState.taskId) {return;}

  const task = getTaskForImageViewerMutation();
  const previousActiveTaskImageId = getActiveTaskImage()?.id || "";
  const taskImages = sortTaskImages(task, await getTaskImagesByTaskId(viewerState.taskId));
  taskImages.push(...viewerState.taskImages.filter((image) => !isManagedTaskImage(image)));

  if (!taskImages.length) {
    closeTaskImageViewer();
    return;
  }

  syncTaskImageViewerStateFromTask(viewerState, task, taskImages);

  const nextActiveTaskImageId = [preferredTaskImageId, previousActiveTaskImageId].find((id) =>
    taskImages.some((taskImage) => taskImage?.id === id)
  );
  const nextIndex = taskImages.findIndex((taskImage) => taskImage?.id === nextActiveTaskImageId);
  viewerState.activeIndex = nextIndex >= 0 ? nextIndex : 0;

  if (viewerState.isOpen) {
    updateTaskImageViewerSlides();
    syncTaskImageViewerDom();
    return;
  }

  refreshTaskImageViewerSlides();
}

function showTaskImageDeleteUndo(taskSnapshot, taskImage) {
  if (!taskSnapshot?.id || !taskImage?.id) {return;}

  showUndoBanner(TASK_IMAGE_DELETED_LABEL, async () => {
    const restore = await restoreTaskImageAttachment(taskSnapshot, taskImage);
    dispatchTaskImageViewerTaskUpdate();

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
    if (viewerState.isOpen && viewerState.taskId === taskSnapshot.id) {await syncTaskImageViewerStateFromStorage();}
  });
}

function getTaskForImageViewerMutation() {
  return state.tasksCache.find((entry) => entry?.id === viewerState.taskId) || buildViewerFallbackTask(viewerState);
}

function applyTaskImageDeleteResult(result, fallbackImages) {
  viewerState.taskTitle = result?.updatedTask?.title || result?.updatedOwner?.title || viewerState.taskTitle;
  viewerState.taskImages = Array.isArray(result?.taskImages) ? result.taskImages : fallbackImages;
}

function syncAfterTaskImageDelete() {
  if (!viewerState.taskImages.length) {
    closeTaskImageViewer();
    return false;
  }
  viewerState.activeIndex = Math.min(viewerState.activeIndex, viewerState.taskImages.length - 1);
  updateTaskImageViewerSlides();
  return true;
}

async function deleteSingleTaskImageWithCustomHandler(current) {
  const result = await viewerState.deleteSingleAttachmentFn(current.id);
  applyTaskImageDeleteResult(
    result,
    viewerState.taskImages.filter((taskImage) => taskImage?.id !== current.id)
  );
  syncAfterTaskImageDelete();
  viewerState.afterDeleteFn?.(result);
}

async function deleteSingleTaskImage() {
  if (!viewerState.canDelete) {return;}
  const current = getActiveTaskImage();
  if (!isManagedTaskImage(current) || viewerState.isDeleting) {return;}

  viewerState.isDeleting = true;
  viewerState.deleteAction = TASK_IMAGE_VIEWER_DELETE_ACTION_SINGLE;
  syncTaskImageViewerButtons();

  try {
    if (viewerState.deleteSingleAttachmentFn) {
      await deleteSingleTaskImageWithCustomHandler(current);
      return;
    }
    const task = getTaskForImageViewerMutation();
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
    updateTaskImageViewerSlides();
    dispatchTaskImageViewerTaskUpdate();
    showTaskImageDeleteUndo(taskSnapshot, taskImageSnapshot);
  } catch (error) {
    console.error("Failed to delete task attachment.", error);
  } finally {
    viewerState.isDeleting = false;
    viewerState.deleteAction = "";
    if (viewerState.isOpen) {
      syncTaskImageViewerButtons();
      syncTaskImageViewerDom();
    }
  }
}

async function deleteAllTaskImages() {
  if (!viewerState.canDelete) {return;}
  if (!viewerState.taskImages.some(isManagedTaskImage) || viewerState.isDeleting) {return;}

  viewerState.isDeleting = true;
  viewerState.deleteAction = TASK_IMAGE_VIEWER_DELETE_ACTION_ALL;
  syncTaskImageViewerButtons();

  try {
    if (viewerState.deleteAllAttachmentsFn) {
      const result = await viewerState.deleteAllAttachmentsFn();
      applyTaskImageDeleteResult(result, []);
      closeTaskImageViewer();
      viewerState.afterDeleteFn?.(result);
      return;
    }
    const task = getTaskForImageViewerMutation();
    const taskSnapshot = JSON.parse(JSON.stringify(task));
    const taskImageSnapshots = viewerState.taskImages.filter(isManagedTaskImage).map((taskImage) =>
      JSON.parse(JSON.stringify(taskImage))
    );
    const result = await removeAllTaskImageAttachments(task);

    viewerState.taskTitle = result?.updatedTask?.title || viewerState.taskTitle;
    viewerState.taskImages = viewerState.taskImages.filter((image) => !isManagedTaskImage(image));
    syncAfterTaskImageDelete();
    dispatchTaskImageViewerTaskUpdate();
    showTaskImagesDeleteUndo(taskSnapshot, taskImageSnapshots);
  } catch (error) {
    console.error("Failed to delete all task attachments.", error);
  } finally {
    viewerState.isDeleting = false;
    viewerState.deleteAction = "";
    if (viewerState.isOpen) {
      syncTaskImageViewerDom();
    }
  }
}

function handleTaskImageViewerDownloadClick(event) { event?.preventDefault?.(); triggerTaskImageDownload(getActiveTaskImage()); }
function handleTaskImageViewerDeleteClick(event) { event?.preventDefault?.(); return deleteSingleTaskImage(); }
function handleTaskImageViewerDeleteAllClick(event) { event?.preventDefault?.(); return deleteAllTaskImages(); }
export function closeTaskImageViewer() { viewerState.instance?.closeGallery?.(true); }
export function getOpenTaskImageViewer() { return viewerState.isOpen ? viewerState.dom?.container : null; }
export async function openTaskImageViewer(taskId, returnFocusTo) {
  if (!taskId) {return false;}
  const task = state.tasksCache.find((entry) => entry?.id === taskId);
  if (!task) {return false;}
  return openTaskImageViewerForRecord(task, { canDelete: true, includeNotesAttachments: true, returnFocusTo });
}

function openTaskImageViewerWithImages(task, taskImages, options) {
  releaseNotesImagePreview(viewerState);
  syncTaskImageViewerStateFromTask(viewerState, task, taskImages);
  configureTaskImageViewerSession(viewerState, options);
  refreshTaskImageViewerSlides();
  viewerState.instance.openGallery(viewerState.activeIndex);
  return true;
}

export async function openTaskImageViewerForRecord(task, options = {}) {
  if (!task?.id || !ensureTaskImageViewer()) {return false;}
  const taskImages = sortTaskImages(task, await getTaskImagesByTaskId(task.id));
  const notes = options.includeNotesAttachments ? await readNotesImagesForViewer(task.notes) : null;
  const gallery = notes ? [...taskImages, ...notes.taskImages] : taskImages;
  if (!gallery.length) {return false;}
  return openTaskImageViewerWithImages(task, gallery, { ...options, imageObjectUrls: notes?.imageObjectUrls });
}

export function openTaskNotesImageViewer(image, returnFocusTo) {
  if (!(image?.blob instanceof Blob) || !isImageAttachment(image.blob) || !ensureTaskImageViewer()) {return false;}
  // The viewer can outlive the inline preview if the editor rerenders or closes.
  const imageObjectUrl = URL.createObjectURL(image.blob);
  return openTaskImageViewerWithImages({ id: "", title: "Notes attachment" },
    [{ ...image, type: image.blob.type, dataUrl: imageObjectUrl }], { canDelete: false, returnFocusTo, imageObjectUrls: [imageObjectUrl] });
}
export function cleanupTaskImageViewer() {
  attachmentVideo.clear();
  closeTaskImageViewer();
  teardownTaskImageViewerControls();
  viewerState.cleanupFns.forEach((cleanup) => cleanup());
  viewerState.cleanupFns = [];
  viewerState.instance?.destroy?.();
  viewerState.instance = null;
  viewerState.host?.remove?.();
  viewerState.host = null;
  viewerState.dom = null;
  resetTaskImageViewerState();
}
