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

function getTaskMenuMoveOptionsWrap(panel) {
  return panel?.querySelector?.('[data-test-skedpal="task-menu-move-options"]') || null;
}

function isCurrentTaskMenuMoveOption(option) {
  return (
    option?.getAttribute?.("aria-pressed") === "true" ||
    option?.attributes?.["aria-pressed"] === "true"
  );
}

function getCurrentTaskMenuMoveOption(panel) {
  return [...getTaskMenuMoveSearchOptions(panel)].find(isCurrentTaskMenuMoveOption) || null;
}

function getNearestTaskMenuMoveScrollTop({
  currentScrollTop,
  optionBottom,
  optionTop,
  visibleHeight
}) {
  const visibleBottom = currentScrollTop + visibleHeight;
  if (optionTop < currentScrollTop) {
    return Math.max(0, optionTop);
  }
  if (optionBottom > visibleBottom) {
    return Math.max(0, optionBottom - visibleHeight);
  }
  return currentScrollTop;
}

function scrollTaskMenuMoveOptionInContainer(optionsWrap, option, visibleHeight) {
  const optionTop = Number(option.offsetTop || 0);
  const optionHeight = Number(option.offsetHeight || 0);
  const currentScrollTop = Number(optionsWrap.scrollTop || 0);
  optionsWrap.scrollTop = getNearestTaskMenuMoveScrollTop({
    currentScrollTop,
    optionBottom: optionTop + optionHeight,
    optionTop,
    visibleHeight
  });
}

function scrollTaskMenuMoveOptionWithFallback(option) {
  if (typeof option?.scrollIntoView !== "function") {return false;}
  option.scrollIntoView({ block: "nearest" });
  return true;
}

function scrollTaskMenuMoveOptionIntoView(panel, option) {
  if (!panel || !option) {return false;}
  const optionsWrap = getTaskMenuMoveOptionsWrap(panel);
  const visibleHeight = Number(optionsWrap?.clientHeight || optionsWrap?.offsetHeight || 0);
  if (optionsWrap && visibleHeight > 0) {
    scrollTaskMenuMoveOptionInContainer(optionsWrap, option, visibleHeight);
    return true;
  }
  return scrollTaskMenuMoveOptionWithFallback(option);
}

export function scrollCurrentTaskMenuMoveOptionIntoView(panel) {
  return scrollTaskMenuMoveOptionIntoView(panel, getCurrentTaskMenuMoveOption(panel));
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
  const didFilter = filterTaskMenuMovePanel(panel, "");
  scrollCurrentTaskMenuMoveOptionIntoView(panel);
  return didFilter;
}

export function handleTaskMenuMoveSearchInput(event) {
  const input = event?.target;
  if (!(input instanceof HTMLInputElement)) {return false;}
  if (input.dataset.taskMenuMoveSearch !== "true") {return false;}
  const panel = input.closest?.('[data-task-menu-panel="move"]') || null;
  if (!panel) {return false;}
  return filterTaskMenuMovePanel(panel, input.value || "");
}
