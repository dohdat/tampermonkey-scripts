import { ENTER_KEY, ESC_KEY, SPACE_KEY } from "../constants.js";
import { COMPACT_WORKSPACE_MEDIA_QUERY, domRefs } from "./constants.js";

function getCompactWorkspaceMedia() {
  return globalThis.matchMedia?.(COMPACT_WORKSPACE_MEDIA_QUERY);
}

function setSidebarExpanded(appShell, toggleBtn, isExpanded) {
  if (!appShell || !toggleBtn) {return;}
  if (isExpanded) {
    appShell.dataset.sidebarExpanded = "true";
    toggleBtn.setAttribute("aria-expanded", "true");
    toggleBtn.setAttribute("aria-label", "Collapse sidebar");
  } else {
    delete appShell.dataset.sidebarExpanded;
    toggleBtn.setAttribute("aria-expanded", "false");
    toggleBtn.setAttribute("aria-label", "Expand sidebar");
  }
}

export function syncSidebarPinnedPreference(
  isPinned,
  { appShell = domRefs.appShell, sidebarToggleBtn = domRefs.sidebarToggleBtn, compactMedia = getCompactWorkspaceMedia() } = {}
) {
  if (!appShell || !sidebarToggleBtn) {return;}
  appShell.dataset.sidebarPinPreference = String(Boolean(isPinned));
  if (isPinned && !compactMedia?.matches) {
    appShell.dataset.sidebarPinned = "true";
    setSidebarExpanded(appShell, sidebarToggleBtn, true);
    return;
  }
  delete appShell.dataset.sidebarPinned;
  setSidebarExpanded(appShell, sidebarToggleBtn, false);
}

function handleSidebarToggleClick(appShell, toggleBtn, nextExpanded) {
  if (appShell?.dataset?.sidebarPinned === "true") {return;}
  const isExpanded = appShell?.dataset?.sidebarExpanded === "true";
  const shouldExpand = typeof nextExpanded === "boolean" ? nextExpanded : !isExpanded;
  setSidebarExpanded(appShell, toggleBtn, shouldExpand);
}

export function initSidebarToggle({
  appShell = domRefs.appShell,
  sidebarToggleBtn = domRefs.sidebarToggleBtn,
  sidebarBackdrop = domRefs.sidebarBackdrop,
  sidebar = domRefs.sidebar,
  compactMedia = getCompactWorkspaceMedia()
} = {}) {
  if (!appShell || !sidebarToggleBtn) {return () => {};}
  function onToggleClick() {
    handleSidebarToggleClick(appShell, sidebarToggleBtn);
    if (appShell.dataset.sidebarExpanded === "true") {
      sidebar?.querySelector?.("button:not([disabled])")?.focus();
    }
  }
  function onBackdropClick() {
    handleSidebarToggleClick(appShell, sidebarToggleBtn, false);
    sidebarToggleBtn.focus?.();
  }
  function onBackdropKeydown(event) {
    if (event.key !== ENTER_KEY && event.key !== SPACE_KEY && event.key !== ESC_KEY) {return;}
    event.preventDefault();
    onBackdropClick();
  }
  function onSidebarClick(event) {
    if (event.target?.closest?.("[data-fav-sub-toggle]")) {return;}
    if (event.target?.closest?.("button[data-view], [data-fav-jump], [data-test-skedpal='sidebar-pinned-streak-button'], [data-test-skedpal='global-search-trigger'], [data-test-skedpal='notification-toggle']")) {
      handleSidebarToggleClick(appShell, sidebarToggleBtn, false);
    }
  }
  function onSidebarKeydown(event) {
    if (event.key !== ESC_KEY || appShell.dataset.sidebarPinned === "true") {return;}
    event.preventDefault();
    onBackdropClick();
  }
  function onCompactWorkspaceChange() {
    syncSidebarPinnedPreference(appShell.dataset.sidebarPinPreference === "true", { appShell, sidebarToggleBtn, compactMedia });
  }
  sidebarToggleBtn.addEventListener("click", onToggleClick);
  sidebarBackdrop?.addEventListener("click", onBackdropClick);
  sidebarBackdrop?.addEventListener("keydown", onBackdropKeydown);
  sidebar?.addEventListener("click", onSidebarClick);
  sidebar?.addEventListener("keydown", onSidebarKeydown);
  compactMedia?.addEventListener("change", onCompactWorkspaceChange);
  setSidebarExpanded(appShell, sidebarToggleBtn, appShell.dataset.sidebarExpanded === "true");
  return () => {
    sidebarToggleBtn.removeEventListener("click", onToggleClick);
    sidebarBackdrop?.removeEventListener("click", onBackdropClick);
    sidebarBackdrop?.removeEventListener("keydown", onBackdropKeydown);
    sidebar?.removeEventListener("click", onSidebarClick);
    sidebar?.removeEventListener("keydown", onSidebarKeydown);
    compactMedia?.removeEventListener("change", onCompactWorkspaceChange);
  };
}
