import { paperclipIconSvg } from "../constants.js";
import { prependTaskChild } from "./task-card-dom.js";
import { getTaskNotesAttachmentRefs } from "./task-notes-attachment-refs.js";

function buildTaskAttachmentsButton(taskId) {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.viewTaskAttachments = taskId;
  button.className = "title-icon-btn task-attachments-btn";
  button.setAttribute("data-test-skedpal", "task-attachments-btn");
  const icon = document.createElement("span");
  icon.setAttribute("data-test-skedpal", "task-attachments-icon");
  icon.innerHTML = paperclipIconSvg;
  const count = document.createElement("span");
  count.className = "task-attachments-btn-count";
  count.setAttribute("data-test-skedpal", "task-attachments-count");
  button.appendChild(icon);
  button.appendChild(count);
  return button;
}

export function syncTaskAttachmentsButton(titleActions, task) {
  if (!titleActions) {return;}
  const imageIds = Array.isArray(task.imageIds) ? task.imageIds.filter(Boolean) : [];
  const count = new Set([...imageIds, ...getTaskNotesAttachmentRefs(task.notes).map(({ id }) => id)]).size;
  const existing = titleActions.querySelector?.('[data-test-skedpal="task-attachments-btn"]');
  if (!count) {existing?.remove?.(); return;}
  const button = existing || buildTaskAttachmentsButton(task.id);
  const label = `View ${count} attachment${count === 1 ? "" : "s"}`;
  button.setAttribute("aria-label", label);
  button.setAttribute("data-skedpal-tooltip", label);
  button.children[1].textContent = String(count);
  if (!existing) {prependTaskChild(titleActions, button, titleActions.children[0]);}
}
