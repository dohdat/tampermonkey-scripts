import { domRefs } from "../constants.js";
import { TASK_NOTES_ALLOWED_TAGS, TASK_NOTES_INLINE_COMMANDS, TASK_NOTES_TOGGLE_COMMANDS } from "./task-notes-constants.js";
import { buildTaskNotesSanitizedAttributeString, resolveTaskNotesSelectionLinkHref, executeTaskNotesToolbarCommandById } from "./task-notes-command-actions.js";
import { clearLatchedTaskNotesBlockFormatting, queueTaskNotesEmptyEditorFormattingReset, resetTaskNotesEmptyFormattingResetQueue } from "./task-notes-block-format.js";
import { consumeTaskNotesMouseDownState } from "./task-notes-mousedown-state.js";
import { createTaskNotesEditorHandlers } from "./task-notes-editor-handlers.js";
import { resolveTaskNotesCommandState, updateTaskNotesToolbarState } from "./task-notes-toolbar-state.js";
import {
  closeTaskNotesLinkEditor,
  ensureTaskNotesToolbar,
  findTaskNotesLinkEditorActionTarget,
  focusTaskNotesLinkEditor,
  getTaskNotesLinkEditorValue,
  isTaskNotesLinkEditorInputTarget,
  isTaskNotesLinkEditorOpen,
  openTaskNotesLinkEditor,
  prepareTaskNotesEditorElement
} from "./task-notes-toolbar.js";
import { setupTaskNotesEditorListeners } from "./task-notes-listeners.js";
import { applyTaskNotesToolbarPosition, resetTaskNotesToolbarPosition, resolveTaskNotesSelectionAnchorRect } from "./task-notes-toolbar-position.js";
import { extractTaskNotesEditorJsText, isTaskNotesEditorJsValue, renderTaskNotesEditorJsHtml } from "./task-notes-editorjs-data.js";
import { linkifyTaskNotesText } from "./task-notes-autolink.js";

const TASK_NOTES_ELEMENT_NODE = 1;
const TASK_NOTES_TEXT_NODE = 3;
let taskNotesEditorCleanup = null;
let taskNotesEditorSelection = null;

function normalizeNotesValue(value) {
  if (typeof value !== "string") {return "";}
  return value.replace(/\r\n/g, "\n").trim();
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function looksLikeHtml(value) {
  return /<\/?[a-z][\s\S]*>/i.test(value);
}

function convertPlainTextNotesToHtml(value) {
  const normalized = normalizeNotesValue(value);
  if (!normalized) {return "";}
  return normalized
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

function normalizeNotesHtmlSource(value) {
  const normalized = normalizeNotesValue(value);
  if (!normalized) {return "";}
  return looksLikeHtml(normalized) ? normalized : convertPlainTextNotesToHtml(normalized);
}

function sanitizeNotesNodes(nodes, options = {}) {
  return Array.from(nodes || []).map((node) => sanitizeNotesNode(node, options)).join("");
}

function isSanitizableTextNode(node) {
  return node?.nodeType === TASK_NOTES_TEXT_NODE;
}

function isSanitizableElementNode(node) {
  return node?.nodeType === TASK_NOTES_ELEMENT_NODE;
}

function resolveAllowedNotesTag(node) {
  const tagName = String(node?.tagName || "").toLowerCase();
  return TASK_NOTES_ALLOWED_TAGS[tagName] || "";
}

function shouldDropEmptyNotesTag(tagName, innerHtml) {
  return (tagName === "p" || tagName === "li") && !innerHtml.trim();
}

function buildSanitizedNotesTag(tagName, innerHtml, attributes = "") {
  if (!tagName) {return innerHtml;}
  if (tagName === "br") {return "<br>";}
  if (shouldDropEmptyNotesTag(tagName, innerHtml)) {return "";}
  return `<${tagName}${attributes}>${innerHtml}</${tagName}>`;
}

function shouldLinkifyTaskNotesChildText(tagName, options) {
  if (options.linkifyText === false) {return false;}
  return !["a", "code", "pre"].includes(tagName);
}

function sanitizeNotesNode(node, options = {}) {
  if (!node) {return "";}
  if (isSanitizableTextNode(node)) {
    return options.linkifyText === false
      ? escapeHtml(node.textContent || "")
      : linkifyTaskNotesText(node.textContent || "");
  }
  if (!isSanitizableElementNode(node)) {
    return "";
  }
  const allowedTag = resolveAllowedNotesTag(node);
  const innerHtml = sanitizeNotesNodes(node.childNodes, {
    linkifyText: shouldLinkifyTaskNotesChildText(allowedTag, options)
  });
  const attributes = buildTaskNotesSanitizedAttributeString(allowedTag, node);
  return buildSanitizedNotesTag(allowedTag, innerHtml, attributes);
}

function sanitizeNotesHtmlWithDom(value) {
  if (typeof DOMParser !== "function") {
    return normalizeNotesHtmlSource(value);
  }
  const sourceHtml = isTaskNotesEditorJsValue(value)
    ? renderTaskNotesEditorJsHtml(value)
    : normalizeNotesHtmlSource(value);
  if (!sourceHtml) {return "";}
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${sourceHtml}</div>`, "text/html");
  const container = doc.body.firstElementChild || doc.body;
  return sanitizeNotesNodes(container.childNodes)
    .replace(/(?:<br>\s*){3,}/g, "<br><br>")
    .trim();
}

function sanitizeNotesHtmlFallback(value) {
  return normalizeNotesValue(value);
}

function convertHtmlNotesToText(value) {
  if (isTaskNotesEditorJsValue(value)) {
    return extractTaskNotesEditorJsText(value);
  }
  const normalized = normalizeNotesValue(value);
  if (!normalized) {return "";}
  if (!looksLikeHtml(normalized)) {return normalized;}
  if (typeof DOMParser !== "function") {
    return normalized
      .replace(/<\/(p|div|li|ul|ol)>/gi, "\n")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${normalized}</div>`, "text/html");
  const container = doc.body.firstElementChild || doc.body;
  return extractTextFromNodes(container.childNodes).replace(/\n{3,}/g, "\n\n").trim();
}

function extractTextFromNodes(nodes) {
  return Array.from(nodes || []).map((node, index) => extractTextFromNode(node, index + 1)).join("");
}

function isListContainerTag(tagName) {
  return tagName === "ul" || tagName === "ol";
}

function isParagraphLikeTag(tagName) {
  return tagName === "p" || tagName === "div" || tagName === "h1" || tagName === "pre";
}

function extractListContainerText(node, prefix) {
  return Array.from(node.children || []).map((child, index) => {
    const itemPrefix = prefix ? `${index + 1}. ` : "- ";
    return extractListItemText(child, itemPrefix);
  }).join("");
}

function extractParagraphLikeText(node) {
  const innerText = extractTextFromNodes(node.childNodes);
  const trimmed = innerText.trim();
  return trimmed ? `${trimmed}\n\n` : "";
}

function extractStructuredTextFromElement(node, tagName, position) {
  if (tagName === "br") {return "\n";}
  if (tagName === "ul") {return extractListContainerText(node, false);}
  if (tagName === "ol") {return extractListContainerText(node, true);}
  if (tagName === "li") {return extractListItemText(node, `${position}. `);}
  if (isParagraphLikeTag(tagName)) {return extractParagraphLikeText(node);}
  return null;
}

function extractTextFromNode(node, position = 1) {
  if (!node) {return "";}
  if (isSanitizableTextNode(node)) {
    return node.textContent || "";
  }
  if (!isSanitizableElementNode(node)) {
    return "";
  }
  const tagName = String(node.tagName || "").toLowerCase();
  const structuredText = extractStructuredTextFromElement(node, tagName, position);
  if (structuredText !== null) {return structuredText;}
  return extractTextFromNodes(node.childNodes);
}

function extractListItemText(node, prefix) {
  const inlineParts = [];
  const nestedParts = [];
  Array.from(node.childNodes || []).forEach((child) => {
    const tagName = String(child?.tagName || "").toLowerCase();
    if (isListContainerTag(tagName)) {
      nestedParts.push(extractTextFromNode(child));
      return;
    }
    inlineParts.push(extractTextFromNode(child));
  });
  const line = `${prefix}${inlineParts.join("").trim()}`.trimEnd();
  const nested = nestedParts.join("").trim();
  if (!nested) {
    return `${line}\n`;
  }
  return `${line}\n${nested}\n`;
}

function getTaskNotesEditorRefs() {
  const resolvedEditor = typeof document?.getElementById === "function"
    ? document.getElementById("task-notes-editor")
    : null;
  const resolvedInput = typeof document?.getElementById === "function"
    ? document.getElementById("task-notes")
    : null;
  return {
    taskNotesEditor: resolvedEditor || domRefs.taskNotesEditor,
    taskNotesInput: resolvedInput || domRefs.taskNotesInput
  };
}

function findTaskNotesToolbarCommandButton(target) {
  return target?.closest?.("button[data-command-id]") || null;
}

function supportsDocumentCommandState() {
  return typeof document?.queryCommandState === "function";
}

function supportsExecCommand() {
  return typeof document?.execCommand === "function";
}

function supportsDocumentRange() {
  return typeof document?.createRange === "function";
}

function isTaskNotesToggleCommand(commandId) {
  return TASK_NOTES_TOGGLE_COMMANDS.includes(String(commandId || "").toLowerCase());
}

function isTaskNotesInlineCommand(commandId) {
  return TASK_NOTES_INLINE_COMMANDS.includes(String(commandId || "").toLowerCase());
}

export function resolveTaskNotesAutoListCommand(value) {
  const normalized = String(value || "").replace(/\u00a0/g, " ").trim();
  if (normalized === "-" || normalized === "*") {return "insertunorderedlist";}
  if (/^\d+[.)]$/.test(normalized)) {return "insertorderedlist";}
  return "";
}

/* c8 ignore start */
function canUseTaskNotesSelection() {
  return typeof window?.getSelection === "function";
}

function getTaskNotesSelection() {
  if (!canUseTaskNotesSelection()) {return null;}
  return window.getSelection();
}

function selectionBelongsToTaskNotesEditor(taskNotesEditor, selection) {
  if (!taskNotesEditor || !selection) {return false;}
  const anchorNode = selection.anchorNode || null;
  if (!anchorNode) {return false;}
  if (typeof taskNotesEditor.contains === "function") {
    return taskNotesEditor.contains(anchorNode);
  }
  return anchorNode === taskNotesEditor;
}

function saveTaskNotesSelection(taskNotesEditor) {
  const selection = getTaskNotesSelection();
  if (!selection?.rangeCount) {return;}
  if (!selectionBelongsToTaskNotesEditor(taskNotesEditor, selection)) {return;}
  const range = selection.getRangeAt(0);
  if (!range) {return;}
  taskNotesEditorSelection = typeof range.cloneRange === "function" ? range.cloneRange() : range;
}

function restoreTaskNotesSelection(taskNotesEditor, selectionRange = undefined) {
  const rangeToRestore = selectionRange === undefined ? taskNotesEditorSelection : selectionRange;
  if (!rangeToRestore) {return false;}
  const selection = getTaskNotesSelection();
  if (!selection?.removeAllRanges || !selection?.addRange) {return false;}
  taskNotesEditor.focus?.();
  selection.removeAllRanges();
  const range = typeof rangeToRestore.cloneRange === "function"
    ? rangeToRestore.cloneRange()
    : rangeToRestore;
  selection.addRange(range);
  return true;
}

function getSavedTaskNotesSelectionRange() {
  if (!taskNotesEditorSelection) {return null;}
  return typeof taskNotesEditorSelection.cloneRange === "function"
    ? taskNotesEditorSelection.cloneRange()
    : taskNotesEditorSelection;
}

function refocusTaskNotesEditor(taskNotesEditor) {
  if (!taskNotesEditor) {return;}
  restoreTaskNotesSelection(taskNotesEditor);
  taskNotesEditor.focus?.();
}

function queueTaskNotesEditorRefocus(taskNotesEditor) {
  if (typeof queueMicrotask === "function") {
    queueMicrotask(() => refocusTaskNotesEditor(taskNotesEditor));
    return;
  }
  setTimeout(() => refocusTaskNotesEditor(taskNotesEditor), 0);
}
/* c8 ignore stop */

function resolveTaskNotesToolbarContainer(toolbar, taskNotesEditor) {
  return toolbar?.parentNode || taskNotesEditor?.parentNode || null;
}

function positionTaskNotesToolbar(toolbar, taskNotesEditor) {
  const selection = getTaskNotesSelection();
  if (!selectionBelongsToTaskNotesEditor(taskNotesEditor, selection)) {
    resetTaskNotesToolbarPosition(toolbar);
    return false;
  }
  const container = resolveTaskNotesToolbarContainer(toolbar, taskNotesEditor);
  const selectionRect = resolveTaskNotesSelectionAnchorRect(selection);
  const containerRect = container?.getBoundingClientRect?.() || null;
  return applyTaskNotesToolbarPosition(toolbar, containerRect, selectionRect);
}

/* c8 ignore start */
function getTaskNotesSelectionNode(node) {
  return node?.nodeType === TASK_NOTES_TEXT_NODE ? node.parentNode || null : node || null;
}

function isTaskNotesBlockTag(tagName) {
  return tagName === "p" || tagName === "div" || tagName === "li";
}

function resolveTaskNotesBlockElement(taskNotesEditor, node) {
  let current = getTaskNotesSelectionNode(node);
  while (current && current !== taskNotesEditor) {
    const tagName = String(current.tagName || "").toLowerCase();
    if (isTaskNotesBlockTag(tagName)) {return current;}
    current = current.parentNode || null;
  }
  return taskNotesEditor || null;
}

function getTaskNotesTextBeforeCursor(blockElement, range) {
  if (!blockElement || !range || !supportsDocumentRange()) {return "";}
  try {
    const prefixRange = document.createRange();
    prefixRange.selectNodeContents(blockElement);
    prefixRange.setEnd(range.startContainer, range.startOffset);
    return prefixRange.toString();
  } catch {
    return "";
  }
}

function createTaskNotesAutoList(listTag) {
  const list = document.createElement(listTag);
  const item = document.createElement("li");
  item.appendChild(document.createElement("br"));
  list.appendChild(item);
  return { list, item };
}

function focusTaskNotesListItem(item) {
  const selection = getTaskNotesSelection();
  if (!selection?.removeAllRanges || !selection?.addRange || !supportsDocumentRange()) {
    item?.focus?.();
    return;
  }
  const range = document.createRange();
  range.selectNodeContents(item);
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
}

function replaceTaskNotesBlockWithList(taskNotesEditor, blockElement, listTag) {
  const { list, item } = createTaskNotesAutoList(listTag);
  if (blockElement && blockElement !== taskNotesEditor && blockElement.parentNode) {
    blockElement.parentNode.insertBefore(list, blockElement);
    blockElement.remove?.();
  } else if (taskNotesEditor) {
    taskNotesEditor.innerHTML = "";
    taskNotesEditor.appendChild(list);
  }
  focusTaskNotesListItem(item);
}

function isTaskNotesAutoListShortcutEvent(event) {
  return Boolean(event) && (event.key === " " || event.code === "Space" || event.key === "Spacebar");
}

function getTaskNotesShortcutSelectionRange() {
  const selection = getTaskNotesSelection();
  if (!selection?.rangeCount || selection.isCollapsed === false) {return null;}
  const range = selection.getRangeAt(0);
  if (!range?.collapsed) {return null;}
  return range;
}

function normalizeTaskNotesBlockText(value) {
  return String(value || "").replace(/\u00a0/g, " ").trim();
}

function resolveTaskNotesAutoListType(commandId) {
  return commandId === "insertorderedlist" ? "ol" : "ul";
}

function resolveTaskNotesAutoListContext(taskNotesEditor, range) {
  const blockElement = resolveTaskNotesBlockElement(taskNotesEditor, range.startContainer);
  if (!blockElement) {return null;}
  const commandId = resolveTaskNotesAutoListCommand(getTaskNotesTextBeforeCursor(blockElement, range));
  if (!commandId) {return null;}
  const blockText = normalizeTaskNotesBlockText(blockElement.textContent);
  if (resolveTaskNotesAutoListCommand(blockText) !== commandId) {return null;}
  return { blockElement, listTag: resolveTaskNotesAutoListType(commandId) };
}

function tryApplyTaskNotesAutoListShortcut(taskNotesEditor, event) {
  if (!taskNotesEditor || !isTaskNotesAutoListShortcutEvent(event)) {return false;}
  const range = getTaskNotesShortcutSelectionRange();
  if (!range) {return false;}
  const autoListContext = resolveTaskNotesAutoListContext(taskNotesEditor, range);
  if (!autoListContext) {return false;}
  event.preventDefault?.();
  replaceTaskNotesBlockWithList(taskNotesEditor, autoListContext.blockElement, autoListContext.listTag);
  return true;
}
/* c8 ignore stop */

function isTaskNotesEditorEffectivelyEmpty(taskNotesEditor) {
  return !extractTaskNotesPlainText(taskNotesEditor?.innerHTML || "");
}

function resetLatchedTaskNotesInlineCommands(taskNotesEditor) {
  if (!taskNotesEditor || !isTaskNotesEditorEffectivelyEmpty(taskNotesEditor)) {return;}
  if (!supportsDocumentCommandState() || !supportsExecCommand()) {return;}
  TASK_NOTES_INLINE_COMMANDS.forEach((commandId) => {
    if (document.queryCommandState(commandId)) {
      document.execCommand(commandId, false, null);
    }
  });
  clearLatchedTaskNotesBlockFormatting(taskNotesEditor, isTaskNotesEditorEffectivelyEmpty);
}

function syncTaskNotesInputFromEditor() {
  const { taskNotesEditor, taskNotesInput } = getTaskNotesEditorRefs();
  if (!taskNotesEditor || !taskNotesInput) {return "";}
  const sanitized = sanitizeTaskNotesHtml(taskNotesEditor.innerHTML || "");
  taskNotesInput.value = sanitized;
  return sanitized;
}

function executeTaskNotesToolbarCommand(taskNotesEditor, commandId, commandValue = "") {
  if (!commandId) {return false;}
  const savedSelectionRange = getSavedTaskNotesSelectionRange();
  return executeTaskNotesToolbarCommandById(commandId, {
    focusEditor: () => taskNotesEditor?.focus?.(),
    getSelection: getTaskNotesSelection,
    getSavedSelectionRange: () => savedSelectionRange,
    isCommandActive: (candidateCommandId) =>
      resolveTaskNotesCommandState({
        taskNotesEditor,
        commandId: candidateCommandId,
        isTaskNotesInlineCommand,
        getTaskNotesSelection
      }),
    linkHref: commandValue,
    restoreSelection: () => restoreTaskNotesSelection(taskNotesEditor, savedSelectionRange)
  });
}

function syncTaskNotesToolbarState(toolbar, taskNotesEditor) {
  updateTaskNotesToolbarState({
    toolbar,
    taskNotesEditor,
    isTaskNotesToggleCommand,
    isTaskNotesInlineCommand,
    getTaskNotesSelection,
    positionTaskNotesToolbar,
    resetTaskNotesToolbarPosition
  });
}

function clearTaskNotesLatchedInlineCommand(taskNotesEditor, commandId) {
  if (!supportsDocumentCommandState() || !supportsExecCommand()) {return;}
  const isAppliedAtCaret = resolveTaskNotesCommandState({
    taskNotesEditor,
    commandId,
    isTaskNotesInlineCommand,
    getTaskNotesSelection
  });
  if (isAppliedAtCaret) {return;}
  try {
    if (!document.queryCommandState(commandId)) {return;}
  } catch {
    return;
  }
  document.execCommand(commandId, false, null);
}

export function resetTaskNotesLatchedInlineTypingState(taskNotesEditor) {
  ["bold", "italic", "underline", "strikethrough"].forEach((commandId) => {
    clearTaskNotesLatchedInlineCommand(taskNotesEditor, commandId);
  });
  clearLatchedTaskNotesBlockFormatting(taskNotesEditor, isTaskNotesEditorEffectivelyEmpty);
}

function clearPendingTaskNotesToolbarCommand(commandId) {
  if (!supportsExecCommand()) {return;}
  if (commandId === "heading1" || commandId === "codeblock") {
    document.execCommand("formatBlock", false, "p");
    return;
  }
  if (commandId === "link") {return;}
  if (!supportsDocumentCommandState()) {return;}
  try {
    if (!document.queryCommandState(commandId)) {return;}
  } catch {
    return;
  }
  document.execCommand(commandId, false, null);
}

function resetTaskNotesPendingToolbarCommands(taskNotesEditor, commandIds = []) {
  void taskNotesEditor;
  commandIds.forEach((commandId) => {
    const normalizedCommandId = String(commandId || "").toLowerCase();
    if (!normalizedCommandId) {return;}
    clearPendingTaskNotesToolbarCommand(normalizedCommandId);
  });
}

export function sanitizeTaskNotesHtml(value) {
  const sourceHtml = isTaskNotesEditorJsValue(value)
    ? renderTaskNotesEditorJsHtml(value)
    : normalizeNotesHtmlSource(value);
  if (!sourceHtml) {return "";}
  const sanitized = sanitizeNotesHtmlWithDom(sourceHtml);
  if (!sanitized) {return "";}
  return looksLikeHtml(sanitized) ? sanitized : sanitizeNotesHtmlFallback(sanitized);
}

export function renderTaskNotesHtml(value) {
  return sanitizeTaskNotesHtml(value);
}

export function extractTaskNotesPlainText(value) {
  return convertHtmlNotesToText(sanitizeTaskNotesHtml(value));
}

export function hasTaskNotesContent(value) {
  return Boolean(extractTaskNotesPlainText(value));
}

export function setTaskNotesEditorValue(value) {
  const { taskNotesEditor, taskNotesInput } = getTaskNotesEditorRefs();
  const sanitized = isTaskNotesEditorJsValue(value) ? value : sanitizeTaskNotesHtml(value);
  if (taskNotesInput) {
    taskNotesInput.value = sanitized;
  }
  if (!taskNotesEditor) {return sanitized;}
  taskNotesEditor.innerHTML = sanitized;
  return sanitized;
}

export function getTaskNotesEditorValue() {
  const { taskNotesEditor, taskNotesInput } = getTaskNotesEditorRefs();
  if (!taskNotesEditor) {
    const value = taskNotesInput?.value || "";
    return isTaskNotesEditorJsValue(value) ? value : sanitizeTaskNotesHtml(value);
  }
  return syncTaskNotesInputFromEditor();
}

export function focusTaskNotesEditor() {
  const { taskNotesEditor } = getTaskNotesEditorRefs();
  if (!taskNotesEditor) {return false;}
  taskNotesEditor.focus?.({ preventScroll: true });
  return true;
}

export function initTaskNotesEditor() {
  if (taskNotesEditorCleanup) {return taskNotesEditorCleanup;}
  const { taskNotesEditor, taskNotesInput } = getTaskNotesEditorRefs();
  if (!taskNotesEditor || !taskNotesInput) {return () => {};}
  prepareTaskNotesEditorElement(taskNotesEditor);
  const toolbar = ensureTaskNotesToolbar(taskNotesEditor);
  const handlers = createTaskNotesEditorHandlers({
    taskNotesEditor,
    toolbar,
    syncTaskNotesInputFromEditor,
    saveTaskNotesSelection,
    updateTaskNotesToolbarState: syncTaskNotesToolbarState,
    resetLatchedTaskNotesInlineCommands,
    queueTaskNotesEmptyEditorFormattingReset: (taskNotesEditor, onReset) =>
      queueTaskNotesEmptyEditorFormattingReset(taskNotesEditor, isTaskNotesEditorEffectivelyEmpty, onReset),
    tryApplyTaskNotesAutoListShortcut,
    findTaskNotesToolbarCommandButton,
    findTaskNotesLinkEditorActionTarget,
    executeTaskNotesToolbarCommand,
    resolveTaskNotesSelectionLinkHref: () => resolveTaskNotesSelectionLinkHref(getTaskNotesSelection()),
    openTaskNotesLinkEditor,
    closeTaskNotesLinkEditor,
    isTaskNotesLinkEditorInputTarget,
    isTaskNotesLinkEditorOpen,
    getTaskNotesLinkEditorValue,
    focusTaskNotesLinkEditor,
    queueTaskNotesEditorRefocus,
    resetTaskNotesLatchedInlineTypingState,
    resetTaskNotesPendingToolbarCommands
  });

  const cleanupListeners = setupTaskNotesEditorListeners(
    taskNotesEditor,
    toolbar,
    handlers.handleTaskNotesInput,
    handlers.handleTaskNotesEditorFocus,
    handlers.handleTaskNotesEditorKeyDown,
    handlers.handleTaskNotesEditorMouseDown,
    handlers.handleTaskNotesEditorScroll,
    handlers.handleTaskNotesEditorSelectionChange,
    handlers.handleTaskNotesDocumentSelectionChange,
    handlers.handleTaskNotesViewportChange,
    handlers.handleTaskNotesToolbarMouseDown,
    handlers.handleTaskNotesToolbarClick,
    handlers.handleTaskNotesToolbarKeyDown
  );
  handlers.handleTaskNotesInput();

  taskNotesEditorCleanup = () => {
    cleanupListeners();
    taskNotesEditorSelection = null;
    resetTaskNotesEmptyFormattingResetQueue();
    consumeTaskNotesMouseDownState(); taskNotesEditorCleanup = null;
  };
  return taskNotesEditorCleanup;
}

export function cleanupTaskNotesEditor() {
  if (!taskNotesEditorCleanup) {return;}
  taskNotesEditorCleanup();
}
