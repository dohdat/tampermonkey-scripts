import { BACKUP_SNAPSHOT_STORES } from "../../core/constants.js";
import { deleteTaskImage, saveTask, saveTaskImage } from "../../data/db.js";
import {
  buildTaskAttachmentRecords,
  isImageAttachment,
  readAttachmentDataUrl
} from "../../data/task-attachment-files.js";
import { saveAttachmentsForOwner } from "../../data/task-attachments.js";
import { state } from "../state/page-state.js";
import { uuid } from "../utils.js";

function buildClipboardImageExtension(type) {
  const subtype = String(type || "").split("/")[1] || "png";
  return subtype.toLowerCase().replace(/[^a-z0-9]+/g, "") || "png";
}

function createClipboardImageFile(blob, index) {
  const type = String(blob?.type || "image/png");
  const name = `clipboard-image-${Date.now()}-${index}.${buildClipboardImageExtension(type)}`;
  if (typeof File === "function") {
    return new File([blob], name, {
      type,
      lastModified: Date.now()
    });
  }
  return {
    ...blob,
    name,
    type
  };
}

export async function readTaskImageFileAsDataUrl(file) {
  return isImageAttachment(file) ? readAttachmentDataUrl(file) : "";
}

function buildTaskImageName(file) {
  const baseName = typeof file?.name === "string" ? file.name.trim() : "";
  if (baseName) {return baseName;}
  return `Clipboard image ${new Date().toLocaleString()}`;
}

function buildTaskImageRecord(taskId, file, dataUrl, createIdFn) {
  return {
    id: createIdFn(),
    taskId,
    type: file.type || "image/png",
    name: buildTaskImageName(file),
    dataUrl,
    createdAt: new Date().toISOString()
  };
}

function resolveTaskImageDependencies(options = {}) {
  return {
    saveTaskFn: typeof options.saveTaskFn === "function" ? options.saveTaskFn : saveTask,
    deleteTaskImageFn:
      typeof options.deleteTaskImageFn === "function"
        ? options.deleteTaskImageFn
        : deleteTaskImage,
    saveTaskImageFn:
      typeof options.saveTaskImageFn === "function" ? options.saveTaskImageFn : saveTaskImage,
    readImageFn: typeof options.readImageFn === "function" ? options.readImageFn : readTaskImageFileAsDataUrl,
    createIdFn: typeof options.createIdFn === "function" ? options.createIdFn : uuid
  };
}

async function buildTaskImageRecords(taskId, files, dependencies) {
  const records = [];
  for (const file of files) {
    const dataUrl = await dependencies.readImageFn(file);
    if (!dataUrl) {continue;}
    records.push(buildTaskImageRecord(taskId, file, dataUrl, dependencies.createIdFn));
  }
  return records;
}

function mergeTaskIntoCache(updatedTask) {
  if (!updatedTask?.id) {return;}
  const current = Array.isArray(state.tasksCache) ? state.tasksCache : [];
  const next = current.map((entry) => (entry?.id === updatedTask.id ? updatedTask : entry));
  if (!next.some((entry) => entry?.id === updatedTask.id)) {
    next.push(updatedTask);
  }
  state.tasksCache = next;
}

export function getClipboardImageFiles(clipboardData) {
  const filesFromItems = Array.from(clipboardData?.items || [])
    .filter((item) => String(item?.type || "").startsWith("image/"))
    .map((item) => (typeof item.getAsFile === "function" ? item.getAsFile() : null))
    .filter(isImageAttachment);
  if (filesFromItems.length) {return filesFromItems;}
  return Array.from(clipboardData?.files || []).filter(isImageAttachment);
}

export async function getNavigatorClipboardImageFiles(options = {}) {
  if (typeof navigator?.clipboard?.read !== "function") {return [];}
  const logWarn = typeof options.logWarn === "function" ? options.logWarn : console.warn;
  try {
    const clipboardItems = await navigator.clipboard.read();
    const imageFiles = [];
    for (const item of clipboardItems || []) {
      const imageType = Array.from(item?.types || []).find((type) =>
        String(type || "").startsWith("image/")
      );
      if (!imageType || typeof item.getType !== "function") {continue;}
      const blob = await item.getType(imageType);
      if (!blob) {continue;}
      imageFiles.push(createClipboardImageFile(blob, imageFiles.length + 1));
    }
    return imageFiles.filter(isImageAttachment);
  } catch (error) {
    logWarn("Failed to read clipboard images from navigator clipboard.", error);
    return [];
  }
}

export function sortTaskImages(task, taskImages) {
  const images = Array.isArray(taskImages) ? [...taskImages] : [];
  const imageIds = Array.isArray(task?.imageIds) ? task.imageIds : [];
  const orderById = new Map(imageIds.map((id, index) => [id, index]));
  images.sort((a, b) => {
    const orderA = orderById.has(a?.id) ? orderById.get(a.id) : Number.MAX_SAFE_INTEGER;
    const orderB = orderById.has(b?.id) ? orderById.get(b.id) : Number.MAX_SAFE_INTEGER;
    if (orderA !== orderB) {return orderA - orderB;}
    return String(a?.createdAt || "").localeCompare(String(b?.createdAt || ""));
  });
  return images;
}

export async function attachTaskImages(task, imageFiles, options = {}) {
  if (!task?.id) {
    return { updatedTask: task || null, taskImages: [] };
  }
  const files = Array.isArray(imageFiles) ? imageFiles.filter(isImageAttachment) : [];
  if (!files.length) {
    return { updatedTask: task, taskImages: [] };
  }
  const dependencies = resolveTaskImageDependencies(options);
  const taskImages = await buildTaskImageRecords(task.id, files, dependencies);
  if (!taskImages.length) {
    return { updatedTask: task, taskImages: [] };
  }
  await Promise.all(taskImages.map((record) => dependencies.saveTaskImageFn(record)));

  const nextImageIds = [...new Set([...(task.imageIds || []), ...taskImages.map((entry) => entry.id)])];
  const updatedTask = { ...task, imageIds: nextImageIds };
  await dependencies.saveTaskFn(updatedTask);
  mergeTaskIntoCache(updatedTask);
  return { updatedTask, taskImages };
}

export async function attachTaskFiles(taskId, files) {
  const dependencies = resolveTaskImageDependencies();
  const buildImages = (ownerId, images) => buildTaskImageRecords(ownerId, images, dependencies);
  const records = await buildTaskAttachmentRecords(taskId, files, dependencies.createIdFn, buildImages);
  if (!records.length) {return [];}
  const updatedTask = await saveAttachmentsForOwner(BACKUP_SNAPSHOT_STORES.tasks, taskId, taskId, records);
  if (!updatedTask) {return [];}
  mergeTaskIntoCache(updatedTask);
  return records;
}

export async function removeTaskImageAttachment(task, taskImageId, options = {}) {
  if (!task?.id || !taskImageId) {
    return { updatedTask: task || null, removedTaskImageId: "" };
  }
  const dependencies = resolveTaskImageDependencies(options);
  const nextImageIds = Array.isArray(task.imageIds)
    ? task.imageIds.filter((id) => id && id !== taskImageId)
    : [];
  const updatedTask = { ...task, imageIds: nextImageIds };
  await dependencies.saveTaskFn(updatedTask);
  await dependencies.deleteTaskImageFn(taskImageId);
  mergeTaskIntoCache(updatedTask);
  return { updatedTask, removedTaskImageId: taskImageId };
}

export async function removeAllTaskImageAttachments(task, options = {}) {
  if (!task?.id) {
    return { updatedTask: task || null, removedTaskImageIds: [] };
  }
  const removedTaskImageIds = Array.isArray(task.imageIds)
    ? task.imageIds.filter(Boolean)
    : [];
  if (!removedTaskImageIds.length) {
    return { updatedTask: task, removedTaskImageIds: [] };
  }
  const dependencies = resolveTaskImageDependencies(options);
  const updatedTask = { ...task, imageIds: [] };
  await dependencies.saveTaskFn(updatedTask);
  await Promise.all(removedTaskImageIds.map((taskImageId) => dependencies.deleteTaskImageFn(taskImageId)));
  mergeTaskIntoCache(updatedTask);
  return { updatedTask, removedTaskImageIds };
}

function buildRestoredTaskImageIds(taskSnapshot, currentTask, taskImageIds) {
  const snapshotIds = Array.isArray(taskSnapshot?.imageIds)
    ? taskSnapshot.imageIds.filter(Boolean)
    : [];
  const currentIds = Array.isArray(currentTask?.imageIds)
    ? currentTask.imageIds.filter(Boolean)
    : [];
  const restoredIds = Array.isArray(taskImageIds)
    ? taskImageIds.filter(Boolean)
    : [taskImageIds].filter(Boolean);
  const orderedIds = [];

  snapshotIds.forEach((id) => {
    if (!orderedIds.includes(id)) {
      orderedIds.push(id);
    }
  });
  currentIds.forEach((id) => {
    if (!orderedIds.includes(id)) {
      orderedIds.push(id);
    }
  });
  restoredIds.forEach((taskImageId) => {
    if (!orderedIds.includes(taskImageId)) {
      orderedIds.push(taskImageId);
    }
  });
  return orderedIds;
}

export async function restoreTaskImageAttachment(taskSnapshot, taskImage, options = {}) {
  /* c8 ignore next 3 */
  if (!taskSnapshot?.id || !taskImage?.id) {
    return { updatedTask: taskSnapshot || null, restoredTaskImage: null };
  }
  const dependencies = resolveTaskImageDependencies(options);
  /* c8 ignore next 3 */
  const currentTask = Array.isArray(state.tasksCache)
    ? state.tasksCache.find((entry) => entry?.id === taskSnapshot.id) || taskSnapshot
    : taskSnapshot;
  const updatedTask = {
    ...currentTask,
    imageIds: buildRestoredTaskImageIds(taskSnapshot, currentTask, taskImage.id)
  };
  await dependencies.saveTaskImageFn(taskImage);
  await dependencies.saveTaskFn(updatedTask);
  mergeTaskIntoCache(updatedTask);
  return { updatedTask, restoredTaskImage: taskImage };
}

export async function restoreTaskImageAttachments(taskSnapshot, taskImages, options = {}) {
  const restoredTaskImages = Array.isArray(taskImages) ? taskImages.filter((taskImage) => taskImage?.id) : [];
  if (!taskSnapshot?.id || !restoredTaskImages.length) {
    return { updatedTask: taskSnapshot || null, restoredTaskImages: [] };
  }
  const dependencies = resolveTaskImageDependencies(options);
  const currentTask = Array.isArray(state.tasksCache)
    ? state.tasksCache.find((entry) => entry?.id === taskSnapshot.id) || taskSnapshot
    : taskSnapshot;
  const updatedTask = {
    ...currentTask,
    imageIds: buildRestoredTaskImageIds(
      taskSnapshot,
      currentTask,
      restoredTaskImages.map((taskImage) => taskImage.id)
    )
  };
  await Promise.all(restoredTaskImages.map((taskImage) => dependencies.saveTaskImageFn(taskImage)));
  await dependencies.saveTaskFn(updatedTask);
  mergeTaskIntoCache(updatedTask);
  return { updatedTask, restoredTaskImages };
}
