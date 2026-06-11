const MARKDOWN_LINK_PATTERN = /^\[([^\]]+)\]\(([^)]+)\)$/u;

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
    .split(/[\s,]+/u)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function splitTaskLinkEntries(value) {
  const source = getTaskLinkSource(value);
  const text = typeof source === "string" ? source.trim() : "";
  if (!text) {return [];}
  return text
    .split(/\r?\n/u)
    .flatMap(splitTaskLinkLine);
}

function parseTaskLinkEntry(entry) {
  const text = String(entry).trim();
  const markdownMatch = text.match(MARKDOWN_LINK_PATTERN);
  if (!markdownMatch) {
    return { url: text, title: "" };
  }
  return {
    url: markdownMatch[2].trim(),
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

export function getTaskLinkItems(value) {
  const itemsByUrl = new Map();
  splitTaskLinkEntries(value).forEach((entry) => {
    const item = parseTaskLinkEntry(entry);
    if (!item.url) {return;}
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

export function normalizeTaskLinksInputValue(value) {
  return serializeTaskLinkItems(getTaskLinkItems(value));
}

export function getPrimaryTaskLink(task) {
  return getTaskLinks(task)[0] || "";
}

export function getTaskLinkCount(task) {
  return getTaskLinks(task).length;
}
