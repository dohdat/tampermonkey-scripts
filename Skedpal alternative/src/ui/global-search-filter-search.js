export function createGlobalSearchFilterEmptyState() {
  const empty = document.createElement("div");
  empty.className = "global-search-filter-empty";
  empty.textContent = "No matching filters.";
  empty.setAttribute("data-test-skedpal", "global-search-filter-empty");
  return empty;
}
