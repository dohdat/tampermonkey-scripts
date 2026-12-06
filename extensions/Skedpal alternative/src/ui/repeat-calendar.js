import {
  CALENDAR_REPEAT_IMMEDIATE_MODE,
  CALENDAR_REPEAT_LOOKAROUND_DAYS,
  CALENDAR_REPEAT_MAX_DAYS,
  CALENDAR_REPEAT_PREVIEW_LIMIT,
  CALENDAR_REPEAT_SERIES_MATCH,
  CALENDAR_REPEAT_TITLE_MATCH,
  CALENDAR_REPEAT_UNIT
} from "../core/constants.js";
import {
  getCalendarRepeatCache, getCalendarRepeatSelection, getCalendarRepeatTiming, getCalendarSeriesKey,
  isCalendarRepeatEvent, matchCalendarRepeatEvents
} from "../core/scheduler/calendar-repeat.js";
import { addDays, startOfDay } from "../core/scheduler/date-utils.js";
import { parseExternalEventTitle } from "./calendar-external-title.js";
import { domRefs } from "./constants.js";
import { attachNumberFieldStepper } from "./duration-stepper.js";
import { registerCalendarTitlePicker } from "./repeat-calendar-title-picker.js";
import { state } from "./state/page-state.js";
import { syncTaskCustomSelects } from "./tasks/task-custom-select.js";

let activePicker = null;
let titlePicker = null;

function getControls() {
  const modal = domRefs.repeatModal;
  const find = (testId) => modal?.querySelector?.(`[data-test-skedpal="${testId}"]`);
  return {
    modal,
    option: find("task-repeat-calendar-option"),
    intervalLabel: find("repeat-interval-label"),
    section: find("task-repeat-calendar-section"),
    prep: find("task-repeat-calendar-prep-pane"),
    mode: find("task-repeat-calendar-match-mode"),
    seriesField: find("task-repeat-calendar-event-field"),
    series: find("task-repeat-calendar-series"),
    titleFields: find("task-repeat-calendar-title-fields"),
    calendar: find("task-repeat-calendar-source"),
    title: find("task-repeat-calendar-title"),
    titleClear: find("task-repeat-calendar-title-clear"),
    titleMenu: find("task-repeat-calendar-title-menu"),
    upcoming: find("task-repeat-calendar-upcoming"),
    upcomingStatus: find("task-repeat-calendar-upcoming-status"),
    preview: find("task-repeat-calendar-preview"),
    previewStatus: find("task-repeat-calendar-preview-status"),
    previewList: find("task-repeat-calendar-preview-list"),
    timing: find("task-repeat-calendar-timing"),
    window: find("task-repeat-calendar-days-option"),
    immediate: find("task-repeat-calendar-immediate-option"),
    daysField: find("task-repeat-calendar-days-field"),
    days: find("task-repeat-calendar-days"),
    status: find("task-repeat-calendar-status"),
    save: domRefs.repeatModalSaveBtn
  };
}

export function buildCalendarRepeatSeriesOptions(events) {
  const options = new Map();
  for (const event of events) {
    const { calendarId, recurringEventId: seriesId, title, start } = event;
    if (!calendarId || !seriesId || event.allDay || event.cancelled) {continue;}
    const key = getCalendarSeriesKey(calendarId, seriesId);
    if (!options.has(key)) {options.set(key, { calendarId, seriesId, calendarEventTitle: title, start });}
  }
  return options;
}

function setStatus(control, message) {
  control.textContent = message;
  control.classList.toggle("hidden", !message);
}

function addOption(select, text, value) {
  const option = select.ownerDocument.createElement("option");
  option.textContent = text;
  option.value = value;
  option.setAttribute("data-test-skedpal", `${select.dataset.testSkedpal || "task-repeat-calendar"}-option`);
  select.appendChild(option);
}

function renderSeries(controls, { draft, seriesByKey, calendarNames }) {
  const selected = draft.seriesId ? getCalendarSeriesKey(draft.calendarId, draft.seriesId) : "";
  controls.series.replaceChildren();
  addOption(controls.series, "Choose a recurring event", "");
  if (selected && !seriesByKey.has(selected)) {
    const { displayTitle } = parseExternalEventTitle(draft.calendarEventTitle);
    addOption(controls.series, displayTitle || "Linked event", selected);
  }
  for (const [key, option] of seriesByKey) {
    const date = new Date(option.start).toLocaleDateString(undefined, { month: "short", day: "numeric" });
    const { displayTitle } = parseExternalEventTitle(option.calendarEventTitle);
    const label = [displayTitle || "Linked event", date, calendarNames.get(option.calendarId)].filter(Boolean).join(" · ");
    addOption(controls.series, label, key);
  }
  controls.series.value = selected;
}

function renderCalendarChoices(controls, { draft, calendarIds, calendarNames }) {
  const selected = draft.titleCalendarId || "";
  const choices = new Set(calendarIds);
  if (selected) {choices.add(selected);}
  controls.calendar.replaceChildren(...controls.calendar.querySelectorAll(":scope > button"));
  addOption(controls.calendar, "Choose a calendar", "");
  for (const id of choices) {addOption(controls.calendar, calendarNames.get(id) || id, id);}
  controls.calendar.value = selected;
}

function isTitleMode(draft) {
  return draft.matchMode === CALENDAR_REPEAT_TITLE_MATCH;
}

function buildSelection(draft) {
  return getCalendarRepeatSelection(isTitleMode(draft)
    ? { ...draft, calendarId: draft.titleCalendarId ?? draft.calendarId }
    : draft);
}

function formatUpcomingEventLabel(start, displayTitle) {
  const date = new Date(start).toLocaleString(undefined, {
    month: "short", day: "numeric", hour: "numeric", minute: "2-digit"
  });
  return displayTitle ? `${date} · ${displayTitle}` : date;
}

function buildPreviewItem(list, event) {
  const item = list.ownerDocument.createElement("li");
  item.setAttribute("data-test-skedpal", "task-repeat-calendar-preview-item");
  const { displayTitle } = parseExternalEventTitle(event.title);
  item.textContent = formatUpcomingEventLabel(event.start, displayTitle);
  return item;
}

function isUpcomingEvent({ start }, picker) {
  const date = new Date(start);
  return date >= picker.start && date < picker.end;
}

function getUpcomingTitleEvents(picker, calendarId) {
  const events = picker.loading || picker.failed ? state.calendarExternalEvents || [] : picker.events;
  return events.filter((event) => isCalendarRepeatEvent(event, calendarId) && isUpcomingEvent(event, picker));
}

function getUpcomingPreviewMatches(picker, selection) {
  if (!picker.calendarIds.includes(selection.calendarId)) {return [];}
  const isUpcoming = (event) => isUpcomingEvent(event, picker);
  if (!picker.loading && !picker.failed) {
    return matchCalendarRepeatEvents(picker.events, selection).filter(isUpcoming);
  }
  const calendarMatches = matchCalendarRepeatEvents(state.calendarExternalEvents || [], selection).filter(isUpcoming);
  if (calendarMatches.length) {return calendarMatches;}
  return getCalendarRepeatCache(picker.task, selection)?.instances.filter(isUpcoming) || [];
}

function getTitleSuggestionStatus(picker, matchTitle, events) {
  const count = events.length;
  if (count) {return matchTitle ? `${count} upcoming ${count === 1 ? "match" : "matches"}` : "";}
  if (picker.loading) {return "Checking upcoming events…";}
  if (picker.failed) {return "Couldn’t load upcoming events";}
  return matchTitle ? "No upcoming matches" : "No upcoming events";
}

function getTitleSuggestions(matchTitle) {
  const picker = activePicker;
  const calendarId = picker?.draft.titleCalendarId;
  if (!picker?.calendarIds.includes(calendarId)) {return { eventNames: [], message: "Choose a calendar" };}
  const events = matchTitle
    ? getUpcomingPreviewMatches(picker, { calendarId, matchTitle })
    : getUpcomingTitleEvents(picker, calendarId);
  return {
    eventNames: events.sort((left, right) => new Date(left.start) - new Date(right.start))
      .map((event) => parseExternalEventTitle(event.title).displayTitle),
    message: getTitleSuggestionStatus(picker, matchTitle, events)
  };
}

function renderTitlePreview(controls, picker, selection) {
  controls.preview.classList.toggle("hidden", !selection);
  if (!selection) {
    controls.previewList.replaceChildren();
    return;
  }
  const preview = getUpcomingPreviewMatches(picker, selection)
    .sort((left, right) => new Date(left.start) - new Date(right.start))
    .slice(0, CALENDAR_REPEAT_PREVIEW_LIMIT);
  controls.previewList.replaceChildren(...preview.map((event) => buildPreviewItem(controls.previewList, event)));
  let message = "";
  if (!preview.length && !picker.failed && picker.calendarIds.length) {
    message = picker.loading ? "Checking for upcoming matches…" : "No upcoming events match this title.";
  }
  setStatus(controls.previewStatus, message);
}

function getPickerMessage(picker) {
  if (picker.loading) {return isTitleMode(picker.draft) ? "" : "Loading calendar events…";}
  if (picker.failed) {return "Couldn’t load events. Check your Google Calendar connection in Settings.";}
  if (!picker.calendarIds.length) {return "Select a Google Calendar in Settings to find events.";}
  if (!isTitleMode(picker.draft) && !picker.seriesByKey.size) {return "No upcoming timed recurring events on the selected calendars.";}
  return "";
}

function syncPickerContent(controls, picker) {
  const { draft } = picker;
  const titleMode = isTitleMode(draft);
  const selection = buildSelection(draft);
  controls.mode.value = titleMode ? CALENDAR_REPEAT_TITLE_MATCH : CALENDAR_REPEAT_SERIES_MATCH;
  controls.seriesField.classList.toggle("hidden", titleMode);
  controls.titleFields.classList.toggle("hidden", !titleMode);
  controls.preview.classList.toggle("hidden", !titleMode || !selection);
  controls.title.value = draft.matchTitle || "";
  controls.save.disabled = !selection;
  setStatus(controls.status, getPickerMessage(picker));
  if (titleMode) {
    titlePicker?.refresh();
    renderTitlePreview(controls, picker, selection);
  } else {
    titlePicker?.close();
  }
  syncTaskCustomSelects();
}

function renderPicker(controls, picker) {
  const { draft, calendarIds } = picker;
  if (isTitleMode(draft)) {
    const preferred = state.settingsCache?.defaultGoogleCalendarId;
    const defaultId = calendarIds.includes(preferred) ? preferred : "";
    draft.titleCalendarId ??= draft.calendarId || defaultId || (calendarIds.length === 1 ? calendarIds[0] : "");
  }
  renderSeries(controls, picker);
  renderCalendarChoices(controls, picker);
  syncPickerContent(controls, picker);
}

async function loadCalendarNames(controls, picker) {
  if (picker.requestedNames || picker.calendarIds.every((id) => picker.calendarNames.has(id))) {return;}
  picker.requestedNames = true;
  try {
    const result = await chrome.runtime.sendMessage({ type: "calendar-list" });
    if (activePicker !== picker || !result?.ok) {return;}
    for (const { id, summary } of result.calendars || []) {
      if (id && summary) {picker.calendarNames.set(id, summary);}
    }
    renderPicker(controls, picker);
  } catch (error) {
    console.warn("Failed to load Google Calendar names.", error);
  }
}

async function loadEvents(controls, picker) {
  const { calendarIds } = picker;
  if (!calendarIds.length) {
    return;
  }
  try {
    const result = await chrome.runtime.sendMessage({
      type: "calendar-events",
      timeMin: picker.start.toISOString(),
      timeMax: picker.end.toISOString(),
      calendarIds
    });
    if (!result?.ok) {throw new Error(result?.error || "Calendar request failed");}
    picker.events = result.events || [];
    picker.seriesByKey = buildCalendarRepeatSeriesOptions(picker.events);
  } catch (error) {
    picker.failed = true;
    console.warn("Failed to load Google Calendar events for repeat settings.", error);
  }
  picker.loading = false;
  if (activePicker === picker) {renderPicker(controls, picker);}
}

function syncTiming(controls, draft) {
  const immediate = draft.timing === CALENDAR_REPEAT_IMMEDIATE_MODE;
  const { daysBefore } = getCalendarRepeatTiming({ daysBefore: draft.daysBefore });
  controls.window.checked = !immediate;
  controls.immediate.checked = immediate;
  controls.days.value = daysBefore;
  controls.days.max = String(CALENDAR_REPEAT_MAX_DAYS);
  controls.daysField.disabled = immediate;
}

function openCalendarPicker(controls, draft, task = {}) {
  const calendarIds = state.settingsCache?.googleCalendarIds || [];
  const calendarNames = new Map((state.googleCalendarListCache || [])
    .filter(({ summary }) => summary).map(({ id, summary }) => [id, summary]));
  const start = new Date();
  const picker = {
    draft, task, calendarIds, calendarNames, start, end: addDays(start, CALENDAR_REPEAT_LOOKAROUND_DAYS),
    events: [], seriesByKey: new Map(), loading: calendarIds.length > 0
  };
  activePicker = picker;
  renderPicker(controls, picker);
  void loadEvents(controls, picker);
  if (isTitleMode(draft)) {void loadCalendarNames(controls, picker);}
}

function getCalendarRepeatTask(controls, target, detailTask) {
  if (target === "task-detail") {return detailTask || undefined;}
  if (target !== "task" || state.taskFormMode) {return undefined;}
  const taskId = controls.modal.ownerDocument?.getElementById("task-id")?.value;
  return taskId ? state.tasksCache.find((task) => task.id === taskId) : undefined;
}

export function syncCalendarRepeatControls(draft, target, detailTask) {
  const controls = getControls();
  if (!controls.section) {return;}
  const eventRepeat = draft.unit === CALENDAR_REPEAT_UNIT;
  controls.option.hidden = target === "subsection";
  controls.section.classList.toggle("hidden", !eventRepeat);
  controls.prep.classList.toggle("hidden", !eventRepeat);
  controls.intervalLabel.textContent = eventRepeat ? "Repeat by" : "Repeat every";
  if (!eventRepeat) {
    controls.save.disabled = false;
    controls.preview.classList.add("hidden");
    setStatus(controls.status, "");
    clearCalendarRepeatControls();
    return;
  }
  draft.matchMode ??= draft.seriesId ? CALENDAR_REPEAT_SERIES_MATCH : CALENDAR_REPEAT_TITLE_MATCH;
  syncTiming(controls, draft);
  if (controls.modal.classList.contains("hidden") || activePicker?.draft === draft) {return;}
  openCalendarPicker(controls, draft, getCalendarRepeatTask(controls, target, detailTask));
}

export function clearCalendarRepeatControls() {
  titlePicker?.close();
  activePicker = null;
}

export function canSaveCalendarRepeat(draft) {
  if (draft.unit !== CALENDAR_REPEAT_UNIT) {return true;}
  const selection = buildSelection(draft);
  if (!selection) {return false;}
  const { daysField, days } = getControls();
  return daysField.disabled || days.reportValidity();
}

export function buildCalendarRepeatFromState(draft) {
  const end = draft.end?.type === "on" || draft.end?.type === "after" ? draft.end : { type: "never" };
  return {
    type: "custom",
    unit: CALENDAR_REPEAT_UNIT,
    ...buildSelection(draft),
    calendarEventTitle: draft.calendarEventTitle || "",
    end,
    ...(end.type === "after" && {
      calendarCountStart: draft.calendarCountStart || startOfDay(new Date()).toISOString()
    })
  };
}

export function registerCalendarRepeatHandlers() {
  const controls = getControls();
  if (!controls.section) {return [];}

  function selectSeries() {
    if (!activePicker) {return;}
    const { draft, seriesByKey } = activePicker;
    const selection = seriesByKey.get(controls.series.value);
    if (selection) {
      const { calendarId, seriesId, calendarEventTitle } = selection;
      Object.assign(draft, { calendarId, seriesId, calendarEventTitle });
    } else if (!controls.series.value) {
      Object.assign(draft, { calendarId: "", seriesId: "", calendarEventTitle: "" });
    }
    controls.save.disabled = !draft.seriesId;
  }

  function selectMatchMode() {
    if (!activePicker) {return;}
    const { draft } = activePicker;
    draft.matchMode = controls.mode.value;
    renderPicker(controls, activePicker);
    if (isTitleMode(draft)) {void loadCalendarNames(controls, activePicker);}
  }

  function selectCalendar() {
    if (!activePicker) {return;}
    activePicker.draft.titleCalendarId = controls.calendar.value;
    syncPickerContent(controls, activePicker);
  }

  function changeTitle() {
    if (!activePicker) {return;}
    const { draft } = activePicker;
    draft.matchTitle = controls.title.value;
    const selection = buildSelection(draft);
    controls.save.disabled = !selection;
    renderTitlePreview(controls, activePicker, selection);
  }

  function changeTiming(event) {
    if (!activePicker || event.target.type !== "radio") {return;}
    activePicker.draft.timing = event.target.value;
    syncTiming(controls, activePicker.draft);
  }

  function changeDays() {
    if (activePicker) {activePicker.draft.daysBefore = controls.days.value;}
  }

  const cleanupDaysStepper = attachNumberFieldStepper({
    input: controls.days,
    onChange: changeDays,
    testId: "task-repeat-calendar-days",
    wrapClassName: "task-repeat-number-wrap"
  });
  const picker = registerCalendarTitlePicker({
    input: controls.title, clearButton: controls.titleClear, menu: controls.titleMenu, list: controls.upcoming,
    status: controls.upcomingStatus, getSuggestions: getTitleSuggestions, onTitleChange: changeTitle
  });
  titlePicker = picker;
  const handlers = [
    [controls.mode, "change", selectMatchMode],
    [controls.series, "change", selectSeries],
    [controls.calendar, "change", selectCalendar],
    [controls.timing, "change", changeTiming],
    [controls.days, "input", changeDays]
  ];
  handlers.forEach(([node, event, handler]) => node.addEventListener(event, handler));
  return [() => {
    handlers.forEach(([node, event, handler]) => node.removeEventListener(event, handler));
    cleanupDaysStepper();
    picker.cleanup();
    if (titlePicker !== picker) {return;}
    titlePicker = null;
    clearCalendarRepeatControls();
  }];
}
