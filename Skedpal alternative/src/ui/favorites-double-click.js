import {
  FAVORITE_DOUBLE_CLICK_DETAIL,
  FAVORITE_DOUBLE_CLICK_WINDOW_MS
} from "./constants.js";
import { toggleFavoriteGroup, toggleFavoriteSubsection } from "./sections-favorites.js";

let pendingFavoriteClickTimer = null;

export function clearPendingFavoriteClick() {
  if (!pendingFavoriteClickTimer || typeof globalThis.clearTimeout !== "function") {return;}
  globalThis.clearTimeout(pendingFavoriteClickTimer);
  pendingFavoriteClickTimer = null;
}

function schedulePendingFavoriteClick(callback) {
  clearPendingFavoriteClick();
  if (typeof globalThis.setTimeout !== "function") {
    callback?.();
    return;
  }
  pendingFavoriteClickTimer = globalThis.setTimeout(() => {
    pendingFavoriteClickTimer = null;
    callback?.();
  }, FAVORITE_DOUBLE_CLICK_WINDOW_MS);
}

function isExpandableFavoriteButton(button) {
  const subsectionId = button?.dataset?.subsectionId || "";
  return (
    Boolean(subsectionId) &&
    (button?.classList?.contains?.("has-children") ||
      button?.getAttribute?.("aria-expanded") !== null)
  );
}

export function getFavoriteDoubleClickToggle(event) {
  const groupHeader = event?.target?.closest?.(".sidebar-fav-group-header");
  const groupSectionId = groupHeader?.dataset?.sectionId || "";
  if (groupSectionId) {
    return { type: "group", id: groupSectionId };
  }
  const button = event?.target?.closest?.("[data-fav-button='true']");
  if (!isExpandableFavoriteButton(button)) {return null;}
  return { type: "subsection", id: button.dataset.subsectionId || "" };
}

async function runFavoriteToggle(toggleAction) {
  if (!toggleAction?.id) {return false;}
  if (toggleAction.type === "group") {
    await toggleFavoriteGroup(toggleAction.id);
    return true;
  }
  await toggleFavoriteSubsection(toggleAction.id);
  return true;
}

export async function handleFavoriteExpandableClick(event, navigate) {
  const toggleAction = getFavoriteDoubleClickToggle(event);
  if (!toggleAction?.id) {return false;}
  if ((event?.detail || 0) >= FAVORITE_DOUBLE_CLICK_DETAIL) {
    clearPendingFavoriteClick();
    event.preventDefault?.();
    event.stopPropagation?.();
    return runFavoriteToggle(toggleAction);
  }
  schedulePendingFavoriteClick(() => {
    navigate?.();
  });
  return true;
}

export function cleanupFavoriteDoubleClickState() {
  clearPendingFavoriteClick();
}
