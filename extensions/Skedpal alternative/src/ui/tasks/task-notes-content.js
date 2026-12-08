import { TASK_NOTES_TEXT_CACHE_MAX_CHARS, TASK_NOTES_TEXT_CACHE_MAX_ENTRIES, TASK_NOTES_TEXT_NODE } from "../constants.js";
import { linkifyTaskNotesText } from "./task-notes-autolink.js";
import { buildTaskNotesSanitizedAttributeString } from "./task-notes-command-actions.js";
import { TASK_NOTES_ALLOWED_TAGS } from "./task-notes-constants.js";
import {
  extractTaskNotesEditorJsText, isTaskNotesEditorJsValue, normalizeTaskNotesEditorJsData,
  parseTaskNotesEditorJsData, renderTaskNotesEditorJsHtml
} from "./task-notes-editorjs-data.js";
import { TASK_NOTES_ATTACHMENT_BLOCK_TYPE } from "../../core/constants.js";

const TASK_NOTES_ELEMENT_NODE = 1;
// Store only strings so parsed documents can be collected after each cache miss.
const taskNotesTextCache = new Map();
let taskNotesTextCacheChars = 0;
let taskNotesTextCacheParser;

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

function sanitizeNotesHtmlWithDom(sourceHtml, preserveLineBreaks) {
  if (typeof DOMParser !== "function") {return sourceHtml;}
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${sourceHtml}</div>`, "text/html");
  const container = doc.body.firstElementChild || doc.body;
  const sanitized = sanitizeNotesNodes(container.childNodes).trim();
  return preserveLineBreaks ? sanitized : sanitized.replace(/(?:<br>\s*){3,}/g, "<br><br>");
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
      .replace(/<\/(p|div|li|ul|ol|h[1-3]|blockquote|aside)>/gi, "\n")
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
  return /^(?:p|div|h[1-3]|pre|blockquote|aside)$/.test(tagName);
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

export function sanitizeTaskNotesHtml(value) {
  const isEditorJsValue = isTaskNotesEditorJsValue(value);
  const sourceHtml = isEditorJsValue
    ? renderTaskNotesEditorJsHtml(value)
    : normalizeNotesHtmlSource(value);
  if (!sourceHtml) {return "";}
  const sanitized = sanitizeNotesHtmlWithDom(sourceHtml, isEditorJsValue);
  if (!sanitized) {return "";}
  return looksLikeHtml(sanitized) ? sanitized : sanitizeNotesHtmlFallback(sanitized);
}

export function renderTaskNotesHtml(value) {
  return sanitizeTaskNotesHtml(value);
}

export function getTaskNotesEditorInitialValue(value) {
  const data = parseTaskNotesEditorJsData(value);
  if (!data?.blocks.some((block) => block?.type === TASK_NOTES_ATTACHMENT_BLOCK_TYPE)) {
    return renderTaskNotesHtml(value);
  }
  return normalizeTaskNotesEditorJsData(data, { sanitizeInline: (html) => sanitizeNotesHtmlWithDom(html, true) });
}

function storeTaskNotesPlainText(value, text) {
  const chars = value.length + text.length;
  if (chars > TASK_NOTES_TEXT_CACHE_MAX_CHARS) {return;}

  while (taskNotesTextCache.size >= TASK_NOTES_TEXT_CACHE_MAX_ENTRIES ||
    taskNotesTextCacheChars + chars > TASK_NOTES_TEXT_CACHE_MAX_CHARS) {
    const oldest = taskNotesTextCache.keys().next().value;
    taskNotesTextCacheChars -= oldest.length + taskNotesTextCache.get(oldest).length;
    taskNotesTextCache.delete(oldest);
  }
  taskNotesTextCache.set(value, text);
  taskNotesTextCacheChars += chars;
}

export function extractTaskNotesPlainText(value) {
  if (!value) {return "";}
  if (typeof value !== "string" || typeof DOMParser !== "function" || value.length > TASK_NOTES_TEXT_CACHE_MAX_CHARS) {
    return convertHtmlNotesToText(sanitizeTaskNotesHtml(value));
  }
  if (taskNotesTextCacheParser !== DOMParser) {
    taskNotesTextCache.clear();
    taskNotesTextCacheChars = 0;
    taskNotesTextCacheParser = DOMParser;
  }

  const cached = taskNotesTextCache.get(value);
  if (cached !== undefined) {
    taskNotesTextCache.delete(value);
    taskNotesTextCache.set(value, cached);
    return cached;
  }

  const text = convertHtmlNotesToText(sanitizeTaskNotesHtml(value));
  storeTaskNotesPlainText(value, text);
  return text;
}

export function hasTaskNotesContent(value) {
  return Boolean(extractTaskNotesPlainText(value));
}
