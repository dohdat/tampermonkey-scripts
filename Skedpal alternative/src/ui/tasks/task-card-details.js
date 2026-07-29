import { TASK_NOTES_EDITOR_TEST_ATTR, closeIconSvg, grammarSuccessIconSvg } from "../constants.js";
import { formatDateTime as formatTaskDateTime } from "../utils.js";
import {
  hasTaskNotesContent,
  renderTaskNotesHtml
} from "./task-notes.js";
import { renderTaskNotesCheckboxes } from "./task-notes-checkboxes.js";
import { updateTaskNotesDraft } from "./task-detail-updates.js";
import { mountTaskNotesEditorJs } from "./task-notes-editorjs.js";

function getTaskCreatedHelperText(task) {
  if (!task.createdAt) {return "";}
  const createdDate = new Date(task.createdAt);
  if (Number.isNaN(createdDate.getTime())) {return "";}
  return `Created ${formatTaskDateTime(task.createdAt)}`;
}

export function buildTaskCreatedHelper(task) {
  const text = getTaskCreatedHelperText(task);
  if (!text) {return null;}
  const helper = document.createElement("p");
  helper.className = "task-details__created-helper";
  helper.setAttribute("data-test-skedpal", "task-created-helper");
  helper.textContent = text;
  return helper;
}

export function buildReminderDetailItem({ task, buildDetailItemElement, formatDateTime, reminderIconSvg }) {
  const reminders = Array.isArray(task.reminders) ? task.reminders : [];
  const activeReminders = reminders.filter((entry) => !entry.dismissedAt);
  if (!activeReminders.length) {return null;}
  const nextReminder = [...activeReminders].sort((a, b) => {
    const aTime = new Date(a.remindAt).getTime();
    const bTime = new Date(b.remindAt).getTime();
    if (!Number.isFinite(aTime) || !Number.isFinite(bTime)) {return 0;}
    return aTime - bTime;
  })[0];
  const nextLabel = nextReminder?.remindAt
    ? formatDateTime(nextReminder.remindAt)
    : "Unknown time";
  const { item, valueEl } = buildDetailItemElement({
    key: "reminders",
    label: "Reminders",
    iconSvg: reminderIconSvg,
    valueTestId: "task-reminders"
  });
  const countLabel = `${activeReminders.length} reminder${activeReminders.length === 1 ? "" : "s"}`;
  valueEl.textContent = "";
  valueEl.classList.add("task-reminder-value");
  const label = document.createElement("span");
  label.textContent = `${countLabel} - next ${nextLabel}`;
  label.setAttribute("data-test-skedpal", "task-reminders-label");
  const acceptBtn = document.createElement("button");
  acceptBtn.type = "button";
  acceptBtn.className = "task-reminder-accept-btn";
  acceptBtn.dataset.acceptReminder = task.id;
  acceptBtn.dataset.acceptReminderId = nextReminder?.id || "";
  acceptBtn.innerHTML = grammarSuccessIconSvg.replace(
    "<svg ",
    '<svg data-test-skedpal="task-reminder-accept-icon" '
  );
  acceptBtn.setAttribute("aria-label", "Accept reminder");
  acceptBtn.setAttribute("data-skedpal-tooltip", "Accept reminder");
  acceptBtn.setAttribute("data-test-skedpal", "task-reminder-accept");
  const clearBtn = document.createElement("button");
  clearBtn.type = "button";
  clearBtn.className = "task-reminder-clear-btn";
  clearBtn.dataset.clearReminders = task.id;
  clearBtn.innerHTML = closeIconSvg.replace(
    "<svg ",
    '<svg data-test-skedpal="task-reminder-clear-icon" '
  );
  clearBtn.setAttribute("aria-label", "Clear reminders");
  clearBtn.setAttribute("data-test-skedpal", "task-reminder-clear");
  valueEl.appendChild(label);
  valueEl.appendChild(acceptBtn);
  valueEl.appendChild(clearBtn);
  return item;
}

function buildTaskNotesStaticBody(notesHtml) {
  const body = document.createElement("div");
  body.className = "task-notes-rich task-notes-rich--expanded";
  body.setAttribute("data-test-skedpal", "task-notes");
  body.innerHTML = notesHtml;
  renderTaskNotesCheckboxes(body, { disabled: true });
  return body;
}

function buildTaskNotesEditorHolder({ notesEmpty = false } = {}) {
  const holder = document.createElement("div");
  holder.className = "task-notes-editorjs";
  holder.setAttribute("data-test-skedpal", TASK_NOTES_EDITOR_TEST_ATTR);
  holder.dataset.editorState = "loading";
  holder.dataset.notesEmpty = notesEmpty ? "true" : "false";
  return holder;
}

function mountExpandedTaskNotesBody({ bodyWrap, task, notesHtml, disableInteractions }) {
  if (disableInteractions) {
    bodyWrap.appendChild(buildTaskNotesStaticBody(notesHtml));
    return () => {};
  }
  const holder = buildTaskNotesEditorHolder({
    notesEmpty: !hasTaskNotesContent(task?.notes || "")
  });
  bodyWrap.appendChild(holder);
  return mountTaskNotesEditorJs({
    holder,
    task,
    initialHtml: notesHtml,
    onSave: (notes) => updateTaskNotesDraft(task, notes)
  });
}

export function buildTaskNotesDetails(task, { disableInteractions = false } = {}) {
  const wrap = document.createElement("section");
  wrap.className = "task-notes-section";
  wrap.setAttribute("data-test-skedpal", "task-notes-details");

  const bodyWrap = document.createElement("div");
  bodyWrap.className = "task-notes-section__body";
  bodyWrap.setAttribute("data-test-skedpal", "task-notes-section-body");

  const notesHtml = renderTaskNotesHtml(task?.notes || "");
  const cleanupBody = mountExpandedTaskNotesBody({
    bodyWrap,
    task,
    notesHtml,
    disableInteractions
  });
  wrap.appendChild(bodyWrap);

  return {
    item: wrap,
    cleanup: cleanupBody
  };
}
