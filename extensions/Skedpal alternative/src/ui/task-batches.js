import { saveSettings, saveTasks } from "../data/db.js";
import {
  TASK_CACHE_UPDATED_EVENT,
  TASK_SCHEDULE_GROUP_MODE_SAME_DAY,
  editIconSvg,
  removeIconSvg
} from "./constants.js";
import { buildIconButton } from "./icon-button.js";
import { initModalKeyboardShortcuts } from "./modal-keyboard.js";
import { state } from "./state/page-state.js";
import { uuid } from "./utils.js";

function getTaskBatchNodes() {
  const modal = document.getElementById("task-batch-modal");
  return {
    list: document.getElementById("task-batch-list"),
    modal,
    form: document.getElementById("task-batch-form"),
    modalTitle: document.getElementById("task-batch-modal-title"),
    idInput: document.getElementById("task-batch-id"),
    nameInput: document.getElementById("task-batch-name"),
    saveBtn: document.getElementById("task-batch-save"),
    closeButtons: modal ? [...modal.querySelectorAll("[data-task-batch-modal-close]")] : [],
    newBtn: document.getElementById("task-batch-new")
  };
}

export function normalizeTaskBatches(batches = []) {
  return (Array.isArray(batches) ? batches : [])
    .map((batch) => ({
      id: String(batch?.id || "").trim(),
      name: String(batch?.name || "").trim()
    }))
    .filter((batch) => batch.id && batch.name);
}

function getSavedTaskBatches(settings = state.settingsCache) {
  return normalizeTaskBatches(settings?.taskBatches);
}

export function collectTaskBatches(tasks = state.tasksCache, settings = state.settingsCache) {
  const batchesById = new Map();
  getSavedTaskBatches(settings).forEach((batch) => {
    batchesById.set(batch.id, {
      ...batch,
      taskCount: 0,
      saved: true
    });
  });
  (Array.isArray(tasks) ? tasks : []).forEach((task) => {
    const id = String(task?.scheduleGroupId || "").trim();
    const name = String(task?.scheduleGroupName || "").trim();
    if (!id || !name || task?.deleted) {return;}
    const existing = batchesById.get(id);
    if (existing) {
      existing.taskCount += 1;
      return;
    }
    batchesById.set(id, {
      id,
      name,
      taskCount: 1,
      saved: false
    });
  });
  return [...batchesById.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function openTaskBatchModal(nodes, mode = "add") {
  const editing = mode === "edit";
  if (nodes.modalTitle) {
    nodes.modalTitle.textContent = editing ? "Edit task batch" : "Add task batch";
  }
  if (nodes.saveBtn) {
    nodes.saveBtn.textContent = editing ? "Save changes" : "Create batch";
  }
  nodes.modal?.classList.remove("hidden");
  nodes.modal?.removeAttribute("hidden");
  nodes.modal?.setAttribute("aria-hidden", "false");
  document.body?.classList?.add("modal-open");
  nodes.nameInput?.focus();
}

function closeTaskBatchModal(nodes) {
  nodes.modal?.classList.add("hidden");
  nodes.modal?.setAttribute("aria-hidden", "true");
  document.body?.classList?.remove("modal-open");
}

function resetTaskBatchForm(nodes) {
  if (nodes.idInput) {nodes.idInput.value = "";}
  if (nodes.nameInput) {nodes.nameInput.value = "";}
}

function setTaskBatchFormValues(nodes, batch) {
  if (nodes.idInput) {nodes.idInput.value = batch?.id || "";}
  if (nodes.nameInput) {nodes.nameInput.value = batch?.name || "";}
}

function buildTaskBatchRow(batch) {
  const row = document.createElement("li");
  row.className = "settings-list-row";
  row.setAttribute("data-test-skedpal", "task-batch-card");
  const name = document.createElement("span");
  name.className = "settings-list-name";
  name.setAttribute("data-test-skedpal", "task-batch-card-name");
  name.textContent = batch.name;
  row.appendChild(name);

  const usage = document.createElement("span");
  usage.className = "settings-list-meta";
  usage.setAttribute("data-test-skedpal", "task-batch-card-usage");
  usage.textContent = `${batch.taskCount} ${batch.taskCount === 1 ? "task" : "tasks"}`;
  row.appendChild(usage);
  row.appendChild(buildIconButton({
    className: "settings-list-action",
    iconSvg: editIconSvg,
    dataset: { batchEdit: batch.id },
    testId: "task-batch-edit",
    iconTestId: "task-batch-edit-icon",
    labelTestId: "task-batch-edit-label",
    label: `Edit batch ${batch.name}`
  }));
  row.appendChild(buildIconButton({
    className: "settings-list-action settings-list-action--danger",
    iconSvg: removeIconSvg,
    dataset: { batchDelete: batch.id },
    testId: "task-batch-delete",
    iconTestId: "task-batch-delete-icon",
    labelTestId: "task-batch-delete-label",
    label: `Delete batch ${batch.name}`
  }));
  return row;
}

export function renderTaskBatches() {
  const { list } = getTaskBatchNodes();
  if (!list) {return;}
  const batches = collectTaskBatches();
  list.innerHTML = "";
  if (!batches.length) {
    const empty = document.createElement("li");
    empty.className = "settings-list-empty";
    empty.setAttribute("data-test-skedpal", "task-batch-empty");
    empty.textContent = "No task batches yet.";
    list.appendChild(empty);
    return;
  }
  batches.forEach((batch) => list.appendChild(buildTaskBatchRow(batch)));
}

export function updateTaskBatchesSettingsUi() {
  renderTaskBatches();
}

async function persistTaskBatches(batches, persistSettings) {
  const normalizedBatches = normalizeTaskBatches(batches);
  state.settingsCache = { ...state.settingsCache, taskBatches: normalizedBatches };
  if (typeof persistSettings === "function") {
    await persistSettings({ taskBatches: normalizedBatches });
  } else {
    await saveSettings(state.settingsCache);
  }
  updateTaskBatchesSettingsUi();
}

function readTaskBatchForm(nodes) {
  return {
    id: nodes.idInput?.value || `schedule-group-${uuid()}`,
    name: nodes.nameInput?.value || ""
  };
}

function getTasksInBatch(batchId, tasks = state.tasksCache) {
  const id = String(batchId || "").trim();
  if (!id) {return [];}
  return (Array.isArray(tasks) ? tasks : [])
    .filter((task) => String(task?.scheduleGroupId || "").trim() === id);
}

function buildTaskBatchRenameUpdates(batchId, batchName) {
  const name = String(batchName || "").trim();
  if (!name) {return [];}
  return getTasksInBatch(batchId).map((task) => ({
    ...task,
    scheduleGroupName: name,
    scheduleGroupMode: task.scheduleGroupMode || TASK_SCHEDULE_GROUP_MODE_SAME_DAY
  }));
}

function buildTaskBatchDeleteUpdates(batchId) {
  return getTasksInBatch(batchId).map((task) => ({
    ...task,
    scheduleGroupId: "",
    scheduleGroupName: "",
    scheduleGroupMode: ""
  }));
}

function mergeTaskUpdatesIntoCache(updates = []) {
  const updateById = new Map(updates.filter((task) => task?.id).map((task) => [task.id, task]));
  if (!updateById.size) {return;}
  state.tasksCache = (Array.isArray(state.tasksCache) ? state.tasksCache : [])
    .map((task) => updateById.get(task.id) || task);
}

async function persistTaskUpdates(updates = [], saveTasksFn = saveTasks, loadTasksFn = null) {
  const validUpdates = updates.filter((task) => task?.id);
  if (!validUpdates.length) {return;}
  await saveTasksFn(validUpdates);
  mergeTaskUpdatesIntoCache(validUpdates);
  if (typeof loadTasksFn === "function") {
    await loadTasksFn();
  }
}

async function resolveLoadTasksFn(explicitLoadTasksFn) {
  if (typeof explicitLoadTasksFn === "function") {return explicitLoadTasksFn;}
  return (await import("./tasks/tasks-actions.js")).loadTasks;
}

function confirmTaskBatchDelete(batchName) {
  if (typeof window === "undefined") {return true;}
  return window.confirm(`Delete task batch "${batchName}"? Assigned tasks will be removed from this batch.`);
}

function handleTaskBatchesTaskCacheUpdated() {
  updateTaskBatchesSettingsUi();
}

function registerTaskBatchSettingsListeners(
  nodes,
  { handleNewClick, handleCancelClick, handleSubmit, handleListClick }
) {
  nodes.newBtn?.addEventListener("click", handleNewClick);
  nodes.closeButtons.forEach((button) => button.addEventListener("click", handleCancelClick));
  nodes.form.addEventListener("submit", handleSubmit);
  nodes.list.addEventListener("click", handleListClick);
  window.addEventListener?.(TASK_CACHE_UPDATED_EVENT, handleTaskBatchesTaskCacheUpdated);
  return () => {
    nodes.newBtn?.removeEventListener("click", handleNewClick);
    nodes.closeButtons.forEach((button) => button.removeEventListener("click", handleCancelClick));
    nodes.form.removeEventListener("submit", handleSubmit);
    nodes.list.removeEventListener("click", handleListClick);
    window.removeEventListener?.(TASK_CACHE_UPDATED_EVENT, handleTaskBatchesTaskCacheUpdated);
  };
}

export function initTaskBatchesSettings(persistSettings, options = {}) {
  const nodes = getTaskBatchNodes();
  if (!nodes.list || !nodes.form || !nodes.modal) {return () => {};}
  const saveTasksFn = options.saveTasksFn || saveTasks;
  const loadTasksFn = options.loadTasksFn;
  const handleNewClick = function handleTaskBatchNewClick() {
    resetTaskBatchForm(nodes);
    openTaskBatchModal(nodes, "add");
  };
  const handleCancelClick = function handleTaskBatchCancelClick() {
    resetTaskBatchForm(nodes);
    closeTaskBatchModal(nodes);
  };
  const handleSubmit = function handleTaskBatchSubmit(event) {
    event.preventDefault();
    const batch = readTaskBatchForm(nodes);
    if (!batch.name) {nodes.nameInput?.focus(); return;}
    const batches = getSavedTaskBatches();
    const index = batches.findIndex((entry) => entry.id === batch.id);
    const nextBatches = index >= 0
      ? batches.map((entry) => (entry.id === batch.id ? batch : entry))
      : [...batches, batch];
    void (async () => {
      await persistTaskBatches(nextBatches, persistSettings);
      const updates = buildTaskBatchRenameUpdates(batch.id, batch.name);
      await persistTaskUpdates(updates, saveTasksFn, await resolveLoadTasksFn(loadTasksFn));
      resetTaskBatchForm(nodes);
      closeTaskBatchModal(nodes);
      updateTaskBatchesSettingsUi();
    })().catch((error) => console.warn("Failed to save task batch.", error));
  };
  const handleListClick = function handleTaskBatchListClick(event) {
    const target = event.target;
    const editId = target?.closest?.("[data-batch-edit]")?.dataset?.batchEdit || "";
    const deleteId = target?.closest?.("[data-batch-delete]")?.dataset?.batchDelete || "";
    const batches = collectTaskBatches();
    if (editId) {
      const batch = batches.find((entry) => entry.id === editId);
      if (batch) {
        setTaskBatchFormValues(nodes, batch);
        openTaskBatchModal(nodes, "edit");
      }
      return;
    }
    if (!deleteId) {return;}
    const batch = batches.find((entry) => entry.id === deleteId);
    if (!batch || !confirmTaskBatchDelete(batch.name)) {return;}
    void (async () => {
      await persistTaskBatches(getSavedTaskBatches().filter((entry) => entry.id !== deleteId), persistSettings);
      const updates = buildTaskBatchDeleteUpdates(deleteId);
      await persistTaskUpdates(updates, saveTasksFn, await resolveLoadTasksFn(loadTasksFn));
      updateTaskBatchesSettingsUi();
    })().catch((error) => console.warn("Failed to delete task batch.", error));
  };
  const cleanupKeyboardShortcuts = initModalKeyboardShortcuts([
    {
      getModal: () => nodes.modal,
      onClose: handleCancelClick
    }
  ]);
  const cleanupListeners = registerTaskBatchSettingsListeners(nodes, {
    handleNewClick,
    handleCancelClick,
    handleSubmit,
    handleListClick
  });
  updateTaskBatchesSettingsUi();
  return () => {
    cleanupListeners();
    cleanupKeyboardShortcuts();
  };
}
