import { TASK_REPEAT_NONE } from "../constants.js";
import { getRepeatStreak } from "../core/scheduler/repeat-streaks.js";
import { resolveScheduledTaskContent } from "./calendar-helpers.js";
import { resolveCalendarEventRootParentTask } from "./calendar-event-modal-models.js";
import { buildRepeatSummary } from "./repeat-summary.js";
import { state } from "./state/page-state.js";
import {
  CALENDAR_EVENT_DETAIL_ACTION_TASK_BATCH,
  CALENDAR_EVENT_DETAIL_ACTION_TIMEMAP,
  TASK_FIELD_LABELS,
  TASK_MIN_BLOCK_LABEL
} from "./constants.js";
import { extractTaskNotesPlainText, hasTaskNotesContent } from "./tasks/task-notes.js";
import { getTaskChecklistTitleItems } from "./tasks/task-checklist-title.js";
import { getTaskLinkItems } from "./tasks/task-links.js";
import { getEnabledTaskLinkGroup } from "./tasks/task-link-opening.js";
import { getPriorityShortLabel } from "./tasks/task-priority-dropdown.js";
import { hasTaskTimeMapOverride } from "./tasks/task-timemap-overrides-state.js";

function getSectionLabel(sectionId) {
  const match = (state.settingsCache?.sections || []).find((section) => section.id === sectionId);
  return match?.name || "";
}

function getSubsectionLabel(sectionId, subsectionId) {
  if (!sectionId || !subsectionId) {return "";}
  const list = state.settingsCache?.subsections?.[sectionId] || [];
  const match = list.find((subsection) => subsection.id === subsectionId);
  return match?.name || "";
}

function getTimeMapLabel(timeMapId) {
  if (!timeMapId) {return "";}
  const timeMap = (state.tasksTimeMapsCache || []).find((map) => map.id === timeMapId);
  return timeMap?.name || "";
}

function getTaskTimeMapActionTitle(task, timeMapId) {
  if (hasTaskTimeMapOverride(task?.timeMapOverrides, timeMapId)) {
    return "Edit TimeMap override";
  }
  return "Edit TimeMap";
}

function getTimeMapColor(timeMapId) {
  if (!timeMapId) {return "";}
  const timeMap = (state.tasksTimeMapsCache || []).find((map) => map.id === timeMapId);
  return timeMap?.color || "";
}

function getTaskMinutesLabel(value) {
  return value ? `${value} min` : "";
}

function getTaskDurationLabel(task) {
  return getTaskMinutesLabel(task.durationMin);
}

function getTaskMinBlockLabel(task) {
  return getTaskMinutesLabel(task.minBlockMin);
}

function getTaskTitleLabel(task) {
  if (!task) {return "";}
  return task.title || "Untitled task";
}

function getTaskDateLabel(value) {
  return value ? new Date(value).toLocaleDateString() : "";
}

function getTaskRepeatScheduleLabel(task) {
  if (!task?.repeat || task.repeat.type === TASK_REPEAT_NONE) {return "";}
  return buildRepeatSummary(task.repeat, []);
}

function getTaskStreakLabel(task) {
  const streak = getRepeatStreak(task);
  if (!streak?.shouldDisplay) {return "";}
  const segments = [`Current ${streak.current}`, `Best ${Math.max(streak.best, streak.current)}`];
  if (streak.isLastChance) {
    segments.push("Last chance");
  } else if (streak.isAtRisk) {
    segments.push("At risk");
  } else if (streak.hasOpenCycle && streak.dueAt) {
    segments.push(`Due ${new Date(streak.dueAt).toLocaleDateString()}`);
  } else if (streak.best > 0 && streak.current === 0) {
    segments.push("Reset");
  }
  return segments.join(" | ");
}

function getTaskBatchLabel(task, eventMeta) {
  return String(
    task?.scheduleGroupName ||
    eventMeta?.scheduleGroupName ||
    task?.scheduleGroupId ||
    eventMeta?.scheduleGroupId ||
    ""
  ).trim();
}

function getTaskNotesLabel(task) {
  const notesValue = task?.notes || "";
  if (!hasTaskNotesContent(notesValue)) {return "";}
  return extractTaskNotesPlainText(notesValue);
}

function pushDetailRow(rows, label, value, extra = {}) {
  if (!value) {return;}
  rows.push({ label, value, ...extra });
}

function pushTaskPriorityRow(rows, value) {
  const priority = Number(value);
  if (!priority) {return;}
  pushDetailRow(rows, "Priority", getPriorityShortLabel(priority), { priority });
}

function pushTaskLinkRows(rows, scheduledLinks, openAllLinks) {
  const links = getTaskLinkItems(scheduledLinks, { includeInvalid: true });
  const linkGroup = getEnabledTaskLinkGroup({ link: scheduledLinks, openAllLinks });
  links.forEach((link, index) => {
    pushDetailRow(rows, index === 0 ? "Link" : `Link ${index + 1}`, link.url, {
      isLink: true,
      linkTitle: link.title,
      ...linkGroup.length && { linkGroup }
    });
  });
}

function pushTaskNotesRows(rows, task, notesOverride) {
  if (notesOverride !== undefined) {
    if (notesOverride) {
      rows.push({ label: "Notes", multiline: true, notesHtml: notesOverride });
    }
    if (!getTaskChecklistTitleItems(task.notes).length) {return;}
  }
  const notesLabel = getTaskNotesLabel(task);
  rows.push({
    label: notesOverride === undefined ? "Notes" : "Task checklist",
    value: notesLabel,
    multiline: true,
    notesEditor: true,
    taskId: task?.id || ""
  });
}

export function buildTaskDetailRows(task, eventMeta) {
  const rows = [];
  const rootParentTask = resolveCalendarEventRootParentTask(task, state.tasksCache);
  pushDetailRow(rows, "Parent task", getTaskTitleLabel(rootParentTask), {
    zoomType: "task",
    taskId: rootParentTask?.id || ""
  });
  pushTaskPriorityRow(rows, task.priority);
  pushDetailRow(rows, "TimeMap", getTimeMapLabel(eventMeta?.timeMapId), {
    actionType: CALENDAR_EVENT_DETAIL_ACTION_TIMEMAP,
    timeMapId: eventMeta?.timeMapId || "",
    title: getTaskTimeMapActionTitle(task, eventMeta?.timeMapId),
    modifiedTimeMap: hasTaskTimeMapOverride(task?.timeMapOverrides, eventMeta?.timeMapId),
    textColor: getTimeMapColor(eventMeta?.timeMapId)
  });
  pushDetailRow(rows, TASK_FIELD_LABELS.deadline, getTaskDateLabel(task.deadline), {
    clearDateField: "deadline",
    clearDateLabel: "Clear deadline",
    taskId: task?.id || ""
  });
  pushDetailRow(rows, "Section", getSectionLabel(task.section), {
    zoomType: "section",
    sectionId: task.section || "",
    subsectionId: ""
  });
  pushDetailRow(rows, "Subsection", getSubsectionLabel(task.section, task.subsection), {
    zoomType: "subsection",
    sectionId: task.section || "",
    subsectionId: task.subsection || ""
  });
  pushDetailRow(rows, "Duration", getTaskDurationLabel(task));
  pushDetailRow(rows, TASK_MIN_BLOCK_LABEL, getTaskMinBlockLabel(task));
  pushDetailRow(rows, "Task batch", getTaskBatchLabel(task, eventMeta), {
    actionType: CALENDAR_EVENT_DETAIL_ACTION_TASK_BATCH,
    scheduleGroupId: task?.scheduleGroupId || eventMeta?.scheduleGroupId || "",
    title: "Open task batches report"
  });
  pushDetailRow(rows, TASK_FIELD_LABELS.startFrom, getTaskDateLabel(task.startFrom), {
    clearDateField: "startFrom",
    clearDateLabel: "Clear start from",
    taskId: task?.id || ""
  });
  pushDetailRow(rows, TASK_FIELD_LABELS.repeat, getTaskRepeatScheduleLabel(task));
  pushDetailRow(rows, TASK_FIELD_LABELS.streak, getTaskStreakLabel(task));
  const { link, notesOverride } = resolveScheduledTaskContent(task, eventMeta?.timeMapId, eventMeta?.start);
  pushTaskLinkRows(rows, link, task.openAllLinks);
  pushTaskNotesRows(rows, task, notesOverride);
  return rows;
}
