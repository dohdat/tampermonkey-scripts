import { linkifyTaskNotesInlineHtml } from "./task-notes-autolink.js";
import { TASK_NOTES_ATTACHMENT_FALLBACK_NAME, TASK_NOTES_STYLED_TEXT_TAGS } from "./task-notes-constants.js";
import { TASK_NOTES_ATTACHMENT_BLOCK_TYPE, TASK_NOTES_ATTACHMENT_ID_PREFIX } from "../../core/constants.js";

const EDITORJS_NOTES_SCHEMA = "skedpal-editorjs-notes-v1";
const EDITORJS_PARAGRAPH_TYPE = "paragraph";
const EDITORJS_CODE_TYPE = "code";
const EDITORJS_DEFAULT_HEADER_LEVEL = 2;
const EDITORJS_MIN_HEADER_LEVEL = 1;
const EDITORJS_MAX_HEADER_LEVEL = 6;
const EDITORJS_TEXT_NODE = 3;
const EDITORJS_CHECKLIST_MARKER_PATTERN = /^\s*(?:-\s*)?\[([ xX])\]\s*(.*)$/s;
const EDITORJS_CHECKLIST_MARKER_STATE_MATCH_INDEX = 1;
const EDITORJS_CHECKLIST_MARKER_CONTENT_MATCH_INDEX = 2;

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function looksLikeEditorJsData(value) {
  return Boolean(value && typeof value === "object" && Array.isArray(value.blocks));
}

function parseChecklistMarkerContent(content) {
  const sourceContent = String(content || "");
  const markerMatch = sourceContent.match(EDITORJS_CHECKLIST_MARKER_PATTERN);
  if (!markerMatch) {
    return {
      content: sourceContent,
      checked: false,
      isChecklist: false
    };
  }
  return {
    content: markerMatch[EDITORJS_CHECKLIST_MARKER_CONTENT_MATCH_INDEX] || "",
    checked: markerMatch[EDITORJS_CHECKLIST_MARKER_STATE_MATCH_INDEX].toLowerCase() === "x",
    isChecklist: true
  };
}

function normalizeEditorJsInlineContent(value, options = {}) {
  let content = String(value || "");
  if (options.sanitizeInline) {content = options.sanitizeInline(content);}
  if (options.editableMarkup) {
    // Editor.js's built-in Bold and Italic sanitizers keep b/i when saving.
    content = content.replace(/<(\/?)strong>/gi, "<$1b>").replace(/<(\/?)em>/gi, "<$1i>");
  }
  return options.linkifyInline === false ? content : linkifyTaskNotesInlineHtml(content);
}

export function parseTaskNotesEditorJsData(value) {
  if (looksLikeEditorJsData(value)) {return value;}
  if (typeof value !== "string") {return null;}
  const trimmed = value.trim();
  if (!trimmed || !trimmed.startsWith("{")) {return null;}
  try {
    const parsed = JSON.parse(trimmed);
    return looksLikeEditorJsData(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function isTaskNotesEditorJsValue(value) {
  return Boolean(parseTaskNotesEditorJsData(value));
}

function normalizeEditorJsListItemsWithState(items = [], options = {}) {
  let hasChecklistMarkers = false;
  const normalizedItems = (Array.isArray(items) ? items : [])
    .map((item) => {
      if (typeof item === "string") {
        const parsedContent = parseChecklistMarkerContent(item);
        hasChecklistMarkers = hasChecklistMarkers || parsedContent.isChecklist;
        return {
          content: normalizeEditorJsInlineContent(parsedContent.content, options),
          meta: parsedContent.isChecklist ? { checked: parsedContent.checked } : {},
          items: []
        };
      }
      const parsedContent = parseChecklistMarkerContent(item?.content);
      const childResult = normalizeEditorJsListItemsWithState(item?.items, options);
      hasChecklistMarkers = hasChecklistMarkers || parsedContent.isChecklist || childResult.hasChecklistMarkers;
      return {
        content: normalizeEditorJsInlineContent(parsedContent.content, options),
        meta: {
          ...(item?.meta && typeof item.meta === "object" ? item.meta : {}),
          ...(parsedContent.isChecklist ? { checked: parsedContent.checked } : {})
        },
        items: childResult.items
      };
    })
    .filter((item) => item.content.trim() || item.items.length);
  return {
    items: normalizedItems,
    hasChecklistMarkers
  };
}

function normalizeEditorJsListItems(items = [], options = {}) {
  return normalizeEditorJsListItemsWithState(items, options).items;
}

function resolveNormalizedListStyle(style, listItemsResult) {
  if (listItemsResult.hasChecklistMarkers) {return "checklist";}
  return ["ordered", "unordered", "checklist"].includes(style) ? style : "unordered";
}

function normalizeEditorJsCodeBlock(block) {
  return {
    type: EDITORJS_CODE_TYPE,
    data: {
      code: String(block?.data?.code || "")
    }
  };
}

function normalizeEditorJsHeaderBlock(block, type, options) {
  return {
    type,
    data: {
      text: normalizeEditorJsInlineContent(block?.data?.text, options),
      level: Math.min(
        Math.max(Number(block?.data?.level) || EDITORJS_DEFAULT_HEADER_LEVEL, EDITORJS_MIN_HEADER_LEVEL),
        EDITORJS_MAX_HEADER_LEVEL
      )
    }
  };
}

function normalizeEditorJsListBlock(block, type, options) {
  const listItemsResult = normalizeEditorJsListItemsWithState(block?.data?.items, options);
  return {
    type,
    data: {
      style: resolveNormalizedListStyle(block?.data?.style, listItemsResult),
      meta: block?.data?.meta && typeof block.data.meta === "object" ? block.data.meta : {},
      items: listItemsResult.items
    }
  };
}

export function normalizeTaskNotesAttachment(data) {
  const { id, name, width } = data ?? {};
  if (typeof id !== "string" || !id.startsWith(TASK_NOTES_ATTACHMENT_ID_PREFIX) || id === TASK_NOTES_ATTACHMENT_ID_PREFIX) {
    return null;
  }
  return {
    id,
    name: typeof name === "string" && name.trim() ? name.trim() : TASK_NOTES_ATTACHMENT_FALLBACK_NAME,
    ...(Number.isSafeInteger(width) && width > 0 ? { width } : {})
  };
}

function normalizeEditorJsBlock(block, options = {}) {
  const type = String(block?.type || EDITORJS_PARAGRAPH_TYPE);
  if (type === TASK_NOTES_ATTACHMENT_BLOCK_TYPE) {return { type, data: normalizeTaskNotesAttachment(block.data) };}
  if (type === EDITORJS_CODE_TYPE) {
    return normalizeEditorJsCodeBlock(block);
  }
  if (type === "header") {
    return normalizeEditorJsHeaderBlock(block, type, options);
  }
  if (type === "list") {
    return normalizeEditorJsListBlock(block, type, options);
  }
  return {
    type: Object.hasOwn(TASK_NOTES_STYLED_TEXT_TAGS, type) ? type : EDITORJS_PARAGRAPH_TYPE,
    data: {
      text: normalizeEditorJsInlineContent(block?.data?.text, options)
    }
  };
}

function hasEditorJsBlockContent({ type, data }) {
  if (type === TASK_NOTES_ATTACHMENT_BLOCK_TYPE) {return Boolean(data);}
  if (type === "list") {return data.items.length > 0;}
  if (type === EDITORJS_CODE_TYPE) {return Boolean(data.code.trim());}
  const text = type === EDITORJS_PARAGRAPH_TYPE
    ? data.text.replace(/<[^>]+>|&nbsp;|&#160;|&#xA0;/gi, "")
    : data.text;
  return Boolean(text.trim());
}

export function normalizeTaskNotesEditorJsData(data = {}, options = {}) {
  const sourceBlocks = Array.isArray(data.blocks) ? data.blocks : [];
  const normalized = sourceBlocks.map((block) => normalizeEditorJsBlock(block, options));
  const hasContent = normalized.map(hasEditorJsBlockContent);
  const firstContent = hasContent.indexOf(true);
  const lastContent = hasContent.lastIndexOf(true);
  const blocks = normalized.filter((_block, index) => hasContent[index]
    || (index > firstContent && index < lastContent && sourceBlocks[index]?.type === EDITORJS_PARAGRAPH_TYPE));
  return {
    schema: data.schema || EDITORJS_NOTES_SCHEMA,
    time: Number(data.time) || Date.now(),
    version: String(data.version || ""),
    blocks
  };
}

export function serializeTaskNotesEditorJsData(data) {
  const normalized = normalizeTaskNotesEditorJsData(data);
  if (!normalized.blocks.length) {return "";}
  return JSON.stringify({
    schema: EDITORJS_NOTES_SCHEMA,
    time: Date.now(),
    version: normalized.version,
    blocks: normalized.blocks
  });
}

function getElementInnerHtmlWithoutNestedLists(element) {
  const clone = element?.cloneNode?.(true);
  if (!clone) {return readElementContentHtml(element);}
  clone.querySelectorAll?.("ul, ol").forEach((nested) => nested.remove());
  return readElementContentHtml(clone);
}

function readElementContentHtml(element) {
  if (!element) {return "";}
  if (typeof element.innerHTML === "string" && element.innerHTML) {return element.innerHTML;}
  if (typeof element.textContent === "string" && element.textContent) {return escapeHtml(element.textContent);}
  return Array.from(element.childNodes || []).map((node) => {
    if (node?.nodeType === EDITORJS_TEXT_NODE) {return escapeHtml(node.textContent || "");}
    return readElementContentHtml(node);
  }).join("");
}

function readElementPlainText(element) {
  if (!element) {return "";}
  if (typeof element.textContent === "string" && element.textContent) {return element.textContent;}
  return Array.from(element.childNodes || []).map((node) => {
    if (node?.nodeType === EDITORJS_TEXT_NODE) {return node.textContent || "";}
    return readElementPlainText(node);
  }).join("");
}

function convertListElementToItemsWithState(listElement) {
  let hasChecklistMarkers = false;
  const items = Array.from(listElement?.children || [])
    .filter((child) => String(child?.tagName || "").toLowerCase() === "li")
    .map((item) => {
      const parsedContent = parseChecklistMarkerContent(getElementInnerHtmlWithoutNestedLists(item));
      const childResults = Array.from(item.children || [])
        .filter((child) => ["ul", "ol"].includes(String(child?.tagName || "").toLowerCase()))
        .map((nestedList) => convertListElementToItemsWithState(nestedList));
      hasChecklistMarkers = hasChecklistMarkers
        || parsedContent.isChecklist
        || childResults.some((childResult) => childResult.hasChecklistMarkers);
      return {
        content: parsedContent.content,
        meta: parsedContent.isChecklist ? { checked: parsedContent.checked } : {},
        items: childResults.flatMap((childResult) => childResult.items)
      };
    })
    .filter((item) => item.content.trim() || item.items.length);
  return {
    items,
    hasChecklistMarkers
  };
}

function resolveConvertedListStyle(tagName, listItemsResult) {
  if (listItemsResult.hasChecklistMarkers) {return "checklist";}
  return tagName === "ol" ? "ordered" : "unordered";
}

function convertElementToEditorJsBlock(element) {
  const tagName = String(element?.tagName || "").toLowerCase();
  if (tagName === "pre" || tagName === "code") {
    return {
      type: EDITORJS_CODE_TYPE,
      data: { code: readElementPlainText(element) }
    };
  }
  if (/^h[1-6]$/.test(tagName)) {
    return {
      type: "header",
      data: { text: readElementContentHtml(element), level: Number(tagName.slice(1)) }
    };
  }
  if (tagName === "ul" || tagName === "ol") {
    const listItemsResult = convertListElementToItemsWithState(element);
    return {
      type: "list",
      data: {
        style: resolveConvertedListStyle(tagName, listItemsResult),
        meta: {},
        items: listItemsResult.items
      }
    };
  }
  const styledType = Object.keys(TASK_NOTES_STYLED_TEXT_TAGS).find((type) => TASK_NOTES_STYLED_TEXT_TAGS[type] === tagName);
  return { type: styledType ?? EDITORJS_PARAGRAPH_TYPE, data: { text: readElementContentHtml(element) } };
}

export function buildTaskNotesEditorJsDataFromHtml(value = "", options = {}) {
  const existing = parseTaskNotesEditorJsData(value);
  if (existing) {return normalizeTaskNotesEditorJsData(existing, options);}
  const html = String(value || "").trim();
  if (!html) {return { time: Date.now(), blocks: [] };}
  if (typeof DOMParser !== "function") {
    return normalizeTaskNotesEditorJsData({
      blocks: [{ type: EDITORJS_PARAGRAPH_TYPE, data: { text: escapeHtml(html) } }]
    });
  }
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, "text/html");
  const container = doc.body.firstElementChild || doc.body;
  const blocks = Array.from(container.children || []).map((child) => convertElementToEditorJsBlock(child));
  if (!blocks.length && container.textContent?.trim()) {
    blocks.push({ type: EDITORJS_PARAGRAPH_TYPE, data: { text: escapeHtml(container.textContent) } });
  }
  return normalizeTaskNotesEditorJsData({ blocks }, options);
}

function renderEditorJsListItems(items = [], style = "unordered") {
  return normalizeEditorJsListItems(items).map((item) => {
    const marker = style === "checklist" ? `[${item.meta?.checked ? "x" : " "}] ` : "";
    const nested = item.items.length ? `<ul>${renderEditorJsListItems(item.items, style)}</ul>` : "";
    return `<li>${marker}${item.content}${nested}</li>`;
  }).join("");
}

function renderEditorJsBlock(block) {
  const normalized = normalizeEditorJsBlock(block);
  if (normalized.type === TASK_NOTES_ATTACHMENT_BLOCK_TYPE) {
    return `<p>${escapeHtml(normalized.data.name)}</p>`;
  }
  if (normalized.type === EDITORJS_CODE_TYPE) {
    return `<pre><code>${escapeHtml(normalized.data.code)}</code></pre>`;
  }
  if (normalized.type === "header") {
    const level = normalized.data.level;
    return `<h${level}>${normalized.data.text}</h${level}>`;
  }
  if (normalized.type === "list") {
    const tagName = normalized.data.style === "ordered" ? "ol" : "ul";
    return `<${tagName}>${renderEditorJsListItems(normalized.data.items, normalized.data.style)}</${tagName}>`;
  }
  const tagName = TASK_NOTES_STYLED_TEXT_TAGS[normalized.type] ?? "p";
  // Keep empty paragraphs through the HTML sanitizer and editor remount.
  const text = tagName === "p" && !normalized.data.text.trim() ? "<br>" : normalized.data.text;
  return `<${tagName}>${text}</${tagName}>`;
}

export function renderTaskNotesEditorJsHtml(value) {
  const data = parseTaskNotesEditorJsData(value);
  if (!data) {return "";}
  return normalizeTaskNotesEditorJsData(data).blocks.map((block) => renderEditorJsBlock(block)).join("");
}

function extractListItemText(item, index, style) {
  const prefix = style === "ordered" ? `${index + 1}. ` : "- ";
  const checklist = style === "checklist" ? `[${item.meta?.checked ? "x" : " "}] ` : "";
  const nested = item.items.map((child, childIndex) =>
    extractListItemText(child, childIndex, style)
  ).join("");
  return `${prefix}${checklist}${item.content.replace(/<[^>]+>/g, "").trim()}\n${nested}`;
}

export function extractTaskNotesEditorJsText(value) {
  const data = parseTaskNotesEditorJsData(value);
  if (!data) {return "";}
  return normalizeTaskNotesEditorJsData(data).blocks.map((block) => {
    if (block.type === TASK_NOTES_ATTACHMENT_BLOCK_TYPE) {return block.data.name;}
    if (block.type === EDITORJS_CODE_TYPE) {
      return block.data.code || "";
    }
    if (block.type === "list") {
      return block.data.items.map((item, index) =>
        extractListItemText(item, index, block.data.style)
      ).join("");
    }
    return String(block.data.text || "").replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "");
  }).join("\n\n").trim();
}
