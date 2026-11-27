const TASK_NOTES_TEXT_NODE = 3;
const TASK_NOTES_CHECKLIST_LINE_RE = /^\s*(?:[-*]\s+)?\[(?: |x|X)\]\s*/;

function normalizeTaskNotesLinkValue(value) {
  return String(value || "").trim();
}

export function sanitizeTaskNotesHref(value) {
  const normalized = normalizeTaskNotesLinkValue(value);
  if (!normalized) {return "";}
  if (normalized.startsWith("#") || normalized.startsWith("/")) {
    return normalized;
  }
  let candidate = normalized;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(candidate) && /^[^\s]+\.[^\s]+/.test(candidate)) {
    candidate = `https://${candidate}`;
  }
  try {
    const parsed = new URL(candidate, "https://example.invalid");
    if (!["http:", "https:", "mailto:", "tel:"].includes(parsed.protocol)) {
      return "";
    }
    return candidate;
  } catch {
    return "";
  }
}

export function resolveTaskNotesSelectionAnchorElement(selection) {
  const anchorNode = selection?.anchorNode || selection?.getRangeAt?.(0)?.startContainer || null;
  let current = anchorNode?.nodeType === TASK_NOTES_TEXT_NODE ? anchorNode.parentNode || null : anchorNode;
  while (current) {
    if (String(current?.tagName || "").toLowerCase() === "a") {
      return current;
    }
    current = current.parentNode || null;
  }
  return null;
}

export function resolveTaskNotesSelectionLinkHref(selection) {
  return resolveTaskNotesSelectionAnchorElement(selection)?.getAttribute?.("href") || "";
}

function executeTaskNotesDocumentCommand(commandId, value = null) {
  if (typeof document?.execCommand !== "function") {return false;}
  try {
    return Boolean(document.execCommand(commandId, false, value));
  } catch {
    return false;
  }
}

function escapeTaskNotesCommandHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function buildTaskNotesChecklistHtml(text) {
  const lines = String(text || "")
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  if (!lines.length) {return "[ ] ";}
  const selectionIsChecklist = lines.every((line) => TASK_NOTES_CHECKLIST_LINE_RE.test(line));
  const nextLines = lines.map((line) => {
    const plainLine = line.replace(TASK_NOTES_CHECKLIST_LINE_RE, "");
    return selectionIsChecklist ? plainLine : `[ ] ${plainLine}`;
  });
  return `<p>${nextLines.map(escapeTaskNotesCommandHtml).join("<br>")}</p>`;
}

function executeTaskNotesChecklistCommand(selection) {
  const selectedText = selection?.toString?.() || "";
  return executeTaskNotesDocumentCommand("insertHTML", buildTaskNotesChecklistHtml(selectedText));
}

function executeTaskNotesFormatBlockCommand(commandTag, isActive) {
  return executeTaskNotesDocumentCommand("formatBlock", isActive ? "p" : commandTag);
}

function applyTaskNotesLinkAttributes(anchor, href) {
  if (!anchor || !href) {return false;}
  anchor.setAttribute?.("href", href);
  anchor.setAttribute?.("target", "_blank");
  anchor.setAttribute?.("rel", "noopener noreferrer");
  return true;
}

function resolveTaskNotesSelectionRange(selection, savedRange) {
  if (savedRange && savedRange.collapsed === false) {
    return typeof savedRange.cloneRange === "function" ? savedRange.cloneRange() : savedRange;
  }
  if (!selection?.rangeCount) {return null;}
  const range = selection.getRangeAt?.(0);
  if (!range || range.collapsed) {return null;}
  return range;
}

function extractTaskNotesRangeContents(range) {
  if (typeof range?.extractContents !== "function") {return null;}
  try {
    return range.extractContents();
  } catch {
    return null;
  }
}

function insertTaskNotesLinkRange(range, anchor) {
  if (typeof range?.insertNode !== "function") {return false;}
  try {
    range.insertNode(anchor);
    return true;
  } catch {
    return false;
  }
}

function createTaskNotesLinkAnchor(href, fragment) {
  if (typeof document?.createElement !== "function") {return null;}
  const anchor = document.createElement("a");
  applyTaskNotesLinkAttributes(anchor, href);
  Array.from(fragment.childNodes || []).forEach((child) => anchor.appendChild(child));
  if (!anchor.childNodes?.length && fragment.textContent) {
    anchor.textContent = fragment.textContent;
  }
  return anchor;
}

function updateTaskNotesLinkSelection(selection, anchor) {
  if (!selection?.removeAllRanges || !selection?.addRange || typeof document?.createRange !== "function") {
    return;
  }
  const updatedRange = document.createRange();
  updatedRange.selectNodeContents(anchor);
  selection.removeAllRanges();
  selection.addRange(updatedRange);
}

function wrapTaskNotesRangeWithLink(selection, range, href) {
  if (!range || range.collapsed) {return false;}
  const fragment = extractTaskNotesRangeContents(range);
  if (!fragment) {return false;}
  const anchor = createTaskNotesLinkAnchor(href, fragment);
  if (!anchor) {return false;}
  if (!insertTaskNotesLinkRange(range, anchor)) {return false;}
  updateTaskNotesLinkSelection(selection, anchor);
  return true;
}

function executeTaskNotesLinkCommand(selection, hrefValue = "", savedRange = null) {
  const existingAnchor = resolveTaskNotesSelectionAnchorElement(selection);
  const href = sanitizeTaskNotesHref(hrefValue);
  if (!href) {
    if (existingAnchor) {
      return executeTaskNotesDocumentCommand("unlink");
    }
    return false;
  }
  if (existingAnchor && applyTaskNotesLinkAttributes(existingAnchor, href)) {
    return true;
  }
  const selectionRange = resolveTaskNotesSelectionRange(selection, savedRange);
  if (wrapTaskNotesRangeWithLink(selection, selectionRange, href)) {
    return true;
  }
  return executeTaskNotesDocumentCommand("createLink", href);
}

export function buildTaskNotesSanitizedAttributeString(tagName, node) {
  if (tagName !== "a") {return "";}
  const href = sanitizeTaskNotesHref(node?.getAttribute?.("href") || node?.href || "");
  if (!href) {return "";}
  return ` href="${href.replace(/"/g, "&quot;")}" target="_blank" rel="noopener noreferrer"`;
}

export function executeTaskNotesToolbarCommandById(commandId, options = {}) {
  const normalizedCommandId = String(commandId || "").toLowerCase();
  const {
    getSelection,
    getSavedSelectionRange,
    isCommandActive,
    linkHref,
    restoreSelection,
    focusEditor
  } = options;
  focusEditor?.();
  restoreSelection?.();
  if (normalizedCommandId === "heading1") {
    return executeTaskNotesFormatBlockCommand("h1", Boolean(isCommandActive?.("heading1")));
  }
  if (normalizedCommandId === "codeblock") {
    return executeTaskNotesFormatBlockCommand("pre", Boolean(isCommandActive?.("codeblock")));
  }
  if (normalizedCommandId === "link") {
    return executeTaskNotesLinkCommand(getSelection?.(), linkHref, getSavedSelectionRange?.());
  }
  if (normalizedCommandId === "checklist") {
    return executeTaskNotesChecklistCommand(getSelection?.());
  }
  return executeTaskNotesDocumentCommand(normalizedCommandId);
}
