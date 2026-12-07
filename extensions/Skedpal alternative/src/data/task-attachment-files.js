import {
  TASK_ATTACHMENT_PDF_TYPE,
  TASK_ATTACHMENT_TYPES_BY_EXTENSION
} from "../core/constants.js";

export function isVideoAttachment(type) {
  return /^video\/[\w.+-]+$/i.test(type || "");
}

export function isImageAttachment(file) {
  return typeof file?.type === "string" && file.type.startsWith("image/");
}

export function getTaskAttachmentFileType(file) {
  const type = String(file?.type || "").toLowerCase();
  if (type === TASK_ATTACHMENT_PDF_TYPE || isVideoAttachment(type)) {return type;}
  const extension = String(file?.name || "").match(/\.([a-z0-9]+)$/i)?.[1]?.toLowerCase();
  return Object.hasOwn(TASK_ATTACHMENT_TYPES_BY_EXTENSION, extension)
    ? TASK_ATTACHMENT_TYPES_BY_EXTENSION[extension]
    : "";
}

export function readAttachmentDataUrl(file) {
  return new Promise((resolve, reject) => {
    if (typeof FileReader !== "function") {
      reject(new Error("FileReader unavailable"));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => reject(reader.error || new Error("Attachment read failed"));
    reader.onabort = () => reject(new Error("Attachment read aborted"));
    reader.readAsDataURL(file);
  });
}

export async function buildTaskAttachmentRecords(ownerId, files, createId, buildImageRecords) {
  const records = [];
  for (const file of files) {
    if (isImageAttachment(file)) {
      records.push(...await buildImageRecords(ownerId, [file]));
      continue;
    }
    const type = getTaskAttachmentFileType(file);
    if (!type || !(file instanceof Blob) || !file.size) {continue;}
    records.push({
      id: createId(),
      taskId: ownerId,
      type,
      name: file.name,
      blob: file.slice(0, file.size, type),
      createdAt: new Date().toISOString()
    });
  }
  return records;
}
