import { saveSettings, saveTasks } from "../data/db.js";
import {
  TASK_CACHE_UPDATED_EVENT,
  TASK_SCHEDULE_GROUP_MODE_SAME_DAY,
  editIconSvg,
  removeIconSvg
} from "./constants.js";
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

function setTaskBatchModalTitle(nodes, mode) {
  if (nodes.modalTitle) {
    nodes.modalTitle.textContent = mode === "edit" ? "Edit task batch" : "Add task batch";
  }
}

function openTaskBatchModal(nodes, mode = "add") {
  setTaskBatchModalTitle(nodes, mode);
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

function formatTaskBatchUsage(batch) {
  const count = Number(batch?.taskCount) || 0;
  if (count > 0) {
    return `${count} task${count === 1 ? "" : "s"}`;
  }
  return "Ready to assign";
}

function appendTaskBatchCardCopy(card, batch) {
  const copy = document.createElement("div");
  copy.className = "min-w-0 flex-1";
  copy.setAttribute("data-test-skedpal", "task-batch-card-copy");

  const name = document.createElement("p");
  name.className = "truncate text-sm font-semibold text-slate-100";
  name.setAttribute("data-test-skedpal", "task-batch-card-name");
  name.textContent = batch.name;

  const usage = document.createElement("p");
  usage.className = "text-xs text-slate-400";
  usage.setAttribute("data-test-skedpal", "task-batch-card-usage");
  usage.textContent = formatTaskBatchUsage(batch);

  copy.appendChild(name);
  copy.appendChild(usage);
  card.appendChild(copy);
}

function buildTaskBatchCardButton({ batch, action, testId, label, icon, className = "title-icon-btn" }) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.dataset[action] = batch.id;
  button.setAttribute("data-test-skedpal", testId);
  button.setAttribute("aria-label", label);
  button.innerHTML = icon;
  return button;
}

function buildTaskBatchCard(batch) {
  const card = document.createElement("div");
  card.className = "flex flex-wrap items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2";
  card.setAttribute("data-test-skedpal", "task-batch-card");
  appendTaskBatchCardCopy(card, batch);
  card.appendChild(buildTaskBatchCardButton({
    batch,
    action: "batchEdit",
    testId: "task-batch-edit",
    label: "Edit task batch",
    icon: editIconSvg
  }));
  card.appendChild(buildTaskBatchCardButton({
    batch,
    action: "batchDelete",
    testId: "task-batch-delete",
    label: "Delete task batch",
    icon: removeIconSvg,
    className: "title-icon-btn title-icon-btn--delete"
  }));
  return card;
}

export function renderTaskBatches() {
  const { list } = getTaskBatchNodes();
  if (!list) {return;}
  const batches = collectTaskBatches();
  list.innerHTML = "";
  if (!batches.length) {
    const empty = document.createElement("div");
    empty.className = "rounded-lg border border-dashed border-slate-700 bg-slate-950/40 px-3 py-3 text-sm text-slate-400";
    empty.setAttribute("data-test-skedpal", "task-batch-empty");
    empty.textContent = "No task batches yet.";
    list.appendChild(empty);
    return;
  }
  batches.forEach((batch) => list.appendChild(buildTaskBatchCard(batch)));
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
  { handleNewClick, handleCancelClick, handleModalClick, handleSubmit, handleListClick }
) {
  nodes.newBtn?.addEventListener("click", handleNewClick);
  nodes.closeButtons.forEach((button) => button.addEventListener("click", handleCancelClick));
  nodes.modal.addEventListener("click", handleModalClick);
  nodes.form.addEventListener("submit", handleSubmit);
  nodes.list.addEventListener("click", handleListClick);
  window.addEventListener?.(TASK_CACHE_UPDATED_EVENT, handleTaskBatchesTaskCacheUpdated);
  return () => {
    nodes.newBtn?.removeEventListener("click", handleNewClick);
    nodes.closeButtons.forEach((button) => button.removeEventListener("click", handleCancelClick));
    nodes.modal.removeEventListener("click", handleModalClick);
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
  const handleModalClick = function handleTaskBatchModalClick(event) {
    if (event.target === nodes.modal) {
      handleCancelClick();
    }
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
    handleModalClick,
    handleSubmit,
    handleListClick
  });
  updateTaskBatchesSettingsUi();
  return () => {
    cleanupListeners();
    cleanupKeyboardShortcuts();
  };
}
