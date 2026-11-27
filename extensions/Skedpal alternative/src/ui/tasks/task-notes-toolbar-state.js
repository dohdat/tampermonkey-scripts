import { getTaskNotesInlineCommandState } from "./task-notes-inline-state.js";
import { hasExpandedTaskNotesSelection } from "./task-notes-mousedown-state.js";
import {
  isTaskNotesLinkEditorOpen,
  setTaskNotesToolbarSelectionVisibility
} from "./task-notes-toolbar.js";

function getTaskNotesCommandValue(commandId) {
  if (typeof document?.queryCommandValue !== "function") {return "";}
  try {
    return String(document.queryCommandValue(commandId) || "").toLowerCase();
  } catch {
    return "";
  }
}

function getTaskNotesCommandState(commandId) {
  if (typeof document?.queryCommandState !== "function") {return false;}
  try {
    return Boolean(document.queryCommandState(commandId));
  } catch {
    return false;
  }
}

function getTaskNotesBlockCommandState(commandId, taskNotesEditor, selection) {
  const inlineState = getTaskNotesInlineCommandState(taskNotesEditor, commandId, selection);
  const currentBlockFormat = getTaskNotesCommandValue("formatBlock");
  if (commandId === "heading1") {
    return inlineState === true || currentBlockFormat === "h1";
  }
  if (commandId === "codeblock") {
    return inlineState === true || currentBlockFormat === "pre";
  }
  return inlineState === true;
}

export function resolveTaskNotesCommandState({
  taskNotesEditor,
  commandId,
  isTaskNotesInlineCommand,
  getTaskNotesSelection
}) {
  const normalizedCommandId = String(commandId || "").toLowerCase();
  const selection = getTaskNotesSelection();
  if (normalizedCommandId === "heading1" || normalizedCommandId === "codeblock") {
    return getTaskNotesBlockCommandState(normalizedCommandId, taskNotesEditor, selection);
  }
  if (isTaskNotesInlineCommand(normalizedCommandId)) {
    const inlineState = getTaskNotesInlineCommandState(
      taskNotesEditor,
      normalizedCommandId,
      selection
    );
    if (inlineState !== null) {return inlineState;}
  }
  return getTaskNotesCommandState(normalizedCommandId);
}

function shouldRenderTaskNotesCommandActiveState(commandId) {
  return String(commandId || "").toLowerCase() !== "heading1";
}

export function updateTaskNotesToolbarState({
  toolbar,
  taskNotesEditor,
  isTaskNotesToggleCommand,
  isTaskNotesInlineCommand,
  getTaskNotesSelection,
  positionTaskNotesToolbar,
  resetTaskNotesToolbarPosition
}) {
  if (!toolbar) {return;}
  const hasExpandedSelection = hasExpandedTaskNotesSelection(taskNotesEditor);
  const linkEditorOpen = isTaskNotesLinkEditorOpen(toolbar);
  if (!hasExpandedSelection && !linkEditorOpen) {
    resetTaskNotesToolbarPosition(toolbar);
    setTaskNotesToolbarSelectionVisibility(toolbar, false);
  } else if (hasExpandedSelection || linkEditorOpen) {
    setTaskNotesToolbarSelectionVisibility(toolbar, true);
  }
  const shouldShowToolbar = linkEditorOpen
    ? true
    : hasExpandedSelection && positionTaskNotesToolbar(toolbar, taskNotesEditor);
  setTaskNotesToolbarSelectionVisibility(toolbar, shouldShowToolbar);
  Array.from(toolbar.querySelectorAll?.("button[data-command-id]") || []).forEach((button) => {
    const commandId = String(button?.dataset?.commandId || "");
    if (!isTaskNotesToggleCommand(commandId)) {return;}
    const active = shouldShowToolbar
      && shouldRenderTaskNotesCommandActiveState(commandId)
      && resolveTaskNotesCommandState({
      taskNotesEditor,
      commandId,
      isTaskNotesInlineCommand,
      getTaskNotesSelection
    });
    button.classList?.toggle?.("active", active);
    button.setAttribute?.("aria-pressed", active ? "true" : "false");
  });
}
