import {
  TWO,
  caretDownIconSvg,
  domRefs,
  dragHandleIconSvg,
  linkIconSvg,
  openInNewTabIconSvg
} from "../constants.js";
import { buildIconButton } from "../icon-button.js";
import { ensureSortableStyles } from "../sortable-styles.js";
import { toggleClearButtonVisibility } from "../utils.js";
import { getTaskLinkTabUrls } from "./task-link-opening.js";
import {
  getTaskLinkItems,
  isTaskOpenAllLinksEnabled,
  normalizeTaskLinkHref,
  normalizeTaskLinksInputValue,
  serializeTaskLinkItems
} from "./task-links.js";

const TEST_ATTR = "data-test-skedpal";
const LINK_ROW_SELECTOR = `[${TEST_ATTR}='task-link-row']`;
const LINK_TITLE_SELECTOR = `[${TEST_ATTR}='task-link-title-input']`;
const LINK_URL_SELECTOR = `[${TEST_ATTR}='task-link-url-input']`;
const LINK_DRAG_HANDLE_SELECTOR = "[data-task-link-drag-handle='true']";
const LINK_OPEN_SELECTOR = "[data-task-link-open='true']";
const ROW_MIDPOINT_DIVISOR = 2;
const LINK_EDITOR_SELECTOR = `[${TEST_ATTR}='task-link-inline-field']`;
const LINK_DRAGGING_CLASSES = ["task-link-editor__row--dragging", "sortable-chosen", "sortable-drag", "sortable-ghost"];
const editorChangeHandlers = new WeakMap();
let linkDragState = null;

function queryByTestId(testId, root = document) {
  return root?.querySelector?.(`[${TEST_ATTR}='${testId}']`) || null;
}

function getTaskLinkEditor(source = null) {
  if (source?.getAttribute?.(TEST_ATTR) === "task-link-inline-field") {return source;}
  return source?.closest?.(LINK_EDITOR_SELECTOR) || queryByTestId("task-link-inline-field");
}

function getTaskLinkEditorRefs(source = null) {
  const editor = getTaskLinkEditor(source);
  const inputFromSource = source?.id === "task-link" ? source : null;
  const resolvedInput = inputFromSource || queryByTestId("task-link-input", editor) ||
    document.getElementById("task-link");
  return {
    editor,
    input: resolvedInput,
    header: queryByTestId("task-link-label-row", editor),
    body: queryByTestId("task-link-body", editor),
    list: queryByTestId("task-link-list", editor),
    empty: queryByTestId("task-link-empty", editor),
    count: queryByTestId("task-link-count", editor),
    addBtn: queryByTestId("task-link-add", editor),
    openAllControl: queryByTestId("task-link-open-all-control", editor),
    clearBtn: queryByTestId("task-link-clear", editor),
    collapseBtn: queryByTestId("task-link-collapse", editor),
    collapseIcon: queryByTestId("task-link-collapse-icon", editor),
    headerIcon: queryByTestId("task-link-header-icon", editor)
  };
}

function setIconHtml(refs) {
  if (refs.headerIcon) {
    refs.headerIcon.innerHTML = linkIconSvg;
  }
  if (refs.collapseIcon) {
    refs.collapseIcon.innerHTML = caretDownIconSvg;
  }
}

function updateTaskLinkSummary(refs, items) {
  if (refs.count) {refs.count.textContent = String(items.length);}
  refs.openAllControl?.classList.toggle("hidden", getTaskLinkTabUrls(items).length < TWO);
}

function setTaskLinkEmptyVisible(refs, visible) {
  refs.empty?.classList?.toggle("hidden", !visible);
}

function createTaskLinkInput({
  className,
  label,
  placeholder,
  testId,
  value
}) {
  const input = document.createElement("input");
  input.type = "text";
  input.className = className;
  input.value = value || "";
  input.placeholder = placeholder;
  input.setAttribute("aria-label", label);
  input.setAttribute(TEST_ATTR, testId);
  return input;
}

function createTaskLinkRemoveButton(index) {
  return buildIconButton({
    label: "Remove link",
    preset: "delete",
    className: "task-link-editor__remove",
    testId: `task-link-remove-${index}`,
    iconTestId: `task-link-remove-icon-${index}`,
    labelTestId: `task-link-remove-label-${index}`,
    dataset: { taskLinkRemove: "true" }
  });
}

function updateTaskLinkOpenLink(row) {
  const url = row?.querySelector?.(LINK_URL_SELECTOR)?.value || "";
  const openLink = row?.querySelector?.(LINK_OPEN_SELECTOR);
  if (!openLink) {return;}
  const href = normalizeTaskLinkHref(url);
  if (href) {
    openLink.href = href;
    openLink.setAttribute("href", href);
    openLink.removeAttribute?.("aria-disabled");
  } else {
    openLink.removeAttribute?.("href");
    openLink.href = "";
    openLink.setAttribute("aria-disabled", "true");
  }
}

function createTaskLinkOpenLink(index, item) {
  const anchor = document.createElement("a");
  anchor.className = "task-link-editor__open";
  anchor.target = "_blank";
  anchor.rel = "noopener noreferrer";
  anchor.setAttribute("aria-label", "Open link");
  anchor.setAttribute("data-task-link-open", "true");
  anchor.setAttribute(TEST_ATTR, `task-link-open-${index}`);
  anchor.innerHTML = openInNewTabIconSvg;
  const href = normalizeTaskLinkHref(item?.url || "");
  if (href) {
    anchor.href = href;
    anchor.setAttribute("href", href);
  } else {
    anchor.setAttribute("aria-disabled", "true");
  }
  return anchor;
}

function createTaskLinkRow(item, index) {
  const row = document.createElement("div");
  row.className = "task-link-editor__row";
  row.dataset.linkIndex = String(index);
  row.setAttribute(TEST_ATTR, "task-link-row");

  const handle = document.createElement("button");
  handle.type = "button";
  handle.className = "task-link-editor__handle";
  handle.setAttribute("aria-label", "Drag link");
  handle.setAttribute("data-task-link-drag-handle", "true");
  handle.setAttribute(TEST_ATTR, `task-link-handle-${index}`);
  handle.innerHTML = dragHandleIconSvg;

  const titleInput = createTaskLinkInput({
    className: "task-link-editor__title-input",
    label: "Link title",
    placeholder: "Title",
    testId: "task-link-title-input",
    value: item?.title || ""
  });

  const urlWrap = document.createElement("div");
  urlWrap.className = "task-link-editor__url-wrap";
  urlWrap.setAttribute(TEST_ATTR, `task-link-url-wrap-${index}`);

  const urlInput = createTaskLinkInput({
    className: "task-link-editor__url-input",
    label: "Link URL",
    placeholder: "https://...",
    testId: "task-link-url-input",
    value: item?.url || ""
  });

  urlWrap.appendChild(urlInput);

  row.appendChild(handle);
  row.appendChild(titleInput);
  row.appendChild(urlWrap);
  row.appendChild(createTaskLinkOpenLink(index, item));
  row.appendChild(createTaskLinkRemoveButton(index));
  return row;
}

function readTaskLinkRows(refs) {
  return Array.from(refs.list?.querySelectorAll?.(LINK_ROW_SELECTOR) || [])
    .map((row) => ({
      title: row.querySelector?.(LINK_TITLE_SELECTOR)?.value?.trim() || "",
      url: row.querySelector?.(LINK_URL_SELECTOR)?.value?.trim() || ""
    }))
    .filter((item) => item.url);
}

function getDraggingRow(list) {
  return Array.from(list?.children || []).find((row) => row.dataset?.dragging === "true") || null;
}

function resetTaskLinkDragRows(refs) {
  Array.from(refs.list?.querySelectorAll?.(LINK_ROW_SELECTOR) || []).forEach((row) => {
    row.draggable = false;
    delete row.dataset.dragArmed;
  });
}

function moveTaskLinkDraggingRow(refs, targetRow, placeAfter) {
  const draggingRow = getDraggingRow(refs.list);
  if (!refs.list || !draggingRow || !targetRow || targetRow === draggingRow) {return;}
  const referenceRow = placeAfter ? targetRow.nextSibling : targetRow;
  if (referenceRow === draggingRow) {return;}
  refs.list.insertBefore(draggingRow, referenceRow || null);
}

function restoreTaskLinkDragOrigin(refs) {
  if (!linkDragState?.row || linkDragState.dropped || linkDragState.parent !== refs.list) {return;}
  refs.list?.insertBefore?.(linkDragState.row, linkDragState.nextSibling || null);
}

function finishTaskLinkDrag(refs, { restore = false } = {}) {
  if (restore) {
    restoreTaskLinkDragOrigin(refs);
  }
  const draggingRow = getDraggingRow(refs.list);
  if (draggingRow) {
    delete draggingRow.dataset.dragging;
    LINK_DRAGGING_CLASSES.forEach((className) => draggingRow.classList.remove(className));
  }
  linkDragState = null;
  resetTaskLinkDragRows(refs);
  syncTaskLinkInputFromEditor(refs);
}

function syncTaskLinkInputFromEditor(refs) {
  if (!refs.input) {return;}
  Array.from(refs.list?.querySelectorAll?.(LINK_ROW_SELECTOR) || []).forEach(updateTaskLinkOpenLink);
  refs.input.value = serializeTaskLinkItems(readTaskLinkRows(refs));
  toggleClearButtonVisibility(refs.input, refs.clearBtn);
  updateTaskLinkSummary(refs, getTaskLinkItems(refs.input.value));
  setTaskLinkEmptyVisible(refs, !refs.list?.children?.length);
  editorChangeHandlers.get(refs.editor)?.(refs.input.value);
}

function shouldPlaceDraggedRowAfter(targetRow, clientY) {
  const rect = targetRow.getBoundingClientRect?.();
  if (!rect) {return false;}
  return clientY > rect.top + (rect.height / ROW_MIDPOINT_DIVISOR);
}

function appendTaskLinkRow(refs, item = {}) {
  if (!refs.list) {return null;}
  const row = createTaskLinkRow(item, refs.list.children.length);
  refs.list.appendChild(row);
  setTaskLinkEmptyVisible(refs, false);
  return row;
}

export function renderTaskLinkEditor(input = null) {
  const refs = getTaskLinkEditorRefs(input);
  if (!refs.editor || !refs.input || !refs.list) {return;}
  setIconHtml(refs);
  refs.list.innerHTML = "";
  const items = getTaskLinkItems(refs.input.value);
  items.forEach((item) => appendTaskLinkRow(refs, item));
  updateTaskLinkSummary(refs, items);
  setTaskLinkEmptyVisible(refs, refs.list.children.length === 0);
  toggleClearButtonVisibility(refs.input, refs.clearBtn);
}

export function getTaskLinkFormValues() {
  return {
    link: normalizeTaskLinksInputValue(domRefs.taskLinkInput?.value || ""),
    openAllLinks: isTaskOpenAllLinksEnabled(domRefs.taskOpenAllLinksInput?.checked)
  };
}

function handleTaskLinkAddClick(event) {
  event.preventDefault();
  const refs = getTaskLinkEditorRefs(event.currentTarget);
  const row = appendTaskLinkRow(refs, {});
  row?.querySelector?.(LINK_TITLE_SELECTOR)?.focus?.();
}

function handleTaskLinkListInput(event) {
  syncTaskLinkInputFromEditor(getTaskLinkEditorRefs(event.currentTarget));
}

function handleTaskLinkListClick(event) {
  const removeButton = event.target?.closest?.("[data-task-link-remove='true']");
  if (!removeButton) {return;}
  event.preventDefault();
  const refs = getTaskLinkEditorRefs(event.currentTarget);
  removeButton.closest?.(LINK_ROW_SELECTOR)?.remove?.();
  syncTaskLinkInputFromEditor(refs);
}

function handleTaskLinkPointerDown(event) {
  const handle = event.target?.closest?.(LINK_DRAG_HANDLE_SELECTOR);
  const row = handle?.closest?.(LINK_ROW_SELECTOR);
  if (!row) {return;}
  row.draggable = true;
  row.dataset.dragArmed = "true";
  handle.setPointerCapture?.(event.pointerId);
}

function handleTaskLinkPointerUp(event) {
  resetTaskLinkDragRows(getTaskLinkEditorRefs(event.currentTarget));
}

function getTaskLinkDragStartRow(event) {
  const handle = event.target?.closest?.(LINK_DRAG_HANDLE_SELECTOR);
  const handleRow = handle?.closest?.(LINK_ROW_SELECTOR);
  if (handleRow) {return handleRow;}
  const row = event.target?.closest?.(LINK_ROW_SELECTOR);
  return row?.dataset?.dragArmed === "true" ? row : null;
}

function handleTaskLinkDragStart(event) {
  const row = getTaskLinkDragStartRow(event);
  if (!row) {return;}
  const refs = getTaskLinkEditorRefs(event.currentTarget);
  ensureSortableStyles();
  linkDragState = {
    row,
    parent: refs.list,
    nextSibling: row.nextSibling,
    dropped: false
  };
  row.dataset.dragging = "true";
  LINK_DRAGGING_CLASSES.forEach((className) => row.classList.add(className));
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData?.("text/plain", row.dataset.linkIndex || "task-link");
  }
}

function handleTaskLinkDragOver(event) {
  const refs = getTaskLinkEditorRefs(event.currentTarget);
  const targetRow = event.target?.closest?.(LINK_ROW_SELECTOR);
  const draggingRow = getDraggingRow(refs.list);
  if (!refs.list || !draggingRow) {return;}
  if (!targetRow || targetRow === draggingRow) {return;}
  event.preventDefault();
  if (event.dataTransfer) {
    event.dataTransfer.dropEffect = "move";
  }
  moveTaskLinkDraggingRow(refs, targetRow, shouldPlaceDraggedRowAfter(targetRow, event.clientY));
}

function handleTaskLinkDrop(event) {
  event.preventDefault();
  const refs = getTaskLinkEditorRefs(event.currentTarget);
  if (linkDragState) {
    linkDragState.dropped = true;
  }
  finishTaskLinkDrag(refs);
}

function handleTaskLinkDragEnd(event) {
  finishTaskLinkDrag(getTaskLinkEditorRefs(event.currentTarget), { restore: !linkDragState?.dropped });
}

function handleTaskLinkClearClick(event) {
  event.preventDefault();
  const refs = getTaskLinkEditorRefs(event.currentTarget);
  if (refs.input) {
    refs.input.value = "";
  }
  renderTaskLinkEditor(refs.input);
  refs.addBtn?.focus?.();
}

export function setupTaskLinkEditor(cleanupFns = []) {
  const editors = Array.from(document.querySelectorAll?.(LINK_EDITOR_SELECTOR) || []);
  if (!editors.length) {return;}
  ensureSortableStyles();
  editors.forEach((editor) => cleanupFns.push(bindTaskLinkEditor(editor)));
}

export function bindTaskLinkEditor(editor, onChange = null) {
  const refs = getTaskLinkEditorRefs(editor);
  if (onChange) {editorChangeHandlers.set(editor, onChange);}
  renderTaskLinkEditor(editor);
  const listeners = [
    [refs.addBtn, "click", handleTaskLinkAddClick],
    [refs.clearBtn, "click", handleTaskLinkClearClick],
    [refs.list, "input", handleTaskLinkListInput],
    [refs.list, "click", handleTaskLinkListClick],
    [refs.list, "pointerdown", handleTaskLinkPointerDown],
    [refs.list, "pointerup", handleTaskLinkPointerUp],
    [refs.list, "pointercancel", handleTaskLinkPointerUp],
    [refs.list, "dragstart", handleTaskLinkDragStart],
    [refs.list, "dragover", handleTaskLinkDragOver],
    [refs.list, "drop", handleTaskLinkDrop],
    [refs.list, "dragend", handleTaskLinkDragEnd]
  ];
  listeners.forEach(([element, event, handler]) => element?.addEventListener(event, handler));
  return function cleanupTaskLinkEditor() {
    listeners.forEach(([element, event, handler]) => element?.removeEventListener(event, handler));
    editorChangeHandlers.delete(editor);
    if (linkDragState && linkDragState.parent === refs.list) {linkDragState = null;}
  };
}
