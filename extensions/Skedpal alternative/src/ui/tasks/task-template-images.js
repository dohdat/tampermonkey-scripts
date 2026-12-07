import { BACKUP_SNAPSHOT_STORES } from "../../core/constants.js";
import {
  deleteTaskImage,
  getTaskImagesByTaskId,
  saveTaskImage,
  saveTaskTemplate
} from "../../data/db.js";
import { buildTaskAttachmentRecords, isImageAttachment } from "../../data/task-attachment-files.js";
import { saveAttachmentsForOwner } from "../../data/task-attachments.js";
import { state } from "../state/page-state.js";
import { uuid } from "../utils.js";
import { readTaskImageFileAsDataUrl, sortTaskImages } from "./task-images.js";

function buildTemplateImageName(file) {
  const name = typeof file?.name === "string" ? file.name.trim() : "";
  return name || `Template image ${new Date().toLocaleString()}`;
}

function buildTemplateImageRecord(templateItemId, file, dataUrl, createIdFn) {
  return {
    id: createIdFn(),
    taskId: templateItemId,
    type: file.type || "image/png",
    name: buildTemplateImageName(file),
    dataUrl,
    createdAt: new Date().toISOString()
  };
}

function findTemplate(templateId) {
  return (Array.isArray(state.taskTemplatesCache) ? state.taskTemplatesCache : []).find(
    (template) => template?.id === templateId
  ) || null;
}

function findTemplateImageOwner(template, subtaskId = "") {
  if (!template) {return null;}
  if (!subtaskId) {return template;}
  return (Array.isArray(template.subtasks) ? template.subtasks : []).find(
    (subtask) => subtask?.id === subtaskId
  ) || null;
}

function updateTemplateOwnerImageIds(template, ownerId, imageIds) {
  if (!template?.id || !ownerId) {return template;}
  if (template.id === ownerId) {
    return { ...template, imageIds };
  }
  const subtasks = (Array.isArray(template.subtasks) ? template.subtasks : []).map((subtask) =>
    subtask?.id === ownerId ? { ...subtask, imageIds } : subtask
  );
  return { ...template, subtasks };
}

function replaceTemplateInCache(updatedTemplate) {
  if (!updatedTemplate?.id) {return;}
  const templates = Array.isArray(state.taskTemplatesCache) ? state.taskTemplatesCache : [];
  state.taskTemplatesCache = templates.map((template) =>
    template?.id === updatedTemplate.id ? updatedTemplate : template
  );
}

function resolveTemplateImageDependencies(options = {}) {
  return {
    createIdFn: typeof options.createIdFn === "function" ? options.createIdFn : uuid,
    getTaskImagesByTaskIdFn:
      typeof options.getTaskImagesByTaskIdFn === "function"
        ? options.getTaskImagesByTaskIdFn
        : getTaskImagesByTaskId,
    readImageFn:
      typeof options.readImageFn === "function" ? options.readImageFn : readTaskImageFileAsDataUrl,
    deleteTaskImageFn:
      typeof options.deleteTaskImageFn === "function" ? options.deleteTaskImageFn : deleteTaskImage,
    saveTaskImageFn:
      typeof options.saveTaskImageFn === "function" ? options.saveTaskImageFn : saveTaskImage,
    saveTaskTemplateFn:
      typeof options.saveTaskTemplateFn === "function"
        ? options.saveTaskTemplateFn
        : saveTaskTemplate
  };
}

async function getSortedTemplateImages(owner, dependencies) {
  if (!owner?.id) {return [];}
  return sortTaskImages(owner, await dependencies.getTaskImagesByTaskIdFn(owner.id));
}

async function buildTemplateImageRecords(templateItemId, files, dependencies) {
  const records = [];
  for (const file of files) {
    const dataUrl = await dependencies.readImageFn(file);
    if (!dataUrl) {continue;}
    records.push(buildTemplateImageRecord(templateItemId, file, dataUrl, dependencies.createIdFn));
  }
  return records;
}

export async function attachTemplateImages(templateId, subtaskId, imageFiles, options = {}) {
  const template = findTemplate(templateId);
  const owner = findTemplateImageOwner(template, subtaskId);
  if (!template?.id || !owner?.id) {
    return { updatedTemplate: template || null, updatedOwner: owner || null, taskImages: [] };
  }
  const files = Array.isArray(imageFiles) ? imageFiles.filter(isImageAttachment) : [];
  if (!files.length) {
    return { updatedTemplate: template, updatedOwner: owner, taskImages: [] };
  }
  const dependencies = resolveTemplateImageDependencies(options);
  const taskImages = await buildTemplateImageRecords(owner.id, files, dependencies);
  if (!taskImages.length) {
    return { updatedTemplate: template, updatedOwner: owner, taskImages: [] };
  }
  await Promise.all(taskImages.map((record) => dependencies.saveTaskImageFn(record)));
  const nextImageIds = [
    ...new Set([...(Array.isArray(owner.imageIds) ? owner.imageIds : []), ...taskImages.map((entry) => entry.id)])
  ];
  const updatedTemplate = updateTemplateOwnerImageIds(template, owner.id, nextImageIds);
  await dependencies.saveTaskTemplateFn(updatedTemplate);
  replaceTemplateInCache(updatedTemplate);
  return {
    updatedTemplate,
    updatedOwner: findTemplateImageOwner(updatedTemplate, subtaskId),
    taskImages
  };
}

export async function attachTemplateFiles(templateId, subtaskId, files) {
  const dependencies = resolveTemplateImageDependencies();
  const ownerId = subtaskId || templateId;
  const buildImages = (id, images) => buildTemplateImageRecords(id, images, dependencies);
  const records = await buildTaskAttachmentRecords(ownerId, files, dependencies.createIdFn, buildImages);
  if (!records.length) {return [];}
  const updatedTemplate = await saveAttachmentsForOwner(
    BACKUP_SNAPSHOT_STORES.taskTemplates, templateId, ownerId, records
  );
  if (!updatedTemplate) {return [];}
  replaceTemplateInCache(updatedTemplate);
  return records;
}

export async function removeTemplateImageAttachment(templateId, subtaskId, taskImageId, options = {}) {
  const template = findTemplate(templateId);
  const owner = findTemplateImageOwner(template, subtaskId);
  if (!template?.id || !owner?.id || !taskImageId) {
    return { updatedTemplate: template || null, updatedOwner: owner || null, taskImages: [] };
  }
  const dependencies = resolveTemplateImageDependencies(options);
  const nextImageIds = (Array.isArray(owner.imageIds) ? owner.imageIds : []).filter(
    (id) => id && id !== taskImageId
  );
  const updatedTemplate = updateTemplateOwnerImageIds(template, owner.id, nextImageIds);
  await dependencies.saveTaskTemplateFn(updatedTemplate);
  await dependencies.deleteTaskImageFn(taskImageId);
  replaceTemplateInCache(updatedTemplate);
  const updatedOwner = findTemplateImageOwner(updatedTemplate, subtaskId);
  return {
    updatedTemplate,
    updatedOwner,
    taskImages: await getSortedTemplateImages(updatedOwner, dependencies)
  };
}

export async function removeAllTemplateImageAttachments(templateId, subtaskId, options = {}) {
  const template = findTemplate(templateId);
  const owner = findTemplateImageOwner(template, subtaskId);
  const imageIds = Array.isArray(owner?.imageIds) ? owner.imageIds.filter(Boolean) : [];
  if (!template?.id || !owner?.id || !imageIds.length) {
    return { updatedTemplate: template || null, updatedOwner: owner || null, taskImages: [] };
  }
  const dependencies = resolveTemplateImageDependencies(options);
  const updatedTemplate = updateTemplateOwnerImageIds(template, owner.id, []);
  await dependencies.saveTaskTemplateFn(updatedTemplate);
  await Promise.all(imageIds.map((taskImageId) => dependencies.deleteTaskImageFn(taskImageId)));
  replaceTemplateInCache(updatedTemplate);
  return {
    updatedTemplate,
    updatedOwner: findTemplateImageOwner(updatedTemplate, subtaskId),
    taskImages: []
  };
}

function buildTemplateEntriesById(template) {
  const entries = new Map();
  if (template?.id) {
    entries.set(template.id, template);
  }
  (Array.isArray(template?.subtasks) ? template.subtasks : []).forEach((subtask) => {
    if (subtask?.id) {
      entries.set(subtask.id, subtask);
    }
  });
  return entries;
}

function buildTasksById(tasks) {
  return new Map((Array.isArray(tasks) ? tasks : []).map((task) => [task?.id, task]).filter(([id]) => id));
}

function copyTaskImageRecord(source, taskId, createIdFn) {
  return {
    ...source,
    id: createIdFn(),
    taskId,
    createdAt: new Date().toISOString()
  };
}

function resolveTemplateImageCopyTarget(mapping, entriesById, tasksById) {
  const templateEntry = entriesById.get(mapping?.templateId);
  const task = tasksById.get(mapping?.taskId);
  if (!templateEntry || !task) {return null;}
  const imageIds = Array.isArray(templateEntry.imageIds)
    ? templateEntry.imageIds.filter(Boolean)
    : [];
  return imageIds.length ? { templateEntry, task } : null;
}

async function copyTemplateEntryImagesToTask(target, dependencies) {
  const sourceImages = sortTaskImages(
    target.templateEntry,
    await dependencies.getTaskImagesByTaskIdFn(target.templateEntry.id)
  );
  if (!sourceImages.length) {return [];}
  const copiedImages = sourceImages.map((source) =>
    copyTaskImageRecord(source, target.task.id, dependencies.createIdFn)
  );
  await Promise.all(copiedImages.map((record) => dependencies.saveTaskImageFn(record)));
  return copiedImages;
}

function appendCopiedImageIds(task, copiedImages) {
  if (!copiedImages.length) {return;}
  task.imageIds = [
    ...new Set([...(Array.isArray(task.imageIds) ? task.imageIds : []), ...copiedImages.map((image) => image.id)])
  ];
}

export async function copyTemplateImagesToTasks(template, tasks, mappings, options = {}) {
  const entriesById = buildTemplateEntriesById(template);
  const tasksById = buildTasksById(tasks);
  const safeMappings = Array.isArray(mappings) ? mappings : [];
  if (!entriesById.size || !tasksById.size || !safeMappings.length) {return Array.isArray(tasks) ? tasks : [];}
  const dependencies = resolveTemplateImageDependencies(options);

  for (const mapping of safeMappings) {
    const target = resolveTemplateImageCopyTarget(mapping, entriesById, tasksById);
    if (!target) {continue;}
    appendCopiedImageIds(target.task, await copyTemplateEntryImagesToTask(target, dependencies));
  }

  return Array.isArray(tasks) ? tasks : [];
}
