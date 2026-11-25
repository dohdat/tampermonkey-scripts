export function normalizeTaskSearchDropdownText(value = "") {
  return String(value).toLowerCase().replace(/\s+/g, " ").trim();
}

export function filterTaskSearchDropdownOptions({
  optionsWrap = null,
  emptyState = null,
  searchTextDatasetKey = "searchDropdownText"
} = {}, query = "") {
  if (!optionsWrap) {return false;}
  const normalizedQuery = normalizeTaskSearchDropdownText(query);
  let hasMatches = false;
  Array.from(optionsWrap.children || []).forEach((button) => {
    const label = normalizeTaskSearchDropdownText(
      button.dataset?.[searchTextDatasetKey] || button.dataset?.searchDropdownText || ""
    );
    const hidden = Boolean(normalizedQuery && !label.includes(normalizedQuery));
    button.hidden = hidden;
    button.classList?.toggle?.("hidden", hidden);
    button.setAttribute?.("aria-hidden", hidden ? "true" : "false");
    hasMatches = hasMatches || !hidden;
  });
  emptyState?.classList?.toggle?.("hidden", hasMatches);
  if (emptyState && "hidden" in emptyState) {
    emptyState.hidden = hasMatches;
  }
  return true;
}
