import {
  TASK_FIELD_LABELS,
  CALENDAR_EVENT_NOTES_COPY_FEEDBACK_MS,
  TASK_NOTES_EDITOR_TEST_ATTR,
  copyIconSvg,
  grammarSuccessIconSvg,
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
import { getTaskNotesEditorInitialValue } from "./task-notes-content.js";
import { TASK_NOTES_ATTACHMENT_BLOCK_TYPE } from "../../core/constants.js";
import { previewTaskNotesDraft, updateTaskChecklistTitleSetting, updateTaskNotesDraft } from "./task-detail-updates.js";
import { mountTaskNotesEditorJs } from "./task-notes-editorjs.js";
import { setupTaskNotesTitleDeferral } from "./task-notes-title-deferral.js";
import { setupTaskNotesFocus } from "./task-notes-focus.js";
import { showTaskNotesLoading } from "./task-notes-loading.js";
import { addTaskNotesGrammarButton } from "./task-notes-grammar.js";
import { replaceCurrentTaskTitle } from "./task-title-grammar-actions.js";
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

function buildTaskNotesActionButton({ label, iconSvg, testId, iconTestId }) {
  return buildIconButton({
    label,
    iconSvg,
    className: "task-notes-section__action",
    testId,
    iconTestId
  });
}

export function buildTaskNotesActions({ task, editorActions, titleTarget }) {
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
  const clearButton = buildTaskNotesActionButton({
    label: "Clear notes",
    iconSvg: removeAllIconSvg,
    testId: "task-notes-clear",
    iconTestId: "task-notes-clear-icon"
  });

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
    if (typeof editorActions.clearNotes === "function") {
      clearButton.focus?.({ preventScroll: true });
      await editorActions.clearNotes({ focus: true });
      return;
    }
    await updateTaskNotesDraft(task, "");
  }

  copyButton.addEventListener("click", handleCopyNotesClick);
  clearButton.addEventListener("click", handleClearNotesClick);
  const cleanupGrammar = addTaskNotesGrammarButton(actions, editorActions.fixGrammar, titleTarget);
  actions.appendChild(copyButton);
  actions.appendChild(clearButton);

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
    }
  };
}

export function mountTaskNotesControls(body, { task, editorActions, expandButtonTestId, titleTarget, onTitleChange }) {
  const target = titleTarget || {
    getTitle: () => task.title,
    replaceTitle: (expectedTitle, title) => replaceCurrentTaskTitle(task.id, expectedTitle, title, () => {
      task.title = title;
      onTitleChange?.(title);
    })
  };
  async function replaceNotesTitle(expectedTitle, title) {
    const replaced = await target.replaceTitle(expectedTitle, title);
    const headerTitle = body.querySelector?.('[data-test-skedpal="notes-focus-title"]');
    if (replaced && headerTitle) {headerTitle.textContent = title;}
    return replaced;
  }
  const { actions, cleanup: cleanupActions } = buildTaskNotesActions({
    task, editorActions, titleTarget: { getTitle: target.getTitle, replaceTitle: replaceNotesTitle }
  });
  body.appendChild(actions);
  const cleanupFocus = setupTaskNotesFocus(body, actions, {
    buttonTestId: expandButtonTestId,
    taskTitle: target.getTitle() || task.title,
    expandOnOverflowClick: true
  });
  return () => {
    cleanupFocus();
    cleanupActions();
  };
}

function mountExpandedTaskNotesBody({ bodyWrap, task, disableInteractions, taskCard }) {
  if (disableInteractions) {
    bodyWrap.appendChild(buildTaskNotesStaticBody(renderTaskNotesHtml(task?.notes || "")));
    return { cleanup: () => {} };
  }
  let savedNotes = task.notes || "";
  const initialHtml = getTaskNotesEditorInitialValue(savedNotes);
  const holder = buildTaskNotesEditorHolder({
    notesEmpty: !hasTaskNotesContent(task?.notes || "")
  });
  bodyWrap.appendChild(holder);
  const titleDeferral = setupTaskNotesTitleDeferral(task, taskCard);
  const editorCleanup = mountTaskNotesEditorJs({
    holder,
    keyboardScope: bodyWrap,
    task,
    initialHtml,
    enableAttachments: true,
    onNotesChange: (notes) => previewTaskNotesDraft(task, notes, { deferTitleUpdates: titleDeferral.defer() }),
    onSave: async (notes) => {
      titleDeferral.defer();
      await updateTaskNotesDraft(task, notes, { shouldDeferTitleUpdates: titleDeferral.isChecklistTitleDeferred });
      savedNotes = notes;
    },
    onChecklistTitleChange: (checked) => updateTaskChecklistTitleSetting(task, checked)
  });
  const cleanupControls = mountTaskNotesControls(bodyWrap, { task, editorActions: editorCleanup });
  let cleanupLoading;
  if (editorCleanup.whenLayoutReady && initialHtml?.blocks?.some((block) => block.type === TASK_NOTES_ATTACHMENT_BLOCK_TYPE)) {
    cleanupLoading = showTaskNotesLoading(bodyWrap, holder, editorCleanup);
  }
  return {
    appendAttachmentBlocks: editorCleanup.appendAttachmentBlocks,
    mediaLayoutReady: cleanupLoading?.ready,
    canReuse(nextTask) {
      const nextNotes = nextTask.notes || "";
      return nextTask.title === task.title && (nextNotes === savedNotes || nextNotes === task.notes);
    },
    rebind(nextTask, nextCard) {
      Object.assign(task, nextTask, { notes: task.notes });
      titleDeferral.bindCard(nextCard);
    },
    captureScroll() {
      const scrollTop = holder.scrollTop;
      return () => { holder.scrollTop = scrollTop; };
    },
    cleanup() {
      cleanupLoading?.();
      cleanupControls();
      titleDeferral.cleanup();
      editorCleanup();
    }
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

  const notesBody = mountExpandedTaskNotesBody({
    bodyWrap,
    task,
    disableInteractions,
    taskCard
  });
  return { item: wrap, ...notesBody };
}
