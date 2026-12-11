import { TASK_REPEAT_NONE } from "../../constants.js";
import { startOfWeek } from "../../core/scheduler/date-utils.js";
import { resolveTimeMapContentOverrides } from "../../core/scheduler/availability-utils.js";
import { getLocalDateKey } from "../utils.js";
import { parseCompletedOccurrenceDate } from "./repeat-complete-history.js";
import {
  normalizeTaskNotesEditorJsData,
  parseTaskNotesEditorJsData,
  serializeTaskNotesEditorJsData
} from "./task-notes-editorjs-data.js";

function resetEditorJsChecklistItems(items = []) {
  let changed = false;
  const nextItems = (Array.isArray(items) ? items : []).map((item) => {
    const childResult = resetEditorJsChecklistItems(item?.items);
    const wasRecorded = item?.meta?.checked === true || item?.meta?.failed === true;
    const meta = wasRecorded ? { ...item.meta, checked: false } : item?.meta;
    if (wasRecorded) {delete meta.failed;}
    changed = changed || wasRecorded || childResult.changed;
    return {
      ...item,
      meta,
      items: childResult.items
    };
  });
  return { changed, items: nextItems };
}

function resetChecklistItems(notes) {
  const source = String(notes || "");
  const editorData = parseTaskNotesEditorJsData(source);
  if (!editorData) {
    return source.replace(/(^|<(?:li|p|br|div)\b[^>]*>)([^\S\n]*(?:[-*][^\S\n]+)?)\[[-x]\]/gimu, "$1$2[ ]");
  }
  let changed = false;
  const blocks = normalizeTaskNotesEditorJsData(editorData).blocks.map((block) => {
    if (block.type !== "list" || block.data?.style !== "checklist") {return block;}
    const result = resetEditorJsChecklistItems(block.data.items);
    changed = changed || result.changed;
    return { ...block, data: { ...block.data, items: result.items } };
  });
  return changed ? serializeTaskNotesEditorJsData({ ...editorData, blocks }) : source;
}

function isCompletionBasedDailyRepeat(task) {
  return task.repeat?.unit === "day" && task.repeat.dayMode === "completion";
}

function getChecklistOccurrenceDateKey(occurrence) {
  return getLocalDateKey(occurrence?.start ?? occurrence?.occurrenceStart ?? occurrence);
}

function getChecklistOccurrenceKey(task, occurrence) {
  const id = occurrence?.occurrenceId || "";
  if (task.repeat?.unit === "week" && task.repeat.weeklyMode === "any") {
    // The scheduler can give the same weekly occurrence a new date and ID as the week advances.
    const match = id.match(/^(.*)-(\d{4}-\d{2}-\d{2})(-\d+)?$/u);
    const date = match && parseCompletedOccurrenceDate(match[2]);
    if (date) {return `${match[1]}-${getLocalDateKey(startOfWeek(date))}${match[3] || ""}`;}
  }
  return id || getChecklistOccurrenceDateKey(occurrence);
}

function getLatestRepeatCompletionKey(task) {
  let latestKey = "";
  const completedOccurrences = Array.isArray(task.completedOccurrences) ? task.completedOccurrences : [];
  for (const entry of completedOccurrences) {
    const key = getLocalDateKey(parseCompletedOccurrenceDate(entry));
    if (key > latestKey) {latestKey = key;}
  }
  return latestKey;
}

function getDailyRepeatChecklistNotes(task, dateKey) {
  const savedNotes = task.checklistNotesByOccurrence || {};
  const completedKey = getLatestRepeatCompletionKey(task);
  if (dateKey <= completedKey) {return savedNotes[dateKey];}
  if (task.hasActiveRepeatChecklist) {return task.notes;}
  if (typeof savedNotes[dateKey] === "string") {return savedNotes[dateKey];}

  // Older versions stored the unfinished occurrence under the day it was scheduled.
  const hasLegacyDraft = Object.entries(savedNotes).some(([key, notes]) =>
    /^\d{4}-\d{2}-\d{2}$/u.test(key) && key > completedKey && notes === task.notes
  );
  return hasLegacyDraft ? task.notes : undefined;
}

function getTimeMapChecklistTemplate(task, notes) {
  const repeatType = task.repeat?.type;
  return repeatType && repeatType !== TASK_REPEAT_NONE ? resetChecklistItems(notes) : notes;
}

export function getTimeMapOccurrenceNotes(task, occurrence, content = null) {
  const timeMapId = occurrence?.timeMapId;
  if (!timeMapId) {return null;}
  const start = occurrence.start ?? occurrence.occurrenceStart;
  const { notesOverride, notesOverrideRange } = content ??
    resolveTimeMapContentOverrides(task.timeMapOverrides, timeMapId, start);
  if (notesOverride === undefined) {return null;}
  const key = JSON.stringify([getChecklistOccurrenceKey(task, occurrence), timeMapId, ...notesOverrideRange]);
  const saved = task.timeMapNotesByOccurrence?.[key];
  const notes = saved?.template === notesOverride && typeof saved.notes === "string"
    ? saved.notes
    : getTimeMapChecklistTemplate(task, notesOverride);
  return { key, template: notesOverride, notes };
}

export function getTaskNotesForRepeatOccurrence(task = {}, occurrence = null, content = null) {
  const override = getTimeMapOccurrenceNotes(task, occurrence, content);
  if (override) {return override.notes;}
  const key = getChecklistOccurrenceKey(task, occurrence);
  const taskNotes = String(task.notes || "");
  if (!key) {return taskNotes;}
  const dateKey = getChecklistOccurrenceDateKey(occurrence);
  const daily = isCompletionBasedDailyRepeat(task);
  const notes = daily ? getDailyRepeatChecklistNotes(task, dateKey) :
    task.checklistNotesByOccurrence?.[key] ?? task.checklistNotesByOccurrence?.[dateKey];
  if (typeof notes === "string") {return notes;}
  if (daily || task.completedOccurrences?.length || task.checklistNotesByOccurrence) {
    return resetChecklistItems(taskNotes);
  }
  return taskNotes;
}

function hasRepeatChecklistProgress(task, notes) {
  return task.checklistNotesByOccurrence || task.hasActiveRepeatChecklist ||
    resetChecklistItems(notes) !== notes;
}

export function setTaskNotesForRepeatOccurrence(task = {}, notes = "", occurrence = null) {
  const nextNotes = String(notes || "");
  const override = getTimeMapOccurrenceNotes(task, occurrence);
  if (override) {
    return {
      ...task,
      timeMapNotesByOccurrence: {
        ...(task.timeMapNotesByOccurrence || {}),
        [override.key]: { template: override.template, notes: nextNotes }
      }
    };
  }
  const updatedTask = { ...task, notes: nextNotes };
  if (!hasRepeatChecklistProgress(task, nextNotes)) {return updatedTask;}
  if (isCompletionBasedDailyRepeat(task)) {
    return { ...updatedTask, hasActiveRepeatChecklist: true };
  }
  const key = getChecklistOccurrenceKey(task, occurrence);
  if (!key || !task.repeat?.type || task.repeat.type === TASK_REPEAT_NONE) {
    return updatedTask;
  }
  return {
    ...updatedTask,
    checklistNotesByOccurrence: {
      ...(task.checklistNotesByOccurrence || {}),
      [key]: nextNotes
    }
  };
}

export function resetRepeatChecklistForNextOccurrence(task = {}, occurrence = null, storedDate = null) {
  const daily = isCompletionBasedDailyRepeat(task);
  const key = daily ? getChecklistOccurrenceDateKey(storedDate || occurrence) : getChecklistOccurrenceKey(task, occurrence);
  const notes = getTaskNotesForRepeatOccurrence(task, occurrence);
  const taskNotes = String(task.notes || "");
  const resetNotes = resetChecklistItems(taskNotes);
  const hasCompletedChecklist = resetChecklistItems(notes) !== notes;
  if (!hasCompletedChecklist && resetNotes === taskNotes) {return task;}
  return {
    ...task,
    notes: resetNotes,
    ...(daily ? { hasActiveRepeatChecklist: true } : {}),
    ...(key && hasCompletedChecklist ? {
      checklistNotesByOccurrence: {
        ...(task.checklistNotesByOccurrence || {}),
        [key]: notes
      }
    } : {})
  };
}
