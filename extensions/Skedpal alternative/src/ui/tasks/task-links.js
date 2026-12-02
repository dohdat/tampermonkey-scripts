const MARKDOWN_LINK_PATTERN = /^\[([^\]]+)\]\(([^)]+)\)$/u;
const EXPLICIT_URL_PATTERN = /^[a-z][a-z0-9+.-]*:\/\/\S+$/iu;
const BARE_DOMAIN_URL_PATTERN = /^(?:www\.|[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:[/:?#]\S*)?$/iu;
const TASK_LINK_ENTRY_SEPARATOR = /(?:\s+|,(?=\s*(?:[a-z][a-z0-9+.-]*:\/\/|www\.)))+/iu;

function getTaskLinkSource(value) {
  return typeof value === "string" ? value : value?.link;
}

function splitTaskLinkLine(line) {
  const text = String(line).trim();
  if (!text) {return [];}
  if (MARKDOWN_LINK_PATTERN.test(text)) {
    return [text];
  }
  return text
    .split(TASK_LINK_ENTRY_SEPARATOR)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function isTaskLinkUrlLike(value) {
  const text = String(value || "").trim();
  return EXPLICIT_URL_PATTERN.test(text) || BARE_DOMAIN_URL_PATTERN.test(text);
}

function splitTaskLinkEntries(value) {
  const source = getTaskLinkSource(value);
  const text = typeof source === "string" ? source.trim() : "";
  if (!text) {return [];}
  return text
    .split(/\r?\n/u)
    .flatMap(splitTaskLinkLine);
}

function parseTaskLinkEntry(entry, options = {}) {
  const text = String(entry).trim();
  const markdownMatch = text.match(MARKDOWN_LINK_PATTERN);
  if (!markdownMatch) {
    return isTaskLinkUrlLike(text) || options.includeInvalid ? { url: text, title: "" } : null;
  }
  const url = markdownMatch[2].trim();
  if (!isTaskLinkUrlLike(url) && !options.includeInvalid) {return null;}
  return {
    url,
    title: markdownMatch[1].trim()
  };
}

export function serializeTaskLinkItem(item) {
  const url = String(item.url).trim();
  const title = String(item.title).trim();
  if (!url) {return "";}
  return title ? `[${title}](${url})` : url;
}

export function serializeTaskLinkItems(items) {
  return (Array.isArray(items) ? items : [])
    .map(serializeTaskLinkItem)
    .filter(Boolean)
    .join("\n");
}

export function getTaskLinkItems(value, options = {}) {
  const itemsByUrl = new Map();
  splitTaskLinkEntries(value).forEach((entry) => {
    const item = parseTaskLinkEntry(entry, options);
    if (!item?.url) {return;}
    const existing = itemsByUrl.get(item.url);
    if (!existing) {
      itemsByUrl.set(item.url, item);
      return;
    }
    if (!existing.title && item.title) {
      itemsByUrl.set(item.url, item);
    }
  });
  return Array.from(itemsByUrl.values());
}

export function getTaskLinks(value) {
  return getTaskLinkItems(value).map((item) => item.url);
}

export function getTaskLinkLabel(item, fallback = "") {
  const title = String(item?.title || item?.linkTitle || "").trim();
  return title || fallback;
}

export function normalizeTaskLinkHref(url) {
  const value = String(url || "").trim();
  if (!value) {return "";}
  if (/^[a-z][a-z0-9+.-]*:/iu.test(value)) {return value;}
  return `https://${value}`;
}

export function normalizeTaskLinksInputValue(value) {
  return serializeTaskLinkItems(getTaskLinkItems(value));
}

export function isTaskOpenAllLinksEnabled(preference) {
  return preference !== false;
}

export function getPrimaryTaskLink(task) {
  return getTaskLinks(task)[0] || "";
}

export function getTaskLinkCount(task) {
  return getTaskLinks(task).length;
}
