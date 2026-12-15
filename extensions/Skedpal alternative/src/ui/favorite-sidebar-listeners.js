import { HALF } from "./constants.js";
import { clearFavoritePrewarmTimer, getFavoriteZoomFilter, setupFavoritePrewarm } from "./favorite-prewarm.js";
import { setupFavoriteContextMenu } from "./favorite-context-menu.js";
import { navigateToZoomFilter } from "./navigation.js";
import { handleToggleSectionFavorite, handleToggleSubsectionFavorite } from "./sections.js";
import { updateFavoriteOrder, toggleFavoriteGroup, toggleFavoriteSubsection } from "./sections-favorites.js";
import { toggleTaskFavorite } from "./tasks/task-list-actions.js";
import { setTaskStreakPinned } from "./tasks/task-detail-updates.js";

async function handleFavoritesClick(event) {
  const toggleBtn = event.target.closest("[data-fav-toggle]");
  if (toggleBtn) {
    await toggleFavoriteGroup(toggleBtn.dataset.favToggle || "");
    return;
  }
  const subToggleBtn = event.target.closest("[data-fav-sub-toggle]");
  if (subToggleBtn) {
    await toggleFavoriteSubsection(subToggleBtn.dataset.favSubToggle || "");
    return;
  }
  const btn = event.target.closest("[data-fav-jump]");
  if (!btn) {return;}
  clearFavoritePrewarmTimer();
  const filter = getFavoriteZoomFilter(btn);
  if (filter) {navigateToZoomFilter(filter);}
}

async function removeFavoriteFromContextTarget(target) {
  if (target.dataset.sidebarStreakTask) {
    await setTaskStreakPinned(target.dataset.sidebarStreakTask, false);
    return;
  }
  const type = target.dataset.favType || "";
  if (type === "task") {
    await toggleTaskFavorite(target.dataset.taskId || "");
    return;
  }
  if (type === "subsection") {
    await handleToggleSubsectionFavorite(
      target.dataset.sectionId || "",
      target.dataset.subsectionId || ""
    );
    return;
  }
  if (type === "section") {
    await handleToggleSectionFavorite(target.dataset.sectionId || "");
  }
}

function handleFavoritesDragStart(event) {
  const item = event.target.closest("[data-fav-row]");
  if (!item) {return;}
  const favKey = item.dataset.favKey || "";
  if (!favKey) {return;}
  const favGroup = item.dataset.favGroup || "";
  event.dataTransfer.effectAllowed = "move";
  event.dataTransfer.setData("text/plain", favKey);
  item.classList.add("opacity-60");
  event.currentTarget.dataset.draggingKey = favKey;
  event.currentTarget.dataset.draggingGroup = favGroup;
}

function handleFavoritesDragOver(event) {
  event.preventDefault();
  const sidebarFavorites = event.currentTarget;
  const draggingKey = sidebarFavorites.dataset.draggingKey;
  if (!draggingKey) {return;}
  const draggingGroup = sidebarFavorites.dataset.draggingGroup;
  const target = event.target.closest("[data-fav-row]");
  if (!target || target.dataset.favKey === draggingKey) {return;}
  if (draggingGroup && target.dataset.favGroup !== draggingGroup) {return;}
  const rect = target.getBoundingClientRect();
  const draggingItem = sidebarFavorites.querySelector(`[data-fav-row][data-fav-key="${draggingKey}"]`);
  if (!draggingItem) {return;}
  if (event.clientY > rect.top + rect.height * HALF) {
    target.after(draggingItem);
  } else {
    target.before(draggingItem);
  }
}

async function handleFavoritesDrop(event) {
  event.preventDefault();
  const sidebarFavorites = event.currentTarget;
  if (!sidebarFavorites.dataset.draggingKey) {return;}
  const orderedKeys = [...sidebarFavorites.querySelectorAll("[data-fav-row]")]
    .map((node) => node.dataset.favKey || "")
    .filter(Boolean);
  await updateFavoriteOrder(orderedKeys);
}

function handleFavoritesDragEnd(event) {
  const item = event.target.closest("[data-fav-row]");
  if (item) {
    item.classList.remove("opacity-60");
  }
  delete event.currentTarget.dataset.draggingKey;
  delete event.currentTarget.dataset.draggingGroup;
}

export function registerFavoritesHandlers(sidebarFavorites) {
  if (!sidebarFavorites) {return () => {};}
  const cleanupFns = [];
  sidebarFavorites.addEventListener("click", handleFavoritesClick);
  sidebarFavorites.addEventListener("dragstart", handleFavoritesDragStart);
  sidebarFavorites.addEventListener("dragover", handleFavoritesDragOver);
  sidebarFavorites.addEventListener("drop", handleFavoritesDrop);
  sidebarFavorites.addEventListener("dragend", handleFavoritesDragEnd);
  cleanupFns.push(() => sidebarFavorites.removeEventListener("click", handleFavoritesClick));
  cleanupFns.push(
    setupFavoriteContextMenu(sidebarFavorites, { removeFavorite: removeFavoriteFromContextTarget })
  );
  cleanupFns.push(setupFavoritePrewarm(sidebarFavorites));
  cleanupFns.push(() =>
    sidebarFavorites.removeEventListener("dragstart", handleFavoritesDragStart)
  );
  cleanupFns.push(() =>
    sidebarFavorites.removeEventListener("dragover", handleFavoritesDragOver)
  );
  cleanupFns.push(() => sidebarFavorites.removeEventListener("drop", handleFavoritesDrop));
  cleanupFns.push(() =>
    sidebarFavorites.removeEventListener("dragend", handleFavoritesDragEnd)
  );
  return function cleanupFavoritesHandlers() {
    clearFavoritePrewarmTimer();
    cleanupFns.forEach((cleanup) => cleanup());
  };
}
