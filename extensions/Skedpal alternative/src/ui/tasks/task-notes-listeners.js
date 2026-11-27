export function setupTaskNotesEditorListeners(
  taskNotesEditor,
  toolbar,
  handleTaskNotesInput,
  handleTaskNotesEditorFocus,
  handleTaskNotesEditorKeyDown,
  handleTaskNotesEditorMouseDown,
  handleTaskNotesEditorScroll,
  handleTaskNotesEditorSelectionChange,
  handleTaskNotesDocumentSelectionChange,
  handleTaskNotesViewportChange,
  handleTaskNotesToolbarMouseDown,
  handleTaskNotesToolbarClick,
  handleTaskNotesToolbarKeyDown
) {
  taskNotesEditor.addEventListener("input", handleTaskNotesInput);
  taskNotesEditor.addEventListener("focus", handleTaskNotesEditorFocus);
  taskNotesEditor.addEventListener("keydown", handleTaskNotesEditorKeyDown);
  taskNotesEditor.addEventListener("mousedown", handleTaskNotesEditorMouseDown);
  taskNotesEditor.addEventListener("scroll", handleTaskNotesEditorScroll);
  taskNotesEditor.addEventListener("keyup", handleTaskNotesEditorSelectionChange);
  taskNotesEditor.addEventListener("mouseup", handleTaskNotesEditorSelectionChange);
  document?.addEventListener?.("selectionchange", handleTaskNotesDocumentSelectionChange);
  window?.addEventListener?.("resize", handleTaskNotesViewportChange);
  toolbar?.addEventListener("mousedown", handleTaskNotesToolbarMouseDown);
  toolbar?.addEventListener("click", handleTaskNotesToolbarClick);
  toolbar?.addEventListener("keydown", handleTaskNotesToolbarKeyDown);

  return () => {
    taskNotesEditor.removeEventListener("input", handleTaskNotesInput);
    taskNotesEditor.removeEventListener("focus", handleTaskNotesEditorFocus);
    taskNotesEditor.removeEventListener("keydown", handleTaskNotesEditorKeyDown);
    taskNotesEditor.removeEventListener("mousedown", handleTaskNotesEditorMouseDown);
    taskNotesEditor.removeEventListener("scroll", handleTaskNotesEditorScroll);
    taskNotesEditor.removeEventListener("keyup", handleTaskNotesEditorSelectionChange);
    taskNotesEditor.removeEventListener("mouseup", handleTaskNotesEditorSelectionChange);
    document?.removeEventListener?.("selectionchange", handleTaskNotesDocumentSelectionChange);
    window?.removeEventListener?.("resize", handleTaskNotesViewportChange);
    toolbar?.removeEventListener("mousedown", handleTaskNotesToolbarMouseDown);
    toolbar?.removeEventListener("click", handleTaskNotesToolbarClick);
    toolbar?.removeEventListener("keydown", handleTaskNotesToolbarKeyDown);
  };
}
