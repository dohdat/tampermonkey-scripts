import {
  TASK_IMAGE_DOWNLOAD_LABEL,
  TASK_IMAGE_VIEWER_CLOSE_LABEL,
  TASK_IMAGE_VIEWER_FULLSCREEN_LABEL,
  TASK_IMAGE_VIEWER_GALLERY_CLASS,
  TASK_IMAGE_VIEWER_MEDIA_LOAD_ERROR_LABEL,
  TASK_IMAGE_VIEWER_NEXT_LABEL,
  TASK_IMAGE_VIEWER_PREVIOUS_LABEL
} from "../constants.js";

const TASK_IMAGE_VIEWER_LICENSE_KEY = "0000-0000-000-0000";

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

export function buildTaskImageViewerSettings(globals) {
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
    closeOnTap: true,
    closable: true,
    download: false,
    counter: true,
    appendCounterTo: ".lg-toolbar",
    fullScreen: true,
    showCloseIcon: true,
    mousewheel: false,
    showZoomInOutIcons: true,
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
  if (!taskImage?.dataUrl) {return false;}
  const link = document.createElement("a");
  link.href = taskImage.dataUrl;
  link.download = sanitizeTaskImageDownloadName(taskImage?.name || "task-attachment");
  link.setAttribute("data-test-skedpal", "task-image-viewer-download-link");
  document.body?.appendChild(link);
  if (typeof link.click === "function") {link.click();}
  link.remove?.();
  return true;
}

export function triggerTaskImageViewerButton(button) {
  if (!button || button.disabled) {return false;}
  if (typeof button.click === "function") {button.click();}
  else {button.dispatchEvent?.({ type: "click", preventDefault() {} });}
  return true;
}

export function syncTaskImageViewerWheelZoom(currentTarget, nextTarget, handler) {
  if (currentTarget === nextTarget) {return currentTarget;}
  currentTarget?.removeEventListener("wheel", handler);
  nextTarget?.addEventListener("wheel", handler, { passive: false });
  return nextTarget || null;
}

export function teardownTaskImageViewerWheelZoom(target, handler) {
  target?.removeEventListener("wheel", handler);
  return null;
}
