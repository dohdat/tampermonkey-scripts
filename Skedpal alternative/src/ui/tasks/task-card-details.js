import { closeIconSvg, copyIconSvg, grammarSuccessIconSvg, noteIconSvg } from "../constants.js";
import { buildIconButton } from "../icon-button.js";
import { formatDateTime as formatTaskDateTime } from "../utils.js";
import { writeTextToClipboard } from "../clipboard.js";
import {
  extractTaskNotesPlainText,
  hasTaskNotesContent,
  renderTaskNotesHtml
} from "./task-notes.js";
import {
  renderTaskNotesCheckboxes,
  toggleTaskNotesCheckboxAtIndex
} from "./task-notes-checkboxes.js";
import { updateTaskDetailField } from "./task-detail-updates.js";

const TASK_NOTES_COPY_FEEDBACK_MS = 1200;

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

function buildTaskNotesActionButton({
  ariaLabel,
  className,
  iconSvg,
  iconTestId,
  testId,
  tooltip
}) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.setAttribute("aria-label", ariaLabel);
  button.setAttribute("data-skedpal-tooltip", tooltip);
  button.setAttribute("data-test-skedpal", testId);
  setTaskNotesActionButtonIcon(button, iconSvg, iconTestId);
  return button;
}

function setTaskNotesActionButtonIcon(button, iconSvg, iconTestId) {
  if (!button) {return;}
  button.innerHTML = iconSvg.replace("<svg ", `<svg data-test-skedpal="${iconTestId}" `);
}

function buildTaskNotesActions(buttons) {
  const actions = document.createElement("div");
  actions.className = "flex shrink-0 items-center gap-2";
  actions.setAttribute("data-test-skedpal", "task-notes-actions");
  buttons.forEach((button) => actions.appendChild(button));
  return actions;
}

function resetTaskNotesButtonLabel(button, label) {
  if (!button) {return;}
  button.setAttribute("aria-label", label);
  button.setAttribute("data-skedpal-tooltip", label);
}

function showTaskNotesCopyFeedback(button) {
  button.classList.add("task-notes-copy--copied");
  setTaskNotesActionButtonIcon(button, grammarSuccessIconSvg, "task-notes-copy-success-icon");
  resetTaskNotesButtonLabel(button, "Copied");
}

function clearTaskNotesCopyFeedback(button) {
  button.classList.remove("task-notes-copy--copied");
  setTaskNotesActionButtonIcon(button, copyIconSvg, "task-notes-copy-icon");
  resetTaskNotesButtonLabel(button, "Copy notes");
}

function buildTaskNotesBody(notesHtml, { disableCheckboxes = false } = {}) {
  const body = document.createElement("div");
  body.className = "task-notes-rich task-notes-rich--expanded break-words text-sm leading-5 text-slate-200";
  body.setAttribute("data-test-skedpal", "task-notes");
  body.innerHTML = notesHtml;
  renderTaskNotesCheckboxes(body, { disabled: disableCheckboxes });
  return body;
}

function buildTaskNotesButtons() {
  const copyBtn = buildTaskNotesActionButton({
    ariaLabel: "Copy notes",
    className: "inline-flex shrink-0 items-center justify-center rounded-full border border-slate-700 bg-slate-900/70 p-2 text-slate-300 hover:border-lime-400 hover:text-lime-200",
    iconSvg: copyIconSvg,
    iconTestId: "task-notes-copy-icon",
    testId: "task-notes-copy",
    tooltip: "Copy notes"
  });
  const editBtn = buildIconButton({
    label: "Edit notes",
    preset: "edit",
    className: "inline-flex shrink-0 items-center justify-center rounded-full border border-slate-700 bg-slate-900/70 p-2 text-slate-300",
    testId: "task-notes-edit",
    iconTestId: "task-notes-edit-icon",
    labelTestId: "task-notes-edit-label"
  });
  const clearBtn = buildIconButton({
    label: "Delete notes",
    preset: "delete",
    className: "inline-flex shrink-0 items-center justify-center rounded-full border border-slate-700 bg-slate-900/70 p-2 text-slate-300",
    testId: "task-notes-clear",
    iconTestId: "task-notes-clear-icon",
    labelTestId: "task-notes-clear-label"
  });
  return { copyBtn, editBtn, clearBtn };
}

function createTaskNotesCopyHandler(copyBtn, notesText, getCopyResetTimer, setCopyResetTimer) {
  return async function handleCopyClick(event) {
    event.preventDefault();
    try {
      await writeTextToClipboard(notesText);
      showTaskNotesCopyFeedback(copyBtn);
      const activeTimer = getCopyResetTimer();
      if (activeTimer) {
        clearTimeout(activeTimer);
      }
      setCopyResetTimer(setTimeout(() => {
        setCopyResetTimer(null);
        clearTaskNotesCopyFeedback(copyBtn);
      }, TASK_NOTES_COPY_FEEDBACK_MS));
    } catch (error) {
      console.warn("Failed to copy task notes.", error);
      clearTaskNotesCopyFeedback(copyBtn);
    }
  };
}

function createTaskNotesClearHandler(task, clearBtn, getClearInFlight, setClearInFlight) {
  return async function handleClearClick(event) {
    event.preventDefault();
    if (getClearInFlight()) {return;}
    setClearInFlight(true);
    clearBtn.disabled = true;
    resetTaskNotesButtonLabel(clearBtn, "Deleting");
    try {
      await updateTaskDetailField(task, { notes: "" });
    } catch (error) {
      console.warn("Failed to delete task notes.", error);
      resetTaskNotesButtonLabel(clearBtn, "Delete");
      clearBtn.disabled = false;
      setClearInFlight(false);
    }
  };
}

function createTaskNotesEditHandler(task) {
  return async function handleEditClick(event) {
    event.preventDefault();
    try {
      const { openTaskEditById } = await import("./task-form-ui.js");
      openTaskEditById(task.id, { focusNotes: true });
    } catch (error) {
      console.warn("Failed to open task notes editor.", error);
    }
  };
}

function resolveTaskNotesCheckboxTarget(target) {
  const checkbox = target?.closest?.('[data-test-skedpal="task-notes-checkbox"]') || target;
  if (checkbox?.dataset?.testSkedpal !== "task-notes-checkbox") {return null;}
  return checkbox;
}

function createTaskNotesCheckboxHandler(task, getCheckboxInFlight, setCheckboxInFlight) {
  return async function handleTaskNotesCheckboxChange(event) {
    const checkbox = resolveTaskNotesCheckboxTarget(event.target);
    if (!checkbox) {return;}
    event.stopPropagation?.();
    const nextNotes = toggleTaskNotesCheckboxAtIndex(
      task?.notes || "",
      Number(checkbox.dataset.taskNotesCheckboxIndex),
      Boolean(checkbox.checked)
    );
    if (nextNotes === (task?.notes || "")) {return;}
    if (getCheckboxInFlight()) {
      checkbox.checked = !checkbox.checked;
      return;
    }
    setCheckboxInFlight(true);
    try {
      await updateTaskDetailField(task, { notes: nextNotes });
      task.notes = nextNotes;
    } catch (error) {
      console.warn("Failed to update task note checkbox.", error);
      checkbox.checked = !checkbox.checked;
    } finally {
      setCheckboxInFlight(false);
    }
  };
}

function registerTaskNotesHandlers({
  body,
  copyBtn,
  editBtn,
  clearBtn,
  handleCopyClick,
  handleEditClick,
  handleClearClick,
  handleCheckboxChange,
  disableInteractions
}) {
  if (disableInteractions) {
    return () => {};
  }
  body.addEventListener("change", handleCheckboxChange);
  copyBtn.addEventListener("click", handleCopyClick);
  editBtn.addEventListener("click", handleEditClick);
  clearBtn.addEventListener("click", handleClearClick);
  return () => {
    body.removeEventListener("change", handleCheckboxChange);
    copyBtn.removeEventListener("click", handleCopyClick);
    editBtn.removeEventListener("click", handleEditClick);
    clearBtn.removeEventListener("click", handleClearClick);
  };
}

export function buildTaskNotesDetails(task, { disableInteractions = false } = {}) {
  const notesHtml = renderTaskNotesHtml(task?.notes || "");
  const notesText = extractTaskNotesPlainText(task?.notes || "");
  if (!notesHtml || !hasTaskNotesContent(task?.notes || "")) {
    return {
      item: null,
      cleanup: () => {}
    };
  }

  const wrap = document.createElement("div");
  wrap.className = "rounded-xl border border-slate-800/70 bg-slate-950/40 p-3 space-y-2";
  wrap.setAttribute("data-test-skedpal", "task-notes-details");

  const header = document.createElement("div");
  header.className = "flex items-start justify-between gap-2";
  header.setAttribute("data-test-skedpal", "task-notes-header");

  const label = document.createElement("div");
  label.className =
    "inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-400";
  label.setAttribute("data-test-skedpal", "task-notes-label");
  label.innerHTML = `${noteIconSvg}<span>Notes</span>`;

  const { copyBtn, editBtn, clearBtn } = buildTaskNotesButtons();
  const body = buildTaskNotesBody(notesHtml, { disableCheckboxes: disableInteractions });
  const actions = buildTaskNotesActions([copyBtn, editBtn, clearBtn]);

  header.appendChild(label);
  header.appendChild(actions);
  wrap.appendChild(header);
  wrap.appendChild(body);

  let copyResetTimer = null;
  let clearInFlight = false;
  let checkboxInFlight = false;
  const handleCopyClick = createTaskNotesCopyHandler(
    copyBtn,
    notesText,
    () => copyResetTimer,
    (value) => {
      copyResetTimer = value;
    }
  );
  const handleClearClick = createTaskNotesClearHandler(
    task,
    clearBtn,
    () => clearInFlight,
    (value) => {
      clearInFlight = value;
    }
  );
  const handleEditClick = createTaskNotesEditHandler(task);
  const handleCheckboxChange = createTaskNotesCheckboxHandler(
    task,
    () => checkboxInFlight,
    (value) => {
      checkboxInFlight = value;
    }
  );
  const cleanupInteractions = registerTaskNotesHandlers({
    body,
    copyBtn,
    editBtn,
    clearBtn,
    handleCopyClick,
    handleEditClick,
    handleClearClick,
    handleCheckboxChange,
    disableInteractions
  });

  return {
    item: wrap,
    cleanup: () => {
      if (copyResetTimer) {
        clearTimeout(copyResetTimer);
        copyResetTimer = null;
      }
      cleanupInteractions();
    }
  };
}
