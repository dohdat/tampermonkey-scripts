import { saveTask } from "../../data/db.js";
import { MS_PER_DAY, MS_PER_SECOND, REMINDER_DAY_OPTIONS, REMINDER_PANEL_FOCUS_DELAY_MS, REMINDER_CADENCE_REPEAT, SORT_AFTER, SORT_BEFORE, domRefs } from "../constants.js";
import { state } from "../state/page-state.js";
import { showNotificationBanner, hideNotificationBanner, showUndoBanner, syncNotificationToggleState } from "../notifications.js";
import { normalizeReminders, buildReminderTaskUpdates, removeReminderEntry, resolveReminderOnDismiss } from "./task-reminders-helpers.js";
import { buildPendingReminderEntries } from "./task-reminder-preview.js";
import { buildExistingReminderRow, buildPendingReminderRow } from "./task-reminder-modal-rows.js";
import { applyReminderPanelPosition, resetReminderPanelPosition, resolveReminderAnchorFromEvent } from "./task-reminder-modal-position.js";
import { shouldEnableReminderAddButton, shouldEnableReminderSaveButton } from "./task-reminder-modal-state.js";
import { formatReminderBannerMessage, getOverdueReminderCounts, getReminderCountTotal } from "./task-reminder-notification-summary.js";
import { initModalKeyboardShortcuts } from "../modal-keyboard.js";

const SECONDS_PER_DAY = MS_PER_DAY / MS_PER_SECOND;
const reminderDayButtons = new Map();
const selectedDays = new Set();
const selectedRepeatDays = new Set();
let reminderTargetIds = [];
let reminderModalCleanup = null;
let reminderAnchor = null;
let reminderZoomCleanup = null;
let reminderZoomTarget = null;
let reminderModalPersistenceOverrides = null;
const REMINDER_MODAL_DEFAULT_TITLE = "Remind me";
const REMINDER_MODAL_DEFAULT_SUBTITLE = "Choose a quick reminder or add one-time and repeating reminders.";
const REMINDER_MODAL_DEFAULT_SAVE_LABEL = "Save reminders";

function syncReminderAddButtons() {
  const { taskReminderCustomInput, taskReminderCustomAdd, taskReminderRepeatInput, taskReminderRepeatAdd } = domRefs;
  if (taskReminderCustomAdd) {
    taskReminderCustomAdd.disabled = !shouldEnableReminderAddButton(taskReminderCustomInput);
  }
  if (taskReminderRepeatAdd) {
    taskReminderRepeatAdd.disabled = !shouldEnableReminderAddButton(taskReminderRepeatInput);
  }
}

function syncReminderSaveButton() {
  const { taskReminderSaveBtn } = domRefs;
  if (!taskReminderSaveBtn) {return;}
  const targetIds = getReminderTargetIds();
  const targetTasks = getReminderTargetTasks();
  if (!targetIds.length || !targetTasks.length) {
    taskReminderSaveBtn.disabled = true;
    return;
  }
  taskReminderSaveBtn.disabled = !shouldEnableReminderSaveButton(
    state.tasksCache,
    targetIds,
    selectedDays,
    selectedRepeatDays
  );
}

async function reloadTasks() { const { loadTasks } = await import("./tasks-actions.js"); return loadTasks(); }

function resolveReminderPersistenceDependencies(options = {}) {
  return {
    nowFn: typeof options.nowFn === "function" ? options.nowFn : () => new Date(),
    reloadTasksFn: typeof options.reloadTasksFn === "function" ? options.reloadTasksFn : reloadTasks,
    saveTaskFn: typeof options.saveTaskFn === "function" ? options.saveTaskFn : saveTask,
    showUndoBannerFn:
      typeof options.showUndoBannerFn === "function" ? options.showUndoBannerFn : showUndoBanner
  };
}

function getReminderModalPersistenceDependencies() { return resolveReminderPersistenceDependencies(reminderModalPersistenceOverrides || {}); }

export function getOverdueReminders(task, now = new Date()) {
  if (task?.completed) {return [];}
  const reminders = normalizeReminders(task?.reminders || []);
  const nowTime = now instanceof Date ? now.getTime() : new Date(now).getTime();
  if (!Number.isFinite(nowTime)) {return [];}
  return reminders.filter((entry) => {
    if (entry.dismissedAt) {return false;}
    const remindTime = new Date(entry.remindAt).getTime();
    return Number.isFinite(remindTime) && remindTime <= nowTime;
  });
}

export function renderTaskReminderBadge(tasks = state.tasksCache) {
  const { taskReminderBadge } = domRefs;
  const reminderCounts = getOverdueReminderCounts(tasks, getOverdueReminders);
  const overdueCount = getReminderCountTotal(reminderCounts);
  state.reminderBannerCount = overdueCount;
  if (taskReminderBadge) {
    taskReminderBadge.textContent = "";
    taskReminderBadge.classList.add("hidden");
  }
  suppressAutomaticReminderBanner(overdueCount);
}

function findOverdueReminderTarget(tasks = []) {
  let bestTime = null;
  let bestTask = null;
  (tasks || []).forEach((task) => {
    const overdue = getOverdueReminders(task);
    overdue.forEach((entry) => {
      const time = Date.parse(entry.remindAt);
      if (!Number.isFinite(time)) {return;}
      if (bestTime === null || time < bestTime) {
        bestTime = time;
        bestTask = task;
      }
    });
  });
  if (!bestTask) {return null;}
  return {
    taskId: bestTask.id || "",
    sectionId: bestTask.section || "",
    subsectionId: bestTask.subsection || ""
  };
}

function getReminderBannerNodes() {
  return {
    banner: domRefs.notificationBanner,
    message: domRefs.notificationMessage,
    zoomButton: domRefs.notificationZoomButton,
    undoButton: domRefs.notificationUndoButton,
    closeButton: domRefs.notificationCloseButton
  };
}

function resetReminderBannerState() { state.reminderBannerActive = false; state.reminderBannerCount = 0; state.reminderBannerDismissedCount = 0; }

function clearReminderZoomAction() {
  if (typeof reminderZoomCleanup === "function") {
    reminderZoomCleanup();
  }
  reminderZoomCleanup = null;
  reminderZoomTarget = null;
  const { notificationZoomButton } = domRefs;
  if (!notificationZoomButton) {return;}
  notificationZoomButton.classList.add("hidden");
}

function hideReminderBanner() {
  if (!state.reminderBannerActive) {
    syncNotificationToggleState();
    return;
  }
  resetReminderBannerState();
  clearReminderZoomAction();
  hideNotificationBanner();
}

function suppressAutomaticReminderBanner(overdueCount) {
  if (state.reminderBannerActive) {
    state.reminderBannerActive = false;
    clearReminderZoomAction();
    hideNotificationBanner();
  } else {
    clearReminderZoomAction();
  }
  if (overdueCount <= 0) { state.reminderBannerDismissedCount = 0; }
  state.reminderBannerCount = overdueCount;
  syncNotificationToggleState();
}

function shouldShowReminderBanner(overdueCount, bannerVisible) {
  if (overdueCount <= 0) {return false;}
  if (bannerVisible && !state.reminderBannerActive) {return false;}
  if (state.reminderBannerDismissedCount === overdueCount && !state.reminderBannerActive) {
    return false;
  }
  return true;
}

function dismissReminderBanner(overdueCount) {
  state.reminderBannerDismissedCount = overdueCount;
  state.reminderBannerActive = false;
  clearReminderZoomAction();
  hideNotificationBanner();
}

function showReminderBanner(overdueCount, nodes, zoomTarget, message) {
  const suffix = overdueCount === 1 ? "" : "s";
  showNotificationBanner(message || `${overdueCount} overdue reminder${suffix}`);
  state.reminderBannerActive = true;
  state.reminderBannerCount = overdueCount;
  if (nodes.undoButton) {
    nodes.undoButton.classList.add("hidden");
  }
  if (nodes.closeButton) {
    nodes.closeButton.onclick = () => {
      dismissReminderBanner(overdueCount);
    };
  }
  setReminderZoomAction(nodes.zoomButton, zoomTarget);
  syncNotificationToggleState();
}

function renderReminderBanner(overdueCount, zoomTarget, { force = false, message = "" } = {}) {
  const nodes = getReminderBannerNodes();
  if (!nodes.banner || !nodes.message) {return false;}
  if (overdueCount <= 0) {
    hideReminderBanner();
    return false;
  }
  const bannerVisible = !nodes.banner.classList.contains("hidden");
  if (!force && !shouldShowReminderBanner(overdueCount, bannerVisible)) {
    clearReminderZoomAction();
    syncNotificationToggleState();
    return false;
  }
  showReminderBanner(overdueCount, nodes, zoomTarget, message);
  return true;
}

export function openReminderNotifications({ force = false } = {}) {
  const reminderCounts = getOverdueReminderCounts(state.tasksCache, getOverdueReminders);
  const overdueCount = getReminderCountTotal(reminderCounts);
  state.reminderBannerCount = overdueCount;
  const zoomTarget = overdueCount > 0 ? findOverdueReminderTarget(state.tasksCache) : null;
  return renderReminderBanner(overdueCount, zoomTarget, { force, message: formatReminderBannerMessage(reminderCounts) });
}

function setReminderZoomAction(button, target) {
  clearReminderZoomAction();
  if (!button || !target?.taskId) {return;}
  reminderZoomTarget = target;
  button.classList.remove("hidden");
  button.addEventListener("click", handleReminderZoomClick);
  reminderZoomCleanup = () => {
    button.removeEventListener("click", handleReminderZoomClick);
  };
}

async function handleReminderZoomClick() {
  if (!reminderZoomTarget?.taskId) {return;}
  const { setZoomFilter } = await import("../navigation.js");
  setZoomFilter({
    type: "task",
    taskId: reminderZoomTarget.taskId,
    sectionId: reminderZoomTarget.sectionId || "",
    subsectionId: reminderZoomTarget.subsectionId || ""
  });
}

function getSecondsAsDays(seconds) { const value = Number(seconds); return Number.isFinite(value) && value > 0 ? value / SECONDS_PER_DAY : null; }

function ensureReminderButtons() {
  const { taskReminderDays } = domRefs;
  if (!taskReminderDays || reminderDayButtons.size) {return;}
  taskReminderDays.innerHTML = "";
  REMINDER_DAY_OPTIONS.forEach((days) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.reminderDay = String(days);
    btn.className =
      "reminder-day-btn rounded-full border-slate-700 bg-slate-900/60 px-3 py-1 text-xs font-semibold text-slate-200 hover:border-lime-400";
    btn.textContent = `${days} day${days === 1 ? "" : "s"}`;
    btn.setAttribute("data-test-skedpal", "task-reminder-day-option");
    taskReminderDays.appendChild(btn);
    reminderDayButtons.set(days, btn);
  });
}

function syncSelectedDayButtons() {
  reminderDayButtons.forEach((btn, day) => {
    const active = selectedDays.has(day);
    btn.classList.toggle("border-lime-400", active);
    btn.classList.toggle("bg-lime-400/10", active);
    btn.classList.toggle("text-lime-300", active);
  });
}

function renderExistingReminders(task) {
  const { taskReminderExistingWrap, taskReminderExistingList, taskReminderExistingEmpty } = domRefs;
  if (!taskReminderExistingWrap || !taskReminderExistingList || !taskReminderExistingEmpty) {return;}
  const { reminders, pendingEntries } = buildPendingReminderEntries(
    task,
    selectedDays,
    selectedRepeatDays,
    getReminderTimeMapContext()
  );
  reminders.sort((a, b) => {
    const aDismissed = Boolean(a.dismissedAt);
    const bDismissed = Boolean(b.dismissedAt);
    if (aDismissed !== bDismissed) {return aDismissed ? SORT_AFTER : SORT_BEFORE;}
    const aTime = new Date(a.remindAt).getTime();
    const bTime = new Date(b.remindAt).getTime();
    if (Number.isFinite(aTime) && Number.isFinite(bTime) && aTime !== bTime) {
      return aTime - bTime;
    }
    return a.days - b.days;
  });
  taskReminderExistingList.innerHTML = "";
  taskReminderExistingEmpty.classList.add("hidden");
  reminders.forEach((entry) => {
    taskReminderExistingList.appendChild(buildExistingReminderRow(entry));
  });
  pendingEntries.forEach((entry) => {
    taskReminderExistingList.appendChild(buildPendingReminderRow(entry));
  });
  const hasRows = Boolean(reminders.length || pendingEntries.length);
  taskReminderExistingList.classList.toggle("hidden", !hasRows);
  taskReminderExistingEmpty.classList.toggle("hidden", hasRows);
}

function resetReminderSelection() {
  selectedDays.clear();
  selectedRepeatDays.clear();
  syncSelectedDayButtons();
}

function setReminderTargetIds(taskIds = []) { reminderTargetIds = [...new Set((taskIds || []).filter(Boolean))]; }
function getReminderTargetIds() { return Array.isArray(reminderTargetIds) ? reminderTargetIds.filter(Boolean) : []; } function isBulkReminderMode() { return getReminderTargetIds().length > 1; } function getPrimaryReminderTargetId() { return getReminderTargetIds()[0] || ""; }

function setReminderModalCopy({
  title = REMINDER_MODAL_DEFAULT_TITLE,
  subtitle = REMINDER_MODAL_DEFAULT_SUBTITLE,
  saveLabel = REMINDER_MODAL_DEFAULT_SAVE_LABEL
} = {}) {
  if (domRefs.taskReminderTitle) {domRefs.taskReminderTitle.textContent = title;}
  if (domRefs.taskReminderSubtitle) {domRefs.taskReminderSubtitle.textContent = subtitle;}
  if (domRefs.taskReminderSaveBtn) {domRefs.taskReminderSaveBtn.textContent = saveLabel;}
}

function getReminderTargetTasks() { const targetIds = new Set(getReminderTargetIds()); return targetIds.size ? (state.tasksCache || []).filter((entry) => targetIds.has(entry.id)) : []; }

function getReminderTimeMapContext(extra = {}) {
  return {
    timeMaps: state.tasksTimeMapsCache || [],
    settings: state.settingsCache || {},
    ...extra
  };
}

function renderBulkReminderPreview(tasks) {
  const { taskReminderExistingWrap, taskReminderExistingList, taskReminderExistingEmpty } = domRefs;
  if (!taskReminderExistingWrap || !taskReminderExistingList || !taskReminderExistingEmpty) {return;}
  const { pendingEntries } = buildPendingReminderEntries(
    { reminders: [] },
    selectedDays,
    selectedRepeatDays,
    getReminderTimeMapContext()
  );
  taskReminderExistingWrap.classList.remove("hidden");
  taskReminderExistingList.innerHTML = "";
  pendingEntries.forEach((entry) => taskReminderExistingList.appendChild(buildPendingReminderRow(entry)));
  const hasRows = pendingEntries.length > 0;
  taskReminderExistingList.classList.toggle("hidden", !hasRows);
  taskReminderExistingEmpty.textContent = hasRows
    ? ""
    : `Add reminders to apply them to ${tasks.length} selected task${tasks.length === 1 ? "" : "s"}. Existing reminders stay unchanged.`;
  taskReminderExistingEmpty.classList.toggle("hidden", hasRows);
}

function refreshReminderPreview() {
  const tasks = getReminderTargetTasks();
  if (!tasks.length) {
    syncReminderSaveButton();
    return;
  }
  if (isBulkReminderMode()) {
    renderBulkReminderPreview(tasks);
    syncReminderSaveButton();
    return;
  }
  renderExistingReminders(tasks[0]);
  syncReminderSaveButton();
}

function closeTaskReminderModal() {
  const { taskReminderModal } = domRefs;
  if (taskReminderModal) {taskReminderModal.classList.add("hidden");}
  document.body.classList.remove("modal-open");
  setReminderTargetIds([]);
  reminderAnchor = null;
  resetReminderPanelPosition();
  resetReminderSelection();
  setReminderModalCopy();
  syncReminderAddButtons();
  syncReminderSaveButton();
}

function openReminderModalWithTargets(taskIds, options = {}) {
  const {
    taskReminderModal,
    taskReminderCustomInput,
    taskReminderRepeatInput
  } = domRefs;
  if (!taskReminderModal) {return false;}
  const targets = [...new Set((taskIds || []).filter(Boolean))];
  const tasks = (state.tasksCache || []).filter((entry) => targets.includes(entry.id));
  if (!tasks.length) {return false;}
  setReminderTargetIds(tasks.map((task) => task.id));
  reminderAnchor = resolveReminderAnchorFromEvent(options.event);
  ensureReminderButtons();
  resetReminderSelection();
  if (tasks.length > 1) {
    setReminderModalCopy({
      title: "Add reminders",
      subtitle: `Applies new reminders to ${tasks.length} selected tasks. Existing reminders stay unchanged.`,
      saveLabel: "Add reminders"
    });
    renderBulkReminderPreview(tasks);
  } else {
    setReminderModalCopy();
    renderExistingReminders(tasks[0]);
  }
  if (taskReminderCustomInput) {taskReminderCustomInput.value = "";}
  if (taskReminderRepeatInput) {taskReminderRepeatInput.value = "";}
  syncReminderAddButtons();
  syncReminderSaveButton();
  taskReminderModal.classList.remove("hidden");
  document.body.classList.add("modal-open");
  resetReminderPanelPosition();
  requestAnimationFrame(() => {
    applyReminderPanelPosition(reminderAnchor);
  });
  setTimeout(() => {
    if (typeof taskReminderRepeatInput?.focus === "function") {
      taskReminderRepeatInput.focus();
      return;
    }
    taskReminderCustomInput?.focus?.();
  }, REMINDER_PANEL_FOCUS_DELAY_MS);
  return true;
}

export function openTaskReminderModal(taskId, options = {}) { return openReminderModalWithTargets([taskId], options); }

export function openBulkTaskReminderModal(taskIds, options = {}) { return openReminderModalWithTargets(taskIds, options); }

function handleReminderOverlayClick(event) { if (event.target === domRefs.taskReminderModal) {closeTaskReminderModal();} }

function handleReminderDayClick(event) {
  const btn = event.target.closest("[data-reminder-day], [data-reminder-seconds]");
  if (!btn) {return;}
  const seconds = btn.dataset.reminderSeconds;
  const day = seconds ? getSecondsAsDays(seconds) : Number(btn.dataset.reminderDay);
  if (!Number.isFinite(day) || day <= 0) {return;}
  if (selectedDays.has(day)) {
    selectedDays.delete(day);
  } else {
    selectedDays.add(day);
  }
  syncSelectedDayButtons();
  refreshReminderPreview();
}

function handleReminderCustomAdd() {
  const { taskReminderCustomInput } = domRefs;
  if (!taskReminderCustomInput) {return;}
  const day = Number(taskReminderCustomInput.value);
  if (!Number.isFinite(day) || day <= 0) {return;}
  selectedDays.add(day);
  taskReminderCustomInput.value = "";
  syncReminderAddButtons();
  syncSelectedDayButtons();
  refreshReminderPreview();
}

function handleReminderRepeatAdd() {
  const { taskReminderRepeatInput } = domRefs;
  if (!taskReminderRepeatInput) {return;}
  const day = Number(taskReminderRepeatInput.value);
  if (!Number.isFinite(day) || day <= 0) {return;}
  selectedRepeatDays.add(day);
  taskReminderRepeatInput.value = "";
  syncReminderAddButtons();
  refreshReminderPreview();
}

function handleReminderInputChange() { syncReminderAddButtons(); syncReminderSaveButton(); }

function removePendingReminderSelection(button) {
  const pendingDay = Number(button?.dataset?.reminderPendingDay);
  if (!Number.isFinite(pendingDay) || pendingDay <= 0) {return false;}
  const cadence = button.dataset.reminderPendingCadence || "";
  if (cadence === REMINDER_CADENCE_REPEAT) {
    return selectedRepeatDays.delete(pendingDay);
  }
  const removed = selectedDays.delete(pendingDay);
  if (removed) {
    syncSelectedDayButtons();
  }
  return removed;
}

async function removeSavedReminder(taskId, reminderId) {
  const { reloadTasksFn, saveTaskFn } = getReminderModalPersistenceDependencies();
  if (!taskId || !reminderId) {return;}
  const task = state.tasksCache.find((entry) => entry.id === taskId);
  if (!task) {return;}
  const { reminders, removed } = removeReminderEntry(task.reminders || [], reminderId);
  if (!removed) {return;}
  await saveTaskFn({ ...task, reminders });
  await reloadTasksFn();
  const updatedTask = state.tasksCache.find((entry) => entry.id === taskId);
  renderExistingReminders(updatedTask);
}

async function handleReminderRemoveClick(event) {
  const btn = event.target.closest("[data-reminder-remove-id]");
  const pendingBtn = event.target.closest("[data-reminder-pending-day]");
  if (pendingBtn) {
    if (removePendingReminderSelection(pendingBtn)) {
      refreshReminderPreview();
    }
    return;
  }
  const targetId = getPrimaryReminderTargetId();
  if (!btn || !targetId || isBulkReminderMode()) {return;}
  const reminderId = btn.dataset.reminderRemoveId || "";
  await removeSavedReminder(targetId, reminderId);
}

async function handleReminderSave() {
  const { nowFn, reloadTasksFn, saveTaskFn } = getReminderModalPersistenceDependencies();
  const targetIds = getReminderTargetIds();
  if (!targetIds.length) {
    closeTaskReminderModal();
    return;
  }
  if (!getReminderTargetTasks().length) {
    closeTaskReminderModal();
    return;
  }
  const daysToAdd = Array.from(selectedDays).sort((a, b) => a - b);
  const repeatDaysToAdd = Array.from(selectedRepeatDays).sort((a, b) => a - b);
  if (!daysToAdd.length && !repeatDaysToAdd.length) {
    closeTaskReminderModal();
    return;
  }
  const { updates, changed } = buildReminderTaskUpdates(
    state.tasksCache,
    targetIds,
    daysToAdd,
    repeatDaysToAdd,
    nowFn(),
    getReminderTimeMapContext()
  );
  if (changed) {
    await Promise.all(updates.map((task) => saveTaskFn(task)));
    await reloadTasksFn();
    if (targetIds.length > 1) {
      showNotificationBanner(`${updates.length} task${updates.length === 1 ? "" : "s"} reminded`, {
        autoHideMs: 2500
      });
    }
  }
  closeTaskReminderModal();
}

export async function dismissOverdueTaskReminders(taskId, options = {}) {
  const { nowFn, reloadTasksFn, saveTaskFn } = resolveReminderPersistenceDependencies(options);
  const source = typeof options.source === "string" ? options.source : "";
  if (!taskId) {return;}
  const task = state.tasksCache.find((entry) => entry.id === taskId);
  if (!task) {return;}
  const overdue = getOverdueReminders(task)
    .filter((entry) => !source || entry.source === source);
  if (!overdue.length) {return;}
  const now = nowFn();
  const reminders = normalizeReminders(task.reminders || []).map((entry) =>
    overdue.find((overdueEntry) => overdueEntry.id === entry.id)
      ? resolveReminderOnDismiss(entry, now, getReminderTimeMapContext({ task }))
      : entry
  );
  await saveTaskFn({ ...task, reminders });
  await reloadTasksFn();
}

export function initTaskReminderModal(options = {}) {
  const {
    taskReminderModal,
    taskReminderDays,
    taskReminderCustomAdd,
    taskReminderCustomInput,
    taskReminderRepeatAdd,
    taskReminderRepeatInput,
    taskReminderExistingList,
    taskReminderSaveBtn,
    taskReminderCloseButtons
  } = domRefs;
  if (!taskReminderModal) {return;}
  if (taskReminderModal.dataset.modalReady === "true") {return;}
  reminderModalPersistenceOverrides = options.persistence || null;
  taskReminderModal.dataset.modalReady = "true";
  taskReminderModal.addEventListener("click", handleReminderOverlayClick);
  taskReminderDays?.addEventListener("click", handleReminderDayClick);
  taskReminderCustomInput?.addEventListener("input", handleReminderInputChange);
  taskReminderCustomAdd?.addEventListener("click", handleReminderCustomAdd);
  taskReminderRepeatInput?.addEventListener("input", handleReminderInputChange);
  taskReminderRepeatAdd?.addEventListener("click", handleReminderRepeatAdd);
  taskReminderExistingList?.addEventListener("click", handleReminderRemoveClick);
  taskReminderSaveBtn?.addEventListener("click", handleReminderSave);
  taskReminderCloseButtons.forEach((btn) => btn.addEventListener("click", closeTaskReminderModal));
  const cleanupKeyboardShortcuts = initModalKeyboardShortcuts([
    {
      getModal: () => domRefs.taskReminderModal,
      onClose: closeTaskReminderModal,
      shortcuts: [
        {
          key: "Enter",
          commandKey: true,
          allowInInput: true,
          run: handleReminderSave
        }
      ]
    }
  ]);
  syncReminderAddButtons();
  syncReminderSaveButton();
  reminderModalCleanup = () => {
    taskReminderModal.removeEventListener("click", handleReminderOverlayClick);
    taskReminderDays?.removeEventListener("click", handleReminderDayClick);
    taskReminderCustomInput?.removeEventListener("input", handleReminderInputChange);
    taskReminderCustomAdd?.removeEventListener("click", handleReminderCustomAdd);
    taskReminderRepeatInput?.removeEventListener("input", handleReminderInputChange);
    taskReminderRepeatAdd?.removeEventListener("click", handleReminderRepeatAdd);
    taskReminderExistingList?.removeEventListener("click", handleReminderRemoveClick);
    taskReminderSaveBtn?.removeEventListener("click", handleReminderSave);
    taskReminderCloseButtons.forEach((btn) =>
      btn.removeEventListener("click", closeTaskReminderModal)
    );
    cleanupKeyboardShortcuts();
    taskReminderModal.dataset.modalReady = "false";
  };
}

export function cleanupTaskReminderModal() {
  reminderModalPersistenceOverrides = null;
  if (!reminderModalCleanup) {return;}
  reminderModalCleanup();
  reminderModalCleanup = null;
}

export async function clearTaskReminders(taskId, options = {}) {
  const { reloadTasksFn, saveTaskFn, showUndoBannerFn } = resolveReminderPersistenceDependencies(options);
  const task = state.tasksCache.find((entry) => entry.id === taskId);
  if (!task) {return false;}
  const reminders = Array.isArray(task.reminders) ? task.reminders : [];
  if (!reminders.length) {return false;}
  const snapshot = JSON.parse(JSON.stringify(task));
  await saveTaskFn({ ...task, reminders: [] });
  await reloadTasksFn();
  showUndoBannerFn("Reminders cleared", async () => {
    await saveTaskFn(snapshot);
    await reloadTasksFn();
  });
  return true;
}
