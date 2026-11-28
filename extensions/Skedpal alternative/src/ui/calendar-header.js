import { getCalendarDisplayDays, getCalendarWeekNumber, getDayKey } from "./calendar-utils.js";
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

export function buildCalendarWeekNumber(weekNumber) {
  const label = document.createElement("span");
  label.className = "calendar-week-number";
  label.textContent = `Week ${weekNumber}`;
  label.setAttribute("data-test-skedpal", "calendar-week-number");
  return label;
}

function buildCalendarDayHeader(day, holidayDateSet, weekNumber) {
  const dayLabel = document.createElement("div");
  dayLabel.className = "calendar-day-header";
  dayLabel.setAttribute("data-test-skedpal", "calendar-day-header");
  const dateParts = new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric"
  }).formatToParts(day);
  const fullDate = dateParts.map(({ value }) => value).join("");
  const compactDate = dateParts
    .filter(({ type }) => type === "weekday" || type === "day")
    .map(({ value }) => value)
    .join(" ");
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
  text.textContent = formatHeaderText(compactDate, isHoliday);
  text.setAttribute("data-test-skedpal", "calendar-day-header-text");
  content.appendChild(text);
  if (weekNumber) {content.appendChild(buildCalendarWeekNumber(weekNumber));}
  content.appendChild(buildCalendarHolidayToggle(dayKey, isHoliday));
  dayLabel.appendChild(content);
  dayLabel.setAttribute("aria-label", `${fullDate}${isHoliday ? ", holiday" : ""}`);
  if (dayKey === getDayKey(new Date())) {
    dayLabel.classList.add("calendar-day-header--today");
  }
  if (isHoliday) {
    dayLabel.classList.add("calendar-day-header--holiday");
  }
  return dayLabel;
}

export function buildCalendarHeader(range, options = {}) {
  const { displayDays = getCalendarDisplayDays(range), showWeekNumbers } = options;
  const holidayDateSet = normalizeHolidayDateSet(options.holidayDates);
  const header = document.createElement("div");
  header.className = "calendar-grid-header";
  if (!options.splitView) {
    header.setAttribute("data-test-skedpal", "calendar-grid-header");
  } else {
    header.removeAttribute("data-test-skedpal");
  }
  header.style.gridTemplateColumns =
    `var(--calendar-time-column-width, 90px) repeat(${displayDays.length}, minmax(0, 1fr))`;
  const timeZoneLabel = document.createElement("div");
  timeZoneLabel.className = "calendar-time-zone";
  timeZoneLabel.setAttribute("data-test-skedpal", "calendar-time-zone");
  const timeZoneFormatter = new Intl.DateTimeFormat(undefined, { timeZoneName: "short" });
  const { timeZone } = timeZoneFormatter.resolvedOptions();
  const zoneName = timeZoneFormatter.formatToParts(range.start).find(({ type }) => type === "timeZoneName");
  timeZoneLabel.textContent = zoneName?.value || timeZone;
  timeZoneLabel.setAttribute("data-skedpal-tooltip", timeZone);
  header.appendChild(timeZoneLabel);
  let previousWeek;
  for (const day of displayDays) {
    const week = showWeekNumbers ? getCalendarWeekNumber(day) : undefined;
    header.appendChild(buildCalendarDayHeader(day, holidayDateSet, week !== previousWeek ? week : undefined));
    previousWeek = week;
  }
  return header;
}
