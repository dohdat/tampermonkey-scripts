import {
  TASK_IMAGE_ATTACH_ERROR_LABEL,
  TASK_IMAGE_ATTACH_SUCCESS_LABEL,
  TASK_IMAGE_ATTACHING_LABEL
} from "../constants.js";
import {
  attachTaskImages,
  getClipboardImageFiles,
  getNavigatorClipboardImageFiles
} from "./task-images.js";
import {
  attemptClipboardTaskImageAttachment,
  resolveClipboardImageFiles
} from "./task-image-paste.js";

function createInlineTitlePasteStatus(titleEl) {
  const status = document.createElement("div");
  status.className =
    "mt-1 h-3 w-full min-w-0 truncate text-left text-[10px] text-slate-400 opacity-0 pointer-events-none pl-2";
  status.setAttribute("data-test-skedpal", "task-title-inline-paste-status");
  titleEl.appendChild(status);
  return {
    status,
    cleanup: () => {
      status.remove();
    }
  };
}

function setInlineTitlePasteStatus(status, message) {
  /* c8 ignore next 3 */
  if (!status) {return;}
  if (!message) {
    status.textContent = "";
    status.classList.add("opacity-0", "pointer-events-none");
    return;
  }
  status.textContent = message;
  status.classList.remove("opacity-0", "pointer-events-none");
}

export function createInlineTitleImagePasteController({
  titleEl,
  task,
  onTaskUpdate,
  attachTaskImagesFn = attachTaskImages,
  getClipboardImageFilesFn = getClipboardImageFiles,
  getNavigatorClipboardImageFilesFn = getNavigatorClipboardImageFiles,
  logError = console.error
}) {
  let activeTask = task;
  let isPending = false;
  let hasChanges = false;
  const pasteStatus = createInlineTitlePasteStatus(titleEl);

  async function handlePaste(event) {
    const imageFiles = await resolveClipboardImageFiles({
      clipboardData: event.clipboardData,
      getClipboardImageFilesFn,
      getNavigatorClipboardImageFilesFn
    });
    if (!imageFiles.length) {return;}
    event.preventDefault();
    isPending = true;
    setInlineTitlePasteStatus(pasteStatus.status, TASK_IMAGE_ATTACHING_LABEL);
    try {
      const attachment = await attemptClipboardTaskImageAttachment({
        activeTask,
        imageFiles,
        attachTaskImagesFn,
        onTaskUpdate,
        getNavigatorClipboardImageFilesFn
      });
      const { result, attachError } = attachment;
      activeTask = attachment.activeTask;
      if (attachError) {
        throw attachError;
      }
      if ((result?.taskImages || []).length) {
        hasChanges = true;
        setInlineTitlePasteStatus(pasteStatus.status, TASK_IMAGE_ATTACH_SUCCESS_LABEL);
      } else {
        setInlineTitlePasteStatus(pasteStatus.status, TASK_IMAGE_ATTACH_ERROR_LABEL);
      }
    } catch (error) {
      if (typeof logError === "function") {
        logError("Failed to attach pasted task image.", error);
      }
      setInlineTitlePasteStatus(pasteStatus.status, TASK_IMAGE_ATTACH_ERROR_LABEL);
    } finally {
      isPending = false;
    }
  }

  function handleInput() {
    if (!isPending) {
      setInlineTitlePasteStatus(pasteStatus.status, "");
    }
  }

  return {
    handleInput,
    handlePaste,
    isPending: () => isPending,
    hasChanges: () => hasChanges,
    getTask: () => activeTask,
    cleanup: () => {
      pasteStatus.cleanup();
    }
  };
}
