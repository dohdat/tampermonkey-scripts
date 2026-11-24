import { isExternalCalendarTimeMapId } from "../utils.js";
import { getTaskBackgroundStyles } from "../task-background-styles.js";

export function applyTaskBackgroundStyle(taskCard, task, timeMapById) {
  if (!taskCard || !task) {return;}
  const timeMapIds = Array.isArray(task.timeMapIds) ? task.timeMapIds : [];
  const primaryTimeMapId = timeMapIds.find((id) => !isExternalCalendarTimeMapId(id));
  const timeMapColor = timeMapById?.get(primaryTimeMapId)?.color;
  const styles = getTaskBackgroundStyles(task.priority, timeMapColor);
  if (!styles) {return;}
  taskCard.style.setProperty?.("--task-card-accent-color", styles.borderColor);
  taskCard.style.backgroundColor = styles.backgroundColor;
}
