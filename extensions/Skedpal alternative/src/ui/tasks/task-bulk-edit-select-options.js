import { normalizeTaskCalendarPattern } from "../../core/task-calendar-pattern.js";
import { priorityFlagFilledIconSvg } from "../constants.js";
import { buildCalendarPatternPreview } from "./task-calendar-pattern.js";

export function ensureBulkEditSelectOptionList(field, select, def) {
  if (!select || select.tagName !== "SELECT") {return;}
  select.classList.add("task-bulk-edit-select-native");
  if (def.key === "timeMap") {return;}
  if (!field) {return;}
  let list = field.querySelector?.(`[data-test-skedpal="${def.selectListTestId}"]`);
  if (!list) {
    list = document.createElement("div");
    list.className = "task-bulk-edit-select-list";
    list.setAttribute("data-bulk-edit-select-list", def.key);
    list.setAttribute("data-test-skedpal", def.selectListTestId);
    select.parentNode?.insertBefore?.(list, select.nextSibling);
  }
  list.innerHTML = "";
  const showKeep = def.key === "calendarPattern";
  Array.from(select.children || []).filter((option) => showKeep || option.value !== "").forEach((option) => {
    const optionLabel = String(option.textContent || "").trim();
    const button = document.createElement("button");
    button.type = "button";
    button.className = "task-bulk-edit-select-option";
    button.disabled = Boolean(option.disabled);
    button.setAttribute("aria-label", optionLabel);
    button.setAttribute("aria-pressed", option.value === select.value ? "true" : "false");
    button.setAttribute("data-bulk-edit-select-option", def.key);
    button.setAttribute("data-bulk-edit-select-value", option.value || "");
    button.setAttribute("data-test-skedpal", `${def.selectListTestId}-option`);
    if (def.key === "priority") {
      button.classList.add("priority-dropdown__option");
      button.setAttribute("data-priority", option.value || "");
      const icon = document.createElement("span");
      icon.className = "priority-dropdown__icon";
      icon.setAttribute("aria-hidden", "true");
      icon.setAttribute("data-test-skedpal", `${def.selectListTestId}-option-icon`);
      icon.innerHTML = priorityFlagFilledIconSvg;
      button.appendChild(icon);
      const label = document.createElement("span");
      label.className = "priority-dropdown__label";
      label.textContent = optionLabel;
      label.setAttribute("data-test-skedpal", `${def.selectListTestId}-option-label`);
      button.appendChild(label);
    } else {
      button.textContent = optionLabel;
      const pattern = showKeep && normalizeTaskCalendarPattern(option.value);
      if (pattern) {
        button.appendChild(buildCalendarPatternPreview(document, pattern, `${def.selectListTestId}-${pattern}-preview`));
      }
    }
    list.appendChild(button);
  });
}
