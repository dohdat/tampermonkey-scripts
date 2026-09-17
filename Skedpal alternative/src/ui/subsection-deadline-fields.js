import {
  SUBSECTION_DEADLINE_MODE_DATE,
  SUBSECTION_DEADLINE_MODE_DAYS
} from "../core/constants.js";
import {
  normalizeSubsectionDeadlineDays,
  normalizeSubsectionDeadlineMode,
  resolveSubsectionDeadline
} from "../core/subsection-deadline.js";
import { domRefs } from "./constants.js";
import { formatTemplateDate, getInputValue, setInputValue } from "./sections-helpers.js";
import { isStartAfterDeadline, toggleClearButtonVisibility } from "./utils.js";

function getSubsectionDeadlineMode() {
  const input = domRefs.subsectionTaskDeadlineModeInput;
  if (typeof input?.checked === "boolean") {
    return input.checked ? SUBSECTION_DEADLINE_MODE_DAYS : SUBSECTION_DEADLINE_MODE_DATE;
  }
  return normalizeSubsectionDeadlineMode(input?.value);
}

function setSubsectionDeadlineMode(mode) {
  const input = domRefs.subsectionTaskDeadlineModeInput;
  if (typeof input?.checked === "boolean") {
    input.checked = mode === SUBSECTION_DEADLINE_MODE_DAYS;
    return;
  }
  setInputValue(input, mode);
}

export function getSubsectionDeadlineTemplateValues() {
  const mode = getSubsectionDeadlineMode();
  const days = normalizeSubsectionDeadlineDays(domRefs.subsectionTaskDeadlineDaysInput?.value);
  return {
    deadlineMode: mode,
    deadline: mode === SUBSECTION_DEADLINE_MODE_DATE
      ? getInputValue(domRefs.subsectionTaskDeadlineInput, "")
      : "",
    deadlineDays: mode === SUBSECTION_DEADLINE_MODE_DAYS && days !== null ? days : ""
  };
}

export function applySubsectionDeadlineTemplate(template) {
  const mode = normalizeSubsectionDeadlineMode(template?.deadlineMode);
  const days = normalizeSubsectionDeadlineDays(template?.deadlineDays);
  setSubsectionDeadlineMode(mode);
  setInputValue(
    domRefs.subsectionTaskDeadlineInput,
    mode === SUBSECTION_DEADLINE_MODE_DATE ? formatTemplateDate(template?.deadline) : ""
  );
  setInputValue(
    domRefs.subsectionTaskDeadlineDaysInput,
    mode === SUBSECTION_DEADLINE_MODE_DAYS && days !== null ? String(days) : ""
  );
  syncSubsectionDeadlineMode();
}

export function syncSubsectionDeadlineMode({ clearInactive = false } = {}) {
  const mode = getSubsectionDeadlineMode();
  const useDays = mode === SUBSECTION_DEADLINE_MODE_DAYS;
  domRefs.subsectionTaskDeadlineModeInput?.setAttribute?.("aria-checked", String(useDays));
  if (clearInactive) {
    if (useDays && domRefs.subsectionTaskDeadlineInput) {domRefs.subsectionTaskDeadlineInput.value = "";}
    if (!useDays && domRefs.subsectionTaskDeadlineDaysInput) {domRefs.subsectionTaskDeadlineDaysInput.value = "";}
  }
  domRefs.subsectionTaskDeadlineWrap?.classList.toggle("hidden", useDays);
  domRefs.subsectionTaskDeadlineDaysWrap?.classList.toggle("hidden", !useDays);
  domRefs.subsectionTaskDeadlineWrap?.setAttribute("aria-hidden", useDays ? "true" : "false");
  domRefs.subsectionTaskDeadlineDaysWrap?.setAttribute("aria-hidden", useDays ? "false" : "true");
  if (domRefs.subsectionTaskDeadlineInput) {domRefs.subsectionTaskDeadlineInput.disabled = useDays;}
  if (domRefs.subsectionTaskDeadlineDaysInput) {domRefs.subsectionTaskDeadlineDaysInput.disabled = !useDays;}
  syncSubsectionDeadlineClearButtons();
}

export function syncSubsectionDeadlineClearButtons() {
  toggleClearButtonVisibility(domRefs.subsectionTaskDeadlineInput, domRefs.subsectionTaskDeadlineClearBtn);
  toggleClearButtonVisibility(domRefs.subsectionTaskDeadlineDaysInput, domRefs.subsectionTaskDeadlineDaysClearBtn);
}

export function handleSubsectionDeadlineModeChange() {
  syncSubsectionDeadlineMode({ clearInactive: true });
}

export function hasInvalidSubsectionDates() {
  const mode = getSubsectionDeadlineMode();
  const daysValue = domRefs.subsectionTaskDeadlineDaysInput?.value || "";
  if (mode === SUBSECTION_DEADLINE_MODE_DAYS && daysValue) {
    if (normalizeSubsectionDeadlineDays(daysValue) === null) {
      alert("Deadline days must be a whole number of 0 or more.");
      domRefs.subsectionTaskDeadlineDaysInput?.focus?.();
      return true;
    }
  }
  const deadline = mode === SUBSECTION_DEADLINE_MODE_DAYS
    ? resolveSubsectionDeadline({ deadlineMode: mode, deadlineDays: daysValue })
    : domRefs.subsectionTaskDeadlineInput?.value || "";
  if (isStartAfterDeadline(domRefs.subsectionTaskStartFromInput?.value || "", deadline)) {
    alert("Start from cannot be after deadline.");
    return true;
  }
  return false;
}
