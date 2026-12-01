import { Sortable } from "../../../vendor/sortable.esm.js";
import { saveTaskOrders } from "../../data/task-orders.js";
import {
  SUBTASK_SCHEDULE_SEQUENTIAL,
  SUBTASK_SCHEDULE_SEQUENTIAL_SINGLE,
  TASK_KEYBOARD_REORDER_REFRESH_DELAY_MS,
  domRefs
} from "../constants.js";
import { debounce } from "../debounce.js";
import { state } from "../state/page-state.js";
import { getTaskAndDescendants, isStartFromNotToday } from "../utils.js";
import { moveRenderedTaskBranch } from "./task-keyboard-reorder-dom.js";
import { computeAdjacentTaskReorderPlan } from "./task-reorder-scoped.js";
import { getSelectedTaskCards } from "./task-selection-utils.js";
import { emitTaskCacheUpdated, renderTimeMapsAndTasks } from "./task-view-refresh.js";
import { markTasksViewNeedsRender, syncRenderedTasksViewSignature } from "./task-view-signature.js";

let pendingSave = null;
let pointerSaves = 0;

function isTaskPointerReorderActive() {
  return Boolean(pointerSaves || state.draggingTaskId || Sortable.dragged?.dataset?.taskId);
}

const refreshTaskOrderViews = debounce(() => {
  if (!state.tasksViewNeedsRender) {return;}
  if (isTaskPointerReorderActive()) {
    refreshTaskOrderViews();
    return;
  }
  renderTimeMapsAndTasks(state.tasksTimeMapsCache);
}, TASK_KEYBOARD_REORDER_REFRESH_DELAY_MS);

async function reloadSavedTasks() {
  const { loadTasks } = await import("./tasks-actions.js");
  await loadTasks();
}

function getSingleSelectedListCard() {
  if (domRefs.appShell?.dataset?.activeView !== "tasks" || isTaskPointerReorderActive() || pendingSave?.recovering) {
    return null;
  }
  const cards = getSelectedTaskCards();
  return cards.length === 1 && domRefs.taskList?.contains(cards[0]) ? cards[0] : null;
}

function needsSequentialReorderRefresh(tasks, parentId) {
  if (!parentId) {return false;}
  const parentsById = new Map(tasks.map((task) => [task.id, task]));
  const visited = new Set();
  let sequentialAncestorId = "";
  for (let id = parentId; id && !visited.has(id); id = parentsById.get(id)?.subtaskParentId) {
    const mode = parentsById.get(id)?.subtaskScheduleMode;
    if (mode === SUBTASK_SCHEDULE_SEQUENTIAL_SINGLE) {return true;}
    if (mode === SUBTASK_SCHEDULE_SEQUENTIAL) {sequentialAncestorId = id;}
    visited.add(id);
  }
  if (!sequentialAncestorId) {return false;}
  const now = new Date();
  return getTaskAndDescendants(sequentialAncestorId, tasks).some((task) =>
    !task.completed && isStartFromNotToday(task.startFrom, now)
  );
}

function applyTaskOrderToCache(updates) {
  const orderById = new Map(updates.map(({ id, order }) => [id, order]));
  state.tasksCache = state.tasksCache.map((task) => {
    // Existing cards and deferred rows can still hold references to these tasks.
    if (orderById.has(task.id)) {task.order = orderById.get(task.id);}
    return task;
  });
}

async function flushTaskOrders(batch, save, reload) {
  try {
    while (batch.updates.size) {
      const updates = Array.from(batch.updates.values());
      batch.updates.clear();
      await save(updates);
    }
    emitTaskCacheUpdated();
    return true;
  } catch (error) {
    batch.recovering = true;
    refreshTaskOrderViews.cancel();
    console.error("Could not save task order", error);
    await reload().catch((reloadError) => console.error("Could not reload saved task order", reloadError));
    return false;
  } finally {
    pendingSave = null;
  }
}

function queueTaskOrderSave(updates, save, reload) {
  if (pendingSave) {
    updates.forEach((task) => pendingSave.updates.set(task.id, task));
    return pendingSave.promise;
  }
  const batch = { updates: new Map(updates.map((task) => [task.id, task])), recovering: false };
  pendingSave = batch;
  batch.promise = Promise.resolve().then(() => flushTaskOrders(batch, save, reload));
  return batch.promise;
}

export async function saveTaskPointerOrder(save) {
  pointerSaves += 1;
  try {
    if (pendingSave && !(await pendingSave.promise)) {
      throw new Error("Previous keyboard reorder could not be saved");
    }
    await save();
  } finally {
    pointerSaves -= 1;
  }
}

export function queueSelectedTaskReorder(moveUp, { save = saveTaskOrders, reload = reloadSavedTasks } = {}) {
  const card = getSingleSelectedListCard();
  if (!card) {return null;}
  const taskId = card.dataset.taskId;
  const isZoomed = state.zoomFilter?.type === "task";
  if (isZoomed && state.zoomFilter.taskId === taskId) {return null;}
  const plan = computeAdjacentTaskReorderPlan(state.tasksCache, taskId, moveUp, { groupFutureStarts: !isZoomed });
  if (!plan?.updates.length) {return Promise.resolve();}

  const moved = moveRenderedTaskBranch(card, plan, moveUp, state.tasksCache, isZoomed);
  applyTaskOrderToCache(plan.updates);
  if (!moved || state.tasksViewNeedsRender || needsSequentialReorderRefresh(state.tasksCache, plan.parentId)) {
    markTasksViewNeedsRender();
    refreshTaskOrderViews();
  } else {
    syncRenderedTasksViewSignature();
  }
  return queueTaskOrderSave(plan.updates, save, reload);
}
