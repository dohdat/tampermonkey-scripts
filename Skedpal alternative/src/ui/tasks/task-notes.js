import { domRefs } from "../constants.js";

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

function resolveTaskNotesToolbar(taskNotesEditor) {
  const candidate = taskNotesEditor?.previousElementSibling || null;
  if (!candidate?.classList?.contains?.("__toolbar")) {return null;}
  return candidate;
}

function findTaskNotesToolbarCommandButton(target) {
  return target?.closest?.("button[data-command-id]") || null;
}

function markTaskNotesToolbarItems(toolbar) {
  if (!toolbar) {return;}
  toolbar.setAttribute("data-test-skedpal", "task-notes-toolbar");
  Array.from(toolbar.querySelectorAll("button, select, input")).forEach((element) => {
    if (!element.getAttribute("data-test-skedpal")) {
      element.setAttribute("data-test-skedpal", "task-notes-toolbar-item");
    }
  });
}

function supportsDocumentCommandState() {
  return typeof document?.queryCommandState === "function";
}

function supportsExecCommand() {
  return typeof document?.execCommand === "function";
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

export function initTaskNotesEditor() {
  if (taskNotesEditorCleanup) {return taskNotesEditorCleanup;}
  const { taskNotesEditor, taskNotesInput } = getTaskNotesEditorRefs();
  if (!taskNotesEditor || !taskNotesInput) {return () => {};}
  if (
    taskNotesEditor.getAttribute("contenteditable") !== "true" &&
    typeof window?.__tinyEditor?.transformToEditor === "function"
  ) {
    window.__tinyEditor.transformToEditor(taskNotesEditor);
  }
  const toolbar = resolveTaskNotesToolbar(taskNotesEditor);
  markTaskNotesToolbarItems(toolbar);

  function handleTaskNotesInput() {
    syncTaskNotesInputFromEditor();
    saveTaskNotesSelection(taskNotesEditor);
  }

  function handleTaskNotesEditorFocus() {
    resetLatchedTaskNotesInlineCommands(taskNotesEditor);
    saveTaskNotesSelection(taskNotesEditor);
  }

  function handleTaskNotesEditorSelectionChange() {
    saveTaskNotesSelection(taskNotesEditor);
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
    queueTaskNotesEditorRefocus(taskNotesEditor);
  }

  taskNotesEditor.addEventListener("input", handleTaskNotesInput);
  taskNotesEditor.addEventListener("focus", handleTaskNotesEditorFocus);
  taskNotesEditor.addEventListener("keyup", handleTaskNotesEditorSelectionChange);
  taskNotesEditor.addEventListener("mouseup", handleTaskNotesEditorSelectionChange);
  toolbar?.addEventListener("mousedown", handleTaskNotesToolbarMouseDown);
  toolbar?.addEventListener("click", handleTaskNotesToolbarClick);
  handleTaskNotesInput();

  taskNotesEditorCleanup = () => {
    taskNotesEditor.removeEventListener("input", handleTaskNotesInput);
    taskNotesEditor.removeEventListener("focus", handleTaskNotesEditorFocus);
    taskNotesEditor.removeEventListener("keyup", handleTaskNotesEditorSelectionChange);
    taskNotesEditor.removeEventListener("mouseup", handleTaskNotesEditorSelectionChange);
    toolbar?.removeEventListener("mousedown", handleTaskNotesToolbarMouseDown);
    toolbar?.removeEventListener("click", handleTaskNotesToolbarClick);
    taskNotesEditorSelection = null;
    taskNotesEditorCleanup = null;
  };
  return taskNotesEditorCleanup;
}

export function cleanupTaskNotesEditor() {
  if (!taskNotesEditorCleanup) {return;}
  taskNotesEditorCleanup();
}
