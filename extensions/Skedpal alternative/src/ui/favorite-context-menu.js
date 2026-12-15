import {
  TASK_ACTION_MENU_FALLBACK_HEIGHT_PX,
  TASK_ACTION_MENU_FALLBACK_WIDTH_PX,
  TASK_ACTION_MENU_POINTER_OFFSET_PX,
  TASK_ACTION_MENU_VIEWPORT_PADDING_PX,
  UI_TOOLTIP_DEFAULT_VIEWPORT_HEIGHT_PX,
  UI_TOOLTIP_DEFAULT_VIEWPORT_WIDTH_PX,
  favoriteIconSvg,
  pinIconSvg
} from "./constants.js";

function getMenuViewport() {
  const docEl = document?.documentElement || null;
  return {
    width: window?.innerWidth || docEl?.clientWidth || UI_TOOLTIP_DEFAULT_VIEWPORT_WIDTH_PX,
    height: window?.innerHeight || docEl?.clientHeight || UI_TOOLTIP_DEFAULT_VIEWPORT_HEIGHT_PX
  };
}

function getMenuSize(menu) {
  const rect = typeof menu?.getBoundingClientRect === "function"
    ? menu.getBoundingClientRect()
    : null;
  return {
    width: rect?.width || menu?.offsetWidth || TASK_ACTION_MENU_FALLBACK_WIDTH_PX,
    height: rect?.height || menu?.offsetHeight || TASK_ACTION_MENU_FALLBACK_HEIGHT_PX
  };
}

function clampMenuCoordinate(value, size, viewportSize) {
  const min = TASK_ACTION_MENU_VIEWPORT_PADDING_PX;
  const max = Math.max(min, viewportSize - size - TASK_ACTION_MENU_VIEWPORT_PADDING_PX);
  return Math.min(Math.max(value, min), max);
}

function positionMenu(menu, event) {
  if (!menu?.style) {return;}
  const { width, height } = getMenuSize(menu);
  const viewport = getMenuViewport();
  const rawLeft = Number(event?.clientX) + TASK_ACTION_MENU_POINTER_OFFSET_PX;
  const rawTop = Number(event?.clientY) + TASK_ACTION_MENU_POINTER_OFFSET_PX;
  menu.style.left = `${clampMenuCoordinate(rawLeft, width, viewport.width)}px`;
  menu.style.top = `${clampMenuCoordinate(rawTop, height, viewport.height)}px`;
}

function copyFavoriteTargetDataset(removeBtn, favoriteTarget) {
  removeBtn.dataset.favRemove = "true";
  removeBtn.dataset.favType = favoriteTarget.dataset.favType || "";
  removeBtn.dataset.sectionId = favoriteTarget.dataset.sectionId || "";
  removeBtn.dataset.subsectionId = favoriteTarget.dataset.subsectionId || "";
  removeBtn.dataset.taskId = favoriteTarget.dataset.taskId || "";
  if (favoriteTarget.dataset.sidebarStreakTask) {
    removeBtn.dataset.sidebarStreakTask = favoriteTarget.dataset.sidebarStreakTask;
  }
}

function buildFavoriteContextMenu(favoriteTarget, onRemoveClick) {
  const menu = document.createElement("div");
  menu.className = "favorite-context-menu";
  menu.setAttribute("role", "menu");
  menu.setAttribute("data-test-skedpal", "favorite-context-menu");
  const removeBtn = document.createElement("button");
  removeBtn.type = "button";
  removeBtn.className = "favorite-context-menu__item";
  copyFavoriteTargetDataset(removeBtn, favoriteTarget);
  removeBtn.setAttribute("role", "menuitem");
  removeBtn.setAttribute("data-test-skedpal", "favorite-context-menu-remove");
  const isStreakPin = Boolean(favoriteTarget.dataset.sidebarStreakTask);
  const icon = isStreakPin ? pinIconSvg : favoriteIconSvg;
  const label = isStreakPin ? "Unpin streak" : "Remove from favorites";
  removeBtn.innerHTML = `${icon}<span data-test-skedpal="favorite-context-menu-remove-label">${label}</span>`;
  menu.appendChild(removeBtn);
  menu.addEventListener("click", onRemoveClick);
  return menu;
}

export function setupFavoriteContextMenu(sidebarFavorites, handlers = {}) {
  if (!sidebarFavorites) {return () => {};}
  let menu = null;

  function closeMenu() {
    if (!menu) {return;}
    menu.removeEventListener("click", handleMenuClick);
    menu.remove();
    menu = null;
  }

  function handleContextMenu(event) {
    const favoriteTarget = event.target?.closest?.("[data-fav-button]");
    if (!favoriteTarget) {return;}
    event.preventDefault?.();
    event.stopPropagation?.();
    closeMenu();
    menu = buildFavoriteContextMenu(favoriteTarget, handleMenuClick);
    document.body?.appendChild(menu);
    positionMenu(menu, event);
  }

  function handleDocumentClick(event) {
    if (!menu) {return;}
    if (menu.contains?.(event.target)) {return;}
    closeMenu();
  }

  function handleDocumentKeydown(event) {
    if (event.key === "Escape") {
      closeMenu();
    }
  }

  async function handleMenuClick(event) {
    const removeBtn = event.target?.closest?.("[data-fav-remove]");
    if (!removeBtn) {return;}
    event.preventDefault?.();
    await handlers.removeFavorite?.(removeBtn);
    closeMenu();
  }

  sidebarFavorites.addEventListener("contextmenu", handleContextMenu);
  document.addEventListener("click", handleDocumentClick);
  document.addEventListener("keydown", handleDocumentKeydown);

  return function cleanupFavoriteContextMenu() {
    sidebarFavorites.removeEventListener("contextmenu", handleContextMenu);
    document.removeEventListener("click", handleDocumentClick);
    document.removeEventListener("keydown", handleDocumentKeydown);
    closeMenu();
  };
}
