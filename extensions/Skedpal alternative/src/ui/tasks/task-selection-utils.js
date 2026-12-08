import { Sortable } from "../../../vendor/sortable.esm.js";
import {
  TASK_CARD_DETAILS_SELECTOR,
  TASK_CARD_SELECTOR,
  TASK_NOTES_INTERACTION_SELECTOR,
  TASK_SELECTING_ACTION_SELECTOR,
  TASK_SELECTION_MIN_COUNT,
  TASK_SELECTED_CLASS,
  domRefs
} from "../constants.js";
import { state } from "../state/page-state.js";
import {
  hideTaskFloatingPanel,
  setTaskFloatingPanelAnchorRect,
  showTaskFloatingPanel
} from "./task-floating-panel.js";

let taskSelectionRoot = null;
let taskSelectionBannerSuppressed = false;
let taskSelectionSelectableIds = null;
let taskSelectionDomSyncDepth = 0;
const taskSelectionChangeListeners = new Set();

function ensureSelectionSet() {
  if (!(state.taskSelectionIds instanceof Set)) {
    state.taskSelectionIds = new Set(state.taskSelectionIds || []);
  }
  return state.taskSelectionIds;
}

function getTaskIdFromCard(card) {
  return card?.dataset?.taskId || "";
}

function getTaskSelectionRoot() {
  return taskSelectionRoot || domRefs.taskList;
}

function resetTaskSelectionScope() {
  taskSelectionRoot = null;
  taskSelectionBannerSuppressed = false;
  taskSelectionSelectableIds = null;
}

function taskSelectionRootContainsCard(taskCard) {
  if (!taskSelectionRoot || !taskCard) {return true;}
  if (taskSelectionRoot === taskCard) {return true;}
  if (typeof taskSelectionRoot.contains === "function") {
    return taskSelectionRoot.contains(taskCard);
  }
  if (typeof taskSelectionRoot.querySelectorAll === "function") {
    return [...taskSelectionRoot.querySelectorAll(TASK_CARD_SELECTOR)].includes(taskCard);
  }
  return false;
}

function ensureTaskCardSelectionScope(taskCard) {
  if (taskSelectionRootContainsCard(taskCard)) {return;}
  resetTaskSelectionScope();
}

function getTaskCardsForRoot(root) {
  if (!root?.querySelectorAll) {return [];}
  return [...root.querySelectorAll(TASK_CARD_SELECTOR)];
}

function getTaskCards() {
  return getTaskCardsForRoot(getTaskSelectionRoot());
}

function getDomSelectedTaskCardsForRoot(root) {
  if (!root?.querySelectorAll) {return [];}
  return [...root.querySelectorAll(`.${TASK_SELECTED_CLASS}[data-task-id]`)]
    .filter((card) => card?.classList?.contains?.(TASK_SELECTED_CLASS))
    .filter(isTaskSelectionCardVisible);
}

function getDomSelectedTaskCards() {
  return getDomSelectedTaskCardsForRoot(getTaskSelectionRoot());
}

function getVisibleTaskIdsForRoot(root) {
  return getTaskCardsForRoot(root)
    .filter(isTaskSelectionCardVisible)
    .map(getTaskIdFromCard)
    .filter(Boolean);
}

function resetStaleTaskSelectionScopeFromTaskList() {
  if (!taskSelectionRoot || taskSelectionRoot === domRefs.taskList) {return false;}
  if (getVisibleTaskIdsForRoot(taskSelectionRoot).length) {return false;}
  if (!getVisibleTaskIdsForRoot(domRefs.taskList).length) {return false;}
  resetTaskSelectionScope();
  return true;
}

function collectTaskCardsForSelectionSync() {
  const cards = [];
  const seen = new Set();
  const addCard = (card) => {
    // A modal can still be visible while its hidden state is animating out.
    if (!card || seen.has(card) || card.closest?.(".task-modal.hidden")) {return;}
    seen.add(card);
    cards.push(card);
  };
  getTaskCards().forEach(addCard);
  const selectedCardSelector = `.${TASK_SELECTED_CLASS}[data-task-id]`;
  domRefs.taskList?.querySelectorAll?.(selectedCardSelector)?.forEach(addCard);
  document?.querySelectorAll?.(selectedCardSelector)?.forEach(addCard);
  return cards;
}

function isTaskSelectionNodeHidden(node) {
  return Boolean(
    node?.hidden ||
    node?.getAttribute?.("aria-hidden") === "true" ||
    node?.classList?.contains?.("hidden") ||
    node?.style?.display === "none" ||
    node?.style?.visibility === "hidden"
  );
}

function isTaskSelectionCardVisible(card) {
  let node = card;
  while (node) {
    if (isTaskSelectionNodeHidden(node)) {return false;}
    node = node.parentElement || null;
  }
  return true;
}

function getVisibleTaskIds() {
  return getVisibleTaskIdsForRoot(getTaskSelectionRoot());
}

function getSelectableTaskIds() {
  return taskSelectionSelectableIds ? [...taskSelectionSelectableIds] : getVisibleTaskIds();
}

function shouldReadSelectionFromDom() {
  return !taskSelectionSelectableIds;
}

function getRangeFallbackAnchorId(taskId) {
  return getTaskCards()
    .filter(isTaskSelectionCardVisible)
    .map((card) => ({
      id: getTaskIdFromCard(card),
      selected: card.classList?.contains?.(TASK_SELECTED_CLASS)
    }))
    .find((card) => card.selected && card.id && card.id !== taskId)
    ?.id || "";
}

function pruneSelectionState() {
  const selectableIds = new Set(getSelectableTaskIds());
  const nextIds = [...ensureSelectionSet()].filter((taskId) => selectableIds.has(taskId));
  state.taskSelectionIds = new Set(nextIds);
  if (state.taskSelectionAnchorId && !state.taskSelectionIds.has(state.taskSelectionAnchorId)) {
    state.taskSelectionAnchorId = nextIds[nextIds.length - 1] || "";
  }
  return nextIds;
}

function toggleTaskCardClass(card, selected) {
  card?.classList?.[selected ? "add" : "remove"]?.(TASK_SELECTED_CLASS);
}

function applyTaskCardSelection(card, selected) {
  if (!card) {return;}
  const isSelected = card.classList?.contains?.(TASK_SELECTED_CLASS) === true;
  const sortableUtils = Sortable?.utils;
  const canUseSortableApi =
    sortableUtils &&
    typeof sortableUtils.select === "function" &&
    typeof sortableUtils.deselect === "function" &&
    card.parentNode;
  if (canUseSortableApi && isSelected !== selected) {
    if (selected) {
      sortableUtils.select(card);
    } else {
      sortableUtils.deselect(card);
    }
  }
  toggleTaskCardClass(card, selected);
}

function clearNativeTextSelection() {
  if (typeof window === "undefined" || typeof window.getSelection !== "function") {
    return;
  }
  const selection = window.getSelection();
  if (!selection || typeof selection.removeAllRanges !== "function") {return;}
  selection.removeAllRanges();
}

function syncCardsToSelectionSet() {
  const selectedIds = ensureSelectionSet();
  taskSelectionDomSyncDepth += 1;
  try {
    collectTaskCardsForSelectionSync().forEach((card) => {
      applyTaskCardSelection(card, selectedIds.has(getTaskIdFromCard(card)));
    });
  } finally {
    taskSelectionDomSyncDepth = Math.max(0, taskSelectionDomSyncDepth - 1);
  }
}

function ensureSelectionSetFromRenderedSelection() {
  const selectedIds = ensureSelectionSet();
  if (selectedIds.size > 0) {return selectedIds;}
  const renderedIds = getSelectedTaskCards()
    .map(getTaskIdFromCard)
    .filter(Boolean);
  if (!renderedIds.length) {return selectedIds;}
  state.taskSelectionIds = new Set(renderedIds);
  return state.taskSelectionIds;
}

function notifyTaskSelectionChange(selectedIds) {
  taskSelectionChangeListeners.forEach((listener) => {
    listener([...selectedIds]);
  });
}

function updateSelectionCountLabel(count) {
  if (!domRefs.taskSelectionCount) {return;}
  domRefs.taskSelectionCount.textContent = `${count} selected`;
}

function mergeTaskCardRects(cards) {
  const rects = cards
    .map((card) => card?.getBoundingClientRect?.())
    .filter((rect) =>
      rect &&
      [rect.left, rect.top, rect.right, rect.bottom].every(Number.isFinite)
    );
  if (!rects.length) {return null;}
  const left = Math.min(...rects.map((rect) => rect.left));
  const top = Math.min(...rects.map((rect) => rect.top));
  const right = Math.max(...rects.map((rect) => rect.right));
  const bottom = Math.max(...rects.map((rect) => rect.bottom));
  return {
    left,
    top,
    right,
    bottom,
    width: right - left,
    height: bottom - top
  };
}

function syncSelectionFloatingPanelAnchor(count) {
  if (count <= 0 || state.bulkEditActive) {
    setTaskFloatingPanelAnchorRect(null);
    return;
  }
  setTaskFloatingPanelAnchorRect(mergeTaskCardRects(getSelectedTaskCards()));
}

function focusTaskList() {
  if (!domRefs.taskList || typeof domRefs.taskList.focus !== "function") {return;}
  domRefs.taskList.focus({ preventScroll: true });
}

function shouldRestoreTaskSelectionFocus() {
  const activeElement = document?.activeElement;
  if (!activeElement) {return false;}
  return Boolean(
    domRefs.taskSelectionBanner?.contains?.(activeElement) ||
    domRefs.taskBulkEditBanner?.contains?.(activeElement)
  );
}

export function refreshTaskSelectionUi(options = {}) {
  const selectedIds = options.prune === false ? [...ensureSelectionSet()] : pruneSelectionState();
  const count = selectedIds.length;
  syncSelectionFloatingPanelAnchor(count);
  if (!domRefs.taskSelectionBanner) {return count;}
  const showBanner = count >= TASK_SELECTION_MIN_COUNT &&
    !taskSelectionBannerSuppressed &&
    !state.bulkEditActive &&
    !state.draggingTaskId;
  if (showBanner) {
    updateSelectionCountLabel(count);
    showTaskFloatingPanel(domRefs.taskSelectionBanner);
  } else {
    hideTaskFloatingPanel(domRefs.taskSelectionBanner, { instant: count === 0 });
    updateSelectionCountLabel(count);
  }
  return count;
}

function replaceSelectedTaskIds(taskIds, anchorId = undefined, { preserveTextSelection = false } = {}) {
  state.taskSelectionIds = new Set(taskIds.filter(Boolean));
  if (anchorId !== undefined) {
    state.taskSelectionAnchorId = anchorId || "";
  }
  if (!preserveTextSelection) {clearNativeTextSelection();}
  syncCardsToSelectionSet();
  notifyTaskSelectionChange(state.taskSelectionIds);
  refreshTaskSelectionUi();
  return [...state.taskSelectionIds];
}

function getClosestTarget(target, selector) {
  if (!target || typeof target.closest !== "function") {return null;}
  return target.closest(selector);
}

function isSelectionGestureModifier(event) {
  return Boolean(event?.shiftKey || event?.metaKey || event?.ctrlKey);
}

function isSelectionInteractiveTarget(target) {
  if (!target) {return false;}
  if (target.isContentEditable) {return true;}
  if (getClosestTarget(target, TASK_NOTES_INTERACTION_SELECTOR)) {return true;}
  return Boolean(getClosestTarget(target, "button, a, input, textarea, select, label"));
}

function resolveSelectionTargetFromEvent(event) {
  const target = event?.target || null;
  const taskCard = getClosestTarget(target, '[data-test-skedpal="task-card"]');
  return {
    target,
    taskCard,
    taskId: getTaskIdFromCard(taskCard)
  };
}

function applySelectionGesture(taskId, event) {
  if (!taskId) {return false;}
  event?.preventDefault?.();
  if (event.shiftKey) {
    selectTaskRange(taskId, { append: Boolean(event.metaKey || event.ctrlKey) });
    return true;
  }
  if (event.metaKey || event.ctrlKey) {
    toggleTaskSelection(taskId);
    return true;
  }
  selectSingleTask(taskId);
  return true;
}

export function getSelectedTaskCards() {
  resetStaleTaskSelectionScopeFromTaskList();
  if (shouldReadSelectionFromDom()) {
    const domSelectedCards = getDomSelectedTaskCards();
    if (domSelectedCards.length) {return domSelectedCards;}
  }
  const selectedIds = ensureSelectionSet();
  if (selectedIds.size > 0) {
    return getTaskCards()
      .filter(isTaskSelectionCardVisible)
      .filter((card) => selectedIds.has(getTaskIdFromCard(card)));
  }
  if (!domRefs.taskList?.querySelectorAll) {return [];}
  return [...domRefs.taskList.querySelectorAll(`.${TASK_SELECTED_CLASS}[data-task-id]`)]
    .filter(isTaskSelectionCardVisible);
}

export function getSelectedTaskIds() {
  resetStaleTaskSelectionScopeFromTaskList();
  if (shouldReadSelectionFromDom()) {
    const domSelectedIds = getDomSelectedTaskCards()
      .map(getTaskIdFromCard)
      .filter(Boolean);
    if (domSelectedIds.length) {
      return syncTaskSelectionFromDom({ notify: false, refresh: false });
    }
  }
  return pruneSelectionState();
}

export function hasTaskSelection() {
  resetStaleTaskSelectionScopeFromTaskList();
  if (shouldReadSelectionFromDom() && getDomSelectedTaskCards().length) {return true;}
  return ensureSelectionSet().size > 0 || getSelectedTaskCards().length > 0;
}

export function syncTaskSelectionToDom(options = {}) {
  if (options.prune === false) {
    ensureSelectionSetFromRenderedSelection();
  } else {
    pruneSelectionState();
  }
  syncCardsToSelectionSet();
  return refreshTaskSelectionUi(options);
}

export function isTaskSelectionSyncingToDom() {
  return taskSelectionDomSyncDepth > 0;
}

export function syncTaskSelectionFromDom(options = {}) {
  const selectedIds = getDomSelectedTaskCards()
    .map(getTaskIdFromCard)
    .filter(Boolean);
  state.taskSelectionIds = new Set(selectedIds);
  if (state.taskSelectionAnchorId && !state.taskSelectionIds.has(state.taskSelectionAnchorId)) {
    state.taskSelectionAnchorId = selectedIds[selectedIds.length - 1] || "";
  }
  if (!state.taskSelectionAnchorId && selectedIds.length) {
    state.taskSelectionAnchorId = selectedIds[selectedIds.length - 1] || "";
  }
  if (options.notify !== false) {
    notifyTaskSelectionChange(state.taskSelectionIds);
  }
  if (options.refresh !== false) {
    refreshTaskSelectionUi({ prune: false });
  }
  return selectedIds;
}

export function clearTaskSelection(options = {}) {
  const { keepAnchor = false, keepRoot = false, restoreFocus = false } = options;
  const shouldRestoreFocus = restoreFocus || shouldRestoreTaskSelectionFocus();
  replaceSelectedTaskIds([], keepAnchor ? state.taskSelectionAnchorId : "");
  if (!keepRoot) {
    resetTaskSelectionScope();
  }
  if (shouldRestoreFocus) {
    focusTaskList();
  }
}

export function registerTaskSelectionChangeListener(listener) {
  if (typeof listener !== "function") {return () => {};}
  taskSelectionChangeListeners.add(listener);
  return () => {
    taskSelectionChangeListeners.delete(listener);
  };
}

export function setTaskSelectionRoot(root = null, options = {}) {
  taskSelectionRoot = root || null;
  taskSelectionBannerSuppressed = Boolean(root && options.suppressBanner);
  taskSelectionSelectableIds =
    root && Array.isArray(options.selectableTaskIds)
      ? new Set(options.selectableTaskIds.filter(Boolean))
      : null;
  syncCardsToSelectionSet();
}

export function selectSingleTask(taskId) {
  if (!taskId) {
    clearTaskSelection();
    return [];
  }
  return replaceSelectedTaskIds([taskId], taskId);
}

export function toggleTaskSelection(taskId) {
  if (!taskId) {return getSelectedTaskIds();}
  const nextIds = new Set(ensureSelectionSet());
  if (nextIds.has(taskId)) {
    nextIds.delete(taskId);
  } else {
    nextIds.add(taskId);
  }
  const nextArray = [...nextIds];
  const nextAnchorId = nextIds.has(taskId) ? taskId : nextArray[nextArray.length - 1] || "";
  return replaceSelectedTaskIds(nextArray, nextAnchorId);
}

export function selectTaskRange(taskId, options = {}) {
  const { append = false } = options;
  if (!taskId) {return getSelectedTaskIds();}
  const orderedIds = getSelectableTaskIds();
  const anchorId = state.taskSelectionAnchorId || getRangeFallbackAnchorId(taskId) || taskId;
  const anchorIndex = orderedIds.indexOf(anchorId);
  const targetIndex = orderedIds.indexOf(taskId);
  if (anchorIndex < 0 || targetIndex < 0) {
    return selectSingleTask(taskId);
  }
  const start = Math.min(anchorIndex, targetIndex);
  const end = Math.max(anchorIndex, targetIndex);
  const rangeIds = orderedIds.slice(start, end + 1);
  const nextIds = append
    ? [...new Set([...ensureSelectionSet(), ...rangeIds])]
    : rangeIds;
  return replaceSelectedTaskIds(nextIds, anchorId);
}

export function selectAllVisibleTasks() {
  resetStaleTaskSelectionScopeFromTaskList();
  const visibleIds = getSelectableTaskIds();
  return replaceSelectedTaskIds(visibleIds, visibleIds[0] || "");
}

function handlePlainBulkEditClick(event, closeBulkEditBanner) {
  if (!closeBulkEditBanner) {return false;}
  const { target, taskCard, taskId } = resolveSelectionTargetFromEvent(event);
  if (!taskId || isSelectionInteractiveTarget(target) || getSelectedTaskIds().length < TASK_SELECTION_MIN_COUNT) {
    return false;
  }
  ensureTaskCardSelectionScope(taskCard);
  applySelectionGesture(taskId, event);
  closeBulkEditBanner();
  return true;
}

export function handleTaskSelectionClick(event, { selectActionTask = false, closeBulkEditBanner } = {}) {
  if (state.bulkEditActive && !isSelectionGestureModifier(event)) {
    return handlePlainBulkEditClick(event, closeBulkEditBanner);
  }
  const { target, taskCard, taskId } = resolveSelectionTargetFromEvent(event);
  if (!taskCard) {
    if (hasTaskSelection()) {
      clearTaskSelection();
    }
    return false;
  }
  ensureTaskCardSelectionScope(taskCard);
  if (isSelectionInteractiveTarget(target, event)) {
    if (
      selectActionTask &&
      taskId &&
      !isSelectionGestureModifier(event) &&
      getClosestTarget(target, TASK_SELECTING_ACTION_SELECTOR)
    ) {
      selectSingleTask(taskId);
    }
    return false;
  }
  return applySelectionGesture(taskId, event);
}

function handleTaskDetailsSelectionFocus(event) {
  if (state.bulkEditActive || !getClosestTarget(event?.target, TASK_CARD_DETAILS_SELECTOR)) {return;}
  const { taskCard, taskId } = resolveSelectionTargetFromEvent(event);
  if (!taskId) {return;}
  ensureTaskCardSelectionScope(taskCard);
  const selectedIds = ensureSelectionSet();
  if (selectedIds.size === 1 && selectedIds.has(taskId)) {return;}
  replaceSelectedTaskIds([taskId], taskId, { preserveTextSelection: true });
}

export function setupTaskDetailsSelectionFocus(taskList) {
  taskList.addEventListener("focusin", handleTaskDetailsSelectionFocus, true);
  return () => taskList.removeEventListener("focusin", handleTaskDetailsSelectionFocus, true);
}

export function handleTaskSelectionPointerDown(event) {
  if (!event?.shiftKey) {return false;}
  const { target, taskCard, taskId } = resolveSelectionTargetFromEvent(event);
  if (!taskCard) {return false;}
  ensureTaskCardSelectionScope(taskCard);
  if (isSelectionInteractiveTarget(target, event)) {return false;}
  const handled = applySelectionGesture(taskId, event);
  if (handled) {
    event.stopPropagation?.();
    event.stopImmediatePropagation?.();
  }
  return handled;
}

function shouldIgnoreTaskSelectionDocumentClick(target) {
  if (getClosestTarget(target, '[data-test-skedpal="task-card"]')) {return true;}
  if (getClosestTarget(target, '[data-test-skedpal="task-selection-banner"]')) {return true;}
  if (getClosestTarget(target, '[data-test-skedpal="task-bulk-edit-banner"]')) {return true;}
  return false;
}

export function handleTaskSelectionDocumentClick(event) {
  if (!hasTaskSelection()) {return false;}
  if (state.bulkEditActive) {return false;}
  const target = event?.target || null;
  if (shouldIgnoreTaskSelectionDocumentClick(target)) {return false;}
  clearTaskSelection();
  return true;
}

export function getSelectedRootTaskIds(cards, tasks = state.tasksCache) {
  const selectedIds = new Set(cards.map((card) => card.dataset.taskId).filter(Boolean));
  const byId = new Map(tasks.map((task) => [task.id, task]));
  return cards
    .map((card) => card.dataset.taskId)
    .filter(Boolean)
    .filter((taskId) => {
      const task = byId.get(taskId);
      let parentId = task?.subtaskParentId || "";
      while (parentId) {
        if (selectedIds.has(parentId)) {return false;}
        parentId = byId.get(parentId)?.subtaskParentId || "";
      }
      return true;
    });
}
