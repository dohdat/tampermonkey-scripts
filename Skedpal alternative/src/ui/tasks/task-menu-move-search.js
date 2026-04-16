function normalizeTaskMenuMoveSearchText(value = "") {
  return String(value)
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function setTaskMenuMoveEmptyState(panel, hasMatches) {
  const emptyState = panel?.querySelector?.('[data-test-skedpal="task-menu-move-empty"]') || null;
  if (!emptyState?.classList?.toggle) {return;}
  emptyState.classList.toggle("hidden", hasMatches);
}

function getTaskMenuMoveSearchOptions(panel) {
  return panel?.querySelectorAll?.("[data-set-task-move]") || [];
}

export function filterTaskMenuMovePanel(panel, rawQuery = "") {
  if (!panel) {return false;}
  const query = normalizeTaskMenuMoveSearchText(rawQuery);
  let hasMatches = false;
  getTaskMenuMoveSearchOptions(panel).forEach((option) => {
    const haystack = normalizeTaskMenuMoveSearchText(option.dataset.taskMenuMoveSearchText || "");
    const isMatch = !query || haystack.includes(query);
    option.classList?.toggle?.("hidden", !isMatch);
    hasMatches = hasMatches || isMatch;
  });
  setTaskMenuMoveEmptyState(panel, hasMatches);
  return true;
}

export function resetTaskMenuMovePanelFilter(panel) {
  if (!panel) {return false;}
  const searchInput =
    panel.querySelector?.('[data-test-skedpal="task-menu-move-search"]') || null;
  if (searchInput) {
    searchInput.value = "";
  }
  return filterTaskMenuMovePanel(panel, "");
}

export function handleTaskMenuMoveSearchInput(event) {
  const input = event?.target;
  if (!(input instanceof HTMLInputElement)) {return false;}
  if (input.dataset.taskMenuMoveSearch !== "true") {return false;}
  const panel = input.closest?.('[data-task-menu-panel="move"]') || null;
  if (!panel) {return false;}
  return filterTaskMenuMovePanel(panel, input.value || "");
}
