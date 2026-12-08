import {
  TASK_LINK_ATTACHED_LABEL,
  TASK_LINK_ATTACHING_LABEL
} from "../constants.js";
import { saveTask } from "../../data/db.js";
import { getTaskAttachmentFileType, isImageAttachment } from "../../data/task-attachment-files.js";
import { showNotificationBanner, showUndoBanner } from "../notifications.js";
import { state } from "../state/page-state.js";
import { getSelectedTaskIds } from "./task-selection-utils.js";
import {
  getClipboardImageFiles,
  getNavigatorClipboardImageFiles
} from "./task-images.js";
import { normalizeTaskLinksInputValue } from "./task-links.js";
import { resolveClipboardImageFiles } from "./task-image-paste.js";
import { getTaskNotesAttachmentFiles } from "./task-notes-attachments.js";
import { TASK_NOTES_PASTE_ERROR_LABEL, TASK_NOTES_PASTE_PENDING_LABEL, TASK_NOTES_PASTE_SUCCESS_LABEL } from "./task-notes-constants.js";
import { appendPastedTaskNotesFiles } from "./task-notes-file-paste.js";

const TASK_LINK_ATTACH_ERROR_BANNER_LABEL = "Link failed.";
const TASK_PASTE_SINGLE_SELECT_BANNER_LABEL = "Select one task.";

function isEditablePasteTarget(target) {
  if (!target) {return false;}
  if (target.isContentEditable) {return true;}
  const tagName = typeof target.tagName === "string" ? target.tagName.toUpperCase() : "";
  return tagName === "INPUT" || tagName === "TEXTAREA" || tagName === "SELECT";
}

function getTaskById(taskId) {
  return (state.tasksCache || []).find((task) => task?.id === taskId) || null;
}

function dispatchTasksUpdated() {
  if (typeof window?.dispatchEvent !== "function") {return;}
  if (typeof Event === "function") {
    window.dispatchEvent(new Event("skedpal:tasks-updated"));
    return;
  }
  window.dispatchEvent({ type: "skedpal:tasks-updated" });
}

function replaceTaskInCache(updatedTask) {
  if (!updatedTask?.id) {return;}
  const cache = Array.isArray(state.tasksCache) ? state.tasksCache : [];
  let found = false;
  const nextCache = cache.map((entry) => {
    if (entry?.id !== updatedTask.id) {return entry;}
    found = true;
    return updatedTask;
  });
  state.tasksCache = found ? nextCache : [...cache, updatedTask];
}

function showAttachError(showNotificationBannerFn, label) {
  showNotificationBannerFn(label, {
    autoHideMs: 2500
  });
}

function getSingleSelectedTask({
  selectedTaskIds,
  getTaskByIdFn,
  showNotificationBannerFn,
  errorLabel
}) {
  if (selectedTaskIds.length !== 1) {
    showNotificationBannerFn(TASK_PASTE_SINGLE_SELECT_BANNER_LABEL, {
      autoHideMs: 2500
    });
    return null;
  }
  const task = getTaskByIdFn(selectedTaskIds[0]);
  if (task) {return task;}
  showAttachError(showNotificationBannerFn, errorLabel);
  return null;
}

function getClipboardText(clipboardData) {
  if (typeof clipboardData?.getData !== "function") {return "";}
  const uriList = clipboardData.getData("text/uri-list") || "";
  if (uriList.trim()) {
    const uriEntry = uriList
      .split(/\r?\n/u)
      .map((entry) => entry.trim())
      .find((entry) => entry && !entry.startsWith("#"));
    if (uriEntry) {return uriEntry;}
  }
  return (
    clipboardData.getData("text/plain") ||
    clipboardData.getData("text") ||
    ""
  ).trim();
}

function normalizePastedTaskLink(text) {
  const trimmed = typeof text === "string" ? text.trim() : "";
  if (!trimmed) {return "";}
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return "";
    }
    return trimmed;
  } catch {
    return "";
  }
}

async function attachSelectedTaskLink({
  task,
  link,
  saveTaskFn,
  dispatchTasksUpdatedFn,
  showUndoBannerFn
}) {
  const previousTask = { ...task };
  const nextLinkValue = normalizeTaskLinksInputValue(`${task.link || ""}\n${link}`);
  const updatedTask = {
    ...task,
    link: nextLinkValue
  };
  await saveTaskFn(updatedTask);
  replaceTaskInCache(updatedTask);
  dispatchTasksUpdatedFn();
  showUndoBannerFn(TASK_LINK_ATTACHED_LABEL, async () => {
    await saveTaskFn(previousTask);
    replaceTaskInCache(previousTask);
    dispatchTasksUpdatedFn();
  });
}

async function processSelectedTaskNotesPaste({
  event,
  selectedTaskIds,
  getTaskByIdFn,
  showNotificationBannerFn,
  appendTaskNotesFilesFn,
  files
}) {
  event.preventDefault();
  const task = getSingleSelectedTask({
    selectedTaskIds,
    getTaskByIdFn,
    showNotificationBannerFn,
    errorLabel: TASK_NOTES_PASTE_ERROR_LABEL
  });
  if (!task) {return true;}

  showNotificationBannerFn(TASK_NOTES_PASTE_PENDING_LABEL, { autoHideMs: 0 });
  try {
    await appendTaskNotesFilesFn(task.id, files);
    showNotificationBannerFn(TASK_NOTES_PASTE_SUCCESS_LABEL, {
      autoHideMs: 2000
    });
  } catch (error) {
    console.error("Failed to paste files into task Notes.", error);
    showAttachError(showNotificationBannerFn, TASK_NOTES_PASTE_ERROR_LABEL);
  }
  return true;
}

async function processSelectedTaskLinkPaste({
  event,
  selectedTaskIds,
  getTaskByIdFn,
  showNotificationBannerFn,
  showUndoBannerFn,
  saveTaskFn,
  dispatchTasksUpdatedFn
}) {
  const pastedLink = normalizePastedTaskLink(getClipboardText(event?.clipboardData));
  if (!pastedLink) {return false;}

  event.preventDefault();
  const task = getSingleSelectedTask({
    selectedTaskIds,
    getTaskByIdFn,
    showNotificationBannerFn,
    errorLabel: TASK_LINK_ATTACH_ERROR_BANNER_LABEL
  });
  if (!task) {return true;}

  showNotificationBannerFn(TASK_LINK_ATTACHING_LABEL, { autoHideMs: 0 });
  try {
    await attachSelectedTaskLink({
      task,
      link: pastedLink,
      saveTaskFn,
      dispatchTasksUpdatedFn,
      showUndoBannerFn
    });
    return true;
  } catch (error) {
    console.error("Failed to attach pasted task link to selected task.", error);
    showAttachError(showNotificationBannerFn, TASK_LINK_ATTACH_ERROR_BANNER_LABEL);
    return true;
  }
}

export function createSelectedTaskPasteController({
  getSelectedTaskIdsFn = getSelectedTaskIds,
  getTaskByIdFn = getTaskById,
  showNotificationBannerFn = showNotificationBanner,
  showUndoBannerFn = showUndoBanner,
  appendTaskNotesFilesFn = appendPastedTaskNotesFiles,
  getClipboardImageFilesFn = getClipboardImageFiles,
  getNavigatorClipboardImageFilesFn = getNavigatorClipboardImageFiles,
  saveTaskFn = saveTask,
  dispatchTasksUpdatedFn = dispatchTasksUpdated
} = {}) {
  return {
    async handlePaste(event) {
      if (event?.defaultPrevented || isEditablePasteTarget(event?.target || null)) {return false;}
      const selectedTaskIds = getSelectedTaskIdsFn();
      if (!selectedTaskIds.length) {return false;}

      const directFiles = getTaskNotesAttachmentFiles(event?.clipboardData)
        .filter((file) => isImageAttachment(file) || getTaskAttachmentFileType(file));
      const files = directFiles.length ? directFiles : await resolveClipboardImageFiles({
        clipboardData: event?.clipboardData,
        getClipboardImageFilesFn,
        getNavigatorClipboardImageFilesFn
      });
      if (files.length) {
        return processSelectedTaskNotesPaste({
          event,
          selectedTaskIds,
          getTaskByIdFn,
          showNotificationBannerFn,
          appendTaskNotesFilesFn,
          files
        });
      }

      return processSelectedTaskLinkPaste({
        event,
        selectedTaskIds,
        getTaskByIdFn,
        showNotificationBannerFn,
        showUndoBannerFn,
        saveTaskFn,
        dispatchTasksUpdatedFn
      });
    }
  };
}
