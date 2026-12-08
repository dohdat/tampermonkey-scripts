import {
  TASK_IMAGE_DELETE_ALL_LABEL,
  TASK_IMAGE_DELETING_ALL_LABEL,
  TASK_IMAGE_DOWNLOAD_LABEL,
  TASK_IMAGE_VIEWER_CLOSE_LABEL,
  TASK_IMAGE_VIEWER_FULLSCREEN_LABEL,
  TASK_IMAGE_VIEWER_GALLERY_CLASS,
  TASK_IMAGE_VIEWER_MEDIA_LOAD_ERROR_LABEL,
  TASK_IMAGE_VIEWER_NEXT_LABEL,
  TASK_IMAGE_VIEWER_PREVIOUS_LABEL,
  TASK_IMAGE_VIEWER_SLIDE_MOTION_MS
} from "../constants.js";
import { areAnimationsEnabled } from "../theme.js";
import { getTaskAttachmentImagePreview } from "./task-image-viewer-render.js";
import { getTaskNotesAttachment } from "../../data/db.js";
import { isImageAttachment } from "../../data/task-attachment-files.js";
import { getTaskNotesAttachmentRefs, isTaskNotesAttachmentId } from "./task-notes-attachment-refs.js";
import {
  TASK_NOTES_IMAGE_VIEWER_ATTR, TASK_NOTES_IMAGE_VIEWER_UNDERLAY_ATTR, TASK_NOTES_OPEN_DIALOG_SELECTOR
} from "./task-notes-constants.js";

const TASK_IMAGE_VIEWER_LICENSE_KEY = "0000-0000-000-0000";
const TASK_IMAGE_VIEWER_ZOOM_SCALE = 1.3;

function buildTaskImageViewerStrings() {
  return {
    closeGallery: TASK_IMAGE_VIEWER_CLOSE_LABEL,
    toggleMaximize: TASK_IMAGE_VIEWER_FULLSCREEN_LABEL,
    previousSlide: TASK_IMAGE_VIEWER_PREVIOUS_LABEL,
    nextSlide: TASK_IMAGE_VIEWER_NEXT_LABEL,
    download: TASK_IMAGE_DOWNLOAD_LABEL,
    playVideo: "Play video",
    mediaLoadingFailed: TASK_IMAGE_VIEWER_MEDIA_LOAD_ERROR_LABEL
  };
}

function sanitizeTaskImageDownloadName(name) {
  return String(name || "").trim().replace(/[\\/:*?"<>|]+/g, "-") || "task-attachment";
}

export function configureTaskImageViewerSession(viewerState, options) {
  viewerState.imageObjectUrls = options.imageObjectUrls ?? [];
  viewerState.activeIndex = Math.max(0, viewerState.taskImages.findIndex((image) => image.id === options.imageId));
  viewerState.returnFocusTo = options.returnFocusTo || null;
  viewerState.isDeleting = false;
  viewerState.deleteAction = "";
  viewerState.canDelete = options.canDelete !== false;
  viewerState.deleteSingleAttachmentFn = typeof options.deleteSingleAttachmentFn === "function" ? options.deleteSingleAttachmentFn : null;
  viewerState.deleteAllAttachmentsFn = typeof options.deleteAllAttachmentsFn === "function" ? options.deleteAllAttachmentsFn : null;
  viewerState.afterDeleteFn = typeof options.afterDeleteFn === "function" ? options.afterDeleteFn : null;
}

export function releaseNotesImagePreview(viewerState) {
  viewerState.restoreNotesUnderlay?.();
  viewerState.restoreNotesUnderlay = null;
  viewerState.imageObjectUrls.forEach((url) => URL.revokeObjectURL(url));
  viewerState.imageObjectUrls = [];
  viewerState.taskImages = viewerState.taskImages.filter(isManagedTaskImage);
}

export const isManagedTaskImage = (image) => Boolean(image?.id) && !isTaskNotesAttachmentId(image.id);

export function buildViewerFallbackTask(viewerState) {
  return {
    id: viewerState.taskId,
    title: viewerState.taskTitle,
    imageIds: viewerState.taskImages.filter(isManagedTaskImage).map(({ id }) => id)
  };
}

export function syncTaskImageViewerStateFromTask(viewerState, task, taskImages) {
  viewerState.taskId = task.id;
  viewerState.taskTitle = task.title || "Task attachment";
  viewerState.taskImages = taskImages;
}

export function taskImageViewerDeleteAllLabel(images, deleting) {
  if (deleting) {return TASK_IMAGE_DELETING_ALL_LABEL;}
  return images.every(isManagedTaskImage) ? TASK_IMAGE_DELETE_ALL_LABEL : "Delete task-level attachments";
}

export async function readNotesImagesForViewer(notes) {
  const refs = getTaskNotesAttachmentRefs(notes);
  const records = await Promise.all(refs.map(({ id }) => getTaskNotesAttachment(id)));
  const imageObjectUrls = [];
  const taskImages = records.flatMap((record, index) => {
    if (!(record?.blob instanceof Blob)) {return [];}
    const { blob } = record;
    const image = { ...refs[index], type: blob.type, blob };
    if (isImageAttachment(blob)) {
      image.dataUrl = URL.createObjectURL(blob);
      imageObjectUrls.push(image.dataUrl);
    }
    return [image];
  });
  return { taskImages, imageObjectUrls };
}

export function showImageViewerOverNotes(container, trigger) {
  const notesDialog = trigger?.closest?.(TASK_NOTES_OPEN_DIALOG_SELECTOR);
  if (!notesDialog || !container) {return null;}
  const wasInert = notesDialog.inert;
  notesDialog.setAttribute(TASK_NOTES_IMAGE_VIEWER_UNDERLAY_ATTR, "");
  notesDialog.inert = true;
  container.setAttribute(TASK_NOTES_IMAGE_VIEWER_ATTR, "");
  if (notesDialog.matches(":popover-open")) {
    container.setAttribute("popover", "manual");
    container.showPopover();
  }
  return () => {
    if (container.matches?.(":popover-open")) {container.hidePopover();}
    container.removeAttribute("popover");
    container.removeAttribute(TASK_NOTES_IMAGE_VIEWER_ATTR);
    notesDialog.inert = wasInert;
    notesDialog.removeAttribute(TASK_NOTES_IMAGE_VIEWER_UNDERLAY_ATTR);
  };
}

export function buildTaskImageViewerSettings(globals) {
  const animate = areAnimationsEnabled() &&
    !globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  return {
    licenseKey: TASK_IMAGE_VIEWER_LICENSE_KEY,
    dynamic: true,
    dynamicEl: [],
    addClass: TASK_IMAGE_VIEWER_GALLERY_CLASS,
    plugins: [globals.lgThumbnail, globals.lgZoom, globals.lgFullscreen].filter(Boolean),
    thumbnail: true,
    animateThumb: false,
    toggleThumb: true,
    controls: true,
    loop: true,
    hideControlOnEnd: false,
    closeOnTap: false,
    // Enables LightGallery's explicit toolbar close button; closeOnTap above
    // still keeps outside clicks from dismissing the viewer.
    closable: true,
    download: false,
    counter: true,
    appendCounterTo: ".lg-toolbar",
    fullScreen: true,
    showCloseIcon: true,
    mousewheel: false,
    showZoomInOutIcons: true,
    mode: "lg-fade",
    easing: "ease-out",
    // The viewer has a transparent backdrop and fades its panel in CSS.
    backdropDuration: 0,
    speed: animate ? TASK_IMAGE_VIEWER_SLIDE_MOTION_MS : 0,
    slideDelay: 0,
    zoomFromOrigin: false,
    scale: TASK_IMAGE_VIEWER_ZOOM_SCALE,
    actualSize: false,
    hideBarsDelay: 0,
    mobileSettings: { controls: true, showCloseIcon: true, download: false },
    strings: buildTaskImageViewerStrings()
  };
}

export function dispatchTaskImageViewerTaskUpdate() {
  if (typeof window?.dispatchEvent === "function" && typeof Event === "function") {
    window.dispatchEvent(new Event("skedpal:tasks-updated"));
  }
}

export function triggerTaskImageDownload(taskImage) {
  const objectUrl = taskImage?.blob instanceof Blob ? URL.createObjectURL(taskImage.blob) : "";
  const href = objectUrl || getTaskAttachmentImagePreview(taskImage);
  if (!href) {return false;}
  const link = document.createElement("a");
  link.href = href;
  link.download = sanitizeTaskImageDownloadName(taskImage?.name || "task-attachment");
  link.setAttribute("data-test-skedpal", "task-image-viewer-download-link");
  document.body?.appendChild(link);
  try {
    link.click?.();
  } finally {
    link.remove?.();
    if (objectUrl) {setTimeout(() => URL.revokeObjectURL(objectUrl), 0);}
  }
  return true;
}
