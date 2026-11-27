import { SIX_THOUSAND_FIVE_HUNDRED, TASK_TITLE_MAX_LENGTH } from "../../constants.js";
import { showNotificationBanner } from "../notifications.js";
import { state } from "../state/page-state.js";
import { fixTaskTitleGrammar, fixTaskTitlesGrammar } from "./task-ai.js";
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

function getTitleSnapshots(taskIds) {
  const tasksById = getTasksById();
  return [...new Set(taskIds)].flatMap((id) => {
    const title = tasksById.get(id)?.title;
    return typeof title === "string" && title.trim() ? [{ id, title }] : [];
  });
}

function getCurrentTitleUpdates(changes) {
  const tasksById = getTasksById();
  return changes.flatMap(({ id, expectedTitle, title }) => {
    const task = tasksById.get(id);
    return task?.title === expectedTitle && title && title !== expectedTitle ? [{ task, title }] : [];
  });
}

function showGrammarUndo(updates, bulk) {
  const restoreChanges = updates.map(({ task, title }) => ({ id: task.id, expectedTitle: title, title: task.title }));
  const count = updates.length;
  const message = bulk ? `Grammar fixed for ${count} task${count === 1 ? "" : "s"}` : undefined;
  showTaskTitleGrammarUndoBanner(async () => {
    const available = restoreChanges.filter(({ id }) => !pendingTaskIds.has(id));
    const restoreUpdates = getCurrentTitleUpdates(available);
    if (restoreUpdates.length) {await updateTaskTitles(restoreUpdates);}
  }, message);
}

export async function applyTaskTitleGrammarFix(taskIds, { bulk = false } = {}) {
  if (!isGrammarFixEnabled()) {return false;}
  const snapshots = getTitleSnapshots(taskIds);
  if (!snapshots.length || snapshots.some(({ id }) => pendingTaskIds.has(id))) {return false;}
  snapshots.forEach(({ id }) => pendingTaskIds.add(id));
  try {
    showGrammarStatus("Fixing grammar…");
    const titles = snapshots.map(({ title }) => title);
    const corrections = bulk ? await fixTaskTitlesGrammar(titles) : [await fixTaskTitleGrammar(titles[0])];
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
    showGrammarUndo(updates, bulk);
    return true;
  } catch (error) {
    console.warn("Failed to fix task title grammar.", error);
    showGrammarStatus("Could not fix grammar");
    return false;
  } finally {
    snapshots.forEach(({ id }) => pendingTaskIds.delete(id));
  }
}
