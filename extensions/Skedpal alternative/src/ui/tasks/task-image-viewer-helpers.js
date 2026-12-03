import {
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
