import { DROPDOWN_PANEL_OFFSET_PX, DROPDOWN_PANEL_VIEWPORT_PADDING_PX, DROPDOWN_PANEL_MAX_HEIGHT_PX, TWO } from "./constants.js";

const panelPortalState = new WeakMap();

function getViewportSize() {
  const root = globalThis.document?.documentElement || {};
  const win = globalThis.window || {};
  return {
    width: Number.isFinite(win.innerWidth) ? win.innerWidth : root.clientWidth,
    height: Number.isFinite(win.innerHeight) ? win.innerHeight : root.clientHeight
  };
}

function portalDropdown(panel) {
  const body = globalThis.document?.body;
  if (!panel || !body || panel.parentNode === body) {return;}
  if (!panelPortalState.has(panel)) {
    panelPortalState.set(panel, {
      parent: panel.parentNode,
      nextSibling: panel.nextSibling
    });
  }
  body.appendChild?.(panel);
}

function restoreDropdown(panel) {
  const state = panel ? panelPortalState.get(panel) : null;
  if (!panel || !state?.parent) {return;}
  if (state.nextSibling?.parentNode === state.parent) {
    state.parent.insertBefore?.(panel, state.nextSibling);
  } else {
    state.parent.appendChild?.(panel);
  }
  panelPortalState.delete(panel);
}

export function resetFloatingDropdown(panel, floatingClass) {
  if (!panel?.style) {return;}
  panel.classList?.toggle?.(floatingClass, false);
  panel.style.left = "";
  panel.style.top = "";
  panel.style.width = "";
  panel.style.maxHeight = "";
  restoreDropdown(panel);
}

function clampPanelLeft(left, width, viewportWidth) {
  const padding = DROPDOWN_PANEL_VIEWPORT_PADDING_PX;
  const maxLeft = Math.max(padding, viewportWidth - width - padding);
  return Math.min(Math.max(left, padding), maxLeft);
}

export function positionFloatingDropdown(anchor, panel, floatingClass) {
  if (!anchor?.getBoundingClientRect || !panel?.style) {return false;}
  portalDropdown(panel);
  const rect = anchor.getBoundingClientRect();
  const viewport = getViewportSize();
  const padding = DROPDOWN_PANEL_VIEWPORT_PADDING_PX;
  const offset = DROPDOWN_PANEL_OFFSET_PX;
  const width = Math.min(rect.width, Math.max(0, viewport.width - padding * TWO));
  const left = clampPanelLeft(rect.left, width, viewport.width);
  const spaceBelow = Math.max(0, viewport.height - rect.bottom - padding - offset);
  const spaceAbove = Math.max(0, rect.top - padding - offset);
  const openAbove = spaceBelow < DROPDOWN_PANEL_MAX_HEIGHT_PX && spaceAbove > spaceBelow;
  const maxHeight = Math.min(DROPDOWN_PANEL_MAX_HEIGHT_PX, openAbove ? spaceAbove : spaceBelow);
  panel.classList?.toggle?.(floatingClass, true);
  panel.style.left = `${left}px`;
  panel.style.width = `${width}px`;
  panel.style.maxHeight = `${maxHeight}px`;
  const height = panel.offsetHeight || maxHeight;
  const top = openAbove ? rect.top - offset - height : rect.bottom + offset;
  panel.style.top = `${Math.max(padding, top)}px`;
  return true;
}
