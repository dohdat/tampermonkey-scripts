import { state } from "./state/page-state.js";
import { buildTaskActionsMenu } from "./tasks/task-card.js";
import { openTaskActionMenu } from "./tasks/task-list-menu.js";

function findGlobalSearchTaskById(taskId = "") {
  return (Array.isArray(state.tasksCache) ? state.tasksCache : [])
    .find((task) => task?.id === taskId) || null;
}

export function createGlobalSearchTaskActionMenu(entry) {
  const taskId = entry?.payload?.taskId || "";
  if (entry?.kind !== "task" || !taskId || entry?.payload?.completed) {return null;}
  const task = findGlobalSearchTaskById(taskId);
  return task ? buildTaskActionsMenu(task) : null;
}

function findTaskMenuInNode(node, taskId = "") {
  if (!node || !taskId) {return null;}
  if (node.dataset?.taskMenu === taskId) {return node;}
  for (const child of node.children || []) {
    const match = findTaskMenuInNode(child, taskId);
    if (match) {return match;}
  }
  return null;
}

function isCompletedTaskEntry(entry) {
  return entry?.kind === "task" && Boolean(entry?.payload?.completed);
}

function getContextMenuTaskTarget(event, controller) {
  const button = event.target?.closest?.("[data-global-search-entry-id]") || null;
  const entryId = button?.dataset?.globalSearchEntryId || "";
  const entry = controller.currentEntries.find((item) => item.id === entryId);
  const taskId = entry?.payload?.taskId || "";
  return { button, entry, taskId };
}

export function handleGlobalSearchResultContextMenu(event, controller, consumeEvent) {
  if (event.target?.closest?.("[data-task-menu]")) {return false;}
  const { button, entry, taskId } = getContextMenuTaskTarget(event, controller);
  if (entry?.kind !== "task" || !taskId) {return false;}
  if (isCompletedTaskEntry(entry)) {
    consumeEvent(event);
    return true;
  }
  const menu = findTaskMenuInNode(button.parentElement, taskId);
  if (!menu) {return false;}
  consumeEvent(event);
  return openTaskActionMenu(taskId, {
    menu,
    position: {
      type: "pointer",
      x: Number(event?.clientX) || 0,
      y: Number(event?.clientY) || 0
    }
  });
}

function shouldCloseGlobalSearchAfterTaskMenuClick(target) {
  const button = target?.closest?.("button") || null;
  if (!button) {return false;}
  if (button.dataset?.taskMenuPanelToggle !== undefined) {return false;}
  if (button.dataset?.taskMenuToggle !== undefined) {return false;}
  return true;
}

function consumeTaskMenuClick(event) {
  event?.preventDefault?.();
  event?.stopPropagation?.();
  event?.stopImmediatePropagation?.();
}

function createTaskMenuClickEvent(event, button) {
  return {
    ...event,
    target: button,
    currentTarget: button,
    preventDefault: () => event?.preventDefault?.(),
    stopPropagation: () => event?.stopPropagation?.(),
    stopImmediatePropagation: () => event?.stopImmediatePropagation?.()
  };
}

function getTaskListClickHandler(options = {}) {
  if (typeof options.handleTaskListClick === "function") {
    return Promise.resolve(options.handleTaskListClick);
  }
  return import("./tasks/task-list-actions.js").then(({ handleTaskListClick }) => handleTaskListClick);
}

export function handleGlobalSearchResultMenuClick(event, options = {}) {
  const menu = event.target?.closest?.("[data-task-menu]") || null;
  if (!menu?.dataset?.taskMenu) {return false;}
  const button = event.target?.closest?.("button") || null;
  if (!button) {return false;}
  const shouldCloseSearch = shouldCloseGlobalSearchAfterTaskMenuClick(button);
  const actionEvent = createTaskMenuClickEvent(event, button);
  consumeTaskMenuClick(event);
  if (shouldCloseSearch) {
    options.closeSearch?.();
  }
  void getTaskListClickHandler(options)
    .then(async (handleTaskListClick) => {
      await handleTaskListClick(actionEvent, { switchView: false });
    })
    .catch((error) => console.error("Failed to handle global search task action.", error));
  return true;
}

export function handleGlobalSearchResultMenuInput(event) {
  const menu = event.target?.closest?.("[data-task-menu]") || null;
  if (!menu?.dataset?.taskMenu) {return false;}
  void import("./tasks/task-list-actions.js").then(({ handleTaskListInput }) => handleTaskListInput(event));
  return true;
}
