import {
  TASK_NOTES_AUTOLINK_PATTERN,
  TASK_NOTES_AUTOLINK_TRAILING_PUNCTUATION,
  TASK_NOTES_AUTOLINK_WRAPPED_TRAILING_PUNCTUATION
} from "./task-notes-constants.js";
import { sanitizeTaskNotesHref } from "./task-notes-command-actions.js";

const TASK_NOTES_LAST_CHARACTER_WIDTH = 1;
const TASK_NOTES_AUTOLINK_ELEMENT_NODE = 1;
const TASK_NOTES_AUTOLINK_TEXT_NODE = 3;

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function hasBalancedTaskNotesAutolinkWrapper(value, openChar, closeChar) {
  const source = String(value || "");
  return source.split(openChar).length >= source.split(closeChar).length;
}

function getTaskNotesAutolinkOpenWrapper(closeChar) {
  if (closeChar === ")") {return "(";}
  if (closeChar === "]") {return "[";}
  return "{";
}

function stripTaskNotesAutolinkTrailingPunctuation(value) {
  let linkText = String(value || "");
  let trailingText = "";
  const punctuationMatch = linkText.match(TASK_NOTES_AUTOLINK_TRAILING_PUNCTUATION);
  if (punctuationMatch) {
    trailingText = `${punctuationMatch[0]}${trailingText}`;
    linkText = linkText.slice(0, linkText.length - punctuationMatch[0].length);
  }
  while (TASK_NOTES_AUTOLINK_WRAPPED_TRAILING_PUNCTUATION.test(linkText)) {
    const trailingChar = linkText.charAt(linkText.length - TASK_NOTES_LAST_CHARACTER_WIDTH);
    const openChar = getTaskNotesAutolinkOpenWrapper(trailingChar);
    if (hasBalancedTaskNotesAutolinkWrapper(linkText, openChar, trailingChar)) {break;}
    trailingText = `${trailingChar}${trailingText}`;
    linkText = linkText.slice(0, linkText.length - TASK_NOTES_LAST_CHARACTER_WIDTH);
  }
  return { linkText, trailingText };
}

function buildTaskNotesAutolinkHtml(rawLinkText) {
  const { linkText, trailingText } = stripTaskNotesAutolinkTrailingPunctuation(rawLinkText);
  const href = sanitizeTaskNotesHref(linkText);
  if (!href) {
    return escapeHtml(rawLinkText);
  }
  return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(linkText)}</a>${escapeHtml(trailingText)}`;
}

function hasTaskNotesAutolink(value) {
  TASK_NOTES_AUTOLINK_PATTERN.lastIndex = 0;
  const hasMatch = TASK_NOTES_AUTOLINK_PATTERN.test(String(value || ""));
  TASK_NOTES_AUTOLINK_PATTERN.lastIndex = 0;
  return hasMatch;
}

export function linkifyTaskNotesText(value) {
  const source = String(value || "");
  let cursor = 0;
  let result = "";
  TASK_NOTES_AUTOLINK_PATTERN.lastIndex = 0;
  source.replace(TASK_NOTES_AUTOLINK_PATTERN, (match, linkText, offset) => {
    result += escapeHtml(source.slice(cursor, offset));
    result += buildTaskNotesAutolinkHtml(linkText);
    cursor = offset + match.length;
    return match;
  });
  result += escapeHtml(source.slice(cursor));
  return result;
}

function buildTaskNotesAutolinkAttributeString(node) {
  return Array.from(node?.attributes || []).map((attribute) =>
    ` ${attribute.name}="${escapeHtml(attribute.value)}"`
  ).join("");
}

function shouldLinkifyTaskNotesInlineChildText(tagName) {
  return !["a", "code", "pre"].includes(tagName);
}

function serializeTaskNotesAutolinkNode(node, linkifyText = true) {
  if (node?.nodeType === TASK_NOTES_AUTOLINK_TEXT_NODE) {
    return linkifyText ? linkifyTaskNotesText(node.textContent || "") : escapeHtml(node.textContent || "");
  }
  if (node?.nodeType !== TASK_NOTES_AUTOLINK_ELEMENT_NODE) {return "";}
  const tagName = String(node.tagName || "").toLowerCase();
  if (tagName === "br") {return "<br>";}
  const childHtml = Array.from(node.childNodes || []).map((child) =>
    serializeTaskNotesAutolinkNode(child, linkifyText && shouldLinkifyTaskNotesInlineChildText(tagName))
  ).join("");
  return `<${tagName}${buildTaskNotesAutolinkAttributeString(node)}>${childHtml}</${tagName}>`;
}

function linkifyTaskNotesHtmlNodes(nodes) {
  return Array.from(nodes || []).map((node) => serializeTaskNotesAutolinkNode(node)).join("");
}

export function linkifyTaskNotesInlineHtml(value) {
  const source = String(value || "");
  if (!source.trim()) {return "";}
  const sourceHasHtml = /<\/?[a-z][\s\S]*>/i.test(source);
  if (!hasTaskNotesAutolink(source)) {return source;}
  if (typeof DOMParser !== "function" && sourceHasHtml) {return source;}
  if (typeof DOMParser !== "function" || !sourceHasHtml) {
    return linkifyTaskNotesText(source);
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${source}</div>`, "text/html");
  const container = doc.body.firstElementChild || doc.body;
  return linkifyTaskNotesHtmlNodes(container.childNodes);
}
