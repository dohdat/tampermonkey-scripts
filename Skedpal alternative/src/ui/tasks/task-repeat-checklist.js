import { getLocalDateKey } from "../utils.js";
import {
  normalizeTaskNotesEditorJsData,
  parseTaskNotesEditorJsData,
  serializeTaskNotesEditorJsData
} from "./task-notes-editorjs-data.js";

function resetEditorJsChecklistItems(items = []) {
  let changed = false;
  const nextItems = (Array.isArray(items) ? items : []).map((item) => {
    const childResult = resetEditorJsChecklistItems(item?.items);
    const wasChecked = item?.meta?.checked === true;
    changed = changed || wasChecked || childResult.changed;
    return {
      ...item,
      meta: wasChecked ? { ...item.meta, checked: false } : item?.meta,
      items: childResult.items
    };
  });
  return { changed, items: nextItems };
}

function resetChecklistItems(notes) {
  const source = String(notes || "");
  const editorData = parseTaskNotesEditorJsData(source);
  if (!editorData) {return source.replace(/\[x\]/giu, "[ ]");}
  let changed = false;
  const blocks = normalizeTaskNotesEditorJsData(editorData).blocks.map((block) => {
    if (block.type !== "list" || block.data?.style !== "checklist") {return block;}
    const result = resetEditorJsChecklistItems(block.data.items);
    changed = changed || result.changed;
    return { ...block, data: { ...block.data, items: result.items } };
  });
  return changed ? serializeTaskNotesEditorJsData({ ...editorData, blocks }) : source;
}

export function getRepeatChecklistOccurrenceKey(value) {
  const dateValue = value?.start ?? value?.occurrenceStart ?? value;
  const date = dateValue instanceof Date ? dateValue : new Date(dateValue || "");
  return Number.isNaN(date.getTime()) ? "" : getLocalDateKey(date);
}

export function getTaskNotesForRepeatOccurrence(task = {}, occurrence = null) {
  const key = getRepeatChecklistOccurrenceKey(occurrence);
  const notes = task?.checklistNotesByOccurrence?.[key];
  if (typeof notes === "string") {return notes;}
  const taskNotes = String(task?.notes || "");
  const resetsEachDay = task?.repeat?.unit === "day" && task.repeat.dayMode === "completion";
  if (key && (resetsEachDay || (Array.isArray(task?.completedOccurrences) && task.completedOccurrences.length))) {
    return resetChecklistItems(taskNotes);
  }
  return taskNotes;
}

export function setTaskNotesForRepeatOccurrence(task = {}, notes = "", occurrence = null) {
  const nextNotes = String(notes || "");
  const key = getRepeatChecklistOccurrenceKey(occurrence);
  const storesPerOccurrence = task?.repeat?.unit === "day" && task.repeat.dayMode === "completion";
  if (!key || !storesPerOccurrence) {return { ...task, notes: nextNotes };}
  return {
    ...task,
    notes: nextNotes,
    checklistNotesByOccurrence: {
      ...(task.checklistNotesByOccurrence || {}),
      [key]: nextNotes
    }
  };
}

export function resetRepeatChecklistForNextOccurrence(task = {}, occurrence = null) {
  const key = getRepeatChecklistOccurrenceKey(occurrence);
  const notes = String(task?.notes || "");
  const resetNotes = resetChecklistItems(notes);
  if (resetNotes === notes) {return task;}
  return {
    ...task,
    notes: resetNotes,
    ...(key ? {
      checklistNotesByOccurrence: {
        ...(task.checklistNotesByOccurrence || {}),
        [key]: notes
      }
    } : {})
  };
}
