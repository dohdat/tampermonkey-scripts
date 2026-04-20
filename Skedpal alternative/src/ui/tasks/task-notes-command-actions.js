const TASK_NOTES_TEXT_NODE = 3;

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

function executeTaskNotesLinkCommand(selection, hrefValue = "") {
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
    isCommandActive,
    linkHref,
    restoreSelection,
    focusEditor
  } = options;
  restoreSelection?.();
  focusEditor?.();
  if (normalizedCommandId === "heading1") {
    return executeTaskNotesFormatBlockCommand("h1", Boolean(isCommandActive?.("heading1")));
  }
  if (normalizedCommandId === "codeblock") {
    return executeTaskNotesFormatBlockCommand("pre", Boolean(isCommandActive?.("codeblock")));
  }
  if (normalizedCommandId === "link") {
    return executeTaskNotesLinkCommand(getSelection?.(), linkHref);
  }
  return executeTaskNotesDocumentCommand(normalizedCommandId);
}
