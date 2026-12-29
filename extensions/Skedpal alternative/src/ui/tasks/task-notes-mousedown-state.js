let preserveSelectionOnMouseDown = false;
let collapseSelectionFromClick = false;
let suppressKeyboardSelectionPreserve = false;
let pendingToolbarCommandIds = new Set();

function getTaskNotesSelection() {
  if (typeof window?.getSelection !== "function") {return null;}
  return window.getSelection();
}

function selectionBelongsToTaskNotesEditor(taskNotesEditor, selection) {
  if (!taskNotesEditor || !selection) {return false;}
  const anchorNode = selection.anchorNode || null;
  if (!anchorNode) {return false;}
  if (typeof taskNotesEditor.contains === "function") {
    return taskNotesEditor.contains(anchorNode);
  }
  return anchorNode === taskNotesEditor;
}

export function hasExpandedTaskNotesSelection(taskNotesEditor) {
  const selection = getTaskNotesSelection();
  if (!selectionBelongsToTaskNotesEditor(taskNotesEditor, selection)) {return false;}
  if (!selection?.rangeCount || selection.isCollapsed) {return false;}
  if (typeof selection.toString !== "function") {return true;}
  return Boolean(selection.toString());
}

function isPrimaryTaskNotesMouseDownEvent(event) {
  const button = event?.button;
  if (button !== undefined && button !== null && button !== 0) {return false;}
  const detail = event?.detail;
  if (detail !== undefined && detail !== null && detail > 1) {return false;}
  return true;
}

export function resolveTaskNotesRangeFromPoint(clientX, clientY, ownerDocument = document) {
  if (typeof ownerDocument?.caretRangeFromPoint === "function") {
    try {
      return ownerDocument.caretRangeFromPoint(clientX, clientY);
    } catch {
      return null;
    }
  }
  if (typeof ownerDocument?.caretPositionFromPoint !== "function" || typeof ownerDocument?.createRange !== "function") {
    return null;
  }
  try {
    const position = ownerDocument.caretPositionFromPoint(clientX, clientY);
    if (!position?.offsetNode) {return null;}
    const range = ownerDocument.createRange();
    range.setStart(position.offsetNode, position.offset || 0);
    range.collapse(true);
    return range;
  } catch {
    return null;
  }
}

export function syncTaskNotesSelectionPreserveState(taskNotesEditor) {
  const hasExpandedSelection = hasExpandedTaskNotesSelection(taskNotesEditor);
  if (suppressKeyboardSelectionPreserve && hasExpandedSelection) {
    preserveSelectionOnMouseDown = false;
    return;
  }
  if (!hasExpandedSelection) {
    suppressKeyboardSelectionPreserve = false;
  }
  preserveSelectionOnMouseDown = hasExpandedSelection;
}

export function suppressTaskNotesKeyboardSelectionPreserve() {
  preserveSelectionOnMouseDown = false;
  suppressKeyboardSelectionPreserve = true;
}

export function shouldPreserveTaskNotesSelectionOnMouseDown(taskNotesEditor, event) {
  if (suppressKeyboardSelectionPreserve) {
    suppressKeyboardSelectionPreserve = false;
    preserveSelectionOnMouseDown = false;
    return false;
  }
  if (!preserveSelectionOnMouseDown) {return false;}
  if (!hasExpandedTaskNotesSelection(taskNotesEditor)) {return false;}
  if (!isPrimaryTaskNotesMouseDownEvent(event)) {return false;}
  return true;
}

export function armTaskNotesCollapseSelectionFromClick(commandId = "") {
  preserveSelectionOnMouseDown = false;
  collapseSelectionFromClick = true;
  const normalizedCommandId = String(commandId || "").toLowerCase();
  if (normalizedCommandId) {
    pendingToolbarCommandIds.add(normalizedCommandId);
  }
}

export function shouldCollapseTaskNotesSelectionFromClick(taskNotesEditor) {
  if (!collapseSelectionFromClick) {return false;}
  return hasExpandedTaskNotesSelection(taskNotesEditor);
}

export function consumeTaskNotesMouseDownState() {
  preserveSelectionOnMouseDown = false;
  collapseSelectionFromClick = false;
  suppressKeyboardSelectionPreserve = false;
  pendingToolbarCommandIds = new Set();
}

export function consumeTaskNotesPendingToolbarCommandIds() {
  const consumed = [...pendingToolbarCommandIds];
  pendingToolbarCommandIds = new Set();
  return consumed;
}

export function collapseTaskNotesSelectionFromMouseDown(taskNotesEditor, event) {
  const clientX = event?.clientX;
  const clientY = event?.clientY;
  if (typeof clientX !== "number" || typeof clientY !== "number") {return false;}
  const selection = getTaskNotesSelection();
  if (!selection?.removeAllRanges || !selection?.addRange) {return false;}
  const range = resolveTaskNotesRangeFromPoint(clientX, clientY);
  if (!range) {return false;}
  if (!selectionBelongsToTaskNotesEditor(taskNotesEditor, {
    anchorNode: range.startContainer || null
  })) {
    return false;
  }
  if (typeof range.collapse === "function") {
    range.collapse(true);
  }
  selection.removeAllRanges();
  selection.addRange(range);
  return true;
}
