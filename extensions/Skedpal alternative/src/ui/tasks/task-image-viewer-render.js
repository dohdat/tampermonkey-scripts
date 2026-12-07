import { TASK_ATTACHMENT_PDF_TYPE } from "../../core/constants.js";
import { isVideoAttachment } from "../../data/task-attachment-files.js";
import {
  TASK_ATTACHMENT_PDF_LABEL,
  TASK_ATTACHMENT_PDF_PREVIEW_LABEL,
  TASK_ATTACHMENT_VIDEO_LABEL,
  TASK_ATTACHMENT_VIDEO_PREVIEW_LABEL,
  TASK_IMAGE_VIEWER_PLACEHOLDER_LABEL
} from "../constants.js";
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

export function buildTaskImageViewerSubtitle(taskImage, viewerState) {
  if (!taskImage) {return "No attachments";}
  const titleLabel = viewerState.taskTitle || "Task attachment";
  const timestampLabel = formatTaskImageViewerTimestamp(taskImage.createdAt);
  return timestampLabel ? `${titleLabel} · ${timestampLabel}` : titleLabel;
}

export function buildTaskImageViewerCaptionHtml(taskImage, viewerState) {
  const title = escapeTaskImageViewerHtml(taskImage?.name || "Attachment");
  const subtitle = escapeTaskImageViewerHtml(buildTaskImageViewerSubtitle(taskImage, viewerState));

  return [
    '<div class="task-image-viewer__caption" data-test-skedpal="task-image-viewer-caption">',
    `<div class="task-image-viewer__caption-title" data-test-skedpal="task-image-viewer-title">${title}</div>`,
    `<div class="task-image-viewer__caption-subtitle" data-test-skedpal="task-image-viewer-subtitle">${subtitle}</div>`,
    "</div>"
  ].join("");
}

export function getTaskAttachmentMediaLabel(taskImage) {
  if (taskImage?.type === TASK_ATTACHMENT_PDF_TYPE) {return TASK_ATTACHMENT_PDF_LABEL;}
  return isVideoAttachment(taskImage?.type) ? TASK_ATTACHMENT_VIDEO_LABEL : "";
}

export function getTaskAttachmentImagePreview(taskImage) {
  return getTaskAttachmentMediaLabel(taskImage) ? "" : taskImage?.dataUrl || "";
}

function getPlaceholderLabel(taskImage) {
  if (taskImage?.blob instanceof Blob) {
    if (taskImage.type === TASK_ATTACHMENT_PDF_TYPE) {return TASK_ATTACHMENT_PDF_PREVIEW_LABEL;}
    if (isVideoAttachment(taskImage.type)) {return TASK_ATTACHMENT_VIDEO_PREVIEW_LABEL;}
  }
  return TASK_IMAGE_VIEWER_PLACEHOLDER_LABEL;
}

export function buildTaskImageViewerPlaceholderDataUrl(taskImage) {
  const title = escapeTaskImageViewerHtml(taskImage?.name || "Attachment");
  const label = escapeTaskImageViewerHtml(getPlaceholderLabel(taskImage));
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
  return taskImages.map((taskImage) => {
    const imagePreview = getTaskAttachmentImagePreview(taskImage);
    const src = imagePreview || buildTaskImageViewerPlaceholderDataUrl(taskImage);

    return {
      src,
      thumb: src,
      subHtml: buildTaskImageViewerCaptionHtml(taskImage, viewerState),
      download: imagePreview ? taskImage.name || "attachment" : false,
      downloadUrl: imagePreview || false,
      taskImageId: taskImage?.id || "",
      hasPreview: Boolean(imagePreview)
    };
  });
}
