let taskNotesEmptyFormattingResetQueued = false;

function hasUnexpectedEmptyTaskNotesBlockWrapper(taskNotesEditor) {
  const normalizedHtml = String(taskNotesEditor?.innerHTML || "")
    .replace(/&nbsp;/gi, " ")
    .replace(/\u00a0/g, " ")
    .trim();
  if (!normalizedHtml) {return false;}
  return /^<(h1|pre)\b[^>]*>\s*(?:<br\s*\/?>)?\s*<\/\1>$/i.test(normalizedHtml);
}

function supportsDocumentCommandValue() {
  return typeof document?.queryCommandValue === "function";
}

function resolveTaskNotesCurrentBlockFormat() {
  if (!supportsDocumentCommandValue()) {return "";}
  try {
    return String(document.queryCommandValue("formatBlock") || "").toLowerCase();
  } catch {
    return "";
  }
}

export function clearLatchedTaskNotesBlockFormatting(taskNotesEditor, isTaskNotesEditorEffectivelyEmpty) {
  if (!taskNotesEditor || !isTaskNotesEditorEffectivelyEmpty(taskNotesEditor)) {return;}
  if (typeof document?.execCommand !== "function") {return;}
  const currentFormat = resolveTaskNotesCurrentBlockFormat();
  if (!currentFormat || currentFormat === "p" || currentFormat === "div") {return;}
  document.execCommand("formatBlock", false, "p");
}

function normalizeTaskNotesEmptyEditorFormatting(taskNotesEditor, isTaskNotesEditorEffectivelyEmpty) {
  if (!taskNotesEditor || !isTaskNotesEditorEffectivelyEmpty(taskNotesEditor)) {return false;}
  const currentFormat = resolveTaskNotesCurrentBlockFormat();
  const needsBlockReset = hasUnexpectedEmptyTaskNotesBlockWrapper(taskNotesEditor)
    || (Boolean(currentFormat) && currentFormat !== "p" && currentFormat !== "div");
  if (!needsBlockReset) {return false;}
  clearLatchedTaskNotesBlockFormatting(taskNotesEditor, isTaskNotesEditorEffectivelyEmpty);
  return true;
}

export function queueTaskNotesEmptyEditorFormattingReset(
  taskNotesEditor,
  isTaskNotesEditorEffectivelyEmpty,
  onReset = () => {}
) {
  if (taskNotesEmptyFormattingResetQueued) {return;}
  taskNotesEmptyFormattingResetQueued = true;
  const runReset = () => {
    taskNotesEmptyFormattingResetQueued = false;
    if (!normalizeTaskNotesEmptyEditorFormatting(taskNotesEditor, isTaskNotesEditorEffectivelyEmpty)) {return;}
    onReset();
  };
  if (typeof queueMicrotask === "function") {
    queueMicrotask(runReset);
    return;
  }
  setTimeout(runReset, 0);
}

export function resetTaskNotesEmptyFormattingResetQueue() {
  taskNotesEmptyFormattingResetQueued = false;
}
