import { TASK_FLOATING_PANEL_ANIMATION_MS, domRefs } from "../constants.js";
import { areAnimationsEnabled } from "../theme.js";

const TASK_FLOATING_PANEL_VISIBLE_CLASSES = ["opacity-100", "translate-y-0", "scale-100"];
const TASK_FLOATING_PANEL_HIDDEN_CLASSES = ["opacity-0", "translate-y-2", "scale-[0.98]"];
const TASK_FLOATING_PANEL_VIEWPORT_MARGIN_PX = 12;
const TASK_FLOATING_PANEL_STYLE_KEYS = ["left", "right", "width", "maxWidth", "transform"];

const hidePanelTimers = new WeakMap();

let taskFloatingPanelPositioningCleanup = null;
let taskFloatingPanelSyncFrameId = 0;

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

function resolveTaskFloatingPanelsContainer() {
  if (domRefs.taskFloatingPanels) {return domRefs.taskFloatingPanels;}
  if (domRefs.taskSelectionBanner?.parentElement) {return domRefs.taskSelectionBanner.parentElement;}
  if (domRefs.taskBulkEditBanner?.parentElement) {return domRefs.taskBulkEditBanner.parentElement;}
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

function resolveTaskFloatingPanelTasksRect() {
  if (!domRefs.tasksView?.getBoundingClientRect) {return null;}
  return domRefs.tasksView.getBoundingClientRect();
}

export function resolveTaskFloatingPanelContainerStyles(options = {}) {
  const {
    isSplit = false,
    tasksRect = null,
    viewportWidth = null,
    margin = TASK_FLOATING_PANEL_VIEWPORT_MARGIN_PX
  } = options;
  if (!isSplit || !tasksRect || !Number.isFinite(viewportWidth)) {return null;}
  const left = Math.max(margin, Math.round((tasksRect.left ?? 0) + margin));
  const right = Math.min(
    viewportWidth - margin,
    Math.round((tasksRect.right ?? ((tasksRect.left ?? 0) + (tasksRect.width ?? 0))) - margin)
  );
  const width = right - left;
  if (!Number.isFinite(width) || width <= 0) {return null;}
  return {
    left: `${left}px`,
    right: "auto",
    width: `${width}px`,
    maxWidth: `${width}px`,
    transform: "none"
  };
}

export function syncTaskFloatingPanelContainer() {
  const container = resolveTaskFloatingPanelsContainer();
  if (!container?.style) {return;}
  const styles = resolveTaskFloatingPanelContainerStyles({
    isSplit: domRefs.tasksCalendarSplitWrap?.dataset?.split === "true",
    tasksRect: resolveTaskFloatingPanelTasksRect(),
    viewportWidth: resolveTaskFloatingPanelViewportWidth()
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

function handleTaskFloatingPanelViewportChange() {
  scheduleTaskFloatingPanelSync();
}

export function cleanupTaskFloatingPanelPositioning() {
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

export function showTaskFloatingPanel(panel) {
  if (!panel) {return;}
  initTaskFloatingPanelPositioning();
  scheduleTaskFloatingPanelSync();
  clearTaskFloatingPanelHideTimer(panel);
  panel.classList?.remove("hidden");
  setPanelAriaHidden(panel, false);
  if (!canAnimateTaskFloatingPanel()) {
    applyTaskFloatingPanelState(panel, true);
    return;
  }
  applyTaskFloatingPanelState(panel, false);
  window.requestAnimationFrame(() => {
    applyTaskFloatingPanelState(panel, true);
  });
}

export function hideTaskFloatingPanel(panel) {
  if (!panel) {return;}
  initTaskFloatingPanelPositioning();
  scheduleTaskFloatingPanelSync();
  clearTaskFloatingPanelHideTimer(panel);
  setPanelAriaHidden(panel, true);
  applyTaskFloatingPanelState(panel, false);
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
