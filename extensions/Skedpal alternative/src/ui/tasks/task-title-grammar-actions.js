import { SIX_THOUSAND_FIVE_HUNDRED, TASK_TITLE_MAX_LENGTH } from "../../constants.js";
import { showNotificationBanner } from "../notifications.js";
import { state } from "../state/page-state.js";
import { fixTaskTitleGrammar, fixTaskTitlesGrammar, getTaskTitleGrammarNotes } from "./task-ai.js";
import { updateTaskTitles } from "./task-detail-updates.js";
import { isGrammarFixEnabled } from "./task-grammar-feature.js";
import { showTaskTitleGrammarUndoBanner } from "./task-title-grammar-undo.js";

const pendingTaskIds = new Set();
const taskTitleAccess = { readTitle: (task) => task.title, writeTitles: updateTaskTitles };

function showGrammarStatus(message) {
  showNotificationBanner(message, { autoHideMs: SIX_THOUSAND_FIVE_HUNDRED, trackActivity: false });
}

function getTasksById() {
  return new Map((state.tasksCache || []).map((task) => [task.id, task]));
}

function getTitleSnapshots(taskIds, readNotes, readTitle) {
  const tasksById = getTasksById();
  return [...new Set(taskIds)].flatMap((id) => {
    const task = tasksById.get(id);
    if (!task) {return [];}
    const title = readTitle(task);
    return typeof title === "string" && title.trim() ? [{ id, title, notes: getTaskTitleGrammarNotes(readNotes(task)) }] : [];
  });
}

function getCurrentTitleUpdates(changes, readTitle) {
  const tasksById = getTasksById();
  return changes.flatMap(({ id, expectedTitle, title }) => {
    const task = tasksById.get(id);
    return task && readTitle(task) === expectedTitle && title && title !== expectedTitle ? [{ task, title, expectedTitle }] : [];
  });
}

export async function replaceCurrentTaskTitle(id, expectedTitle, title, onPersist, titleAccess = taskTitleAccess) {
  if (pendingTaskIds.has(id)) {return false;}
  const updates = getCurrentTitleUpdates([{ id, expectedTitle, title }], titleAccess.readTitle);
  if (!updates.length) {return false;}
  pendingTaskIds.add(id);
  try {
    await titleAccess.writeTitles(updates, onPersist);
    return true;
  } finally {
    pendingTaskIds.delete(id);
  }
}

function notifyTitleChanges(updates, onTitleChange) {
  if (onTitleChange) {updates.forEach(({ task, title }) => onTitleChange(task.id, title));}
}

function showGrammarUndo(updates, bulk, onTitleChange, titleAccess) {
  const restoreChanges = updates.map(({ task, title, expectedTitle }) => ({ id: task.id, expectedTitle: title, title: expectedTitle }));
  const count = updates.length;
  const message = bulk ? `Grammar fixed for ${count} task${count === 1 ? "" : "s"}` : undefined;
  showTaskTitleGrammarUndoBanner(async () => {
    const available = restoreChanges.filter(({ id }) => !pendingTaskIds.has(id));
    const restoreUpdates = getCurrentTitleUpdates(available, titleAccess.readTitle);
    if (!restoreUpdates.length) {return;}
    await titleAccess.writeTitles(restoreUpdates);
    notifyTitleChanges(restoreUpdates, onTitleChange);
  }, message);
}

export async function applyTaskTitleGrammarFix(taskIds, { bulk = false, readNotes = (task) => task.notes, onTitleChange, titleAccess = taskTitleAccess } = {}) {
  if (!isGrammarFixEnabled()) {return false;}
  const snapshots = getTitleSnapshots(taskIds, readNotes, titleAccess.readTitle);
  if (!snapshots.length || snapshots.some(({ id }) => pendingTaskIds.has(id))) {return false;}
  snapshots.forEach(({ id }) => pendingTaskIds.add(id));
  try {
    showGrammarStatus("Fixing grammar…");
    const titles = snapshots.map(({ title }) => title);
    const notesByTitle = snapshots.map(({ notes }) => notes);
    const corrections = bulk ? await fixTaskTitlesGrammar(titles, { notesByTitle }) : [await fixTaskTitleGrammar(titles[0], { notes: notesByTitle[0] })];
    if (!isGrammarFixEnabled()) {return false;}
    const updates = getCurrentTitleUpdates(snapshots.map(({ id, title }, index) => ({
      id,
      expectedTitle: title,
      title: corrections[index].trim().slice(0, TASK_TITLE_MAX_LENGTH)
    })), titleAccess.readTitle);
    if (!updates.length) {
      showGrammarStatus("No grammar changes");
      return false;
    }
    await titleAccess.writeTitles(updates);
    showGrammarUndo(updates, bulk, onTitleChange, titleAccess);
    notifyTitleChanges(updates, onTitleChange);
    return true;
  } catch (error) {
    console.warn("Failed to fix task title grammar.", error);
    showGrammarStatus("Could not fix grammar");
    return false;
  } finally {
    snapshots.forEach(({ id }) => pendingTaskIds.delete(id));
  }
}
