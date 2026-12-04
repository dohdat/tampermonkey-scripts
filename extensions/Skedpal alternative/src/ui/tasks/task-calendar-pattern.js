import { CALENDAR_PATTERN_SEARCH_TERMS, CALENDAR_TASK_PATTERNS } from "../../core/constants.js";
import { normalizeTaskCalendarPattern } from "../../core/task-calendar-pattern.js";

const preloadedPatternImages = new Map();

function preloadCalendarPatternPreviews(select) {
  const view = select.ownerDocument?.defaultView;
  if (!view?.Image) {return;}

  for (const preview of select.querySelectorAll("option > .task-calendar-pattern-preview")) {
    const { backgroundImage } = view.getComputedStyle(preview, "::before");
    const url = backgroundImage.match(/^url\("([^"]+)"\)/)?.[1];
    if (!url || preloadedPatternImages.has(url)) {continue;}

    const image = new view.Image();
    preloadedPatternImages.set(url, image);
    image.src = url;
    image.decode().catch(() => preloadedPatternImages.delete(url));
  }
}

export function buildCalendarPatternPreview(ownerDocument, pattern, testId) {
  const preview = ownerDocument.createElement("span");
  preview.className = "task-calendar-pattern-preview";
  preview.setAttribute("data-calendar-pattern", pattern);
  preview.setAttribute("data-test-skedpal", testId);
  preview.setAttribute("aria-hidden", "true");
  return preview;
}

export function setCalendarPatternSelectValue(select, value, { preloadPreviews = true } = {}) {
  if (!select) {return;}
  if (!Array.from(select.options).some((option) => Object.hasOwn(CALENDAR_TASK_PATTERNS, option.value))) {
    const testId = select.id || "task-calendar-pattern";
    for (const [pattern, label] of Object.entries(CALENDAR_TASK_PATTERNS)) {
      const option = select.ownerDocument.createElement("option");
      option.setAttribute("data-test-skedpal", `${testId}-option-${pattern}`);
      option.value = pattern;
      option.textContent = label;
      option.setAttribute("data-search-dropdown-text", `${label}, ${CALENDAR_PATTERN_SEARCH_TERMS[pattern] || ""}`);
      option.appendChild(buildCalendarPatternPreview(select.ownerDocument, pattern, `${testId}-option-${pattern}-preview`));
      select.appendChild(option);
    }
  }
  select.value = normalizeTaskCalendarPattern(value);
  if (preloadPreviews) {preloadCalendarPatternPreviews(select);}
}

export function setTaskCalendarPatternPicker(task = null, select = document.getElementById("task-calendar-pattern")) {
  const field = select?.closest('[data-test-skedpal="task-calendar-pattern-field"]');
  field?.classList.toggle("hidden", !task);
  setCalendarPatternSelectValue(select, task?.calendarPattern, { preloadPreviews: Boolean(task) });
}
