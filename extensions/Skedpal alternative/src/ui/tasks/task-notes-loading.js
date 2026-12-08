import { TASK_NOTES_MEDIA_LOADING_ATTR } from "./task-notes-constants.js";

export function showTaskNotesLoading(body, holder, { whenLayoutReady, whenEditorReady }) {
  const status = body.ownerDocument.createElement("span");
  status.className = "task-notes-media-status";
  status.setAttribute("data-test-skedpal", "task-notes-media-status");
  status.setAttribute("role", "status");
  status.textContent = "Loading notes…";
  holder.setAttribute(TASK_NOTES_MEDIA_LOADING_ATTR, "");
  body.appendChild(status);
  let disposed = false;
  holder.inert = true;

  function enableEditor() {
    if (!disposed) {holder.inert = false;}
  }

  function clearLoading() {
    holder.removeAttribute(TASK_NOTES_MEDIA_LOADING_ATTR);
    status.remove();
  }

  function settle() {
    if (!disposed) {clearLoading();}
  }

  void whenEditorReady().then(enableEditor, enableEditor);
  const ready = whenLayoutReady().then(settle, settle);
  function cleanup() {
    disposed = true;
    clearLoading();
  }
  return Object.assign(cleanup, { ready });
}
