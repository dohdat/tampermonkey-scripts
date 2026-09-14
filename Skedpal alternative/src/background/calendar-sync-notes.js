import {
  GOOGLE_CALENDAR_SKEDPAL_SOURCE,
  SIXTEEN
} from "../constants.js";
import { renderTaskNotesEditorJsHtml } from "../ui/tasks/task-notes-editorjs-data.js";
import {
  getTaskLinkItems,
  getTaskLinkLabel
} from "../ui/tasks/task-links.js";

function decodeSyncNotesEntities(value) {
  return String(value || "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, "\"")
    .replace(/&#39;/gi, "'")
    .replace(/&#(\d+);/g, (_match, code) => String.fromCharCode(Number(code) || 0))
    .replace(/&#x([0-9a-f]+);/gi, (_match, code) => String.fromCharCode(Number.parseInt(code, SIXTEEN) || 0));
}

function looksLikeSyncNotesHtml(value) {
  return /<\/?[a-z][\s\S]*>/i.test(String(value || ""));
}

function sanitizeSyncNotesHref(value) {
  const normalized = decodeSyncNotesEntities(value).trim();
  if (!normalized) {return "";}
  try {
    const parsed = new URL(normalized, "https://example.invalid");
    if (!["http:", "https:", "mailto:", "tel:"].includes(parsed.protocol)) {
      return "";
    }
    return normalized.replace(/"/g, "&quot;");
  } catch {
    return "";
  }
}

function escapeSyncNotesHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function normalizeTaskLinkHref(value) {
  const safeHref = sanitizeSyncNotesHref(value);
  if (!safeHref) {return "";}
  return /^[a-z][a-z0-9+.-]*:/i.test(safeHref) ? safeHref : `https://${safeHref}`;
}

function extractSyncNotesAnchorHref(attributes) {
  const match = String(attributes || "").match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
  return sanitizeSyncNotesHref(match?.[1] || match?.[2] || match?.[3] || "");
}

function buildSyncNotesTag(tagName, closing, attributes) {
  const tag = String(tagName || "").toLowerCase();
  const allowedTags = new Set(["a", "br", "code", "em", "h1", "li", "ol", "p", "pre", "s", "strong", "u", "ul"]);
  if (!allowedTags.has(tag)) {return "";}
  if (tag === "br") {return "<br>";}
  if (closing) {return `</${tag}>`;}
  if (tag !== "a") {return `<${tag}>`;}
  const href = extractSyncNotesAnchorHref(attributes);
  return href ? `<a href="${href}">` : "<a>";
}

function normalizeSyncNotesListItemContent(value) {
  return String(value || "")
    .replace(/<\/(p|div|h1|pre)>/gi, " ")
    .replace(/<(p|div|h1|pre)>/gi, "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function formatSyncNotesListBlock(listTag, body) {
  const ordered = String(listTag || "").toLowerCase() === "ol";
  const items = [];
  String(body || "").replace(/<li>([\s\S]*?)<\/li>/gi, (_match, content) => {
    const itemContent = normalizeSyncNotesListItemContent(content);
    if (itemContent) {
      items.push(itemContent);
    }
    return "";
  });
  if (!items.length) {return "";}
  return items.map((item, index) => {
    const prefix = ordered ? `${index + 1}. ` : "&bull; ";
    return `${prefix}${item}`;
  }).join("<br>");
}

function formatSyncNotesListsForGoogle(value) {
  return String(value || "")
    .replace(/<\/(ul|ol)>\s*<(ul|ol)>/gi, "</$1><br><$2>")
    .replace(/<(ul|ol)>([\s\S]*?)<\/\1>/gi, (_match, listTag, body) =>
      formatSyncNotesListBlock(listTag, body)
    )
    .replace(/(?:<br>\s*){3,}/gi, "<br><br>")
    .replace(/^(?:<br>\s*)+/i, "")
    .trim();
}

function sanitizeTaskNotesSyncHtml(value) {
  const sanitized = String(value || "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<\s*(script|style)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, "")
    .replace(/<\s*(\/?)\s*([a-z0-9]+)([^>]*)>/gi, (_match, closing, tagName, attributes) =>
      buildSyncNotesTag(tagName, Boolean(closing), attributes)
    )
    .replace(/(?:<br>\s*){3,}/gi, "<br><br>")
    .trim();
  return formatSyncNotesListsForGoogle(sanitized);
}

function extractTaskNotesSyncDescription(value) {
  const source = typeof value === "string" ? value.replace(/\r\n/g, "\n").trim() : "";
  const normalized = renderTaskNotesEditorJsHtml(source) || source;
  if (!normalized) {return "";}
  if (looksLikeSyncNotesHtml(normalized)) {
    return sanitizeTaskNotesSyncHtml(normalized);
  }
  const text = normalized
    .replace(/<\/(p|div|li|ul|ol)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return decodeSyncNotesEntities(text);
}

function formatTaskLinkDescription(link, index, useHtml) {
  const prefix = index === 0 ? "Link" : `Link ${index + 1}`;
  const url = String(link?.url || "").trim();
  const href = normalizeTaskLinkHref(url);
  if (!url || !href) {return "";}
  const label = getTaskLinkLabel(link, "");
  const text = label ? `${label} - ${url}` : url;
  if (!useHtml) {return `${prefix}: ${text}`;}
  return `${escapeSyncNotesHtml(prefix)}: ` +
    `<a href="${escapeSyncNotesHtml(href)}">${escapeSyncNotesHtml(text)}</a>`;
}

function buildTaskLinksSyncDescription(task, useHtml) {
  return getTaskLinkItems(task)
    .map((link, index) => formatTaskLinkDescription(link, index, useHtml))
    .filter(Boolean)
    .join(useHtml ? "<br>" : "\n");
}

export function buildTaskEventDescription(task) {
  const notesText = extractTaskNotesSyncDescription(task?.notes || "");
  const useHtml = looksLikeSyncNotesHtml(notesText);
  const linksText = buildTaskLinksSyncDescription(task, useHtml);
  const sourceLine = `source=${GOOGLE_CALENDAR_SKEDPAL_SOURCE}`;
  const body = [notesText, linksText].filter(Boolean).join(useHtml ? "<br><br>" : "\n\n");
  if (!body) {return sourceLine;}
  return useHtml ? `${body}<br><br>${sourceLine}` : `${body}\n\n${sourceLine}`;
}
