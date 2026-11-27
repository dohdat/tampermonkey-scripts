import { JSON_INDENT } from "../constants.js";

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

export function buildBackupExportPayload(snapshot) {
  return JSON.stringify(normalizeSnapshot(snapshot), null, JSON_INDENT);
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
