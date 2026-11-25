import { CALENDAR_TASK_PATTERNS } from "../../core/constants.js";
import { normalizeTaskCalendarPattern } from "../../core/task-calendar-pattern.js";

export function setCalendarPatternSelectValue(select, value) {
  if (!select) {return;}
  if (select.options.length === 1) {
    const testId = select.id || "task-calendar-pattern";
    for (const [pattern, label] of Object.entries(CALENDAR_TASK_PATTERNS)) {
      const option = select.ownerDocument.createElement("option");
      option.setAttribute("data-test-skedpal", `${testId}-option-${pattern}`);
      option.value = pattern;
      option.textContent = label;
      select.appendChild(option);
    }
  }
  select.value = normalizeTaskCalendarPattern(value);
}

export function setTaskCalendarPatternPicker(task = null, select = document.getElementById("task-calendar-pattern")) {
  const field = select?.closest('[data-test-skedpal="task-calendar-pattern-field"]');
  field?.classList.toggle("hidden", !task);
  setCalendarPatternSelectValue(select, task?.calendarPattern);
}
