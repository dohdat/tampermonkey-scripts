import {
  armTaskNotesCollapseSelectionFromClick,
  collapseTaskNotesSelectionFromMouseDown,
  consumeTaskNotesMouseDownState,
  consumeTaskNotesPendingToolbarCommandIds,
  hasExpandedTaskNotesSelection,
  shouldCollapseTaskNotesSelectionFromClick,
  shouldPreserveTaskNotesSelectionOnMouseDown,
  suppressTaskNotesKeyboardSelectionPreserve,
  syncTaskNotesSelectionPreserveState
} from "./task-notes-mousedown-state.js";

function isTaskNotesKeyboardSelectAllEvent(event) {
  return Boolean(event?.ctrlKey || event?.metaKey) && String(event?.key || "").toLowerCase() === "a";
}

function createTaskNotesSelectionHandlers({
  taskNotesEditor,
  toolbar,
  closeTaskNotesLinkEditor,
  isTaskNotesLinkEditorOpen,
  syncTaskNotesInputFromEditor,
  saveTaskNotesSelection,
  updateTaskNotesToolbarState,
  resetLatchedTaskNotesInlineCommands,
  queueTaskNotesEmptyEditorFormattingReset,
  tryApplyTaskNotesAutoListShortcut
}) {
  function handleTaskNotesInput() {
    syncTaskNotesInputFromEditor();
    saveTaskNotesSelection(taskNotesEditor);
    consumeTaskNotesMouseDownState();
    updateTaskNotesToolbarState(toolbar, taskNotesEditor);
  }

  function handleTaskNotesEditorFocus() {
    closeTaskNotesLinkEditor(toolbar);
    resetLatchedTaskNotesInlineCommands(taskNotesEditor);
    saveTaskNotesSelection(taskNotesEditor);
    queueTaskNotesEmptyEditorFormattingReset(taskNotesEditor, () => {
      saveTaskNotesSelection(taskNotesEditor);
      updateTaskNotesToolbarState(toolbar, taskNotesEditor);
    });
    updateTaskNotesToolbarState(toolbar, taskNotesEditor);
  }

  function handleTaskNotesEditorSelectionChange() {
    saveTaskNotesSelection(taskNotesEditor);
    syncTaskNotesSelectionPreserveState(taskNotesEditor);
    queueTaskNotesEmptyEditorFormattingReset(taskNotesEditor, () => {
      saveTaskNotesSelection(taskNotesEditor);
      syncTaskNotesSelectionPreserveState(taskNotesEditor);
      updateTaskNotesToolbarState(toolbar, taskNotesEditor);
    });
    updateTaskNotesToolbarState(toolbar, taskNotesEditor);
  }

  function handleTaskNotesDocumentSelectionChange() {
    handleTaskNotesEditorSelectionChange();
  }

  function handleTaskNotesEditorScroll() {
    updateTaskNotesToolbarState(toolbar, taskNotesEditor);
  }

  function handleTaskNotesViewportChange() {
    updateTaskNotesToolbarState(toolbar, taskNotesEditor);
  }

  function handleTaskNotesEditorKeyDown(event) {
    if (isTaskNotesLinkEditorOpen(toolbar)) {
      closeTaskNotesLinkEditor(toolbar);
    }
    if (isTaskNotesKeyboardSelectAllEvent(event)) {
      suppressTaskNotesKeyboardSelectionPreserve();
    }
    if (!tryApplyTaskNotesAutoListShortcut(taskNotesEditor, event)) {return;}
    syncTaskNotesInputFromEditor();
    saveTaskNotesSelection(taskNotesEditor);
    updateTaskNotesToolbarState(toolbar, taskNotesEditor);
  }

  return {
    handleTaskNotesDocumentSelectionChange,
    handleTaskNotesEditorFocus,
    handleTaskNotesEditorKeyDown,
    handleTaskNotesEditorScroll,
    handleTaskNotesEditorSelectionChange,
    handleTaskNotesInput,
    handleTaskNotesViewportChange
  };
}

function queueTaskNotesToolbarRefresh(toolbar, taskNotesEditor, updateTaskNotesToolbarState) {
  if (typeof queueMicrotask === "function") {
    queueMicrotask(() => updateTaskNotesToolbarState(toolbar, taskNotesEditor));
    return;
  }
  setTimeout(() => updateTaskNotesToolbarState(toolbar, taskNotesEditor), 0);
}

function finalizeTaskNotesToolbarCommand({
  commandId,
  commandValue,
  taskNotesEditor,
  toolbar,
  executeTaskNotesToolbarCommand,
  syncTaskNotesInputFromEditor,
  saveTaskNotesSelection,
  closeTaskNotesLinkEditor,
  queueTaskNotesEditorRefocus,
  updateTaskNotesToolbarState
}) {
  executeTaskNotesToolbarCommand(taskNotesEditor, commandId, commandValue);
  syncTaskNotesInputFromEditor();
  saveTaskNotesSelection(taskNotesEditor);
  closeTaskNotesLinkEditor(toolbar);
  armTaskNotesCollapseSelectionFromClick(commandId);
  queueTaskNotesEditorRefocus(taskNotesEditor);
  updateTaskNotesToolbarState(toolbar, taskNotesEditor);
  queueTaskNotesToolbarRefresh(toolbar, taskNotesEditor, updateTaskNotesToolbarState);
}

function handleTaskNotesToolbarEditorAction({
  event,
  taskNotesEditor,
  toolbar,
  findTaskNotesLinkEditorActionTarget,
  executeTaskNotesToolbarCommand,
  syncTaskNotesInputFromEditor,
  saveTaskNotesSelection,
  closeTaskNotesLinkEditor,
  getTaskNotesLinkEditorValue,
  queueTaskNotesEditorRefocus,
  updateTaskNotesToolbarState
}) {
  const linkEditorAction = findTaskNotesLinkEditorActionTarget(event?.target);
  if (!linkEditorAction) {return false;}
  const action = String(linkEditorAction.dataset.taskNotesLinkAction || "").toLowerCase();
  if (action === "cancel") {
    closeTaskNotesLinkEditor(toolbar);
    updateTaskNotesToolbarState(toolbar, taskNotesEditor);
    queueTaskNotesEditorRefocus(taskNotesEditor);
    return true;
  }
  if (action !== "apply") {return true;}
  finalizeTaskNotesToolbarCommand({
    commandId: "link",
    commandValue: getTaskNotesLinkEditorValue(toolbar),
    taskNotesEditor,
    toolbar,
    executeTaskNotesToolbarCommand,
    syncTaskNotesInputFromEditor,
    saveTaskNotesSelection,
    closeTaskNotesLinkEditor,
    queueTaskNotesEditorRefocus,
    updateTaskNotesToolbarState
  });
  return true;
}

function handleTaskNotesToolbarCommandClick({
  event,
  taskNotesEditor,
  toolbar,
  saveTaskNotesSelection,
  findTaskNotesToolbarCommandButton,
  resolveTaskNotesSelectionLinkHref,
  openTaskNotesLinkEditor,
  updateTaskNotesToolbarState,
  focusTaskNotesLinkEditor,
  closeTaskNotesLinkEditor,
  executeTaskNotesToolbarCommand,
  syncTaskNotesInputFromEditor,
  queueTaskNotesEditorRefocus
}) {
  const commandButton = findTaskNotesToolbarCommandButton(event?.target);
  if (!commandButton) {return false;}
  const commandId = String(commandButton.dataset.commandId || "").toLowerCase();
  if (commandId === "link") {
    saveTaskNotesSelection(taskNotesEditor);
    openTaskNotesLinkEditor(toolbar, resolveTaskNotesSelectionLinkHref());
    updateTaskNotesToolbarState(toolbar, taskNotesEditor);
    focusTaskNotesLinkEditor(toolbar);
    return true;
  }
  closeTaskNotesLinkEditor(toolbar);
  finalizeTaskNotesToolbarCommand({
    commandId,
    taskNotesEditor,
    toolbar,
    executeTaskNotesToolbarCommand,
    syncTaskNotesInputFromEditor,
    saveTaskNotesSelection,
    closeTaskNotesLinkEditor,
    queueTaskNotesEditorRefocus,
    updateTaskNotesToolbarState
  });
  return true;
}

function handleTaskNotesToolbarEditorKeyDown({
  event,
  taskNotesEditor,
  toolbar,
  isTaskNotesLinkEditorInputTarget,
  isTaskNotesLinkEditorOpen,
  closeTaskNotesLinkEditor,
  updateTaskNotesToolbarState,
  queueTaskNotesEditorRefocus,
  executeTaskNotesToolbarCommand,
  syncTaskNotesInputFromEditor,
  saveTaskNotesSelection,
  getTaskNotesLinkEditorValue
}) {
  if (!isTaskNotesLinkEditorOpen(toolbar) || !isTaskNotesLinkEditorInputTarget(event?.target)) {return false;}
  if (event.key === "Escape") {
    event.preventDefault?.();
    closeTaskNotesLinkEditor(toolbar);
    updateTaskNotesToolbarState(toolbar, taskNotesEditor);
    queueTaskNotesEditorRefocus(taskNotesEditor);
    return true;
  }
  if (event.key !== "Enter") {return true;}
  event.preventDefault?.();
  finalizeTaskNotesToolbarCommand({
    commandId: "link",
    commandValue: getTaskNotesLinkEditorValue(toolbar),
    taskNotesEditor,
    toolbar,
    executeTaskNotesToolbarCommand,
    syncTaskNotesInputFromEditor,
    saveTaskNotesSelection,
    closeTaskNotesLinkEditor,
    queueTaskNotesEditorRefocus,
    updateTaskNotesToolbarState
  });
  return true;
}

function handleTaskNotesEditorPointerDown({
  event,
  taskNotesEditor,
  toolbar,
  isTaskNotesLinkEditorOpen,
  closeTaskNotesLinkEditor,
  resetTaskNotesLatchedInlineTypingState,
  resetTaskNotesPendingToolbarCommands,
  saveTaskNotesSelection,
  updateTaskNotesToolbarState
}) {
  if (isTaskNotesLinkEditorOpen(toolbar)) {
    closeTaskNotesLinkEditor(toolbar);
  }
  const pendingToolbarCommandIds = consumeTaskNotesPendingToolbarCommandIds();
  function focusTaskNotesEditorForPointerReset() {
    taskNotesEditor?.focus?.();
  }
  if (shouldCollapseTaskNotesSelectionFromClick(taskNotesEditor) && hasExpandedTaskNotesSelection(taskNotesEditor)) {
    consumeTaskNotesMouseDownState();
    event.preventDefault?.();
    collapseTaskNotesSelectionFromMouseDown(taskNotesEditor, event);
    focusTaskNotesEditorForPointerReset();
    resetTaskNotesLatchedInlineTypingState(taskNotesEditor);
    resetTaskNotesPendingToolbarCommands(taskNotesEditor, pendingToolbarCommandIds);
    saveTaskNotesSelection(taskNotesEditor);
    updateTaskNotesToolbarState(toolbar, taskNotesEditor);
    return;
  }
  focusTaskNotesEditorForPointerReset();
  resetTaskNotesLatchedInlineTypingState(taskNotesEditor);
  resetTaskNotesPendingToolbarCommands(taskNotesEditor, pendingToolbarCommandIds);
  if (!shouldPreserveTaskNotesSelectionOnMouseDown(taskNotesEditor, event)) {return;}
  consumeTaskNotesMouseDownState();
  event.preventDefault?.();
}

function createTaskNotesToolbarInteractionHandlers({
  taskNotesEditor,
  toolbar,
  syncTaskNotesInputFromEditor,
  saveTaskNotesSelection,
  updateTaskNotesToolbarState,
  findTaskNotesToolbarCommandButton,
  findTaskNotesLinkEditorActionTarget,
  executeTaskNotesToolbarCommand,
  resolveTaskNotesSelectionLinkHref,
  openTaskNotesLinkEditor,
  closeTaskNotesLinkEditor,
  isTaskNotesLinkEditorInputTarget,
  isTaskNotesLinkEditorOpen,
  getTaskNotesLinkEditorValue,
  focusTaskNotesLinkEditor,
  queueTaskNotesEditorRefocus
}) {
  function handleTaskNotesToolbarMouseDown(event) {
    saveTaskNotesSelection(taskNotesEditor);
    const commandButton = findTaskNotesToolbarCommandButton(event?.target);
    if (!commandButton) {return;}
    event.preventDefault?.();
  }

  function handleTaskNotesToolbarClick(event) {
    if (handleTaskNotesToolbarEditorAction({
      event,
      taskNotesEditor,
      toolbar,
      findTaskNotesLinkEditorActionTarget,
      executeTaskNotesToolbarCommand,
      syncTaskNotesInputFromEditor,
      saveTaskNotesSelection,
      closeTaskNotesLinkEditor,
      getTaskNotesLinkEditorValue,
      queueTaskNotesEditorRefocus,
      updateTaskNotesToolbarState
    })) {return;}
    handleTaskNotesToolbarCommandClick({
      event,
      taskNotesEditor,
      toolbar,
      saveTaskNotesSelection,
      findTaskNotesToolbarCommandButton,
      resolveTaskNotesSelectionLinkHref,
      openTaskNotesLinkEditor,
      updateTaskNotesToolbarState,
      focusTaskNotesLinkEditor,
      closeTaskNotesLinkEditor,
      executeTaskNotesToolbarCommand,
      syncTaskNotesInputFromEditor,
      queueTaskNotesEditorRefocus
    });
  }

  function handleTaskNotesToolbarKeyDown(event) {
    handleTaskNotesToolbarEditorKeyDown({
      event,
      taskNotesEditor,
      toolbar,
      isTaskNotesLinkEditorInputTarget,
      isTaskNotesLinkEditorOpen,
      closeTaskNotesLinkEditor,
      updateTaskNotesToolbarState,
      queueTaskNotesEditorRefocus,
      executeTaskNotesToolbarCommand,
      syncTaskNotesInputFromEditor,
      saveTaskNotesSelection,
      getTaskNotesLinkEditorValue
    });
  }

  return {
    handleTaskNotesToolbarClick,
    handleTaskNotesToolbarKeyDown,
    handleTaskNotesToolbarMouseDown
  };
}

function createTaskNotesEditorInteractionHandlers({
  taskNotesEditor,
  toolbar,
  saveTaskNotesSelection,
  updateTaskNotesToolbarState,
  closeTaskNotesLinkEditor,
  isTaskNotesLinkEditorOpen,
  resetTaskNotesLatchedInlineTypingState,
  resetTaskNotesPendingToolbarCommands
}) {
  function handleTaskNotesEditorMouseDown(event) {
    handleTaskNotesEditorPointerDown({
      event,
      taskNotesEditor,
      toolbar,
      isTaskNotesLinkEditorOpen,
      closeTaskNotesLinkEditor,
      resetTaskNotesLatchedInlineTypingState,
      resetTaskNotesPendingToolbarCommands,
      saveTaskNotesSelection,
      updateTaskNotesToolbarState
    });
  }

  return {
    handleTaskNotesEditorMouseDown
  };
}

export function createTaskNotesEditorHandlers(options) {
  return {
    ...createTaskNotesSelectionHandlers(options),
    ...createTaskNotesToolbarInteractionHandlers(options),
    ...createTaskNotesEditorInteractionHandlers(options)
  };
}
