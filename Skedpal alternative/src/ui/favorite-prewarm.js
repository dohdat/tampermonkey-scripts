import { FAVORITE_PREWARM_DELAY_MS } from "./constants.js";
import { prewarmTaskZoomFilter } from "./tasks/tasks-render.js";

let favoritePrewarmTimeoutId = null;
let pendingFavoritePrewarmFilter = null;
let pendingFavoritePrewarmKey = "";

export function getFavoriteZoomFilter(btn) {
  if (!btn) {return null;}
  const type = btn.dataset.favType;
  const sectionId = btn.dataset.sectionId || "";
  const subsectionId = btn.dataset.subsectionId || "";
  const taskId = btn.dataset.taskId || "";
  if (type === "task") {
    return { type, taskId, sectionId, subsectionId };
  }
  return type === "subsection" ? { type, sectionId, subsectionId } : { type: "section", sectionId };
}

function getFavoriteZoomFilterKey(filter) {
  if (!filter) {return "";}
  return [
    filter.type || "",
    filter.sectionId || "",
    filter.subsectionId || "",
    filter.taskId || ""
  ].join("|");
}

export function clearFavoritePrewarmTimer() {
  if (favoritePrewarmTimeoutId !== null) {clearTimeout(favoritePrewarmTimeoutId);}
  favoritePrewarmTimeoutId = null;
  pendingFavoritePrewarmFilter = null;
  pendingFavoritePrewarmKey = "";
}

function runFavoritePrewarm() {
  const filter = pendingFavoritePrewarmFilter;
  clearFavoritePrewarmTimer();
  if (filter) {prewarmTaskZoomFilter(filter);}
}

function queueFavoritePrewarm(filter) {
  const key = getFavoriteZoomFilterKey(filter);
  if (!key || key === pendingFavoritePrewarmKey) {return;}
  clearFavoritePrewarmTimer();
  pendingFavoritePrewarmFilter = filter;
  pendingFavoritePrewarmKey = key;
  favoritePrewarmTimeoutId = setTimeout(runFavoritePrewarm, FAVORITE_PREWARM_DELAY_MS);
}

function handleFavoritesPrewarmEvent(event) {
  const btn = event.target.closest("[data-fav-jump]");
  if (btn) {queueFavoritePrewarm(getFavoriteZoomFilter(btn));}
}

function handleFavoritesPrewarmCancelEvent(event) {
  const btn = event.target.closest("[data-fav-jump]");
  if (!btn) {return;}
  const nextBtn = event.relatedTarget?.closest?.("[data-fav-jump]");
  if (nextBtn !== btn) {clearFavoritePrewarmTimer();}
}

export function setupFavoritePrewarm(sidebarFavorites) {
  if (!sidebarFavorites) {return () => {};}
  sidebarFavorites.addEventListener("pointerover", handleFavoritesPrewarmEvent);
  sidebarFavorites.addEventListener("pointerout", handleFavoritesPrewarmCancelEvent);
  sidebarFavorites.addEventListener("focusin", handleFavoritesPrewarmEvent);
  sidebarFavorites.addEventListener("focusout", handleFavoritesPrewarmCancelEvent);
  return () => {
    clearFavoritePrewarmTimer();
    sidebarFavorites.removeEventListener("pointerover", handleFavoritesPrewarmEvent);
    sidebarFavorites.removeEventListener("pointerout", handleFavoritesPrewarmCancelEvent);
    sidebarFavorites.removeEventListener("focusin", handleFavoritesPrewarmEvent);
    sidebarFavorites.removeEventListener("focusout", handleFavoritesPrewarmCancelEvent);
  };
}
