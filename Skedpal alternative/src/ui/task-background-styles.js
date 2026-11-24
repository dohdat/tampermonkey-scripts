import { REPORT_PRIORITY_RGB_VAR_BY_VALUE, TWELVE } from "./constants.js";
import { state } from "./state/page-state.js";
import { themeColors } from "./theme.js";

export function buildTintedCardBackground(color) {
  return `color-mix(in srgb, ${color} var(--calendar-event-tint, ${TWELVE}%), var(--color-slate-800))`;
}

export function getTaskBackgroundStyles(priority, timeMapColor) {
  const mode = state.settingsCache?.taskBackgroundMode;
  if (mode === "timemap" || mode === "none") {
    const color = mode === "none" ? themeColors.slate400 : timeMapColor;
    if (!color) {return null;}
    return { backgroundColor: buildTintedCardBackground(color), borderColor: color };
  }

  const priorityValue = Number(priority);
  const rgbVar = REPORT_PRIORITY_RGB_VAR_BY_VALUE[priorityValue];
  if (!rgbVar) {return null;}
  const color = `rgb(var(${rgbVar}))`;
  return {
    backgroundColor: `var(--calendar-priority-${priorityValue}-fill, ${buildTintedCardBackground(color)})`,
    borderColor: color
  };
}
