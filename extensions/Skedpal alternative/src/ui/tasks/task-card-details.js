import {
  TASK_FIELD_LABELS,
  CALENDAR_EVENT_NOTES_COPY_FEEDBACK_MS,
  TASK_NOTES_EDITOR_TEST_ATTR,
  copyIconSvg,
  grammarSuccessIconSvg,
  moreHorizontalIconSvg,
  removeAllIconSvg
} from "../constants.js";
import { writeTextToClipboard } from "../clipboard.js";
import { buildIconButton } from "../icon-button.js";
import { formatDateTime as formatTaskDateTime } from "../utils.js";
import { formatCalendarEventDateTime } from "../calendar-event-formatting.js";
import {
  extractTaskNotesPlainText,
  hasTaskNotesContent,
  renderTaskNotesHtml
} from "./task-notes.js";
import { renderTaskNotesCheckboxes } from "./task-notes-checkboxes.js";
import { previewTaskNotesDraft, updateTaskDetailField, updateTaskNotesDraft } from "./task-detail-updates.js";
import { mountTaskNotesEditorJs } from "./task-notes-editorjs.js";
import { setupTaskNotesTitleDeferral } from "./task-notes-title-deferral.js";
import { setupTaskNotesFocus } from "./task-notes-focus.js";
import { addTaskNotesGrammarButton } from "./task-notes-grammar.js";
import {
  buildReminderDeleteButton,
  buildTaskDetailEditButton,
  buildTaskDetailMenuButton
} from "./task-card-detail-controls.js";
import { getEditableTaskReminders } from "./task-reminders-helpers.js";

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

function appendReminderEditButton(item, valueEl, task, reminders, disabled) {
  if (!reminders.length) {return;}
  const testId = "task-reminder-edit";
  const button = reminders.length === 1
    ? buildTaskDetailEditButton({
      label: "Edit reminder", testId, disabled,
      dataset: { openTaskReminderPicker: task.id, editTaskReminderId: reminders[0].id }
    })
    : buildTaskDetailMenuButton({
      anchor: item, label: "Edit reminders", testId, panelKey: "remind", taskId: task.id, disabled
    });
  valueEl.appendChild(button);
  if (reminders.length === 1) {
    valueEl.appendChild(buildReminderDeleteButton(task.id, reminders[0].id, { disabled }));
  }
}

export function buildReminderDetailItem({ task, buildDetailItemElement, reminderIconSvg, disableInteractions = false }) {
  const reminders = Array.isArray(task.reminders) ? task.reminders : [];
  const activeReminders = reminders.filter((entry) => entry && !entry.dismissedAt);
  if (!activeReminders.length) {return null;}
  const editableReminders = getEditableTaskReminders(task);
  const nextTime = activeReminders.reduce((earliest, entry) => {
    const time = Date.parse(entry.remindAt);
    return Number.isFinite(time) ? Math.min(earliest, time) : earliest;
  }, Number.POSITIVE_INFINITY);
  const nextLabel = Number.isFinite(nextTime)
    ? formatCalendarEventDateTime(new Date(nextTime))
    : "Unknown time";
  const { item, valueEl } = buildDetailItemElement({
    key: "reminders",
    label: editableReminders.length > 1 ? `${TASK_FIELD_LABELS.reminders} (${editableReminders.length})` : TASK_FIELD_LABELS.reminders,
    iconSvg: reminderIconSvg,
    valueTestId: "task-reminders"
  });
  valueEl.textContent = "";
  valueEl.classList.add("task-reminder-value");
  const label = document.createElement("span");
  label.textContent = nextLabel;
  label.setAttribute("data-test-skedpal", "task-reminders-label");
  valueEl.appendChild(label);
  appendReminderEditButton(item, valueEl, task, editableReminders, disableInteractions);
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

export function buildTaskNotesEditorHolder({ notesEmpty = false } = {}) {
  const holder = document.createElement("div");
  holder.className = "task-notes-editorjs";
  holder.tabIndex = -1;
  holder.setAttribute("data-test-skedpal", TASK_NOTES_EDITOR_TEST_ATTR);
  holder.dataset.editorState = "loading";
  holder.dataset.notesEmpty = notesEmpty ? "true" : "false";
  return holder;
}

function setTaskNotesActionIcon(button, iconSvg, iconTestId) {
  const icon = button.children[0];
  if (!icon) {return;}
  icon.innerHTML = iconSvg;
  if (iconTestId) {
    icon.setAttribute("data-test-skedpal", iconTestId);
  }
}

function buildTaskNotesActionButton({ label, iconSvg, testId, iconTestId, variant }) {
  return buildIconButton({
    label,
    iconSvg,
    className: "task-notes-section__action",
    testId,
    iconTestId,
    variant
  });
}

function buildTaskNotesClearMenu() {
  const trigger = buildTaskNotesActionButton({
    label: "More note actions",
    iconSvg: moreHorizontalIconSvg,
    testId: "task-notes-more",
    iconTestId: "task-notes-more-icon"
  });
  const menu = document.createElement("div");
  menu.className = "task-notes-section__menu";
  menu.setAttribute("data-test-skedpal", "task-notes-action-menu");
  menu.setAttribute("popover", "auto");
  menu.setAttribute("role", "group");
  menu.setAttribute("aria-label", "Note actions");
  menu.setAttribute("autofocus", "");
  menu.tabIndex = -1;
  trigger.popoverTargetElement = menu;

  const clearButton = document.createElement("button");
  clearButton.type = "button";
  clearButton.className = "task-notes-section__menu-action";
  clearButton.setAttribute("data-test-skedpal", "task-notes-clear");
  const icon = document.createElement("span");
  icon.setAttribute("aria-hidden", "true");
  icon.setAttribute("data-test-skedpal", "task-notes-clear-icon");
  icon.innerHTML = removeAllIconSvg;
  const label = document.createElement("span");
  label.setAttribute("data-test-skedpal", "task-notes-clear-label");
  label.textContent = "Clear notes";
  clearButton.appendChild(icon);
  clearButton.appendChild(label);
  menu.appendChild(clearButton);
  return { trigger, menu, clearButton };
}

export function buildTaskNotesActions({ task, editorActions }) {
  const actions = document.createElement("div");
  actions.className = "task-notes-section__actions";
  actions.setAttribute("data-test-skedpal", "task-notes-actions");
  let copyResetTimer = null;

  const copyButton = buildTaskNotesActionButton({
    label: "Copy notes",
    iconSvg: copyIconSvg,
    testId: "task-notes-copy",
    iconTestId: "task-notes-copy-icon"
  });
  const { trigger, menu, clearButton } = buildTaskNotesClearMenu();

  async function handleCopyNotesClick(event) {
    event.preventDefault();
    event.stopPropagation();
    try {
      const notesText = typeof editorActions.getNotesText === "function"
        ? await editorActions.getNotesText()
        : extractTaskNotesPlainText(task.notes || "");
      await writeTextToClipboard(notesText);
      copyButton.classList.add("task-notes-section__action--copied");
      setTaskNotesActionIcon(copyButton, grammarSuccessIconSvg, "task-notes-copy-success-icon");
      copyButton.setAttribute("aria-label", "Copied");
      copyButton.setAttribute("data-skedpal-tooltip", "Copied");
      if (copyResetTimer) {
        clearTimeout(copyResetTimer);
      }
      copyResetTimer = setTimeout(() => {
        copyResetTimer = null;
        copyButton.classList.remove("task-notes-section__action--copied");
        setTaskNotesActionIcon(copyButton, copyIconSvg, "task-notes-copy-icon");
        copyButton.setAttribute("aria-label", "Copy notes");
        copyButton.setAttribute("data-skedpal-tooltip", "Copy notes");
      }, CALENDAR_EVENT_NOTES_COPY_FEEDBACK_MS);
    } catch (error) {
      console.warn("Failed to copy task notes.", error);
    }
  }

  async function handleClearNotesClick(event) {
    event.preventDefault();
    event.stopPropagation();
    menu.hidePopover?.();
    if (typeof editorActions.clearNotes === "function") {
      trigger.focus?.({ preventScroll: true });
      await editorActions.clearNotes({ focus: true });
      return;
    }
    await updateTaskNotesDraft(task, "");
  }

  function handleActionsKeydown(event) {
    if (event.key !== "Escape" || !menu.matches(":popover-open")) {return;}
    event.preventDefault();
    event.stopPropagation();
    menu.hidePopover();
  }

  copyButton.addEventListener("click", handleCopyNotesClick);
  clearButton.addEventListener("click", handleClearNotesClick);
  actions.addEventListener("keydown", handleActionsKeydown);
  const cleanupGrammar = addTaskNotesGrammarButton(actions, editorActions.fixGrammar);
  actions.appendChild(copyButton);
  actions.appendChild(trigger);
  actions.appendChild(menu);

  return {
    actions,
    cleanup: () => {
      cleanupGrammar();
      if (copyResetTimer) {
        clearTimeout(copyResetTimer);
        copyResetTimer = null;
      }
      copyButton.removeEventListener("click", handleCopyNotesClick);
      clearButton.removeEventListener("click", handleClearNotesClick);
      actions.removeEventListener("keydown", handleActionsKeydown);
    }
  };
}

function mountExpandedTaskNotesBody({ bodyWrap, task, notesHtml, disableInteractions, taskCard }) {
  if (disableInteractions) {
    bodyWrap.appendChild(buildTaskNotesStaticBody(notesHtml));
    return () => {};
  }
  const holder = buildTaskNotesEditorHolder({
    notesEmpty: !hasTaskNotesContent(task?.notes || "")
  });
  bodyWrap.appendChild(holder);
  const titleDeferral = setupTaskNotesTitleDeferral(task, taskCard);
  const editorCleanup = mountTaskNotesEditorJs({
    holder,
    keyboardScope: bodyWrap,
    task,
    initialHtml: notesHtml,
    onNotesChange: (notes) => previewTaskNotesDraft(task, notes, { deferTitleUpdates: titleDeferral.defer() }),
    onSave: (notes) => {
      titleDeferral.defer();
      return updateTaskNotesDraft(task, notes, { shouldDeferTitleUpdates: titleDeferral.isChecklistTitleDeferred });
    },
    onChecklistTitleChange: async (checked) => {
      const previousValue = Boolean(task.checklistTitleEnabled);
      task.checklistTitleEnabled = checked;
      try {
        await updateTaskDetailField(task, { checklistTitleEnabled: checked });
      } catch (error) {
        task.checklistTitleEnabled = previousValue;
        throw error;
      }
    }
  });
  const { actions, cleanup: cleanupActions } = buildTaskNotesActions({
    task,
    editorActions: editorCleanup
  });
  bodyWrap.appendChild(actions);
  const cleanupNotesFocus = setupTaskNotesFocus(bodyWrap, actions, { taskTitle: task.title });
  return () => {
    cleanupNotesFocus();
    titleDeferral.cleanup();
    cleanupActions();
    editorCleanup();
  };
}

export function buildTaskNotesDetails(task, { disableInteractions = false, taskCard = null } = {}) {
  const wrap = document.createElement("section");
  wrap.className = "task-notes-section";
  wrap.setAttribute("data-test-skedpal", "task-notes-details");

  const bodyWrap = document.createElement("div");
  bodyWrap.className = "task-notes-section__body";
  bodyWrap.setAttribute("data-test-skedpal", "task-notes-section-body");
  wrap.appendChild(bodyWrap);

  const notesHtml = renderTaskNotesHtml(task?.notes || "");
  const cleanupBody = mountExpandedTaskNotesBody({
    bodyWrap,
    task,
    notesHtml,
    disableInteractions,
    taskCard
  });
  return {
    item: wrap,
    cleanup: () => {
      cleanupBody();
    }
  };
}
