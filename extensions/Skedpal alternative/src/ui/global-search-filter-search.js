export function createGlobalSearchFilterEmptyState() {
  const empty = document.createElement("div");
  empty.className = "global-search-filter-empty";
  empty.textContent = "No matching filters.";
  empty.setAttribute("data-test-skedpal", "global-search-filter-empty");
  return empty;
}

export function normalizeGlobalSearchFilterOptionSearchText(value = "") {
  return String(value || "").toLowerCase().replace(/\s+/g, " ").trim();
}

export function filterGlobalSearchFilterCategoryOptions(input) {
  const popover = input?.closest?.("[data-global-search-filter-category-popover]");
  if (!popover) {return false;}
  const query = normalizeGlobalSearchFilterOptionSearchText(input.value || "");
  let visibleCount = 0;
  const options = popover.querySelectorAll?.("[data-global-search-filter-option-search-text]") || [];
  Array.from(options).forEach((option) => {
    const searchText = option.dataset?.globalSearchFilterOptionSearchText ||
      option.getAttribute?.("data-global-search-filter-option-search-text") ||
      "";
    const hidden = Boolean(query && !searchText.includes(query));
    option.hidden = hidden;
    option.classList?.toggle?.("hidden", hidden);
    option.setAttribute?.("aria-hidden", hidden ? "true" : "false");
    if (!hidden) {visibleCount += 1;}
  });
  const empty = popover.querySelector?.("[data-global-search-filter-option-search-empty]");
  if (empty) {
    empty.hidden = visibleCount > 0;
    empty.classList?.toggle?.("hidden", visibleCount > 0);
  }
  const clear = popover.querySelector?.("[data-global-search-filter-option-search-clear]");
  if (clear) {
    clear.hidden = !query;
    clear.classList?.toggle?.("hidden", !query);
  }
  return true;
}
