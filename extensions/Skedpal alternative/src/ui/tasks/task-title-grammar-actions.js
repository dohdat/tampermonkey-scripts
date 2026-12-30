import { SIX_THOUSAND_FIVE_HUNDRED, TASK_TITLE_MAX_LENGTH } from "../../constants.js";
import { showNotificationBanner } from "../notifications.js";
import { state } from "../state/page-state.js";
import { fixTaskTitleGrammar, fixTaskTitlesGrammar, getTaskTitleGrammarNotes } from "./task-ai.js";
import { updateTaskTitles } from "./task-detail-updates.js";
import { isGrammarFixEnabled } from "./task-grammar-feature.js";
import { showTaskTitleGrammarUndoBanner } from "./task-title-grammar-undo.js";

const pendingTaskIds = new Set();

function showGrammarStatus(message) {
  showNotificationBanner(message, { autoHideMs: SIX_THOUSAND_FIVE_HUNDRED, trackActivity: false });
}

function getTasksById() {
  return new Map((state.tasksCache || []).map((task) => [task.id, task]));
}

function getTitleSnapshots(taskIds, readNotes) {
  const tasksById = getTasksById();
  return [...new Set(taskIds)].flatMap((id) => {
    const task = tasksById.get(id);
    return typeof task?.title === "string" && task.title.trim() ? [{ id, title: task.title, notes: getTaskTitleGrammarNotes(readNotes(task)) }] : [];
  });
}

function getCurrentTitleUpdates(changes) {
  const tasksById = getTasksById();
  return changes.flatMap(({ id, expectedTitle, title }) => {
    const task = tasksById.get(id);
    return task?.title === expectedTitle && title && title !== expectedTitle ? [{ task, title }] : [];
  });
}

export async function replaceCurrentTaskTitle(id, expectedTitle, title, onPersist) {
  if (pendingTaskIds.has(id)) {return false;}
  const updates = getCurrentTitleUpdates([{ id, expectedTitle, title }]);
  if (!updates.length) {return false;}
  pendingTaskIds.add(id);
  try {
    await updateTaskTitles(updates, onPersist);
    return true;
  } finally {
    pendingTaskIds.delete(id);
  }
}

function notifyTitleChanges(updates, onTitleChange) {
  if (onTitleChange) {updates.forEach(({ task, title }) => onTitleChange(task.id, title));}
}

function showGrammarUndo(updates, bulk, onTitleChange) {
  const restoreChanges = updates.map(({ task, title }) => ({ id: task.id, expectedTitle: title, title: task.title }));
  const count = updates.length;
  const message = bulk ? `Grammar fixed for ${count} task${count === 1 ? "" : "s"}` : undefined;
  showTaskTitleGrammarUndoBanner(async () => {
    const available = restoreChanges.filter(({ id }) => !pendingTaskIds.has(id));
    const restoreUpdates = getCurrentTitleUpdates(available);
    if (!restoreUpdates.length) {return;}
    await updateTaskTitles(restoreUpdates);
    notifyTitleChanges(restoreUpdates, onTitleChange);
  }, message);
}

export async function applyTaskTitleGrammarFix(taskIds, { bulk = false, readNotes = (task) => task.notes, onTitleChange } = {}) {
  if (!isGrammarFixEnabled()) {return false;}
  const snapshots = getTitleSnapshots(taskIds, readNotes);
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
    })));
    if (!updates.length) {
      showGrammarStatus("No grammar changes");
      return false;
    }
    await updateTaskTitles(updates);
    showGrammarUndo(updates, bulk, onTitleChange);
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
