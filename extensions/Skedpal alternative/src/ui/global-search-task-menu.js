import { TASK_NOTES_INTERACTION_SELECTOR } from "./constants.js";
import { closeTaskActionMenus, openTaskActionMenu } from "./tasks/task-list-menu.js";

function findTaskMenuInNode(node, taskId = "") {
  if (!node || !taskId) {return null;}
  if (node.dataset?.taskMenu === taskId) {return node;}
  for (const child of node.children || []) {
    const match = findTaskMenuInNode(child, taskId);
    if (match) {return match;}
  }
  return null;
}

function getContextMenuTaskTarget(event, controller) {
  const button = event.target?.closest?.("[data-global-search-entry-id]") || null;
  const entryId = button?.dataset?.globalSearchEntryId || "";
  const entry = controller.currentEntries.find((item) => item.id === entryId);
  const taskId = entry?.payload?.taskId || "";
  return { button, entry, taskId };
}

export function handleGlobalSearchResultContextMenu(event, controller, consumeEvent) {
  if (event.target?.closest?.(TASK_NOTES_INTERACTION_SELECTOR)) {return false;}
  if (event.target?.closest?.("[data-task-menu]")) {return false;}
  const { button, entry, taskId } = getContextMenuTaskTarget(event, controller);
  if (entry?.kind !== "task" || !taskId) {return false;}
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

function consumeTaskMenuClick(event) {
  event?.preventDefault?.();
  event?.stopPropagation?.();
  event?.stopImmediatePropagation?.();
}

function consumeTaskCardPassiveControlClick(event) {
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

function isNodeWithin(parent, node) {
  if (!parent || !node) {return false;}
  if (typeof parent.contains === "function") {return parent.contains(node);}
  let current = node;
  while (current) {
    if (current === parent) {return true;}
    current = current.parentElement || null;
  }
  return false;
}

function getTaskListClickHandler(options = {}) {
  if (typeof options.handleTaskListClick === "function") {
    return Promise.resolve(options.handleTaskListClick);
  }
  return import("./tasks/task-list-actions.js").then(({ handleTaskListClick }) => handleTaskListClick);
}

function findClosestTarget(event, selectors = []) {
  for (const selector of selectors) {
    const match = event.target?.closest?.(selector);
    if (match) {return match;}
  }
  return null;
}

function isTaskZoomControl(button) {
  return Boolean(
    button?.dataset?.zoomTask !== undefined ||
    button?.dataset?.zoomSubsection !== undefined ||
    button?.dataset?.zoomSection !== undefined
  );
}

function shouldCloseSearchAfterTaskControl(button) {
  return isTaskZoomControl(button) || Boolean(button?.dataset?.viewCalendarTask);
}

export function handleGlobalSearchResultMenuClick(event, options = {}) {
  const hideResultButton = event.target?.closest?.("[data-global-search-hide-result]") || null;
  if (hideResultButton) {
    consumeTaskMenuClick(event);
    closeTaskActionMenus();
    options.hideResult?.(hideResultButton.dataset?.globalSearchHideResult || "");
    return true;
  }
  const menu = event.target?.closest?.("[data-task-menu]") || null;
  if (!menu?.dataset?.taskMenu) {return false;}
  const button = event.target?.closest?.("button") || null;
  if (!button) {return false;}
  const actionEvent = createTaskMenuClickEvent(event, button);
  consumeTaskMenuClick(event);
  void getTaskListClickHandler(options)
    .then(async (handleTaskListClick) => {
      await handleTaskListClick(actionEvent, { switchView: false });
    })
    .catch((error) => console.error("Failed to handle global search task action.", error));
  return true;
}

export function handleGlobalSearchTaskCardControlClick(event, options = {}) {
  const taskCard = event.target?.closest?.('[data-test-skedpal="task-card"]') || null;
  if (!taskCard) {return false;}
  const button =
    findClosestTarget(event, ["[data-view-task-attachments]", "button"]);
  if (button && isNodeWithin(taskCard, button)) {
    if (button.dataset.toggleTaskDetails !== undefined) {
      consumeTaskMenuClick(event);
      options.toggleDetails?.(button.dataset.toggleTaskDetails);
      return true;
    }
    const actionEvent = createTaskMenuClickEvent(event, button);
    const shouldCloseSearch = shouldCloseSearchAfterTaskControl(button);
    consumeTaskMenuClick(event);
    void getTaskListClickHandler(options)
      .then(async (handleTaskListClick) => {
        await handleTaskListClick(actionEvent, { switchView: false, deferZoomRender: false });
        if (shouldCloseSearch) {
          options.closeSearch?.();
        }
      })
      .catch((error) => console.error("Failed to handle global search task control.", error));
    return true;
  }

  const passiveControl = findClosestTarget(event, [
    "select",
    "input",
    "textarea",
    "a",
    "label",
    "[contenteditable='true']",
    "[role='button']"
  ]);
  if (passiveControl && isNodeWithin(taskCard, passiveControl)) {
    consumeTaskCardPassiveControlClick(event);
    return true;
  }
  return false;
}

export function handleGlobalSearchResultMenuInput(event) {
  const menu = event.target?.closest?.("[data-task-menu]") || null;
  if (!menu?.dataset?.taskMenu) {return false;}
  void import("./tasks/task-list-actions.js").then(({ handleTaskListInput }) => handleTaskListInput(event));
  return true;
}
