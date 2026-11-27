import { domRefs } from "./constants.js";
import { closeColorPicker, openColorPicker } from "./settings-theme.js";
import { state } from "./state/page-state.js";
import { themeColors } from "./theme.js";
import { pickTimeMapColor } from "./time-map-colors.js";
import { registerClickListener } from "./time-map-modal-portal.js";
import { uuid } from "./utils.js";

export function syncTimeMapColorSwatch(color) {
  const swatch = domRefs.timeMapColorSwatch;
  if (!swatch) {return;}
  swatch.style.backgroundColor = color || themeColors.green500;
  swatch.style.borderColor = color || themeColors.slate500;
}

export function assignAutoUnusedTimeMapColor(seed = uuid()) {
  const input = domRefs.timeMapColorInput;
  if (!input) {return;}
  const current = (input.value || "").trim();
  const timeMaps = state.tasksTimeMapsCache || [];
  const pool = current ? [...timeMaps, { color: current }] : timeMaps;
  input.value = pickTimeMapColor(pool, seed);
  syncTimeMapColorSwatch(input.value);
}

function handleTimeMapColorAutoAssignClick() {
  assignAutoUnusedTimeMapColor();
}

function handleTimeMapColorSwatchClick(event) {
  const input = domRefs.timeMapColorInput;
  if (!input) {return;}
  const value = input.value.trim();
  openColorPicker({
    context: "timemap",
    title: "TimeMap color",
    value: /^#[0-9a-f]{6}$/i.test(value) ? value : themeColors.green500,
    trigger: event.currentTarget,
    onSave: (color) => {
      input.value = color;
      syncTimeMapColorSwatch(color);
    }
  });
}

export function closeTimeMapColorPicker() {
  const swatch = domRefs.timeMapColorSwatch;
  if (swatch) {closeColorPicker(document, swatch);}
}

export function initTimeMapColorField() {
  const cleanupFns = [];
  registerClickListener(domRefs.timeMapColorSwatch, handleTimeMapColorSwatchClick, cleanupFns);
  registerClickListener(domRefs.timeMapColorAutoAssignBtn, handleTimeMapColorAutoAssignClick, cleanupFns);
  const input = domRefs.timeMapColorInput;
  if (input?.value) {
    syncTimeMapColorSwatch(input.value);
  } else {
    assignAutoUnusedTimeMapColor();
  }
  return () => {
    cleanupFns.forEach((cleanup) => cleanup());
    closeTimeMapColorPicker();
  };
}
