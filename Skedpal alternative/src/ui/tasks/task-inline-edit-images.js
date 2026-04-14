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

async function attachClipboardFiles({
  activeTask,
  imageFiles,
  attachTaskImagesFn,
  onTaskUpdate
}) {
  /* c8 ignore next 3 */
  if (!imageFiles.length) {return { result: null, nextTask: activeTask };}
  const result = await attachTaskImagesFn(activeTask, imageFiles);
  const nextTask = result?.updatedTask || activeTask;
  if (result?.updatedTask) {
    onTaskUpdate?.(nextTask);
  }
  return { result, nextTask };
}

function shouldRetryClipboardAttachment(error, result) {
  if ((result?.taskImages || []).length) {return false;}
  if (!error) {return true;}
  const message = String(error?.message || "");
  return /filereader|image read/i.test(message);
}

function clipboardDataHasImageHints(clipboardData) {
  const hasImageItems = Array.from(clipboardData?.items || []).some((item) =>
    String(item?.type || "").startsWith("image/")
  );
  if (hasImageItems) {return true;}
  return Array.from(clipboardData?.files || []).some((file) =>
    String(file?.type || "").startsWith("image/")
  );
}

async function resolveInlineClipboardImageFiles({
  clipboardData,
  getClipboardImageFilesFn,
  getNavigatorClipboardImageFilesFn
}) {
  const imageFiles = getClipboardImageFilesFn(clipboardData);
  if (imageFiles.length) {return imageFiles;}
  if (!clipboardDataHasImageHints(clipboardData)) {return [];}
  return getNavigatorClipboardImageFilesFn();
}

async function attemptInlineClipboardAttachment({
  activeTask,
  imageFiles,
  attachTaskImagesFn,
  onTaskUpdate,
  getNavigatorClipboardImageFilesFn
}) {
  let result = null;
  let attachError = null;
  try {
    const attachment = await attachClipboardFiles({
      activeTask,
      imageFiles,
      attachTaskImagesFn,
      onTaskUpdate
    });
    result = attachment.result;
    activeTask = attachment.nextTask;
  } catch (error) {
    attachError = error;
  }
  if (shouldRetryClipboardAttachment(attachError, result)) {
    const fallbackImageFiles = await getNavigatorClipboardImageFilesFn();
    if (fallbackImageFiles.length) {
      attachError = null;
      const fallbackAttachment = await attachClipboardFiles({
        activeTask,
        imageFiles: fallbackImageFiles,
        attachTaskImagesFn,
        onTaskUpdate
      });
      result = fallbackAttachment.result;
      activeTask = fallbackAttachment.nextTask;
    }
  }
  return { result, attachError, activeTask };
}

export function createInlineTitleImagePasteController({
  titleEl,
  task,
  onTaskUpdate,
  attachTaskImagesFn = attachTaskImages,
  getClipboardImageFilesFn = getClipboardImageFiles,
  getNavigatorClipboardImageFilesFn = getNavigatorClipboardImageFiles
}) {
  let activeTask = task;
  let isPending = false;
  let hasChanges = false;
  const pasteStatus = createInlineTitlePasteStatus(titleEl);

  async function handlePaste(event) {
    const imageFiles = await resolveInlineClipboardImageFiles({
      clipboardData: event.clipboardData,
      getClipboardImageFilesFn,
      getNavigatorClipboardImageFilesFn
    });
    if (!imageFiles.length) {return;}
    event.preventDefault();
    isPending = true;
    setInlineTitlePasteStatus(pasteStatus.status, TASK_IMAGE_ATTACHING_LABEL);
    try {
      const attachment = await attemptInlineClipboardAttachment({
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
      console.error("Failed to attach pasted task image.", error);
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
