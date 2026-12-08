import { JSON_INDENT } from "../constants.js";
import { TASK_NOTES_ATTACHMENT_ID_PREFIX } from "../core/constants.js";
import {
  getTaskAttachmentFileType,
  isImageAttachment,
  readAttachmentDataUrl
} from "../data/task-attachment-files.js";

function normalizeArray(value) {
  return Array.isArray(value) ? value : [];
}

function normalizeSnapshot(value) {
  const snapshot = value && typeof value === "object" ? value : {};
  return {
    createdAt: snapshot.createdAt || new Date().toISOString(),
    tasks: normalizeArray(snapshot.tasks),
    taskImages: normalizeArray(snapshot.taskImages),
    timeMaps: normalizeArray(snapshot.timeMaps),
    settings: snapshot.settings && typeof snapshot.settings === "object" ? snapshot.settings : {},
    taskTemplates: normalizeArray(snapshot.taskTemplates),
    chatSkills: normalizeArray(snapshot.chatSkills)
  };
}

export async function buildBackupExportPayload(snapshot) {
  const normalized = normalizeSnapshot(snapshot);
  const taskImages = [];
  for (const attachment of normalized.taskImages) {
    if (!(attachment?.blob instanceof Blob)) {
      taskImages.push(attachment);
      continue;
    }
    const { blob, ...record } = attachment;
    const dataUrl = await readAttachmentDataUrl(blob);
    taskImages.push({ ...record, dataUrl });
  }
  return JSON.stringify({ ...normalized, taskImages }, null, JSON_INDENT);
}

export function parseBackupImportJson(text) {
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error("Invalid JSON backup file.");
  }
  return normalizeSnapshot(parsed);
}

export async function hydrateBackupAttachments(snapshot) {
  const taskImages = [];
  for (const attachment of snapshot.taskImages) {
    const isNotesAttachment = typeof attachment?.id === "string" && attachment.id.startsWith(TASK_NOTES_ATTACHMENT_ID_PREFIX);
    const type = isNotesAttachment ? attachment.type : getTaskAttachmentFileType(attachment);
    if (!type || (!isNotesAttachment && isImageAttachment(attachment)) || !attachment?.dataUrl?.startsWith?.(`data:${type};base64,`)) {
      taskImages.push(attachment);
      continue;
    }
    const { dataUrl, ...record } = attachment;
    const response = await fetch(dataUrl);
    taskImages.push({ ...record, type, blob: await response.blob() });
  }
  return { ...snapshot, taskImages };
}
