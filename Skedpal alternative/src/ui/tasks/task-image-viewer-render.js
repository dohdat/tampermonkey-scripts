import { TASK_IMAGE_VIEWER_PLACEHOLDER_LABEL } from "../constants.js";
import { themeVars } from "../theme.js";

const TASK_IMAGE_VIEWER_PLACEHOLDER_WIDTH = 960;
const TASK_IMAGE_VIEWER_PLACEHOLDER_HEIGHT = 720;
const TASK_IMAGE_VIEWER_PLACEHOLDER_FRAME_MULTIPLIER = 2;
const TASK_IMAGE_VIEWER_PLACEHOLDER_FRAME_X = 140;
const TASK_IMAGE_VIEWER_PLACEHOLDER_FRAME_Y = 120;
const TASK_IMAGE_VIEWER_PLACEHOLDER_FRAME_WIDTH =
  TASK_IMAGE_VIEWER_PLACEHOLDER_WIDTH -
  (TASK_IMAGE_VIEWER_PLACEHOLDER_FRAME_X * TASK_IMAGE_VIEWER_PLACEHOLDER_FRAME_MULTIPLIER);
const TASK_IMAGE_VIEWER_PLACEHOLDER_FRAME_HEIGHT =
  TASK_IMAGE_VIEWER_PLACEHOLDER_HEIGHT -
  (TASK_IMAGE_VIEWER_PLACEHOLDER_FRAME_Y * TASK_IMAGE_VIEWER_PLACEHOLDER_FRAME_MULTIPLIER);

function escapeTaskImageViewerHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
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

export function buildTaskImageViewerSubtitle(
  taskImage,
  viewerState,
  slideIndex = viewerState.activeIndex
) {
  if (!taskImage) {return "No attachments";}
  const countLabel = `${slideIndex + 1} of ${viewerState.taskImages.length}`;
  const titleLabel = viewerState.taskTitle || "Task attachment";
  const timestampLabel = formatTaskImageViewerTimestamp(taskImage.createdAt);
  return timestampLabel
    ? `${countLabel} - ${titleLabel} - ${timestampLabel}`
    : `${countLabel} - ${titleLabel}`;
}

export function buildTaskImageViewerCaptionHtml(
  taskImage,
  viewerState,
  slideIndex = viewerState.activeIndex
) {
  const title = escapeTaskImageViewerHtml(taskImage?.name || "Attachment");
  const subtitle = escapeTaskImageViewerHtml(
    buildTaskImageViewerSubtitle(taskImage, viewerState, slideIndex)
  );

  return [
    '<div class="task-image-viewer__caption" data-test-skedpal="task-image-viewer-caption">',
    `<div class="task-image-viewer__caption-title" data-test-skedpal="task-image-viewer-title">${title}</div>`,
    `<div class="task-image-viewer__caption-subtitle" data-test-skedpal="task-image-viewer-subtitle">${subtitle}</div>`,
    "</div>"
  ].join("");
}

export function buildTaskImageViewerPlaceholderDataUrl(taskImage) {
  const title = escapeTaskImageViewerHtml(taskImage?.name || "Attachment");
  const label = escapeTaskImageViewerHtml(TASK_IMAGE_VIEWER_PLACEHOLDER_LABEL);
  const fontFamily = escapeTaskImageViewerHtml(themeVars["--font-body"]);
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${TASK_IMAGE_VIEWER_PLACEHOLDER_WIDTH}" height="${TASK_IMAGE_VIEWER_PLACEHOLDER_HEIGHT}" viewBox="0 0 ${TASK_IMAGE_VIEWER_PLACEHOLDER_WIDTH} ${TASK_IMAGE_VIEWER_PLACEHOLDER_HEIGHT}" font-family="${fontFamily}" data-test-skedpal="task-image-viewer-placeholder">`,
    '<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">',
    '<stop offset="0%" stop-color="#0f172a" /><stop offset="100%" stop-color="#020617" />',
    "</linearGradient></defs>",
    `<rect width="${TASK_IMAGE_VIEWER_PLACEHOLDER_WIDTH}" height="${TASK_IMAGE_VIEWER_PLACEHOLDER_HEIGHT}" fill="url(#bg)" />`,
    `<rect x="${TASK_IMAGE_VIEWER_PLACEHOLDER_FRAME_X}" y="${TASK_IMAGE_VIEWER_PLACEHOLDER_FRAME_Y}" width="${TASK_IMAGE_VIEWER_PLACEHOLDER_FRAME_WIDTH}" height="${TASK_IMAGE_VIEWER_PLACEHOLDER_FRAME_HEIGHT}" rx="28" fill="rgba(15,23,42,.68)" stroke="rgba(148,163,184,.28)" />`,
    `<text x="50%" y="46%" text-anchor="middle" fill="#f8fafc" font-size="36" font-weight="700" data-test-skedpal="task-image-viewer-placeholder-title">${title}</text>`,
    `<text x="50%" y="55%" text-anchor="middle" fill="#94a3b8" font-size="24" data-test-skedpal="task-image-viewer-placeholder-label">${label}</text>`,
    "</svg>"
  ].join("");

  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

export function buildTaskImageViewerGalleryItems(taskImages, viewerState) {
  return taskImages.map((taskImage, index) => {
    const hasPreview = Boolean(taskImage?.dataUrl);
    const placeholderDataUrl = buildTaskImageViewerPlaceholderDataUrl(taskImage);

    return {
      src: hasPreview ? taskImage.dataUrl : placeholderDataUrl,
      thumb: hasPreview ? taskImage.dataUrl : placeholderDataUrl,
      subHtml: buildTaskImageViewerCaptionHtml(taskImage, viewerState, index),
      download: hasPreview ? taskImage.name || "attachment" : false,
      downloadUrl: hasPreview ? taskImage.dataUrl : false,
      taskImageId: taskImage?.id || "",
      hasPreview
    };
  });
}
