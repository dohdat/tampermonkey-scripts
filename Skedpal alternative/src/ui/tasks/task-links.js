export function getTaskLinks(value) {
  const source = typeof value === "string" ? value : value?.link;
  const text = typeof source === "string" ? source.trim() : "";
  if (!text) {return [];}
  const links = text
    .split(/[\s,]+/u)
    .map((entry) => entry.trim())
    .filter(Boolean);
  return Array.from(new Set(links));
}

export function normalizeTaskLinksInputValue(value) {
  return getTaskLinks(value).join("\n");
}

export function getPrimaryTaskLink(task) {
  return getTaskLinks(task)[0] || "";
}

export function getTaskLinkCount(task) {
  return getTaskLinks(task).length;
}
