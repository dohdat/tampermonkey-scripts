import { themeColors } from "../theme.js";
import { state } from "../state/page-state.js";
import { isExternalCalendarTimeMapId } from "../utils.js";
import { REPORT_PRIORITY_RGB_VAR_BY_VALUE } from "../constants.js";

function resolveTaskBackgroundMode() {
  const mode = state.settingsCache?.taskBackgroundMode || "priority";
  if (mode === "priority" || mode === "timemap" || mode === "none") {
    return mode;
  }
  return "priority";
}

function applyBackgroundColor(surface, accent, background) {
  surface.style.setProperty?.("--task-card-accent-color", accent);
  surface.style.backgroundColor = background;
}

export function applyTaskBackgroundStyle(taskCard, task, timeMapById) {
  if (!taskCard || !task) {return;}
  const backgroundMode = resolveTaskBackgroundMode();
  if (backgroundMode === "timemap") {
    const timeMapIds = Array.isArray(task.timeMapIds) ? task.timeMapIds : [];
    const primaryTimeMapId = timeMapIds.find((id) => !isExternalCalendarTimeMapId(id));
    const color = timeMapById.get(primaryTimeMapId)?.color;
    if (color) {
      applyBackgroundColor(taskCard, color, `${color}1a`);
    }
    return;
  }
  if (backgroundMode === "priority") {
    const rgbVar = REPORT_PRIORITY_RGB_VAR_BY_VALUE[Number(task.priority)];
    if (rgbVar) {
      applyBackgroundColor(taskCard, `rgb(var(${rgbVar}))`, `rgba(var(${rgbVar}), .1)`);
    }
    return;
  }
  if (backgroundMode === "none") {
    applyBackgroundColor(taskCard, themeColors.slate400, `${themeColors.slate400}1a`);
  }
}
