import { addCalendarDays, getDayKey } from "./calendar-utils.js";
import {
  CALENDAR_HOLIDAY_HEADER,
  calendarIconSvg
} from "./constants.js";
import { buildIconButton } from "./icon-button.js";

function normalizeHolidayDateSet(holidayDates = []) {
  return new Set(
    (Array.isArray(holidayDates) ? holidayDates : [])
      .map((dateKey) => String(dateKey || "").trim())
      .filter((dateKey) => /^\d{4}-\d{2}-\d{2}$/.test(dateKey))
  );
}

export function buildCalendarHolidayToggle(dayKey, isHoliday, options = {}) {
  const {
    className = "calendar-day-header__holiday-btn",
    activeClassName = "calendar-day-header__holiday-btn--active",
    testId = "calendar-holiday-toggle",
    iconTestId = "calendar-holiday-toggle-icon",
    labelTestId = "calendar-holiday-toggle-label",
    dataset = {}
  } = options;
  const holidayClass = [
    className,
    isHoliday ? activeClassName : ""
  ].filter(Boolean).join(" ");
  const holidayBtn = buildIconButton({
    label: "Holiday options",
    iconSvg: calendarIconSvg,
    className: holidayClass,
    dataset: { ...dataset, holidayRangeTrigger: dayKey },
    testId,
    iconTestId,
    labelTestId
  });
  holidayBtn.setAttribute("aria-pressed", isHoliday ? "true" : "false");
  return holidayBtn;
}

function formatHeaderText(labelText, isHoliday) {
  if (!isHoliday) {return labelText;}
  return [
    CALENDAR_HOLIDAY_HEADER.icon,
    labelText,
    CALENDAR_HOLIDAY_HEADER.separator,
    CALENDAR_HOLIDAY_HEADER.label
  ].join(" ");
}

function buildCalendarDayHeader(day, holidayDateSet) {
  const dayLabel = document.createElement("div");
  dayLabel.className = "calendar-day-header";
  dayLabel.setAttribute("data-test-skedpal", "calendar-day-header");
  const labelText = day.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric"
  });
  const dayKey = getDayKey(day);
  const isHoliday = holidayDateSet.has(dayKey);
  dayLabel.dataset.day = dayKey;
  const content = document.createElement("div");
  content.className = "calendar-day-header__content";
  content.setAttribute("data-test-skedpal", "calendar-day-header-content");
  const text = document.createElement("span");
  text.className = [
    "calendar-day-header__text",
    isHoliday ? "calendar-day-header__text--holiday" : ""
  ].filter(Boolean).join(" ");
  text.textContent = formatHeaderText(labelText, isHoliday);
  text.setAttribute("data-test-skedpal", "calendar-day-header-text");
  content.appendChild(text);
  content.appendChild(buildCalendarHolidayToggle(dayKey, isHoliday));
  dayLabel.appendChild(content);
  dayLabel.setAttribute("aria-label", `${labelText}${isHoliday ? ", holiday" : ""}`);
  if (dayKey === getDayKey(new Date())) {
    dayLabel.classList.add("calendar-day-header--today");
  }
  if (isHoliday) {
    dayLabel.classList.add("calendar-day-header--holiday");
  }
  return dayLabel;
}

export function buildCalendarHeader(range, options = {}) {
  const holidayDateSet = normalizeHolidayDateSet(options.holidayDates);
  const header = document.createElement("div");
  header.className = "calendar-grid-header";
  if (!options.splitView) {
    header.setAttribute("data-test-skedpal", "calendar-grid-header");
  } else {
    header.removeAttribute("data-test-skedpal");
  }
  header.style.gridTemplateColumns =
    `var(--calendar-time-column-width, 90px) repeat(${range.days}, minmax(0, 1fr))`;
  const headerSpacer = document.createElement("div");
  headerSpacer.className = "calendar-grid-spacer";
  headerSpacer.setAttribute("data-test-skedpal", "calendar-grid-spacer");
  header.appendChild(headerSpacer);
  for (let i = 0; i < range.days; i += 1) {
    header.appendChild(buildCalendarDayHeader(addCalendarDays(range.start, i), holidayDateSet));
  }
  return header;
}
