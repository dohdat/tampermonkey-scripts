import { TASK_SCHEDULE_GROUP_MODE_SAME_DAY } from "../constants.js";
import { normalizeTaskCalendarPattern } from "./task-calendar-pattern.js";

export function getTaskTemplateOrganization(template) {
  const scheduleGroupId = String(template?.scheduleGroupId || "").trim();
  const name = String(template?.scheduleGroupName || "").trim();
  const hasBatch = Boolean(scheduleGroupId && name);
  return {
    calendarPattern: normalizeTaskCalendarPattern(template?.calendarPattern),
    scheduleGroupId: hasBatch ? scheduleGroupId : "",
    scheduleGroupName: hasBatch ? name : "",
    scheduleGroupMode: hasBatch ? TASK_SCHEDULE_GROUP_MODE_SAME_DAY : ""
  };
}

export function applyTaskTemplateOrganizationDefaults(task, template) {
  if (!template) {return task;}
  const defaults = getTaskTemplateOrganization(template);
  const { calendarPattern, ...batch } = defaults;
  return {
    ...task,
    ...(!task.scheduleGroupName && batch.scheduleGroupId ? batch : {}),
    calendarPattern: task.calendarPattern || calendarPattern
  };
}
