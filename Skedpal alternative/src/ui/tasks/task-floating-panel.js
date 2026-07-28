import { HALF, TASK_FLOATING_PANEL_ANIMATION_MS, domRefs } from "../constants.js";
import { areAnimationsEnabled } from "../theme.js";

const TASK_FLOATING_PANEL_VISIBLE_CLASSES = ["opacity-100", "translate-y-0", "scale-100"];
const TASK_FLOATING_PANEL_HIDDEN_CLASSES = ["opacity-0", "translate-y-2", "scale-[0.98]"];
const TASK_FLOATING_PANEL_VIEWPORT_MARGIN_PX = 12;
const TASK_FLOATING_PANEL_ANCHOR_GAP_PX = 8;
const TASK_FLOATING_PANEL_MIN_WIDTH_PX = 672;
const TASK_FLOATING_PANEL_MAX_WIDTH_PX = 1152;
const TASK_FLOATING_PANEL_FALLBACK_HEIGHT_PX = 52;
const TASK_FLOATING_PANEL_STYLE_KEYS = ["position", "left", "right", "top", "bottom", "width", "maxWidth", "transform"];

const hidePanelTimers = new WeakMap();

let taskFloatingPanelPositioningCleanup = null;
let taskFloatingPanelSyncFrameId = 0;
let taskFloatingPanelAnchorRect = null;

function setPanelAriaHidden(panel, hidden) {
  if (!panel || typeof panel.setAttribute !== "function") {return;}
  panel.setAttribute("aria-hidden", hidden ? "true" : "false");
}

function applyTaskFloatingPanelState(panel, visible) {
  if (!panel?.classList) {return;}
  panel.classList.remove(
    ...(visible ? TASK_FLOATING_PANEL_HIDDEN_CLASSES : TASK_FLOATING_PANEL_VISIBLE_CLASSES)
  );
  panel.classList.add(
    ...(visible ? TASK_FLOATING_PANEL_VISIBLE_CLASSES : TASK_FLOATING_PANEL_HIDDEN_CLASSES)
  );
}

function clearTaskFloatingPanelHideTimer(panel) {
  const timerId = hidePanelTimers.get(panel);
  if (!timerId) {return;}
  globalThis.clearTimeout(timerId);
  hidePanelTimers.delete(panel);
}

function canAnimateTaskFloatingPanel() {
  if (!areAnimationsEnabled(globalThis.document?.documentElement || null)) {
    return false;
  }
  return typeof window !== "undefined" &&
    typeof window.requestAnimationFrame === "function" &&
    typeof globalThis.setTimeout === "function";
}

function resolveTaskFloatingPanelsHost() {
  return domRefs.appMainContent || domRefs.appShell || globalThis.document?.body || null;
}

function hoistTaskFloatingPanelsContainer(container) {
  const host = resolveTaskFloatingPanelsHost();
  if (!container || !host || container.parentElement === host) {return;}
  if (host === domRefs.appShell && !container.closest?.(".view")) {return;}
  host.appendChild?.(container);
}

function resolveTaskFloatingPanelsContainer() {
  const container = domRefs.taskFloatingPanels ||
    domRefs.taskSelectionBanner?.parentElement ||
    domRefs.taskBulkEditBanner?.parentElement ||
    null;
  hoistTaskFloatingPanelsContainer(container);
  if (container) {return container;}
  return null;
}

function clearTaskFloatingPanelContainerInlineStyles(container) {
  if (!container?.style) {return;}
  TASK_FLOATING_PANEL_STYLE_KEYS.forEach((key) => {
    container.style[key] = "";
  });
}

function resolveTaskFloatingPanelViewportWidth() {
  if (typeof window !== "undefined" && Number.isFinite(window.innerWidth)) {
    return window.innerWidth;
  }
  return null;
}

function resolveTaskFloatingPanelViewportHeight() {
  if (typeof window !== "undefined" && Number.isFinite(window.innerHeight)) {
    return window.innerHeight;
  }
  return null;
}

function resolveTaskFloatingPanelTasksRect() {
  if (!domRefs.tasksView?.getBoundingClientRect) {return null;}
  return domRefs.tasksView.getBoundingClientRect();
}

function resolveTaskFloatingPanelContainerRect(container) {
  if (!container?.getBoundingClientRect) {return null;}
  return container.getBoundingClientRect();
}

function resolveTaskFloatingPanelParentRect(container) {
  if (!container?.parentElement?.getBoundingClientRect) {return null;}
  return container.parentElement.getBoundingClientRect();
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function resolveFloatingPanelHorizontalBounds(boundaryRect, viewportWidth, margin) {
  const viewportLeft = margin;
  const viewportRight = viewportWidth - margin;
  if (!boundaryRect) {
    return { left: viewportLeft, right: viewportRight };
  }
  return {
    left: Number.isFinite(boundaryRect.left) ? Math.max(viewportLeft, boundaryRect.left + margin) : viewportLeft,
    right: Number.isFinite(boundaryRect.right) ? Math.min(viewportRight, boundaryRect.right - margin) : viewportRight
  };
}

function normalizeFloatingPanelRect(rect) {
  if (!rect) {return null;}
  const left = Number(rect.left);
  const top = Number(rect.top);
  const right = Number(rect.right);
  const bottom = Number(rect.bottom);
  if (![left, top, right, bottom].every(Number.isFinite)) {return null;}
  const width = Number.isFinite(rect.width) ? rect.width : right - left;
  const height = Number.isFinite(rect.height) ? rect.height : bottom - top;
  return { left, top, right, bottom, width, height };
}

function resolveRectLeft(rect) {
  return Number.isFinite(rect?.left) ? rect.left : 0;
}

function resolveRectRight(rect) {
  if (Number.isFinite(rect?.right)) {return rect.right;}
  return resolveRectLeft(rect) + (Number.isFinite(rect?.width) ? rect.width : 0);
}

function resolveRectWidth(rect) {
  return Number.isFinite(rect?.width) ? rect.width : null;
}

export function setTaskFloatingPanelAnchorRect(rect) {
  taskFloatingPanelAnchorRect = normalizeFloatingPanelRect(rect);
  scheduleTaskFloatingPanelSync();
}

function resolveAnchoredFloatingPanelStyles(options) {
  const {
    anchorRect,
    boundaryRect = null,
    containerRect = null,
    viewportWidth,
    viewportHeight,
    margin,
    gap = TASK_FLOATING_PANEL_ANCHOR_GAP_PX
  } = options;
  if (!anchorRect || !Number.isFinite(viewportWidth) || !Number.isFinite(viewportHeight)) {
    return null;
  }
  const bounds = resolveFloatingPanelHorizontalBounds(boundaryRect, viewportWidth, margin);
  const boundaryWidth = bounds.right - bounds.left;
  const availableWidth = Math.max(0, boundaryWidth);
  const desiredWidth = Math.max(
    Math.min(anchorRect.width || 0, TASK_FLOATING_PANEL_MAX_WIDTH_PX),
    Math.min(TASK_FLOATING_PANEL_MIN_WIDTH_PX, availableWidth)
  );
  const width = Math.min(availableWidth, desiredWidth);
  if (!Number.isFinite(width) || width <= 0) {return null;}
  const anchorCenter = anchorRect.left + (anchorRect.width || (anchorRect.right - anchorRect.left)) * HALF;
  const left = clamp(anchorCenter - width * HALF, bounds.left, bounds.right - width);
  const panelHeight = Math.max(
    TASK_FLOATING_PANEL_FALLBACK_HEIGHT_PX,
    Number(containerRect?.height) || 0
  );
  const belowTop = anchorRect.bottom + gap;
  const aboveTop = anchorRect.top - gap - panelHeight;
  const top = belowTop + panelHeight <= viewportHeight - margin
    ? belowTop
    : clamp(aboveTop, margin, Math.max(margin, viewportHeight - margin - panelHeight));
  return {
    left: `${Math.round(left)}px`,
    right: "auto",
    top: `${Math.round(top)}px`,
    bottom: "auto",
    width: `${Math.round(width)}px`,
    maxWidth: `${Math.round(width)}px`,
    transform: "none"
  };
}

function resolveSplitFloatingPanelStyles(options) {
  const {
    isSplit = false,
    tasksRect = null,
    parentRect = null,
    viewportWidth = null,
    margin = TASK_FLOATING_PANEL_VIEWPORT_MARGIN_PX
  } = options;
  if (!isSplit || !tasksRect || !Number.isFinite(viewportWidth)) {return null;}
  const parentLeft = resolveRectLeft(parentRect);
  const left = Math.max(margin, Math.round(resolveRectLeft(tasksRect) + margin - parentLeft));
  const right = Math.min(
    viewportWidth - margin - parentLeft,
    Math.round(resolveRectRight(tasksRect) - margin - parentLeft)
  );
  const width = right - left;
  if (!Number.isFinite(width) || width <= 0) {return null;}
  return {
    position: "absolute",
    left: `${left}px`,
    right: "auto",
    top: "auto",
    bottom: `${margin}px`,
    width: `${width}px`,
    maxWidth: `${width}px`,
    transform: "none"
  };
}

function resolveBottomFloatingPanelStyles(options) {
  const {
    viewportWidth = null,
    parentRect = null,
    margin = TASK_FLOATING_PANEL_VIEWPORT_MARGIN_PX
  } = options;
  const parentWidth = resolveRectWidth(parentRect);
  const availableWidth = Number.isFinite(parentWidth) && parentWidth > 0
    ? parentWidth
    : viewportWidth;
  if (!Number.isFinite(availableWidth)) {return null;}
  const width = Math.min(
    TASK_FLOATING_PANEL_MAX_WIDTH_PX,
    Math.max(0, availableWidth - margin / HALF)
  );
  if (!Number.isFinite(width) || width <= 0) {return null;}
  const left = Number.isFinite(parentWidth) && parentWidth > 0
    ? Math.max(margin, (parentWidth - width) * HALF)
    : "50%";
  return {
    position: "absolute",
    left: typeof left === "number" ? `${Math.round(left)}px` : left,
    right: "auto",
    top: "auto",
    bottom: `${margin}px`,
    width: `${Math.round(width)}px`,
    maxWidth: `${Math.round(width)}px`,
    transform: typeof left === "number" ? "none" : "translateX(-50%)"
  };
}

export function resolveTaskFloatingPanelContainerStyles(options = {}) {
  const {
    viewportWidth = null,
    viewportHeight = null,
    margin = TASK_FLOATING_PANEL_VIEWPORT_MARGIN_PX,
    anchorRect = null,
    containerRect = null,
    parentRect = null
  } = options;
  const anchoredStyles = resolveAnchoredFloatingPanelStyles({
    anchorRect,
    boundaryRect: options.isSplit ? options.tasksRect : null,
    containerRect,
    viewportWidth,
    viewportHeight,
    margin
  });
  if (anchoredStyles) {return anchoredStyles;}
  if (options.isSplit) {return resolveSplitFloatingPanelStyles({ ...options, parentRect });}
  return resolveBottomFloatingPanelStyles({ ...options, parentRect });
}

export function syncTaskFloatingPanelContainer() {
  const container = resolveTaskFloatingPanelsContainer();
  if (!container?.style) {return;}
  const styles = resolveTaskFloatingPanelContainerStyles({
    isSplit: domRefs.tasksCalendarSplitWrap?.dataset?.split === "true",
    tasksRect: resolveTaskFloatingPanelTasksRect(),
    viewportWidth: resolveTaskFloatingPanelViewportWidth(),
    viewportHeight: resolveTaskFloatingPanelViewportHeight(),
    anchorRect: taskFloatingPanelAnchorRect,
    containerRect: resolveTaskFloatingPanelContainerRect(container),
    parentRect: resolveTaskFloatingPanelParentRect(container)
  });
  if (!styles) {
    clearTaskFloatingPanelContainerInlineStyles(container);
    return;
  }
  Object.entries(styles).forEach(([key, value]) => {
    container.style[key] = value;
  });
}

function flushTaskFloatingPanelSync() {
  taskFloatingPanelSyncFrameId = 0;
  syncTaskFloatingPanelContainer();
}

function scheduleTaskFloatingPanelSync() {
  if (taskFloatingPanelSyncFrameId) {return;}
  if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
    taskFloatingPanelSyncFrameId = window.requestAnimationFrame(flushTaskFloatingPanelSync);
    return;
  }
  syncTaskFloatingPanelContainer();
}

function premeasureHiddenTaskFloatingPanel(panel) {
  if (!panel?.classList?.contains?.("hidden") || !panel.style) {
    syncTaskFloatingPanelContainer();
    return;
  }
  const previousVisibility = panel.style.visibility;
  const previousPointerEvents = panel.style.pointerEvents;
  panel.style.visibility = "hidden";
  panel.style.pointerEvents = "none";
  panel.classList.remove("hidden");
  syncTaskFloatingPanelContainer();
  panel.classList.add("hidden");
  panel.style.visibility = previousVisibility;
  panel.style.pointerEvents = previousPointerEvents;
}

function handleTaskFloatingPanelViewportChange() {
  scheduleTaskFloatingPanelSync();
}

export function cleanupTaskFloatingPanelPositioning() {
  taskFloatingPanelAnchorRect = null;
  if (typeof taskFloatingPanelPositioningCleanup === "function") {
    taskFloatingPanelPositioningCleanup();
    return;
  }
  if (
    taskFloatingPanelSyncFrameId &&
    typeof window !== "undefined" &&
    typeof window.cancelAnimationFrame === "function"
  ) {
    window.cancelAnimationFrame(taskFloatingPanelSyncFrameId);
  }
  taskFloatingPanelSyncFrameId = 0;
}

export function initTaskFloatingPanelPositioning() {
  if (typeof taskFloatingPanelPositioningCleanup === "function") {
    return taskFloatingPanelPositioningCleanup;
  }
  const cleanupFns = [];
  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    window.addEventListener("resize", handleTaskFloatingPanelViewportChange);
    cleanupFns.push(() => {
      if (typeof window !== "undefined" && typeof window.removeEventListener === "function") {
        window.removeEventListener("resize", handleTaskFloatingPanelViewportChange);
      }
    });
    window.addEventListener("scroll", handleTaskFloatingPanelViewportChange, true);
    cleanupFns.push(() => {
      if (typeof window !== "undefined" && typeof window.removeEventListener === "function") {
        window.removeEventListener("scroll", handleTaskFloatingPanelViewportChange, true);
      }
    });
    window.addEventListener("pagehide", cleanupTaskFloatingPanelPositioning);
    cleanupFns.push(() => {
      if (typeof window !== "undefined" && typeof window.removeEventListener === "function") {
        window.removeEventListener("pagehide", cleanupTaskFloatingPanelPositioning);
      }
    });
  }
  if (domRefs.appMainContent?.addEventListener) {
    domRefs.appMainContent.addEventListener("scroll", handleTaskFloatingPanelViewportChange);
    cleanupFns.push(() => {
      domRefs.appMainContent?.removeEventListener("scroll", handleTaskFloatingPanelViewportChange);
    });
  }
  const cleanupTaskFloatingPanels = () => {
    if (
      taskFloatingPanelSyncFrameId &&
      typeof window !== "undefined" &&
      typeof window.cancelAnimationFrame === "function"
    ) {
      window.cancelAnimationFrame(taskFloatingPanelSyncFrameId);
    }
    taskFloatingPanelSyncFrameId = 0;
    cleanupFns.forEach((cleanup) => cleanup());
    clearTaskFloatingPanelContainerInlineStyles(resolveTaskFloatingPanelsContainer());
    if (taskFloatingPanelPositioningCleanup === cleanupTaskFloatingPanels) {
      taskFloatingPanelPositioningCleanup = null;
    }
  };
  taskFloatingPanelPositioningCleanup = cleanupTaskFloatingPanels;
  scheduleTaskFloatingPanelSync();
  return cleanupTaskFloatingPanels;
}

export function showTaskFloatingPanel(panel, options = {}) {
  if (!panel) {return;}
  initTaskFloatingPanelPositioning();
  clearTaskFloatingPanelHideTimer(panel);
  if (options.premeasure) {
    premeasureHiddenTaskFloatingPanel(panel);
  }
  scheduleTaskFloatingPanelSync();
  panel.classList?.remove("hidden");
  setPanelAriaHidden(panel, false);
  if (options.instant) {
    applyTaskFloatingPanelState(panel, true);
    return;
  }
  if (!canAnimateTaskFloatingPanel()) {
    applyTaskFloatingPanelState(panel, true);
    return;
  }
  applyTaskFloatingPanelState(panel, false);
  window.requestAnimationFrame(() => {
    applyTaskFloatingPanelState(panel, true);
  });
}

export function hideTaskFloatingPanel(panel, options = {}) {
  if (!panel) {return;}
  initTaskFloatingPanelPositioning();
  scheduleTaskFloatingPanelSync();
  clearTaskFloatingPanelHideTimer(panel);
  setPanelAriaHidden(panel, true);
  applyTaskFloatingPanelState(panel, false);
  if (options.instant) {
    panel.classList?.add("hidden");
    return;
  }
  if (!canAnimateTaskFloatingPanel()) {
    panel.classList?.add("hidden");
    return;
  }
  const timerId = globalThis.setTimeout(() => {
    hidePanelTimers.delete(panel);
    panel.classList?.add("hidden");
  }, TASK_FLOATING_PANEL_ANIMATION_MS);
  hidePanelTimers.set(panel, timerId);
}
