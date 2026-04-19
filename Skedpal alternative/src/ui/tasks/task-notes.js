import { domRefs } from "../constants.js";
import { getTaskNotesInlineCommandState } from "./task-notes-inline-state.js";
import {
  armTaskNotesCollapseSelectionFromClick,
  collapseTaskNotesSelectionFromMouseDown,
  consumeTaskNotesMouseDownState,
  hasExpandedTaskNotesSelection,
  shouldCollapseTaskNotesSelectionFromClick,
  shouldPreserveTaskNotesSelectionOnMouseDown,
  syncTaskNotesSelectionPreserveState
} from "./task-notes-mousedown-state.js";
import { ensureTaskNotesToolbar, prepareTaskNotesEditorElement } from "./task-notes-toolbar.js";

const TASK_NOTES_ALLOWED_TAGS = Object.freeze({
  b: "strong",
  br: "br",
  div: "p",
  em: "em",
  h1: "p",
  h2: "p",
  h3: "p",
  h4: "p",
  h5: "p",
  h6: "p",
  i: "em",
  li: "li",
  ol: "ol",
  p: "p",
  strong: "strong",
  u: "u",
  ul: "ul"
});
const TASK_NOTES_ELEMENT_NODE = 1;
const TASK_NOTES_TEXT_NODE = 3;
const TASK_NOTES_INLINE_COMMANDS = Object.freeze(["bold", "italic", "underline"]);
const TASK_NOTES_TOGGLE_COMMANDS = Object.freeze([
  "bold",
  "italic",
  "underline",
  "insertorderedlist",
  "insertunorderedlist"
]);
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

function sanitizeNotesNodes(nodes) {
  return Array.from(nodes || []).map((node) => sanitizeNotesNode(node)).join("");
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

function buildSanitizedNotesTag(tagName, innerHtml) {
  if (!tagName) {return innerHtml;}
  if (tagName === "br") {return "<br>";}
  if (shouldDropEmptyNotesTag(tagName, innerHtml)) {return "";}
  return `<${tagName}>${innerHtml}</${tagName}>`;
}

function sanitizeNotesNode(node) {
  if (!node) {return "";}
  if (isSanitizableTextNode(node)) {
    return escapeHtml(node.textContent || "");
  }
  if (!isSanitizableElementNode(node)) {
    return "";
  }
  const allowedTag = resolveAllowedNotesTag(node);
  const innerHtml = sanitizeNotesNodes(node.childNodes);
  return buildSanitizedNotesTag(allowedTag, innerHtml);
}

function sanitizeNotesHtmlWithDom(value) {
  if (typeof DOMParser !== "function") {
    return normalizeNotesHtmlSource(value);
  }
  const sourceHtml = normalizeNotesHtmlSource(value);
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
  return tagName === "p" || tagName === "div";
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

function restoreTaskNotesSelection(taskNotesEditor) {
  if (!taskNotesEditorSelection) {return false;}
  const selection = getTaskNotesSelection();
  if (!selection?.removeAllRanges || !selection?.addRange) {return false;}
  taskNotesEditor.focus?.();
  selection.removeAllRanges();
  const range = typeof taskNotesEditorSelection.cloneRange === "function"
    ? taskNotesEditorSelection.cloneRange()
    : taskNotesEditorSelection;
  selection.addRange(range);
  return true;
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

function getTaskNotesCommandState(commandId) {
  if (!supportsDocumentCommandState()) {return false;}
  try {
    return Boolean(document.queryCommandState(commandId));
  } catch {
    return false;
  }
}


function resolveTaskNotesCommandState(taskNotesEditor, commandId) {
  const normalizedCommandId = String(commandId || "").toLowerCase();
  if (isTaskNotesInlineCommand(normalizedCommandId)) {
    const inlineState = getTaskNotesInlineCommandState(
      taskNotesEditor,
      normalizedCommandId,
      getTaskNotesSelection()
    );
    if (inlineState !== null) {return inlineState;}
  }
  return getTaskNotesCommandState(normalizedCommandId);
}

function updateTaskNotesToolbarState(toolbar, taskNotesEditor) {
  if (!toolbar) {return;}
  Array.from(toolbar.querySelectorAll?.("button[data-command-id]") || []).forEach((button) => {
    const commandId = String(button?.dataset?.commandId || "");
    if (!isTaskNotesToggleCommand(commandId)) {return;}
    const active = resolveTaskNotesCommandState(taskNotesEditor, commandId);
    button.classList?.toggle?.("active", active);
    button.setAttribute?.("aria-pressed", active ? "true" : "false");
  });
}

function setupTaskNotesEditorListeners(
  taskNotesEditor,
  toolbar,
  handleTaskNotesInput,
  handleTaskNotesEditorFocus,
  handleTaskNotesEditorKeyDown,
  handleTaskNotesEditorMouseDown,
  handleTaskNotesEditorSelectionChange,
  handleTaskNotesToolbarMouseDown,
  handleTaskNotesToolbarClick
) {
  taskNotesEditor.addEventListener("input", handleTaskNotesInput);
  taskNotesEditor.addEventListener("focus", handleTaskNotesEditorFocus);
  taskNotesEditor.addEventListener("keydown", handleTaskNotesEditorKeyDown);
  taskNotesEditor.addEventListener("mousedown", handleTaskNotesEditorMouseDown);
  taskNotesEditor.addEventListener("keyup", handleTaskNotesEditorSelectionChange);
  taskNotesEditor.addEventListener("mouseup", handleTaskNotesEditorSelectionChange);
  toolbar?.addEventListener("mousedown", handleTaskNotesToolbarMouseDown);
  toolbar?.addEventListener("click", handleTaskNotesToolbarClick);

  return () => {
    taskNotesEditor.removeEventListener("input", handleTaskNotesInput);
    taskNotesEditor.removeEventListener("focus", handleTaskNotesEditorFocus);
    taskNotesEditor.removeEventListener("keydown", handleTaskNotesEditorKeyDown);
    taskNotesEditor.removeEventListener("mousedown", handleTaskNotesEditorMouseDown);
    taskNotesEditor.removeEventListener("keyup", handleTaskNotesEditorSelectionChange);
    taskNotesEditor.removeEventListener("mouseup", handleTaskNotesEditorSelectionChange);
    toolbar?.removeEventListener("mousedown", handleTaskNotesToolbarMouseDown);
    toolbar?.removeEventListener("click", handleTaskNotesToolbarClick);
  };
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
}

function syncTaskNotesInputFromEditor() {
  const { taskNotesEditor, taskNotesInput } = getTaskNotesEditorRefs();
  if (!taskNotesEditor || !taskNotesInput) {return "";}
  const sanitized = sanitizeTaskNotesHtml(taskNotesEditor.innerHTML || "");
  taskNotesInput.value = sanitized;
  return sanitized;
}

function executeTaskNotesToolbarCommand(taskNotesEditor, commandId) {
  if (!supportsExecCommand() || !commandId) {return false;}
  restoreTaskNotesSelection(taskNotesEditor);
  taskNotesEditor?.focus?.();
  try {
    return Boolean(document.execCommand(commandId, false, null));
  } catch {
    return false;
  }
}

export function sanitizeTaskNotesHtml(value) {
  const sourceHtml = normalizeNotesHtmlSource(value);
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
  const sanitized = sanitizeTaskNotesHtml(value);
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
    return sanitizeTaskNotesHtml(taskNotesInput?.value || "");
  }
  return syncTaskNotesInputFromEditor();
}

export function focusTaskNotesEditor() {
  const { taskNotesEditor } = getTaskNotesEditorRefs();
  if (!taskNotesEditor) {return false;}
  taskNotesEditor.focus?.();
  return true;
}

function createTaskNotesEditorHandlers(taskNotesEditor, toolbar) {
  function handleTaskNotesInput() {
    syncTaskNotesInputFromEditor();
    saveTaskNotesSelection(taskNotesEditor);
    consumeTaskNotesMouseDownState();
    updateTaskNotesToolbarState(toolbar, taskNotesEditor);
  }

  function handleTaskNotesEditorFocus() {
    resetLatchedTaskNotesInlineCommands(taskNotesEditor);
    saveTaskNotesSelection(taskNotesEditor);
    updateTaskNotesToolbarState(toolbar, taskNotesEditor);
  }

  function handleTaskNotesEditorSelectionChange() {
    saveTaskNotesSelection(taskNotesEditor);
    syncTaskNotesSelectionPreserveState(taskNotesEditor);
    updateTaskNotesToolbarState(toolbar, taskNotesEditor);
  }

  function handleTaskNotesEditorKeyDown(event) {
    if (!tryApplyTaskNotesAutoListShortcut(taskNotesEditor, event)) {return;}
    syncTaskNotesInputFromEditor();
    saveTaskNotesSelection(taskNotesEditor);
    updateTaskNotesToolbarState(toolbar, taskNotesEditor);
  }

  function handleTaskNotesToolbarMouseDown(event) {
    saveTaskNotesSelection(taskNotesEditor);
    const commandButton = findTaskNotesToolbarCommandButton(event?.target);
    if (!commandButton) {return;}
    event.preventDefault?.();
  }

  function handleTaskNotesToolbarClick(event) {
    const commandButton = findTaskNotesToolbarCommandButton(event?.target);
    if (!commandButton) {return;}
    const commandId = String(commandButton.dataset.commandId || "").toLowerCase();
    executeTaskNotesToolbarCommand(taskNotesEditor, commandId);
    syncTaskNotesInputFromEditor();
    saveTaskNotesSelection(taskNotesEditor);
    armTaskNotesCollapseSelectionFromClick();
    queueTaskNotesEditorRefocus(taskNotesEditor);
    updateTaskNotesToolbarState(toolbar, taskNotesEditor);
    if (typeof queueMicrotask === "function") {
      queueMicrotask(() => updateTaskNotesToolbarState(toolbar, taskNotesEditor));
      return;
    }
    setTimeout(() => updateTaskNotesToolbarState(toolbar, taskNotesEditor), 0);
  }

  function handleTaskNotesEditorMouseDown(event) {
    if (shouldCollapseTaskNotesSelectionFromClick(taskNotesEditor) && hasExpandedTaskNotesSelection(taskNotesEditor)) {
      consumeTaskNotesMouseDownState();
      event.preventDefault?.();
      collapseTaskNotesSelectionFromMouseDown(taskNotesEditor, event);
      saveTaskNotesSelection(taskNotesEditor);
      updateTaskNotesToolbarState(toolbar, taskNotesEditor);
      return;
    }
    if (!shouldPreserveTaskNotesSelectionOnMouseDown(taskNotesEditor, event)) {return;}
    consumeTaskNotesMouseDownState();
    event.preventDefault?.();
  }

  return {
    handleTaskNotesEditorFocus,
    handleTaskNotesEditorKeyDown,
    handleTaskNotesEditorMouseDown,
    handleTaskNotesEditorSelectionChange,
    handleTaskNotesInput,
    handleTaskNotesToolbarClick,
    handleTaskNotesToolbarMouseDown
  };
}

export function initTaskNotesEditor() {
  if (taskNotesEditorCleanup) {return taskNotesEditorCleanup;}
  const { taskNotesEditor, taskNotesInput } = getTaskNotesEditorRefs();
  if (!taskNotesEditor || !taskNotesInput) {return () => {};}
  prepareTaskNotesEditorElement(taskNotesEditor);
  const toolbar = ensureTaskNotesToolbar(taskNotesEditor);
  const handlers = createTaskNotesEditorHandlers(taskNotesEditor, toolbar);

  const cleanupListeners = setupTaskNotesEditorListeners(
    taskNotesEditor,
    toolbar,
    handlers.handleTaskNotesInput,
    handlers.handleTaskNotesEditorFocus,
    handlers.handleTaskNotesEditorKeyDown,
    handlers.handleTaskNotesEditorMouseDown,
    handlers.handleTaskNotesEditorSelectionChange,
    handlers.handleTaskNotesToolbarMouseDown,
    handlers.handleTaskNotesToolbarClick
  );
  handlers.handleTaskNotesInput();

  taskNotesEditorCleanup = () => {
    cleanupListeners();
    taskNotesEditorSelection = null;
    consumeTaskNotesMouseDownState(); taskNotesEditorCleanup = null;
  };
  return taskNotesEditorCleanup;
}

export function cleanupTaskNotesEditor() {
  if (!taskNotesEditorCleanup) {return;}
  taskNotesEditorCleanup();
}
