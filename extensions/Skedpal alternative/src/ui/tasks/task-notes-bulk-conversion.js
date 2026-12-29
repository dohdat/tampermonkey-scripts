import { TASK_NOTES_CHECKLIST_SELECTION, TASK_NOTES_CHECKLIST_TOGGLE_SELECTOR } from "../constants.js";
import { readNotesDeletionSelection } from "./task-notes-bulk-deletion.js";
import { insertTaskNotesCopies } from "./task-notes-duplicate.js";
import { createTaskNotesSelectAll } from "./task-notes-select-all.js";
import {
  TASK_NOTES_ATTACHMENT_BLOCK_CLASS,
  TASK_NOTES_BLOCK_CONTENT_SELECTOR,
  TASK_NOTES_BLOCK_HANDLE_SELECTOR,
  TASK_NOTES_BLOCK_SETTINGS_SELECTOR,
  TASK_NOTES_BLOCK_TOOLBAR_SELECTOR,
  TASK_NOTES_BULK_ALL_ATTRIBUTE,
  TASK_NOTES_BULK_HANDLE_TEST_ID,
  TASK_NOTES_BULK_TOOLBAR_TEST_ID,
  TASK_NOTES_BULK_TOOLBAR_TOP,
  TASK_NOTES_CHECKLIST_STYLE,
  TASK_NOTES_CODE_CONTENT_SELECTOR,
  TASK_NOTES_CONTEXT_MENU_SELECTOR,
  TASK_NOTES_CONTEXT_MOUSE_BUTTON,
  TASK_NOTES_DEFAULT_HEADER_LEVEL,
  TASK_NOTES_DUPLICATE_ACTION,
  TASK_NOTES_EDITOR_BLOCK_SELECTOR,
  TASK_NOTES_HEADER_LEVELS,
  TASK_NOTES_HEADER_LEVEL_ATTRIBUTE,
  TASK_NOTES_LIST_ROW_SELECTOR,
  TASK_NOTES_LIST_STYLE_ATTRIBUTE,
  TASK_NOTES_NATIVE_BLOCK_ACTIONS,
  TASK_NOTES_OPEN_BLOCK_SETTINGS_SELECTOR,
  TASK_NOTES_ROW_MIDPOINT,
  TASK_NOTES_TEXT_BLOCK_SELECTOR,
  TASK_NOTES_TEXT_BLOCK_TYPES
} from "./task-notes-constants.js";

const CHECKLIST_MARKER_SELECTOR = `[data-test-skedpal="${TASK_NOTES_CHECKLIST_SELECTION.selectionTestId}"]`;

function readChecklistRows(content) {
  const rows = Array.from(content.children);
  const selectedRows = rows.flatMap((row, index) => (
    row.matches(TASK_NOTES_LIST_ROW_SELECTOR) && row.querySelector(`:scope > ${CHECKLIST_MARKER_SELECTOR}`) ? [index] : []
  ));
  if (!selectedRows.length) {return null;}
  const nestedMarkers = Array.from(content.querySelectorAll(`.cdx-list__item-children ${CHECKLIST_MARKER_SELECTOR}`));
  if (nestedMarkers.some((marker) => !selectedRows.some((index) => rows[index].contains(marker)))) {return null;}
  return selectedRows;
}

function readNotesRange(holder) {
  const selection = holder.ownerDocument.getSelection();
  if (!selection?.rangeCount || selection.isCollapsed) {return null;}
  const range = selection.getRangeAt(0);
  return holder.contains(range.commonAncestorContainer) ? range : null;
}

function readSelectedInlineLines(content, range) {
  if (!content.matches(TASK_NOTES_TEXT_BLOCK_SELECTOR) || !content.querySelector("br")) {return null;}
  return getInlineLineRanges(content.ownerDocument, content).flatMap((line, index) => {
    const end = range.comparePoint(line.endContainer, line.endOffset);
    const start = range.comparePoint(line.startContainer, line.startOffset);
    return end >= 0 && start <= 0 ? [index] : [];
  });
}

function readNotesTarget(block, range, allSelected) {
  const content = block.querySelector(TASK_NOTES_BLOCK_CONTENT_SELECTOR);
  if (!content) {return [];}
  if (allSelected || block.classList.contains("ce-block--selected")) {return [{ block, content, selectedRows: null }];}
  const checklistRows = readChecklistRows(content);
  if (checklistRows) {return [{ block, content, selectedRows: checklistRows }];}
  if (!range?.intersectsNode(content)) {return [];}
  return [{ block, content, selectedRows: readSelectedInlineLines(content, range) }];
}

function readNotesSelection(holder) {
  const allSelected = holder.hasAttribute(TASK_NOTES_BULK_ALL_ATTRIBUTE);
  const range = allSelected ? null : readNotesRange(holder);
  const targets = Array.from(holder.querySelectorAll(TASK_NOTES_EDITOR_BLOCK_SELECTOR))
    .flatMap((block) => readNotesTarget(block, range, allSelected));
  if (allSelected) {return targets;}
  const rowCount = targets.reduce((count, { selectedRows }) => count + (selectedRows?.length ?? 1), 0);
  return rowCount > 1 ? targets : [];
}

function flattenListItems(items) {
  return items.flatMap((item) => [item.content, ...flattenListItems(item.items)]);
}

function getInlineLineRanges(document, container) {
  const lineBreaks = Array.from(container.querySelectorAll("br"));
  return [...lineBreaks, null].map((lineBreak, index) => {
    const range = document.createRange();
    range.selectNodeContents(container);
    if (index) {range.setStartAfter(lineBreaks[index - 1]);}
    if (lineBreak) {range.setEndBefore(lineBreak);}
    return range;
  });
}

function splitInlineHtml(document, html) {
  const template = document.createElement("template");
  template.innerHTML = html;
  return getInlineLineRanges(document, template.content).map((range) => {
    const result = document.createElement("div");
    result.appendChild(range.cloneContents());
    let parent = range.commonAncestorContainer;
    while (parent !== template.content) {
      const wrapper = parent.cloneNode(false);
      wrapper.append(...result.childNodes);
      result.appendChild(wrapper);
      parent = parent.parentNode;
    }
    return result.innerHTML;
  });
}

function convertListItems(items, format) {
  return { type: "list", data: { style: format, meta: {}, items } };
}

function groupSelectedRows(items, selectedRows) {
  if (!selectedRows) {return [{ items, shouldConvert: true }];}
  const selected = new Set(selectedRows);
  const groups = [];
  for (const [index, item] of items.entries()) {
    const shouldConvert = selected.has(index);
    const last = groups[groups.length - 1];
    if (last?.shouldConvert === shouldConvert) {last.items.push(item);}
    else {groups.push({ items: [item], shouldConvert });}
  }
  return groups;
}

function convertList(data, selectedRows, format) {
  if (data.style === format) {return [];}
  return groupSelectedRows(data.items, selectedRows).flatMap(({ items, shouldConvert }) => (
    shouldConvert
      ? convertSelectedListItems(items, format)
      : [{ type: "list", data: { ...data, items } }]
  ));
}

function convertSelectedListItems(items, format) {
  if (TASK_NOTES_TEXT_BLOCK_TYPES.includes(format) || typeof format === "number") {
    return convertInlineLines(flattenListItems(items), format);
  }
  return [convertListItems(items, format)];
}

function convertInlineLines(lines, format) {
  if (typeof format === "number") {
    return lines.filter((text) => text.trim()).map((text) => ({ type: "header", data: { text, level: format } }));
  }
  if (TASK_NOTES_TEXT_BLOCK_TYPES.includes(format)) {return [{ type: format, data: { text: lines.join("<br>") } }];}
  const items = lines.filter((content) => content.trim()).map((content) => ({ content, meta: {}, items: [] }));
  return items.length ? [convertListItems(items, format)] : [];
}

function convertNotesBlock(document, saved, selectedRows, format) {
  if (saved.tool === "list") {return convertList(saved.data, selectedRows, format);}
  if (!TASK_NOTES_TEXT_BLOCK_TYPES.includes(saved.tool) || saved.tool === format) {return [];}
  if (saved.tool === "header" && saved.data.level === format) {return [];}
  return groupSelectedRows(splitInlineHtml(document, saved.data.text), selectedRows).flatMap(({ items, shouldConvert }) => (
    shouldConvert
      ? convertInlineLines(items, format)
      : [{ type: saved.tool, data: { ...saved.data, text: items.join("<br>") } }]
  ));
}

async function prepareConversions(document, blocks, targets, format) {
  return Promise.all(targets.map(async ({ block, selectedRows }) => {
    const api = blocks.getById(block.dataset.id);
    const saved = await api?.save();
    return {
      id: api?.id,
      replacements: saved ? convertNotesBlock(document, saved, selectedRows, format) : [],
      textToChecklist: format === TASK_NOTES_CHECKLIST_STYLE && TASK_NOTES_TEXT_BLOCK_TYPES.includes(saved?.tool)
    };
  }));
}

function mergeAdjacentTextChecklists(blocks, conversions) {
  let previous;
  for (const conversion of conversions) {
    const { id, replacements, textToChecklist } = conversion;
    if (!textToChecklist || !replacements.length) {
      previous = null;
      continue;
    }
    const index = blocks.getBlockIndex(id);
    const first = replacements[0];
    const last = replacements[replacements.length - 1];
    if (previous && index === previous.index + 1 && first.type === "list") {
      previous.list.data.items = previous.list.data.items.concat(first.data.items);
      replacements.shift();
      if (!replacements.length) {
        conversion.removeOriginal = true;
        previous.index = index;
        continue;
      }
    }
    previous = last.type === "list" ? { index, list: last } : null;
  }
}

function applyConversions(editor, conversions) {
  const { blocks } = editor;
  mergeAdjacentTextChecklists(blocks, conversions);
  let lastBlock;
  for (const { id, replacements, removeOriginal } of conversions) {
    if (removeOriginal) {
      blocks.delete(blocks.getBlockIndex(id));
      continue;
    }
    if (!replacements.length) {continue;}
    const index = blocks.getBlockIndex(id);
    const [first, ...rest] = replacements;
    lastBlock = blocks.insert(first.type, first.data, undefined, index, false, true, id);
    if (rest.length) {
      const inserted = blocks.insertMany(rest, index + 1);
      lastBlock = inserted[inserted.length - 1];
    }
  }
  if (lastBlock) {editor.caret.setToBlock(lastBlock, "end");}
  return Boolean(lastBlock);
}

function copySelectedRows(document, { tool, data }, selectedRows) {
  if (!selectedRows) {return { type: tool, data: structuredClone(data) };}
  if (tool === "list") {
    const items = selectedRows.map((index) => data.items[index]);
    return { type: tool, data: structuredClone({ ...data, items }) };
  }
  const lines = splitInlineHtml(document, data.text);
  return { type: tool, data: { ...data, text: selectedRows.map((index) => lines[index]).join("<br>") } };
}

async function prepareDuplicates(document, blocks, targets) {
  const copies = await Promise.all(targets.map(async ({ block, selectedRows }) => {
    const saved = await blocks.getById(block.dataset.id)?.save();
    return saved ? copySelectedRows(document, saved, selectedRows) : null;
  }));
  if (copies.some((copy) => !copy)) {return null;}
  return { copies, afterId: targets[targets.length - 1].block.dataset.id };
}

function getMenuTarget(targets) {
  return targets.find(({ content }) => !content.matches(`${TASK_NOTES_CODE_CONTENT_SELECTOR},.${TASK_NOTES_ATTACHMENT_BLOCK_CLASS}`)) ?? targets[0];
}

function getSelectionRowRect(document, { content, selectedRows }, fallback) {
  const index = selectedRows?.[0] ?? 0;
  if (content.matches(".cdx-list")) {
    const row = content.children[index];
    const text = row?.querySelector(`:scope > ${TASK_NOTES_CHECKLIST_SELECTION.contentSelector}`);
    return (text ?? row)?.getBoundingClientRect() ?? fallback;
  }
  if (!content.querySelector("br")) {return fallback;}
  return getInlineLineRanges(document, content)[index]?.getBoundingClientRect() ?? fallback;
}

function positionConversionHandle(holder, toolbar, handle, target) {
  const contentRect = target.content.getBoundingClientRect();
  const row = getSelectionRowRect(holder.ownerDocument, target, contentRect);
  const alignedTop = row.top + (row.height - handle.offsetHeight) * TASK_NOTES_ROW_MIDPOINT;
  const visibleTop = Math.max(alignedTop, holder.getBoundingClientRect().top);
  toolbar.style.setProperty(TASK_NOTES_BULK_TOOLBAR_TOP, `${visibleTop - toolbar.parentElement.getBoundingClientRect().top}px`);
}

function setTemporaryAttributes(element, attributes) {
  const original = Object.entries(attributes).map(([name, value]) => {
    const previous = element.getAttribute(name);
    element.setAttribute(name, value);
    return [name, previous];
  });
  return () => {
    for (const [name, value] of original) {
      if (value === null) {element.removeAttribute(name);}
      else {element.setAttribute(name, value);}
    }
  };
}

function createBulkToolbar(holder) {
  let active;

  function show(target) {
    if (!active) {
      const handle = holder.querySelector(TASK_NOTES_BLOCK_HANDLE_SELECTOR);
      const toolbar = handle?.closest(TASK_NOTES_BLOCK_TOOLBAR_SELECTOR);
      if (!toolbar) {return;}
      const restoreToolbar = setTemporaryAttributes(toolbar, { "data-test-skedpal": TASK_NOTES_BULK_TOOLBAR_TEST_ID });
      const restoreHandle = setTemporaryAttributes(handle, {
        "data-test-skedpal": TASK_NOTES_BULK_HANDLE_TEST_ID,
        "aria-label": "Selected block actions",
        role: "button",
        tabindex: "0"
      });
      active = { toolbar, handle, restoreToolbar, restoreHandle };
    }
    positionConversionHandle(holder, active.toolbar, active.handle, target);
  }

  function hide() {
    if (!active) {return;}
    active.toolbar.style.removeProperty(TASK_NOTES_BULK_TOOLBAR_TOP);
    active.restoreHandle();
    active.restoreToolbar();
    active = null;
  }

  return { show, hide, get handle() { return active?.handle; } };
}

function installSelectionListeners(holder, handlers) {
  const document = holder.ownerDocument;
  const bindings = [
    [document, "pointerdown", handlers.pointerdown, true],
    [document, "mousedown", handlers.controlMousedown, true],
    [document, "selectionchange", handlers.update],
    [document, "keydown", handlers.controlKeydown, true],
    [holder, "click", handlers.controlClick, true],
    [holder, "pointerup", handlers.update],
    [holder, "keyup", handlers.update],
    [holder, "keydown", handlers.keydown, true],
    [holder, "scroll", handlers.scroll]
  ];
  for (const [target, type, listener, capture] of bindings) {
    target.addEventListener(type, listener, capture);
  }
  return () => {
    for (const [target, type, listener, capture] of bindings) {
      target.removeEventListener(type, listener, capture);
    }
  };
}

function readConversionFormat(item) {
  const name = item.dataset.itemName;
  if (name === "header") {
    const level = Number(item.querySelector(`[${TASK_NOTES_HEADER_LEVEL_ATTRIBUTE}]`)?.getAttribute(TASK_NOTES_HEADER_LEVEL_ATTRIBUTE));
    return TASK_NOTES_HEADER_LEVELS.includes(level) ? level : TASK_NOTES_DEFAULT_HEADER_LEVEL;
  }
  if (TASK_NOTES_TEXT_BLOCK_TYPES.includes(name)) {return name;}
  if (name !== "list") {return null;}
  return item.querySelector(`[${TASK_NOTES_LIST_STYLE_ATTRIBUTE}]`)?.getAttribute(TASK_NOTES_LIST_STYLE_ATTRIBUTE);
}

function createNativeBulkSettings(holder, getEditor) {
  let releaseHighlights;

  function release() {
    releaseHighlights?.();
    releaseHighlights = null;
  }

  function close() {
    if (!releaseHighlights) {return;}
    getEditor()?.toolbar?.toggleBlockSettings(false);
    release();
  }

  function toggle(targets) {
    if (holder.querySelector(TASK_NOTES_OPEN_BLOCK_SETTINGS_SELECTOR)) {close(); return;}
    const editor = getEditor();
    const id = getMenuTarget(targets)?.block.dataset.id;
    if (!editor?.toolbar || !id) {return;}
    release();
    const restoreBlocks = targets.filter(({ selectedRows }) => !selectedRows).map(({ block }) =>
      setTemporaryAttributes(block, { "data-test-skedpal": "task-notes-bulk-selected-block" })
    );
    releaseHighlights = () => restoreBlocks.forEach((restore) => restore());
    editor.caret.setToBlock(id, "start");
    editor.toolbar.toggleBlockSettings(true);
  }

  function contains(node) {
    return Boolean(releaseHighlights && holder.contains(node) && node?.closest?.(TASK_NOTES_BLOCK_SETTINGS_SELECTOR));
  }

  return { toggle, close, release, contains, get active() { return Boolean(releaseHighlights); } };
}

function isDeleteNotesShortcut(event, holder, settings) {
  return (event.key === "Backspace" || event.key === "Delete")
    && !event.defaultPrevented && !event.isComposing && !settings.active
    && holder.contains(event.target) && !event.target?.matches?.("input");
}

function getNotesDeletion(event, holder, settings, onDelete) {
  if (!onDelete || !isDeleteNotesShortcut(event, holder, settings)) {return null;}
  if (holder.hasAttribute(TASK_NOTES_BULK_ALL_ATTRIBUTE)) {return () => onDelete(null);}
  const selection = readNotesDeletionSelection(holder, CHECKLIST_MARKER_SELECTOR);
  return selection.size ? () => onDelete(selection) : null;
}

function createConversionControlHandlers(holder, toolbar, settings, { openSettings, clearSelection, convert, duplicate, onDelete }) {
  function controlMousedown(event) {
    if (toolbar.handle?.contains(event.target) || settings.contains(event.target)) {event.stopImmediatePropagation();}
  }

  async function controlClick(event) {
    if (toolbar.handle?.contains(event.target)) {openSettings(); return;}
    if (!settings.contains(event.target)) {return;}
    const item = event.target.closest("[data-item-name]");
    if (!item) {return;}
    const format = readConversionFormat(item);
    if (format || item.dataset.itemName === TASK_NOTES_DUPLICATE_ACTION) {
      event.stopImmediatePropagation();
      await (format ? convert(format) : duplicate());
      return;
    }
    if (TASK_NOTES_NATIVE_BLOCK_ACTIONS.includes(item.dataset.itemName)) {
      settings.release();
      clearSelection();
    }
  }

  function dismissFromKeyboard(event) {
    event.stopImmediatePropagation();
    event.preventDefault();
    clearSelection();
    holder.focus({ preventScroll: true });
  }

  function handleGripKeydown(event) {
    if (event.key === "Escape") {dismissFromKeyboard(event); return;}
    event.stopImmediatePropagation();
    if (event.key !== "Enter" && event.key !== " ") {return;}
    event.preventDefault();
    if (!event.repeat) {openSettings();}
  }

  function controlKeydown(event) {
    const handle = toolbar.handle;
    const remove = getNotesDeletion(event, holder, settings, onDelete);
    if (remove) {
      dismissFromKeyboard(event);
      void remove();
      return;
    }
    if (event.key === "Escape" && settings.active && holder.contains(event.target)) {
      dismissFromKeyboard(event);
      return;
    }
    if (handle?.contains(event.target)) {
      handleGripKeydown(event);
      return;
    }
    if (!handle || settings.active || !isForwardTabFromHolder(event, holder)) {return;}
    event.preventDefault();
    event.stopImmediatePropagation();
    handle.focus({ preventScroll: true });
  }

  return { controlMousedown, controlClick, controlKeydown };
}

function isForwardTabFromHolder(event, holder) {
  return event.target === holder && event.key === "Tab" && !event.shiftKey;
}

function createBulkSelectionEditor(holder, getEditor, { getTargets, clearSelection, onBlockMutation }) {
  let editing = false;

  async function editSelection(prepare, apply) {
    const editor = getEditor();
    const selection = getTargets();
    if (!editor?.blocks || editing || !selection.length) {return;}
    editing = true;
    try {
      const edit = await prepare(holder.ownerDocument, editor.blocks, selection);
      if (selection !== getTargets() || !selection.every(({ block }) => holder.contains(block))) {return;}
      clearSelection();
      if (edit && apply(editor, edit)) {onBlockMutation?.();}
    } catch (error) {
      clearSelection();
      console.warn("Failed to edit selected task notes.", error);
    } finally {
      editing = false;
    }
  }

  function convert(format) {
    return editSelection(
      (document, blocks, selection) => prepareConversions(document, blocks, selection, format), applyConversions
    );
  }

  function duplicate() {
    return editSelection(prepareDuplicates, (editor, { copies, afterId }) => insertTaskNotesCopies(editor, copies, afterId));
  }

  return { convert, duplicate, get editing() {return editing;} };
}

export function setupTaskNotesBulkConversion(holder, getEditor, { onBlockMutation, onDelete } = {}) {
  const document = holder.ownerDocument;
  if (!document?.getSelection || !holder.querySelector) {return () => {};}
  const toolbar = createBulkToolbar(holder), selectAll = createTaskNotesSelectAll(holder, getEditor);
  const settings = createNativeBulkSettings(holder, getEditor);
  let targets = [];
  const selectionEditor = createBulkSelectionEditor(holder, getEditor, { getTargets: () => targets, clearSelection, onBlockMutation });

  function clearSelection() {
    selectAll.reset();
    if (holder.hasAttribute(TASK_NOTES_BULK_ALL_ATTRIBUTE)) {
      holder.removeAttribute(TASK_NOTES_BULK_ALL_ATTRIBUTE);
      if (readNotesRange(holder)) {document.getSelection().removeAllRanges();}
    }
    targets = [];
    settings.close();
    toolbar.hide();
  }

  function isControl(node) {
    return settings.contains(node) || toolbar.handle?.contains(node);
  }

  function handlePointerDown(event) {
    if (isControl(event.target) || event.target?.closest?.(TASK_NOTES_CONTEXT_MENU_SELECTOR)) {return;}
    const inside = holder.contains(event.target);
    if (inside && event.button === TASK_NOTES_CONTEXT_MOUSE_BUTTON) {return;}
    if (settings.active || !inside) {clearSelection(); return;}
    if (!holder.hasAttribute(TASK_NOTES_BULK_ALL_ATTRIBUTE)) {selectAll.reset(); return;}
    if (!event.target?.closest?.(TASK_NOTES_CHECKLIST_TOGGLE_SELECTOR)) {clearSelection();}
  }

  function positionControl() {
    if (targets.length) {toolbar.show(getMenuTarget(targets));}
    else {toolbar.hide();}
  }

  function updateSelection() {
    if (selectionEditor.editing || settings.active || isControl(document.activeElement)) {return;}
    if (!toolbar.handle && !holder.contains(document.activeElement)) {return;}
    targets = selectAll.isTextSelected() ? [] : readNotesSelection(holder);
    positionControl();
  }

  function handleKeydown(event) {
    if (settings.active || isControl(event.target)) {return;}
    if (event.key === "Escape" && holder.hasAttribute(TASK_NOTES_BULK_ALL_ATTRIBUTE)) {
      event.preventDefault();
      event.stopPropagation();
      clearSelection();
      return;
    }
    if (selectAll.handleKeydown(event)) {updateSelection();}
  }

  function openSettings() {settings.toggle(targets);}
  function deleteAllSelectedBlocks() {
    if (!holder.hasAttribute(TASK_NOTES_BULK_ALL_ATTRIBUTE)) {return;}
    clearSelection();
    void onDelete?.(null);
  }

  const removeListeners = installSelectionListeners(holder, {
    ...createConversionControlHandlers(holder, toolbar, settings, {
      openSettings, clearSelection, onDelete, convert: selectionEditor.convert, duplicate: selectionEditor.duplicate
    }),
    pointerdown: handlePointerDown, update: updateSelection, keydown: handleKeydown,
    scroll: positionControl
  });
  function cleanup() {
    removeListeners();
    clearSelection();
  }
  return Object.assign(cleanup, {
    clearSelection,
    contextActions: { "block-convert": openSettings, "block-duplicate": selectionEditor.duplicate, "block-delete": deleteAllSelectedBlocks }
  });
}
