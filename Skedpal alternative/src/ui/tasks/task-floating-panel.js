import { TASK_FLOATING_PANEL_ANIMATION_MS } from "../constants.js";

const TASK_FLOATING_PANEL_VISIBLE_CLASSES = ["opacity-100", "translate-y-0", "scale-100"];
const TASK_FLOATING_PANEL_HIDDEN_CLASSES = ["opacity-0", "translate-y-2", "scale-[0.98]"];

const hidePanelTimers = new WeakMap();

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
  return typeof window !== "undefined" &&
    typeof window.requestAnimationFrame === "function" &&
    typeof globalThis.setTimeout === "function";
}

export function showTaskFloatingPanel(panel) {
  if (!panel) {return;}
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
