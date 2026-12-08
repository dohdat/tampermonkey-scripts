import { TASK_NOTES_IMAGE_PREVIEW_ID_PREFIX } from "../../core/constants.js";
import { getTaskNotesAttachment, saveTaskNotesAttachments } from "../../data/db.js";
import { isImageAttachment } from "../../data/task-attachment-files.js";
import {
  TASK_NOTES_IMAGE_PREVIEW_MAX_EDGE,
  TASK_NOTES_IMAGE_PREVIEW_QUALITY,
  TASK_NOTES_IMAGE_PREVIEW_TYPE
} from "./task-notes-constants.js";

const previewId = (id) => `${TASK_NOTES_IMAGE_PREVIEW_ID_PREFIX}${id}`;

export async function buildTaskNotesImagePreview(record) {
  if (!isImageAttachment(record?.blob) || typeof createImageBitmap !== "function" ||
      typeof OffscreenCanvas !== "function") {return null;}

  let bitmap;
  try {
    bitmap = await createImageBitmap(record.blob);
    const { width, height } = bitmap;
    const scale = Math.min(1, TASK_NOTES_IMAGE_PREVIEW_MAX_EDGE / Math.max(width, height));
    const canvas = new OffscreenCanvas(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
    const context = canvas.getContext("2d");
    if (!context) {return null;}
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await canvas.convertToBlob({ type: TASK_NOTES_IMAGE_PREVIEW_TYPE, quality: TASK_NOTES_IMAGE_PREVIEW_QUALITY });
    if (scale === 1 && blob.size >= record.blob.size) {return null;}
    return { id: previewId(record.id), type: blob.type, blob, originalWidth: width, originalHeight: height };
  } catch {
    // Unsupported or unreadable images can still use the original preview path.
    return null;
  } finally {
    bitmap?.close();
  }
}

export async function loadTaskNotesAttachmentPreview(id) {
  const cached = await getTaskNotesAttachment(previewId(id));
  if (cached?.blob instanceof Blob) {return cached;}
  const record = await getTaskNotesAttachment(id);
  const preview = await buildTaskNotesImagePreview(record);
  if (!preview) {return record;}
  // The preview is derived data. Keep displaying it even if the cache cannot be written.
  void saveTaskNotesAttachments([preview]).catch(() => {});
  return preview;
}
