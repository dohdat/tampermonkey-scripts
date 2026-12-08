import { TASK_NOTES_MEDIA_LOADING_ATTR } from "./task-notes-constants.js";

export function showTaskNotesLoading(body, holder, whenLayoutReady) {
  const status = body.ownerDocument.createElement("span");
  status.className = "task-notes-media-status";
  status.setAttribute("data-test-skedpal", "task-notes-media-status");
  status.setAttribute("role", "status");
  status.textContent = "Loading notes…";
  holder.setAttribute(TASK_NOTES_MEDIA_LOADING_ATTR, "");
  body.appendChild(status);

  function settle() {
    holder.removeAttribute(TASK_NOTES_MEDIA_LOADING_ATTR);
    status.remove();
  }
  void whenLayoutReady().then(settle, settle);
}
