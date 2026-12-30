import { saveTask } from "../../data/db.js";
import {
  GRAMMAR_FIX_SUCCESS_FEEDBACK_MS,
  TASK_TITLE_MAX_LENGTH,
  grammarSuccessIconSvg,
  sparklesIconSvg
} from "../constants.js";
import {
  buildTitleUpdateFromInput,
  parseTitleLiteralList,
  pruneTitleLiteralList
} from "../title-date-utils.js";
import { state } from "../state/page-state.js";
import { stopWatchingEditorDraft, watchEditorDraft } from "../unsaved-changes.js";
import { fixTaskTitleGrammar, getTaskTitleGrammarNotes } from "./task-ai.js";
import { applyInlineTitleCaret, setInlineTitleRowEditing } from "./task-inline-edit-dom.js";
import { createInlineTitleImagePasteController } from "./task-inline-edit-images.js";
import {
  captureTitleInputSnapshot,
  restoreTitleInputSnapshot,
  showTaskTitleGrammarUndoBanner
} from "./task-title-grammar-undo.js";
import { buildOpenInNewTabIcon } from "../utils.js";
import { handleInlineTitleInputBackspace } from "./task-inline-edit-backspace.js";
import { getPrimaryTaskLink } from "./task-links.js";
import { getEnabledTaskLinkGroup, markTaskLinkGroup } from "./task-link-opening.js";
import {
  getTaskChecklistTitleText,
  getTaskNotesTitleDisplayTask,
  syncTaskChecklistTitleIndicator
} from "./task-checklist-title.js";
import { isGrammarFixEnabled } from "./task-grammar-feature.js";
import {
  createInlineTitleConversionPreview,
  ensureInlineTitleParsingState,
  updateInlineTitleConversionPreview
} from "./task-inline-edit-preview.js";

const inlineTitleGrammarSuccessTimers = new WeakMap();
const INLINE_GRAMMAR_DEFAULT_LABEL = "Fix grammar";
const INLINE_GRAMMAR_SUCCESS_LABEL = "Grammar fixed";

export async function applyInlineTitleUpdate(task, update, options = {}) {
  const {
    saveTaskFn = saveTask,
    updateDescendantsFn = null,
    loadTasksFn = null,
    tasksCache = state.tasksCache
  } = options;
  if (!task || !update?.shouldSave) {return null;}
  const updatedTask = {
    ...task,
    title: update.nextTitle,
    deadline: update.nextDeadline,
    startFrom: update.nextStartFrom,
    repeat: update.nextRepeat,
    reminders: Array.isArray(update.nextReminders) ? update.nextReminders : task.reminders
  };
  await saveTaskFn(updatedTask);
  const hasChildren = Array.isArray(tasksCache) &&
    tasksCache.some((entry) => entry?.subtaskParentId === task.id);
  if (hasChildren && typeof updateDescendantsFn === "function") {
    await updateDescendantsFn(task.id, updatedTask);
  }
  if (typeof loadTasksFn === "function") {
    await loadTasksFn();
  }
  return updatedTask;
}

function cleanupInlineTitleEdit(cleanupHandler = state.taskTitleEditCleanup) {
  if (typeof cleanupHandler !== "function") {return;}
  cleanupHandler();
  if (state.taskTitleEditCleanup === cleanupHandler) {
    state.taskTitleEditCleanup = null;
  }
}

function renderInlineTitleDisplay(titleEl, task, titleText) {
  if (!titleEl) {return;}
  titleEl.textContent = "";
  const primaryLink = getPrimaryTaskLink(task);
  if (!primaryLink) {
    titleEl.textContent = titleText;
    return;
  }
  const anchor = document.createElement("a");
  anchor.href = primaryLink;
  anchor.target = "_blank";
  anchor.rel = "noopener noreferrer";
  anchor.className =
    "inline-flex items-center gap-2 text-lime-300 hover:text-lime-200 underline decoration-lime-400";
  anchor.setAttribute("data-test-skedpal", "task-title-link");
  anchor.textContent = titleText;
  anchor.appendChild(buildOpenInNewTabIcon("task-title-link-icon"));
  markTaskLinkGroup(anchor, getEnabledTaskLinkGroup(task));
  titleEl.appendChild(anchor);
}

function restoreInlineTitle(titleEl, task, originalTitle) {
  if (!titleEl) {return;}
  setInlineTitleRowEditing(titleEl, false);
  const prevDisplay = titleEl.dataset.inlineEditingDisplay;
  const prevOverflow = titleEl.dataset.inlineEditingOverflow;
  const prevMaxHeight = titleEl.dataset.inlineEditingMaxHeight;
  const prevLineClamp = titleEl.dataset.inlineEditingLineClamp;
  const prevBoxOrient = titleEl.dataset.inlineEditingBoxOrient;
  titleEl.style.display = prevDisplay || "";
  titleEl.style.overflow = prevOverflow || "";
  titleEl.style.maxHeight = prevMaxHeight || "";
  titleEl.style.webkitLineClamp = prevLineClamp || "";
  titleEl.style.webkitBoxOrient = prevBoxOrient || "";
  delete titleEl.dataset.inlineEditingDisplay;
  delete titleEl.dataset.inlineEditingOverflow;
  delete titleEl.dataset.inlineEditingMaxHeight;
  delete titleEl.dataset.inlineEditingLineClamp;
  delete titleEl.dataset.inlineEditingBoxOrient;
  renderInlineTitleDisplay(titleEl, task, originalTitle);
  const displayTask = getTaskNotesTitleDisplayTask({ ...task, title: originalTitle });
  titleEl.setAttribute("data-skedpal-tooltip", getTaskChecklistTitleText(displayTask));
  delete titleEl.dataset.inlineEditing;
  delete titleEl.dataset.inlineEditingTaskId;
  syncTaskChecklistTitleIndicator(titleEl, displayTask);
}

function applyInlineTitleEditingStyles(titleEl) {
  if (!titleEl) {return;}
  setInlineTitleRowEditing(titleEl, true);
  titleEl.dataset.inlineEditingDisplay = titleEl.style.display || "";
  titleEl.dataset.inlineEditingOverflow = titleEl.style.overflow || "";
  titleEl.dataset.inlineEditingMaxHeight = titleEl.style.maxHeight || "";
  titleEl.dataset.inlineEditingLineClamp = titleEl.style.webkitLineClamp || "";
  titleEl.dataset.inlineEditingBoxOrient = titleEl.style.webkitBoxOrient || "";
  titleEl.style.display = "flex";
  titleEl.style.overflow = "visible";
  titleEl.style.maxHeight = "var(--size-26px)";
  titleEl.style.webkitLineClamp = "unset";
  titleEl.style.webkitBoxOrient = "unset";
}

function resolveInlineLiteralList(inputValue, input) {
  const stored = parseTitleLiteralList(input?.dataset?.titleLiterals);
  return pruneTitleLiteralList(inputValue, stored);
}

function resolveInlineTitleUpdate(task, input, originalTitle) {
  const inputValue = input?.value || "";
  const parsingActive = input?.dataset?.titleParsingActive === "true";
  const literals = resolveInlineLiteralList(inputValue, input);
  return buildTitleUpdateFromInput({
    task,
    inputValue,
    originalTitle,
    parsingActive,
    literals,
    maxLength: TASK_TITLE_MAX_LENGTH
  });
}

function clearInlineTitleParsingState(input) {
  if (!input) {return;}
  delete input.dataset.titleParsingActive;
}

function setInlineTitleSavingState(input, grammarBtn, isSaving) {
  const row = input?.closest?.(".task-title-row");
  row?.classList?.toggle("task-title-row--saving", Boolean(isSaving));
  if (input) {
    input.readOnly = Boolean(isSaving);
    input.setAttribute("aria-busy", isSaving ? "true" : "false");
  }
  if (grammarBtn) {
    grammarBtn.disabled = Boolean(isSaving);
  }
}

function createInlineTitleEditingNodes(titleEl, taskId, originalTitle) {
  const input = document.createElement("input");
  input.type = "text";
  input.value = originalTitle;
  input.className =
    "w-full rounded-md border border-slate-700 bg-slate-900/70 px-2 py-1 text-sm text-slate-100 focus:border-lime-400 focus:outline-none";
  input.maxLength = TASK_TITLE_MAX_LENGTH;
  input.setAttribute("data-test-skedpal", "task-title-inline-input");
  ensureInlineTitleParsingState(input, false);

  const grammarBtn = buildInlineTitleGrammarButton();
  const editRow = document.createElement("div");
  editRow.className = "flex items-center gap-1";
  editRow.setAttribute("data-test-skedpal", "task-title-inline-edit-row");
  const inputWrap = document.createElement("div");
  inputWrap.className = "task-title-parser-input-wrap task-title-parser-input-wrap--inline";
  inputWrap.setAttribute("data-test-skedpal", "task-title-inline-input-wrap");
  inputWrap.appendChild(input);
  editRow.appendChild(inputWrap);
  editRow.appendChild(grammarBtn);

  titleEl.dataset.inlineEditing = "true";
  titleEl.dataset.inlineEditingTaskId = taskId;
  titleEl.textContent = "";
  titleEl.appendChild(editRow);
  const inlinePreview = createInlineTitleConversionPreview(inputWrap, input);

  return {
    input,
    grammarBtn,
    preview: inlinePreview.preview,
    cleanupPreview: inlinePreview.cleanup
  };
}

function buildInlineTitleGrammarButton() {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "title-icon-btn shrink-0";
  button.setAttribute("data-skedpal-tooltip", INLINE_GRAMMAR_DEFAULT_LABEL);
  button.setAttribute("aria-label", INLINE_GRAMMAR_DEFAULT_LABEL);
  button.setAttribute("data-test-skedpal", "task-title-inline-grammar-btn");
  button.innerHTML = sparklesIconSvg;
  button.dataset.success = "false";
  if (!isGrammarFixEnabled()) {
    button.hidden = true;
    button.disabled = true;
    button.classList.add("hidden");
  }
  return button;
}

function clearInlineTitleGrammarSuccessFeedback(button) {
  if (!button) {return;}
  const timerId = inlineTitleGrammarSuccessTimers.get(button);
  if (timerId) {
    clearTimeout(timerId);
    inlineTitleGrammarSuccessTimers.delete(button);
  }
  button.dataset.success = "false";
  button.classList.remove("text-lime-300", "border-lime-400");
  button.innerHTML = sparklesIconSvg;
  button.setAttribute("data-skedpal-tooltip", INLINE_GRAMMAR_DEFAULT_LABEL);
  button.setAttribute("aria-label", INLINE_GRAMMAR_DEFAULT_LABEL);
}

function showInlineTitleGrammarSuccessFeedback(button) {
  if (!button) {return;}
  clearInlineTitleGrammarSuccessFeedback(button);
  button.dataset.success = "true";
  button.classList.add("text-lime-300", "border-lime-400");
  button.innerHTML = grammarSuccessIconSvg;
  button.setAttribute("data-skedpal-tooltip", INLINE_GRAMMAR_SUCCESS_LABEL);
  button.setAttribute("aria-label", INLINE_GRAMMAR_SUCCESS_LABEL);
  const timerId = setTimeout(() => {
    inlineTitleGrammarSuccessTimers.delete(button);
    clearInlineTitleGrammarSuccessFeedback(button);
  }, GRAMMAR_FIX_SUCCESS_FEEDBACK_MS);
  inlineTitleGrammarSuccessTimers.set(button, timerId);
}

function setInlineTitleGrammarButtonLoading(button, isLoading) {
  if (!button) {return;}
  if (isLoading) {
    clearInlineTitleGrammarSuccessFeedback(button);
  }
  button.disabled = isLoading;
  button.dataset.loading = isLoading ? "true" : "false";
  button.setAttribute("aria-busy", isLoading ? "true" : "false");
}

function isPlainInlineGrammarTab(event) {
  return event?.key === "Tab" && !event?.shiftKey && !event?.altKey && !event?.metaKey && !event?.ctrlKey;
}

function shouldUseTabForInlineGrammar(event, grammarBtn, input) {
  if (!isPlainInlineGrammarTab(event) || !isGrammarFixEnabled()) {return false;}
  if (!grammarBtn || grammarBtn.dataset?.loading === "true" || grammarBtn.dataset?.success === "true") {
    return false;
  }
  return Boolean(String(input?.value || "").trim());
}

function applyInlineGrammarFixToInput(input, preview, fixedTitle) {
  const nextTitle = String(fixedTitle || "").trim().slice(0, TASK_TITLE_MAX_LENGTH);
  if (!nextTitle) {return false;}
  input.value = nextTitle;
  ensureInlineTitleParsingState(input, true);
  updateInlineTitleConversionPreview(input, preview);
  input.focus();
  input.setSelectionRange(input.value.length, input.value.length);
  return true;
}

async function undoInlineGrammarSnapshot(taskId, snapshot, input, preview, grammarBtn) {
  if (!snapshot) {return;}
  const isEditingCurrentInput = Boolean(input?.parentElement);
  if (isEditingCurrentInput) {
    restoreTitleInputSnapshot({
      input,
      snapshot,
      restoreParsingState: ensureInlineTitleParsingState,
      updatePreview: () => updateInlineTitleConversionPreview(input, preview)
    });
    clearInlineTitleGrammarSuccessFeedback(grammarBtn);
    return;
  }
  const currentTask = state.tasksCache.find((entry) => entry?.id === taskId);
  if (!currentTask) {return;}
  const update = buildTitleUpdateFromInput({
    task: currentTask,
    inputValue: snapshot.value,
    originalTitle: currentTask.title,
    parsingActive: snapshot.parsingActive === true,
    literals: parseTitleLiteralList(snapshot.titleLiterals),
    maxLength: TASK_TITLE_MAX_LENGTH
  });
  if (!update.shouldSave) {return;}
  /* c8 ignore next 10 */
  const inlineEditHandlers = state.inlineTitleEditHandlers || await import("./tasks-actions.js");
  const {
    loadTasks,
    updateParentTaskDescendants,
    saveTask: saveTaskOverride
  } = inlineEditHandlers;
  await applyInlineTitleUpdate(currentTask, update, {
    saveTaskFn: saveTaskOverride,
    loadTasksFn: loadTasks,
    updateDescendantsFn: updateParentTaskDescendants
  });
}

async function runInlineTitleGrammarRequest({
  taskId,
  sourceTitle,
  input,
  preview,
  grammarBtn
}) {
  const previousSnapshot = captureTitleInputSnapshot(input, { includeParsingActive: true });
  setInlineTitleGrammarButtonLoading(grammarBtn, true);
  try {
    const task = state.tasksCache.find((entry) => entry?.id === taskId);
    const fixedTitle = await fixTaskTitleGrammar(sourceTitle, { notes: getTaskTitleGrammarNotes(task?.notes) });
    if (!input.parentElement || input.value !== previousSnapshot.value) {return;}
    const didApply = applyInlineGrammarFixToInput(input, preview, fixedTitle);
    if (didApply) {
      showInlineTitleGrammarSuccessFeedback(grammarBtn);
      showTaskTitleGrammarUndoBanner(() =>
        undoInlineGrammarSnapshot(taskId, previousSnapshot, input, preview, grammarBtn)
      );
    }
  } catch (error) {
    console.error("Failed to fix inline task title grammar.", error);
  } finally {
    setInlineTitleGrammarButtonLoading(grammarBtn, false);
  }
}

async function applyInlineTitleEditResult({
  shouldSave,
  titleEl,
  task,
  originalTitle,
  input,
  hasTaskImageChanges = false
}) {
  const currentTask = state.tasksCache.find((entry) => entry?.id === task?.id) || task;
  if (!shouldSave) {
    setInlineTitleRowEditing(titleEl, false);
    clearInlineTitleParsingState(input);
    restoreInlineTitle(titleEl, currentTask, currentTask?.title || originalTitle);
    if (hasTaskImageChanges) {
      await reloadInlineTitleTasks();
    }
    return;
  }
  const update = resolveInlineTitleUpdate(currentTask, input, originalTitle);
  clearInlineTitleParsingState(input);
  if (!update.shouldSave) {
    setInlineTitleRowEditing(titleEl, false);
    restoreInlineTitle(titleEl, currentTask, currentTask?.title || originalTitle);
    if (hasTaskImageChanges) {
      await reloadInlineTitleTasks();
    }
    return;
  }
  /* c8 ignore next 10 */
  const inlineEditHandlers = state.inlineTitleEditHandlers || await import("./tasks-actions.js");
  const {
    loadTasks,
    updateParentTaskDescendants,
    saveTask: saveTaskOverride
  } = inlineEditHandlers;
  const updatedTask = await applyInlineTitleUpdate(currentTask, update, {
    saveTaskFn: saveTaskOverride,
    loadTasksFn: loadTasks,
    updateDescendantsFn: updateParentTaskDescendants
  });
  setInlineTitleRowEditing(titleEl, false);
  restoreInlineTitle(titleEl, updatedTask, updatedTask?.title || originalTitle);
}

async function reloadInlineTitleTasks() {
  /* c8 ignore next 8 */
  const inlineEditHandlers = state.inlineTitleEditHandlers || await import("./tasks-actions.js");
  await inlineEditHandlers.loadTasks?.();
}

function registerInlineTitleEditListeners({
  input,
  grammarBtn,
  pasteController,
  handleInlineTitleKeydown,
  handleInlineTitleBlur,
  handleInlineTitlePointerDown,
  handleInlineTitleGrammarClick
}) {
  const handleInlineTitleInput = pasteController.handleInput;
  const handleInlineTitlePaste = pasteController.handlePaste;
  watchEditorDraft(input, () => [input.value, input.dataset.titleLiterals], pasteController.isPending);
  input.addEventListener("input", handleInlineTitleInput);
  input.addEventListener("keydown", handleInlineTitleKeydown);
  input.addEventListener("blur", handleInlineTitleBlur);
  input.addEventListener("pointerdown", handleInlineTitlePointerDown);
  input.addEventListener("paste", handleInlineTitlePaste);
  grammarBtn.addEventListener("pointerdown", handleInlineTitleGrammarPointerDown);
  grammarBtn.addEventListener("click", handleInlineTitleGrammarClick);

  return () => {
    stopWatchingEditorDraft(input);
    input.removeEventListener("input", handleInlineTitleInput);
    input.removeEventListener("keydown", handleInlineTitleKeydown);
    input.removeEventListener("blur", handleInlineTitleBlur);
    input.removeEventListener("pointerdown", handleInlineTitlePointerDown);
    input.removeEventListener("paste", handleInlineTitlePaste);
    grammarBtn.removeEventListener("pointerdown", handleInlineTitleGrammarPointerDown);
    grammarBtn.removeEventListener("click", handleInlineTitleGrammarClick);
  };
}

function createInlineTitleGrammarClickHandler({
  task,
  input,
  preview,
  grammarBtn
}) {
  return async function handleInlineTitleGrammarClick(event) {
    event.preventDefault();
    if (!isGrammarFixEnabled()) {
      input.focus();
      return;
    }
    const sourceTitle = input.value || "";
    if (!sourceTitle.trim()) {
      input.focus();
      return;
    }
    await runInlineTitleGrammarRequest({
      taskId: task.id,
      sourceTitle,
      input,
      preview,
      grammarBtn
    });
  };
}

function handleInlineTitleGrammarPointerDown(event) {
  event.preventDefault();
}

function cleanupInlineTitleEditResources({
  removeListeners,
  grammarBtn,
  pasteController,
  cleanupPreview,
  cleanupHandler
}) {
  removeListeners();
  clearInlineTitleGrammarSuccessFeedback(grammarBtn);
  cleanupInlineTitleEdit(cleanupHandler);
  pasteController.cleanup();
  cleanupPreview();
}

function startInlineTitleEdit(titleEl, task, options = {}) {
  if (!titleEl || !task) {return;}
  cleanupInlineTitleEdit();
  let activeTask = task;
  const originalTitle = task.title || "";
  applyInlineTitleEditingStyles(titleEl);
  const { input, grammarBtn, preview, cleanupPreview } =
    createInlineTitleEditingNodes(titleEl, task.id, originalTitle);
  const pasteController = createInlineTitleImagePasteController({
    titleEl,
    task: activeTask,
    onTaskUpdate: (updatedTask) => { activeTask = updatedTask; }
  });
  let isDone = false;
  const handleInlineTitleGrammarClick =
    createInlineTitleGrammarClickHandler({ task: activeTask, input, preview, grammarBtn });
  let removeListeners = () => {};

  async function finishInlineEdit(shouldSave) {
    if (isDone) {return;}
    isDone = true;
    const hasTaskImageChanges = pasteController.hasChanges();
    if (!shouldSave) {
      cleanupInlineTitleEditResources({ removeListeners, grammarBtn, pasteController, cleanupPreview, cleanupHandler });
    }
    if (shouldSave) {setInlineTitleSavingState(input, grammarBtn, true);}
    try {
      await applyInlineTitleEditResult({ shouldSave, titleEl, task: activeTask, originalTitle, input, hasTaskImageChanges });
    } catch (error) {
      console.error("Failed to save inline task title.", error);
      setInlineTitleSavingState(input, grammarBtn, false);
      isDone = false;
      return;
    }
    if (shouldSave) {setInlineTitleSavingState(input, grammarBtn, false);}
    if (shouldSave) {
      cleanupInlineTitleEditResources({ removeListeners, grammarBtn, pasteController, cleanupPreview, cleanupHandler });
    }
  }

  async function handleInlineTitleKeydown(event) {
    if (handleInlineTitleInputBackspace(event, input, preview)) {
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      await finishInlineEdit(true);
    } else if (event.key === "Escape") {
      event.preventDefault();
      await finishInlineEdit(false);
    } else if (shouldUseTabForInlineGrammar(event, grammarBtn, input)) {
      event.preventDefault();
      await handleInlineTitleGrammarClick(event);
    }
  }

  function handleInlineTitleBlur() {
    if (pasteController.isPending()) {return;}
    finishInlineEdit(true);
  }

  function handleInlineTitlePointerDown(event) {
    if (event.target !== input || event.shiftKey) {return;}
    applyInlineTitleCaret(input, event.clientX);
  }
  removeListeners = registerInlineTitleEditListeners({
    input,
    grammarBtn,
    pasteController,
    handleInlineTitleKeydown,
    handleInlineTitleBlur,
    handleInlineTitlePointerDown,
    handleInlineTitleGrammarClick
  });

  const cleanupHandler = () => {
    if (!isDone) {
      finishInlineEdit(false);
    }
  };
  state.taskTitleEditCleanup = cleanupHandler;
  input.focus();
  applyInlineTitleCaret(input, options.clientX);
}

export function handleTaskTitleDoubleClick(event) {
  const titleEl = event.target.closest?.('[data-test-skedpal="task-title"]');
  if (!titleEl) {return;}
  if (event.target.closest?.("a")) {
    event.preventDefault();
    event.stopPropagation();
  }
  const card = titleEl.closest?.("[data-task-id]");
  const taskId = card?.dataset?.taskId || "";
  if (!taskId) {return;}
  const task = state.tasksCache.find((entry) => entry.id === taskId);
  if (!task) {return;}
  if (titleEl.dataset.inlineEditing === "true") {return;}
  startInlineTitleEdit(titleEl, task, { clientX: event.clientX });
}

export function handleTaskTitleClick(event) {
  const anchor = event.target?.closest?.("a");
  if (!anchor) {return false;}
  const titleEl = anchor.closest?.('[data-test-skedpal="task-title"]');
  if (!titleEl) {return false;}
  const clickedOpenInNewTabIcon = Boolean(
    event.target?.closest?.('[data-test-skedpal="task-title-link-icon"]')
  );
  const clickedOpenLinkControl = clickedOpenInNewTabIcon ||
    anchor.dataset?.taskTitleOpenLink === "true";
  if (clickedOpenLinkControl) {
    if (typeof window?.open === "function" && anchor.href) {
      event.preventDefault();
      event.stopPropagation();
      window.open(anchor.href, "_blank", "noopener,noreferrer");
      return true;
    }
    return false;
  }
  if (event.metaKey || event.ctrlKey) {return false;}
  event.preventDefault();
  event.stopPropagation();
  return true;
}
