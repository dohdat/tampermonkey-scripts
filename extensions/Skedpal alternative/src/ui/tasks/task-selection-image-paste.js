import {
  TASK_IMAGE_ATTACH_SUCCESS_LABEL,
  TASK_IMAGE_ATTACHING_LABEL,
  TASK_LINK_ATTACHED_LABEL,
  TASK_LINK_ATTACHING_LABEL
} from "../constants.js";
import { saveTask } from "../../data/db.js";
import { showNotificationBanner, showUndoBanner } from "../notifications.js";
import { state } from "../state/page-state.js";
import { getSelectedTaskIds } from "./task-selection-utils.js";
import {
  attachTaskImages,
  getClipboardImageFiles,
  getNavigatorClipboardImageFiles
} from "./task-images.js";
import { normalizeTaskLinksInputValue } from "./task-links.js";
import {
  attemptClipboardTaskImageAttachment,
  resolveClipboardImageFiles
} from "./task-image-paste.js";

const TASK_IMAGE_ATTACH_ERROR_BANNER_LABEL = "Image failed.";
const TASK_IMAGE_ATTACH_SINGLE_SELECT_BANNER_LABEL = "Select one task.";
const TASK_LINK_ATTACH_ERROR_BANNER_LABEL = "Link failed.";
const TASK_LINK_ATTACH_SINGLE_SELECT_BANNER_LABEL = "Select one task.";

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
  singleSelectLabel,
  errorLabel
}) {
  if (selectedTaskIds.length !== 1) {
    showNotificationBannerFn(singleSelectLabel, {
      autoHideMs: 2500
    });
    return null;
  }
  const task = getTaskByIdFn(selectedTaskIds[0]);
  if (task) {return task;}
  showAttachError(showNotificationBannerFn, errorLabel);
  return null;
}

async function attachSelectedTaskImages({
  task,
  imageFiles,
  attachTaskImagesFn,
  getNavigatorClipboardImageFilesFn
}) {
  return attemptClipboardTaskImageAttachment({
    activeTask: task,
    imageFiles,
    attachTaskImagesFn,
    getNavigatorClipboardImageFilesFn
  });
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

async function processSelectedTaskImagePaste({
  event,
  selectedTaskIds,
  getTaskByIdFn,
  showNotificationBannerFn,
  attachTaskImagesFn,
  getNavigatorClipboardImageFilesFn,
  dispatchTasksUpdatedFn,
  imageFiles
}) {
  event.preventDefault();
  const task = getSingleSelectedTask({
    selectedTaskIds,
    getTaskByIdFn,
    showNotificationBannerFn,
    singleSelectLabel: TASK_IMAGE_ATTACH_SINGLE_SELECT_BANNER_LABEL,
    errorLabel: TASK_IMAGE_ATTACH_ERROR_BANNER_LABEL
  });
  if (!task) {return true;}

  showNotificationBannerFn(TASK_IMAGE_ATTACHING_LABEL, { autoHideMs: 0 });
  try {
    const attachment = await attachSelectedTaskImages({
      task,
      imageFiles,
      attachTaskImagesFn,
      getNavigatorClipboardImageFilesFn
    });
    if (attachment.attachError) {
      throw attachment.attachError;
    }
    if (!(attachment.result?.taskImages || []).length) {
      showAttachError(showNotificationBannerFn, TASK_IMAGE_ATTACH_ERROR_BANNER_LABEL);
      return true;
    }
    dispatchTasksUpdatedFn();
    showNotificationBannerFn(TASK_IMAGE_ATTACH_SUCCESS_LABEL, {
      autoHideMs: 2000
    });
    return true;
  } catch (error) {
    console.error("Failed to attach pasted task image to selected task.", error);
    showAttachError(showNotificationBannerFn, TASK_IMAGE_ATTACH_ERROR_BANNER_LABEL);
    return true;
  }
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
    singleSelectLabel: TASK_LINK_ATTACH_SINGLE_SELECT_BANNER_LABEL,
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

export function createSelectedTaskImagePasteController({
  getSelectedTaskIdsFn = getSelectedTaskIds,
  getTaskByIdFn = getTaskById,
  showNotificationBannerFn = showNotificationBanner,
  showUndoBannerFn = showUndoBanner,
  attachTaskImagesFn = attachTaskImages,
  getClipboardImageFilesFn = getClipboardImageFiles,
  getNavigatorClipboardImageFilesFn = getNavigatorClipboardImageFiles,
  saveTaskFn = saveTask,
  dispatchTasksUpdatedFn = dispatchTasksUpdated
} = {}) {
  return {
    async handlePaste(event) {
      if (isEditablePasteTarget(event?.target || null)) {return false;}
      const selectedTaskIds = getSelectedTaskIdsFn();
      if (!selectedTaskIds.length) {return false;}

      const imageFiles = await resolveClipboardImageFiles({
        clipboardData: event?.clipboardData,
        getClipboardImageFilesFn,
        getNavigatorClipboardImageFilesFn
      });
      if (imageFiles.length) {
        return processSelectedTaskImagePaste({
          event,
          selectedTaskIds,
          getTaskByIdFn,
          showNotificationBannerFn,
          attachTaskImagesFn,
          getNavigatorClipboardImageFilesFn,
          dispatchTasksUpdatedFn,
          imageFiles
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
