function clipboardDataHasImageHints(clipboardData) {
  const hasImageItems = Array.from(clipboardData?.items || []).some((item) =>
    String(item?.type || "").startsWith("image/")
  );
  if (hasImageItems) {return true;}
  return Array.from(clipboardData?.files || []).some((file) =>
    String(file?.type || "").startsWith("image/")
  );
}

async function attachClipboardFiles({
  activeTask,
  imageFiles,
  attachTaskImagesFn,
  onTaskUpdate
}) {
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

export async function resolveClipboardImageFiles({
  clipboardData,
  getClipboardImageFilesFn,
  getNavigatorClipboardImageFilesFn
}) {
  const imageFiles = getClipboardImageFilesFn(clipboardData);
  if (imageFiles.length) {return imageFiles;}
  if (!clipboardDataHasImageHints(clipboardData)) {return [];}
  return getNavigatorClipboardImageFilesFn();
}

export async function attemptClipboardTaskImageAttachment({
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
