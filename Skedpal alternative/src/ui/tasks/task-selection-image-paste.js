import {
  TASK_IMAGE_ATTACH_ERROR_LABEL,
  TASK_IMAGE_ATTACH_SINGLE_SELECT_LABEL,
  TASK_IMAGE_ATTACH_SUCCESS_LABEL,
  TASK_IMAGE_ATTACHING_LABEL
} from "../constants.js";
import { showNotificationBanner } from "../notifications.js";
import { state } from "../state/page-state.js";
import { getSelectedTaskIds } from "./task-selection-utils.js";
import {
  attachTaskImages,
  getClipboardImageFiles,
  getNavigatorClipboardImageFiles
} from "./task-images.js";
import {
  attemptClipboardTaskImageAttachment,
  resolveClipboardImageFiles
} from "./task-image-paste.js";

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

function showAttachError(showNotificationBannerFn) {
  showNotificationBannerFn(TASK_IMAGE_ATTACH_ERROR_LABEL, {
    autoHideMs: 2500
  });
}

function getSingleSelectedTask({
  selectedTaskIds,
  getTaskByIdFn,
  showNotificationBannerFn
}) {
  if (selectedTaskIds.length !== 1) {
    showNotificationBannerFn(TASK_IMAGE_ATTACH_SINGLE_SELECT_LABEL, {
      autoHideMs: 2500
    });
    return null;
  }
  const task = getTaskByIdFn(selectedTaskIds[0]);
  if (task) {return task;}
  showAttachError(showNotificationBannerFn);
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

export function createSelectedTaskImagePasteController({
  getSelectedTaskIdsFn = getSelectedTaskIds,
  getTaskByIdFn = getTaskById,
  showNotificationBannerFn = showNotificationBanner,
  attachTaskImagesFn = attachTaskImages,
  getClipboardImageFilesFn = getClipboardImageFiles,
  getNavigatorClipboardImageFilesFn = getNavigatorClipboardImageFiles,
  dispatchTasksUpdatedFn = dispatchTasksUpdated
} = {}) {
  async function handlePaste(event) {
    if (isEditablePasteTarget(event?.target || null)) {return false;}
    const selectedTaskIds = getSelectedTaskIdsFn();
    if (!selectedTaskIds.length) {return false;}

    const imageFiles = await resolveClipboardImageFiles({
      clipboardData: event?.clipboardData,
      getClipboardImageFilesFn,
      getNavigatorClipboardImageFilesFn
    });
    if (!imageFiles.length) {return false;}

    event.preventDefault();
    const task = getSingleSelectedTask({
      selectedTaskIds,
      getTaskByIdFn,
      showNotificationBannerFn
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
        showAttachError(showNotificationBannerFn);
        return true;
      }
      dispatchTasksUpdatedFn();
      showNotificationBannerFn(TASK_IMAGE_ATTACH_SUCCESS_LABEL, {
        autoHideMs: 2000
      });
      return true;
    } catch (error) {
      console.error("Failed to attach pasted task image to selected task.", error);
      showAttachError(showNotificationBannerFn);
      return true;
    }
  }

  return {
    handlePaste
  };
}
