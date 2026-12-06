import assert from "assert";
import { describe, it, beforeEach } from "mocha";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.className = "";
    this.textContent = "";
    this.innerHTML = "";
    this.value = "";
    this.checked = false;
    this.disabled = false;
    this.hidden = false;
    this.style = {};
    this._handlers = {};
    this._options = new Map();
    this._classSet = new Set();
    this.classList = {
      add: (...names) => names.forEach((n) => this._classSet.add(n)),
      remove: (...names) => names.forEach((n) => this._classSet.delete(n)),
      toggle: (name, force) => {
        if (force === undefined) {
          if (this._classSet.has(name)) {this._classSet.delete(name);}
          else {this._classSet.add(name);}
          return;
        }
        if (force) {this._classSet.add(name);}
        else {this._classSet.delete(name);}
      },
      contains: (name) => this._classSet.has(name)
    };
    this.setAttribute("data-test-skedpal", `test-${this.tagName.toLowerCase()}`);
  }

  appendChild(child) {
    child.remove?.();
    child.parentNode = this;
    this.children.push(child);
    return child;
  }

  insertBefore(child, reference) {
    child.remove?.();
    child.parentNode = this;
    const index = this.children.indexOf(reference);
    this.children.splice(index < 0 ? this.children.length : index, 0, child);
    return child;
  }

  remove() {
    if (!this.parentNode) {return;}
    const parent = this.parentNode;
    parent.children = parent.children.filter((child) => child !== this);
    this.parentNode = null;
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
  }

  getAttribute(name) {
    return this.attributes[name] ?? null;
  }

  removeAttribute(name) {
    delete this.attributes[name];
  }

  addEventListener(type, handler) {
    this._handlers[type] = handler;
  }

  removeEventListener(type, handler) {
    if (this._handlers[type] === handler) {
      delete this._handlers[type];
    }
  }

  querySelector(selector) {
    if (selector?.startsWith('option[value="')) {
      const value = selector.slice(15, -2);
      return this._options.get(value) || null;
    }
    return null;
  }

  querySelectorAll() {
    return [];
  }

  focus() {
    this._focused = true;
  }

  select() {
    this._selected = true;
  }
}

global.document = {
  createElement: (tag) => new FakeElement(tag),
  createTextNode: (text) => ({ nodeType: 3, textContent: text }),
  querySelectorAll: () => [],
  getElementById: () => null
};

const { calendarIconSvg, domRefs } = await import("../src/ui/constants.js");
const initRef = (key, tag = "div") => {
  domRefs[key] = new FakeElement(tag);
};

initRef("taskDeadlineInput", "input");
initRef("taskStartFromInput", "input");
initRef("taskFormWrap", "div");
initRef("taskRepeatSelect", "select");
initRef("taskStreakEnabledWrap", "div");
initRef("taskStreakEnabledInput", "input");
initRef("taskSuppressMissedRepeatNotificationsField", "div");
initRef("taskSuppressMissedRepeatNotificationsInput", "input");
initRef("taskRepeatSubtasksInOrder", "input");
initRef("taskRepeatOrderedField", "div");
initRef("taskRepeatCustom", "div");
initRef("taskRepeatUnit", "select");
initRef("taskRepeatInterval", "input");
initRef("taskRepeatDayMode", "select");
initRef("taskRepeatWeekdays", "div");
initRef("taskRepeatWeeklyModeAny", "input");
initRef("taskRepeatWeeklyModeAll", "input");
initRef("taskRepeatWeeklyAnyCount", "input");
initRef("taskRepeatWeeklyAllCount", "input");
initRef("taskRepeatWeeklyMinimumGapWrap", "div");
initRef("taskRepeatWeeklyMinimumGap", "input");
initRef("taskRepeatMonthlyMode", "select");
initRef("taskRepeatMonthlyDay", "input");
initRef("taskRepeatMonthlyNth", "select");
initRef("taskRepeatMonthlyWeekday", "select");
initRef("taskRepeatMonthlyRangeStart", "input");
initRef("taskRepeatMonthlyRangeEnd", "input");
initRef("taskRepeatDaySection", "div");
initRef("taskRepeatWeeklySection", "div");
initRef("taskRepeatMonthlySection", "div");
initRef("taskRepeatYearlySection", "div");
initRef("taskRepeatYearlyRangeStart", "input");
initRef("taskRepeatYearlyRangeEnd", "input");
initRef("taskRepeatYearlyRangeWrap", "div");
initRef("taskRepeatMonthlyDayWrap", "div");
initRef("taskRepeatMonthlyNthWrap", "div");
initRef("taskRepeatMonthlyRangeWrap", "div");
initRef("taskRepeatEndNever", "input");
initRef("taskRepeatEndOn", "input");
initRef("taskRepeatEndAfter", "input");
initRef("taskRepeatEndDate", "input");
initRef("taskRepeatEndCount", "input");
initRef("repeatModal", "div");
initRef("repeatModalSaveBtn", "button");
initRef("subsectionFormWrap", "div");
initRef("subsectionTaskRepeatSelect", "select");
domRefs.repeatModalCloseBtns = [new FakeElement("button"), new FakeElement("button")];

const repeat = await import("../src/ui/repeat.js");
const {
  defaultRepeatState,
  getRepeatSummary,
  buildRepeatFromState,
  repeatStore,
  openRepeatModal,
  closeRepeatModal,
  cancelRepeatModalChanges,
  renderRepeatUI,
  setRepeatFromSelection,
  registerRepeatEventHandlers,
  enableDeadlinePicker,
  syncRepeatSelectLabel,
  syncSubsectionRepeatLabel
} = repeat;
const { openTaskDetailRepeatModal } = await import("../src/ui/repeat-task-detail.js");
const { canSaveCalendarRepeat } = await import("../src/ui/repeat-calendar.js");
const { state } = await import("../src/ui/state/page-state.js");

describe("repeat utils", () => {
  it("round-trips calendar prep rules and shows known matches before refreshing", async () => {
    const modal = domRefs.repeatModal;
    const previousQuery = modal.querySelector;
    const previousOwnerDocument = modal.ownerDocument;
    const previousChrome = globalThis.chrome;
    const previousSettings = state.settingsCache;
    const previousEvents = state.calendarExternalEvents;
    const previousTasks = state.tasksCache;
    const fieldIds = [
      "task-repeat-calendar-option", "repeat-interval-label", "task-repeat-calendar-prep-pane",
      "task-repeat-calendar-section", "task-repeat-calendar-match-mode", "task-repeat-calendar-event-field",
      "task-repeat-calendar-series", "task-repeat-calendar-title-fields", "task-repeat-calendar-source",
      "task-repeat-calendar-title", "task-repeat-calendar-title-clear", "task-repeat-calendar-title-menu", "task-repeat-calendar-upcoming",
      "task-repeat-calendar-upcoming-status", "task-repeat-calendar-preview", "task-repeat-calendar-preview-status",
      "task-repeat-calendar-preview-list", "task-repeat-calendar-timing",
      "task-repeat-calendar-days-option", "task-repeat-calendar-immediate-option", "task-repeat-calendar-days-field",
      "task-repeat-calendar-days", "task-repeat-calendar-status"
    ];
    const fields = new Map(fieldIds.map((id) => [id, new FakeElement()]));
    modal.querySelector = (selector) => fields.get(selector.match(/"([^"]+)"/)?.[1]);
    const series = fields.get("task-repeat-calendar-series");
    const calendar = fields.get("task-repeat-calendar-source");
    const suggestions = fields.get("task-repeat-calendar-upcoming");
    const suggestionStatus = fields.get("task-repeat-calendar-upcoming-status");
    const titleMenu = fields.get("task-repeat-calendar-title-menu");
    const preview = fields.get("task-repeat-calendar-preview-list");
    for (const node of [series, calendar, suggestions, preview]) {
      node.ownerDocument = { createElement: (tag) => new FakeElement(tag) };
      node.replaceChildren = (...children) => {node.children = children;};
    }
    suggestions.id = "task-repeat-calendar-upcoming";
    suggestions.contains = (option) => suggestions.children.includes(option);
    const timing = fields.get("task-repeat-calendar-timing");
    const windowChoice = fields.get("task-repeat-calendar-days-option");
    const immediateChoice = fields.get("task-repeat-calendar-immediate-option");
    const previewPane = fields.get("task-repeat-calendar-preview");
    const chooseTiming = (value) => timing._handlers.change({ target: { type: "radio", value } });
    const daysField = fields.get("task-repeat-calendar-days-field");
    const days = fields.get("task-repeat-calendar-days");
    days.min = "1";
    days.step = "1";
    days.setAttribute("aria-label", "days before event");
    daysField.appendChild(days);
    const mode = fields.get("task-repeat-calendar-match-mode");
    const title = fields.get("task-repeat-calendar-title");
    const clearTitle = fields.get("task-repeat-calendar-title-clear");
    const titleKey = (key) => title._handlers.keydown({ key, preventDefault() {}, stopPropagation() {} });
    const previewStatus = fields.get("task-repeat-calendar-preview-status");
    const earlier = new Date(Date.now() - 3_600_000).toISOString();
    const upcoming = new Date(Date.now() + 3_600_000).toISOString();
    const later = new Date(Date.now() + 7_200_000).toISOString();
    days.reportValidity = () => true;
    state.settingsCache = { googleCalendarIds: ["cal", "default-cal"], defaultGoogleCalendarId: "default-cal" };
    globalThis.chrome = { runtime: { sendMessage: async (request) => {
      if (request.type === "calendar-list") {return { ok: true, calendars: [{ id: "cal", summary: "Work" }] };}
      assert.equal(request.type, "calendar-events");
      assert.deepEqual(request.calendarIds, ["cal", "default-cal"]);
      return { ok: true, events: [
        { calendarId: "cal", recurringEventId: "demo", title: "Demo #UID:fixture-series https://example.com/meeting", start: upcoming },
        { calendarId: "cal", recurringEventId: "demo", title: "demo", start: later },
        { calendarId: "cal", title: "AIDD: Incidents, Watch & Nanny – #UID:fixture-title Sprint Demos https://example.com/meeting", start: upcoming },
        { calendarId: "cal", title: "[Cisco] QE Sync", start: later },
        { calendarId: "cal", title: "Past event", start: earlier },
        { calendarId: "cal", title: "Holiday", start: upcoming, allDay: true },
        { calendarId: "cal", title: "Cancelled event", start: upcoming, cancelled: true },
        { calendarId: "default-cal", title: "Another calendar", start: upcoming }
      ] };
    } } };

    const cleanup = registerRepeatEventHandlers();
    const [, stepper] = days.parentNode.children;
    const [increaseDays, decreaseDays] = stepper.children;
    try {
      repeatStore.repeatTarget = "task";
      const prep = fields.get("task-repeat-calendar-prep-pane");
      const unit = domRefs.taskRepeatUnit;
      repeat.setRepeatDraftFromSelection({ type: "custom", unit: "day", end: { type: "after", count: 4 } });
      assert.equal(prep.classList.contains("hidden"), true);
      unit.value = "calendar-event";
      unit._handlers.change();
      assert.equal(prep.classList.contains("hidden"), false);
      assert.equal(domRefs.taskRepeatEndAfter.checked, true);
      assert.equal(buildRepeatFromState().end.count, 4);
      unit.value = "day";
      unit._handlers.change();
      assert.equal(domRefs.taskRepeatEndAfter.checked, true);
      assert.equal(buildRepeatFromState().end.count, 4);
      repeat.setRepeatDraftFromSelection({ type: "custom", unit: "calendar-event" });
      openRepeatModal();
      assert.equal(domRefs.repeatModalSaveBtn.disabled, true);
      assert.equal(mode.value, "title", "new calendar-event repeats start in Event title mode");
      assert.equal(calendar.value, "default-cal", "a new title match starts with the configured default");
      assert.equal(previewPane.classList.contains("hidden"), true);
      await Promise.resolve();
      title._handlers.click();
      assert.equal(title.attributes["aria-expanded"], "true");
      assert.deepEqual(suggestions.children.map(({ textContent }) => textContent), ["Another calendar"]);
      titleKey("Escape");
      assert.equal(title.attributes["aria-expanded"], "false");
      title._handlers.click();
      title._handlers.blur();
      assert.equal(titleMenu.classList.contains("hidden"), true);
      title.value = "Sprint Demos";
      title._handlers.input();
      assert.equal(suggestionStatus.textContent, "No upcoming matches");
      assert.equal(previewPane.classList.contains("hidden"), false);
      assert.equal(buildRepeatFromState().calendarId, "default-cal");
      closeRepeatModal();
      repeat.setRepeatDraftFromSelection({ type: "custom", unit: "calendar-event" });
      openRepeatModal();
      mode.value = "series";
      mode._handlers.change();
      await Promise.resolve();
      assert.equal(series.children.length, 2);
      assert.match(series.children[1].textContent, /^Demo · /);
      assert.doesNotMatch(series.children[1].textContent, /UID|https:\/\//);
      series.value = series.children[1].value;
      series._handlers.change();
      assert.equal(domRefs.repeatModalSaveBtn.disabled, false);
      assert.equal(windowChoice.checked, true);
      assert.equal(daysField.disabled, false);
      assert.equal(Number(days.value), 1);
      days.value = "3";
      days._handlers.input();
      timing._handlers.change({ target: { type: "number", value: "3" } });
      const offset = buildRepeatFromState();
      assert.equal(offset.calendarId, "cal");
      assert.equal(offset.seriesId, "demo");
      assert.equal(getRepeatSummary(offset), "Up to 3 days before Demo");
      domRefs.taskRepeatEndAfter.checked = true;
      domRefs.taskRepeatEndCount.value = "4";
      domRefs.taskRepeatEndAfter._handlers.change();
      const limited = buildRepeatFromState();
      assert.deepEqual(limited.end, { type: "after", count: 4 });
      assert.equal(getRepeatSummary(limited), "Up to 3 days before Demo, for 4 times");
      repeat.setRepeatDraftFromSelection(limited);
      assert.equal(buildRepeatFromState().calendarCountStart, limited.calendarCountStart);
      domRefs.taskRepeatEndAfter.checked = false;
      domRefs.taskRepeatEndOn.checked = true;
      domRefs.taskRepeatEndDate.value = "2026-12-15";
      domRefs.taskRepeatEndOn._handlers.change();
      const dated = buildRepeatFromState();
      assert.deepEqual(dated.end, { type: "on", date: "2026-12-15" });
      assert.equal(dated.calendarCountStart, undefined);
      repeat.setRepeatDraftFromSelection(offset);
      days.value = "1";
      days._handlers.input();
      assert.equal(buildRepeatFromState().daysBefore, 1);
      assert.equal(getRepeatSummary(buildRepeatFromState()), "1 day before Demo");
      repeat.setRepeatDraftFromSelection({ ...offset, timing: "hours-before", daysBefore: 0, hoursBefore: 2.25 });
      assert.equal(mode.value, "series", "saved series links keep their match mode");
      assert.equal(windowChoice.checked, true);
      assert.equal(Number(days.value), 1);
      const migrated = buildRepeatFromState();
      assert.equal(migrated.timing, "days-before");
      assert.equal(migrated.daysBefore, 1);
      assert.equal(migrated.hoursBefore, undefined);
      assert.equal(increaseDays.attributes["aria-label"], "Increase days before event");
      assert.equal(decreaseDays.attributes["aria-label"], "Decrease days before event");
      decreaseDays._handlers.click();
      assert.equal(days.value, "1");
      increaseDays._handlers.click();
      assert.equal(days.value, "2");
      assert.equal(buildRepeatFromState().daysBefore, 2);
      days.value = days.max;
      increaseDays._handlers.click();
      assert.equal(days.value, days.max);
      assert.equal(buildRepeatFromState().daysBefore, Number(days.max));
      chooseTiming("right-before");
      const immediate = buildRepeatFromState();
      assert.equal(immediate.daysBefore, 0);
      assert.equal(daysField.disabled, true);
      assert.equal(daysField.classList.contains("hidden"), false);
      assert.equal(String(days.value), days.max);
      assert.equal(getRepeatSummary(immediate), "Right before Demo");
      days.reportValidity = () => false;
      assert.equal(canSaveCalendarRepeat(repeatStore.repeatState), true);
      chooseTiming("days-before");
      assert.equal(daysField.disabled, false);
      assert.equal(String(days.value), days.max);
      assert.equal(canSaveCalendarRepeat(repeatStore.repeatState), false);
      days.reportValidity = () => true;
      repeat.setRepeatDraftFromSelection(immediate);
      assert.equal(immediateChoice.checked, true);
      assert.equal(Number(days.value), 1);
      assert.equal(series.value, series.children[1].value);
      await Promise.resolve();

      mode.value = "title";
      mode._handlers.change();
      assert.equal(domRefs.repeatModalSaveBtn.disabled, true);
      title._handlers.focus();
      const [, suggestion] = suggestions.children;
      assert.deepEqual(suggestions.children.map(({ textContent }) => textContent), ["Demo", suggestion.textContent, "[Cisco] QE Sync"]);
      assert.match(suggestion.textContent, /^AIDD:.*Sprint Demos$/);
      assert.doesNotMatch(suggestion.textContent, /UID|https:\/\//);
      title.value = "Sprint";
      title._handlers.input();
      assert.equal(suggestions.children.length, 1);
      titleKey("ArrowUp");
      titleKey("ArrowDown");
      assert.equal(title.attributes["aria-activedescendant"], suggestions.children[0].id);
      titleKey("Enter");
      assert.equal(title.value, suggestion.textContent);
      assert.equal(buildRepeatFromState().matchTitle, suggestion.textContent);
      assert.equal(titleMenu.classList.contains("hidden"), true);
      assert.equal(preview.children.length, 1, "the cleaned title still matches the source event");
      title.value = "Incident Sprint Demos";
      title._handlers.input();
      assert.equal(domRefs.repeatModalSaveBtn.disabled, false);
      assert.deepEqual(suggestions.children.map(({ textContent }) => textContent), [suggestion.textContent]);
      assert.equal(suggestionStatus.textContent, "1 upcoming match");
      assert.equal(preview.children.length, 1);
      assert.match(preview.children[0].textContent, /Sprint Demos$/);
      assert.doesNotMatch(preview.children[0].textContent, /UID|https:\/\//);
      title._handlers.blur();
      clearTitle._handlers.click();
      assert.equal(title.value, "");
      assert.equal(title._focused, true);
      assert.equal(title.attributes["aria-expanded"], "true");
      assert.equal(domRefs.repeatModalSaveBtn.disabled, true);
      assert.equal(canSaveCalendarRepeat(repeatStore.repeatState), false);
      assert.deepEqual(suggestions.children.map(({ textContent }) => textContent), ["Demo", suggestion.textContent, "[Cisco] QE Sync"]);
      const selectedOption = suggestions.children[0];
      const optionTarget = { closest: () => selectedOption };
      let retainedFocus = false;
      suggestions._handlers.mousedown({ target: optionTarget, preventDefault: () => {retainedFocus = true;} });
      assert.equal(retainedFocus, true);
      suggestions._handlers.click({ target: optionTarget });
      assert.equal(title.value, "Demo");
      title.value = "QE Sync";
      title._handlers.input();
      assert.equal(suggestionStatus.textContent, "1 upcoming match");
      assert.deepEqual(suggestions.children.map(({ textContent }) => textContent), ["[Cisco] QE Sync"]);
      title._handlers.blur();
      assert.equal(preview.children.length, 1);
      assert.match(preview.children[0].textContent, /\[Cisco\] QE Sync$/);
      title.value = "Incident Sprint Demos";
      title._handlers.input();
      const rule = buildRepeatFromState();
      assert.equal(rule.matchMode, "title");
      assert.equal(rule.calendarId, "cal");
      assert.equal(rule.matchTitle, title.value);
      assert.equal(rule.seriesId, undefined);
      assert.equal(getRepeatSummary(rule), "Right before Incident Sprint Demos");
      repeat.setRepeatDraftFromSelection(rule);
      assert.equal(mode.value, "title");
      assert.equal(title.value, rule.matchTitle);
      assert.equal(calendar.value, "cal", "a saved title match keeps its calendar");

      closeRepeatModal();
      state.calendarExternalEvents = [{ calendarId: "cal", title: "Design Review", start: upcoming }];
      let refresh;
      globalThis.chrome.runtime.sendMessage = (request) => request.type === "calendar-list"
        ? Promise.resolve({ ok: true, calendars: [{ id: "cal", summary: "Work" }] })
        : new Promise((resolve) => {refresh = resolve;});
      const task = {
        id: "demo-prep",
        repeat: rule,
        calendarRepeatOccurrences: {
          calendarId: "cal", matchTitle: rule.matchTitle,
          instances: [{ id: "past-demo", start: earlier }, { id: "next-demo", start: upcoming }]
        }
      };
      openTaskDetailRepeatModal(task);
      assert.equal(preview.children.length, 1, "the saved future match is visible on open");
      assert.equal(previewStatus.textContent, "");

      title.value = "unrelated event";
      title._handlers.input();
      assert.equal(preview.children.length, 0);
      assert.match(previewStatus.textContent, /Checking for upcoming matches/);
      title.value = "design review";
      title._handlers.input();
      assert.match(preview.children[0].textContent, /Design Review$/);

      title.value = rule.matchTitle;
      title._handlers.input();
      refresh({ ok: true, events: [{ calendarId: "cal", title: "Updated Incidents: Watch & Nanny - Sprint Demos", start: later }] });
      await Promise.resolve();
      assert.equal(preview.children.length, 1);
      assert.match(preview.children[0].textContent, /Updated Incidents: Watch & Nanny - Sprint Demos$/);

      closeRepeatModal();
      modal.ownerDocument = { getElementById: (id) => id === "task-id" ? { value: task.id } : null };
      state.tasksCache = [task];
      repeatStore.repeatTarget = "task";
      repeat.setRepeatDraftFromSelection(rule);
      openRepeatModal();
      assert.equal(preview.children.length, 1, "the task editor also shows the saved match immediately");
      refresh({ ok: true, events: [] });
      await Promise.resolve();
      assert.equal(preview.children.length, 0);
      assert.match(previewStatus.textContent, /No upcoming events match/);
    } finally {
      closeRepeatModal();
      cleanup();
      modal.querySelector = previousQuery;
      modal.ownerDocument = previousOwnerDocument;
      globalThis.chrome = previousChrome;
      state.settingsCache = previousSettings;
      state.calendarExternalEvents = previousEvents;
      state.tasksCache = previousTasks;
    }
    assert.equal(days.parentNode, daysField);
    assert.equal(increaseDays._handlers.click, undefined);
    assert.equal(decreaseDays._handlers.click, undefined);
    assert.equal(clearTitle._handlers.click, undefined);
  });

  beforeEach(() => {
    global.document = {
      createElement: (tag) => new FakeElement(tag),
      createTextNode: (text) => ({ nodeType: 3, textContent: text }),
      querySelectorAll: () => [],
      getElementById: () => null,
      body: new FakeElement("body")
    };
    const selectSetup = (el, options) => {
      if (!el) {return;}
      el._options = new Map();
      options.forEach((opt) => {
        const option = new FakeElement("option");
        option.value = opt.value;
        option.textContent = opt.label;
        el._options.set(opt.value, option);
      });
      el.querySelector = (selector) => {
        if (selector?.startsWith('option[value="')) {
          const value = selector.slice(14, -2);
          return el._options.get(value) || null;
        }
        return null;
      };
    };

    const reset = (el) => {
      if (!el) {return;}
      el.value = "";
      el.checked = false;
      el.disabled = false;
      el.hidden = false;
      el.textContent = "";
      el.innerHTML = "";
      el.children = [];
      el._handlers = {};
      el._classSet?.clear();
    };

    [
      "taskDeadlineInput",
      "taskStartFromInput",
      "taskFormWrap",
      "taskRepeatSelect",
      "taskStreakEnabledWrap",
      "taskStreakEnabledInput",
      "taskSuppressMissedRepeatNotificationsField",
      "taskSuppressMissedRepeatNotificationsInput",
      "taskRepeatSubtasksInOrder",
      "taskRepeatOrderedField",
      "taskRepeatCustom",
      "taskRepeatUnit",
      "taskRepeatInterval",
      "taskRepeatDayMode",
      "taskRepeatWeekdays",
      "taskRepeatWeeklyModeAny",
      "taskRepeatWeeklyModeAll",
      "taskRepeatWeeklyAnyCount",
      "taskRepeatWeeklyAllCount",
      "taskRepeatWeeklyMinimumGapWrap",
      "taskRepeatWeeklyMinimumGap",
      "taskRepeatMonthlyMode",
      "taskRepeatMonthlyDay",
      "taskRepeatMonthlyNth",
      "taskRepeatMonthlyWeekday",
      "taskRepeatMonthlyRangeStart",
      "taskRepeatMonthlyRangeEnd",
      "taskRepeatDaySection",
      "taskRepeatWeeklySection",
      "taskRepeatMonthlySection",
      "taskRepeatYearlySection",
      "taskRepeatYearlyRangeStart",
      "taskRepeatYearlyRangeEnd",
      "taskRepeatYearlyRangeWrap",
      "taskRepeatMonthlyDayWrap",
      "taskRepeatMonthlyNthWrap",
      "taskRepeatMonthlyRangeWrap",
      "taskRepeatEndNever",
      "taskRepeatEndOn",
      "taskRepeatEndAfter",
      "taskRepeatEndDate",
      "taskRepeatEndCount",
      "repeatModal",
      "repeatModalSaveBtn",
      "subsectionFormWrap",
      "subsectionTaskRepeatSelect"
    ].forEach((key) => reset(domRefs[key]));
    domRefs.repeatModalCloseBtns.forEach((btn) => reset(btn));

    selectSetup(domRefs.taskRepeatSelect, [
      { value: "none", label: "" },
      { value: "custom", label: "" },
      { value: "custom-new", label: "" }
    ]);
    selectSetup(domRefs.subsectionTaskRepeatSelect, [
      { value: "none", label: "" },
      { value: "custom", label: "" },
      { value: "custom-new", label: "" }
    ]);
    selectSetup(domRefs.taskRepeatUnit, [
      { value: "day", label: "Day" },
      { value: "week", label: "Week" },
      { value: "month", label: "Month" },
      { value: "year", label: "Year" }
    ]);
    selectSetup(domRefs.taskRepeatDayMode, [
      { value: "anchor", label: "Fixed schedule" },
      { value: "completion", label: "From last completed day" }
    ]);
    selectSetup(domRefs.taskRepeatMonthlyMode, [
      { value: "day", label: "" },
      { value: "nth", label: "" },
      { value: "range", label: "" }
    ]);
    selectSetup(domRefs.taskRepeatMonthlyNth, [
      { value: "1", label: "" },
      { value: "2", label: "" }
    ]);
    selectSetup(domRefs.taskRepeatMonthlyWeekday, [
      { value: "1", label: "Mon" },
      { value: "4", label: "Thu" }
    ]);
    domRefs.repeatModal.classList.add("hidden");
    repeatStore.repeatTarget = "task";
    repeatStore.taskDetailRepeatTask = null;
    repeatStore.taskDetailRepeatTaskId = "";
  });

  it("summarizes weekly and monthly repeats", () => {
    const weekly = {
      type: "custom",
      unit: "week",
      interval: 2,
      weeklyDays: [1, 3],
      end: { type: "after", count: 3 }
    };
    const weeklySummary = getRepeatSummary(weekly);
    assert.ok(weeklySummary.includes("Every 2 weeks"));
    assert.ok(weeklySummary.includes("on Mon, Wed"));
    assert.ok(weeklySummary.includes("for 3 times"));

    const weeklyAny = {
      type: "custom",
      unit: "week",
      interval: 1,
      weeklyDays: [2, 4],
      weeklyMode: "any"
    };
    const weeklyAnySummary = getRepeatSummary(weeklyAny);
    assert.ok(weeklyAnySummary.includes("on any of"));

    const monthly = {
      type: "custom",
      unit: "month",
      interval: 1,
      monthlyMode: "nth",
      monthlyNth: 2,
      monthlyWeekday: 4
    };
    const monthlySummary = getRepeatSummary(monthly);
    assert.ok(monthlySummary.includes("Every 1 month"));
    assert.ok(monthlySummary.includes("on the 2nd Thu"));
  });

  it("summarizes yearly and day-based repeats", () => {
    assert.strictEqual(getRepeatSummary(null), "Does not repeat");
    const monthlyDay = {
      type: "custom",
      unit: "month",
      interval: 1,
      monthlyMode: "day",
      monthlyDay: 5
    };
    const yearly = {
      type: "custom",
      unit: "year",
      interval: 1,
      yearlyMonth: 12,
      yearlyDay: 31,
      end: { type: "on", date: "2026-12-31T00:00:00" }
    };
    const yearlyRange = {
      type: "custom",
      unit: "year",
      interval: 1,
      yearlyRangeStartDate: "2026-02-01",
      yearlyRangeEndDate: "2026-03-15"
    };
    const dailyCompletion = {
      type: "custom",
      unit: "day",
      interval: 2,
      dayMode: "completion"
    };
    const monthlySummary = getRepeatSummary(monthlyDay);
    const yearlySummary = getRepeatSummary(yearly);
    const yearlyRangeSummary = getRepeatSummary(yearlyRange);
    const dailySummary = getRepeatSummary(dailyCompletion);
    assert.ok(monthlySummary.includes("on day 5"));
    assert.ok(yearlySummary.includes("on 12/31"));
    assert.ok(yearlySummary.includes("until"));
    assert.ok(yearlyRangeSummary.includes("between"));
    assert.ok(dailySummary.includes("from last completed day"));
  });

  it("summarizes repeats with implicit defaults", () => {
    const summary = getRepeatSummary({ type: "custom", interval: 0 });
    assert.ok(summary.includes("Every 1 week"));
  });

  it("defaults new daily repeats to completion mode", () => {
    assert.strictEqual(defaultRepeatState().dayMode, "completion");
  });

  it("defaults new weekly repeats to every selected day", () => {
    assert.strictEqual(defaultRepeatState().weeklyMode, "all");
  });

  it("builds rrule strings from state", () => {
    repeatStore.repeatState = {
      unit: "week",
      interval: 2,
      weeklyDays: [1, 3],
      end: { type: "after", count: 3 }
    };
    let built = buildRepeatFromState();
    assert.strictEqual(built.rrule, "FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE;COUNT=3");

    repeatStore.repeatState = {
      unit: "month",
      interval: 1,
      monthlyMode: "nth",
      monthlyNth: 2,
      monthlyWeekday: 4,
      end: { type: "on", date: "2026-02-10T12:00:00" }
    };
    built = buildRepeatFromState();
    assert.strictEqual(
      built.rrule,
      "FREQ=MONTHLY;INTERVAL=1;BYDAY=TH;BYSETPOS=2;UNTIL=20260210"
    );
  });

  it("builds daily and yearly rrule strings", () => {
    repeatStore.repeatState = {
      unit: "day",
      interval: 3,
      dayMode: "completion",
      end: { type: "never" }
    };
    let built = buildRepeatFromState();
    assert.strictEqual(built.rrule, "FREQ=DAILY;INTERVAL=3");
    assert.strictEqual(built.dayMode, "completion");

    repeatStore.repeatState = {
      unit: "year",
      interval: 2,
      yearlyMonth: 12,
      yearlyDay: 31,
      yearlyRangeEndDate: "2026-12-31",
      end: { type: "on", date: "2026-12-31T00:00:00" }
    };
    built = buildRepeatFromState();
    assert.strictEqual(
      built.rrule,
      "FREQ=YEARLY;INTERVAL=2;BYMONTH=12;BYMONTHDAY=31;UNTIL=20261231"
    );
  });

  it("renders repeat UI for monthly mode", () => {
    repeatStore.repeatState = {
      unit: "month",
      interval: 2,
      weeklyDays: [1],
      monthlyMode: "nth",
      monthlyNth: 2,
      monthlyWeekday: 4,
      end: { type: "never", date: "", count: 1 }
    };
    renderRepeatUI("task");
    const monthlySection = domRefs.taskRepeatMonthlySection;
    const weeklySection = domRefs.taskRepeatWeeklySection;
    assert.strictEqual(monthlySection.classList.contains("hidden"), false);
    assert.strictEqual(weeklySection.classList.contains("hidden"), true);
    const modeSelect = domRefs.taskRepeatMonthlyMode;
    const nthOpt = modeSelect.querySelector('option[value="nth"]');
    assert.ok(nthOpt.textContent.includes("2nd Thu"));
  });

  it("renders repeat UI for completion-based daily mode", () => {
    repeatStore.repeatState = {
      unit: "day",
      interval: 2,
      dayMode: "completion",
      end: { type: "never", date: "", count: 1 }
    };
    renderRepeatUI("task");
    assert.strictEqual(domRefs.taskRepeatDaySection.classList.contains("hidden"), false);
    assert.strictEqual(domRefs.taskRepeatDayMode.value, "completion");
    assert.strictEqual(domRefs.taskRepeatWeeklySection.classList.contains("hidden"), true);
  });

  it("shows and enables the streak toggle when the task repeat is enabled", () => {
    setRepeatFromSelection({
      type: "custom",
      unit: "week",
      interval: 1,
      weeklyDays: [1],
      end: { type: "never" }
    });

    assert.strictEqual(domRefs.taskStreakEnabledWrap.classList.contains("hidden"), false);
    assert.strictEqual(domRefs.taskStreakEnabledInput.disabled, false);
  });

  it("shows and enables missed repeat alert controls when task repeat is enabled", () => {
    setRepeatFromSelection({
      type: "custom",
      unit: "week",
      interval: 1,
      weeklyDays: [1],
      end: { type: "never" }
    });

    assert.strictEqual(
      domRefs.taskSuppressMissedRepeatNotificationsField.classList.contains("hidden"),
      false
    );
    assert.strictEqual(domRefs.taskSuppressMissedRepeatNotificationsInput.disabled, false);
  });

  it("hides missed repeat alert controls while editing subsection repeat", () => {
    repeatStore.repeatTarget = "subsection";
    setRepeatFromSelection({
      type: "custom",
      unit: "week",
      interval: 1,
      weeklyDays: [1],
      end: { type: "never" }
    }, "subsection");

    assert.strictEqual(
      domRefs.taskSuppressMissedRepeatNotificationsField.classList.contains("hidden"),
      true
    );
    assert.strictEqual(domRefs.taskSuppressMissedRepeatNotificationsInput.disabled, true);
  });

  it("hides and disables the streak toggle when the task repeat is disabled", () => {
    domRefs.taskStreakEnabledInput.checked = true;
    setRepeatFromSelection({ type: "none" });

    assert.strictEqual(domRefs.taskStreakEnabledWrap.classList.contains("hidden"), true);
    assert.strictEqual(domRefs.taskStreakEnabledInput.disabled, true);
    assert.strictEqual(domRefs.taskStreakEnabledInput.checked, true);
  });

  it("hides and disables missed repeat alert controls when task repeat is disabled", () => {
    domRefs.taskSuppressMissedRepeatNotificationsInput.checked = true;
    setRepeatFromSelection({ type: "none" });

    assert.strictEqual(
      domRefs.taskSuppressMissedRepeatNotificationsField.classList.contains("hidden"),
      true
    );
    assert.strictEqual(domRefs.taskSuppressMissedRepeatNotificationsInput.disabled, true);
    assert.strictEqual(domRefs.taskSuppressMissedRepeatNotificationsInput.checked, true);
  });

  it("keeps weekly mode counts at one per week", () => {
    repeatStore.repeatState = {
      unit: "week",
      interval: 4,
      weeklyDays: [1, 3],
      weeklyMode: "any"
    };
    renderRepeatUI("task");
    assert.strictEqual(domRefs.taskRepeatWeeklyAnyCount.value, "1");
    assert.strictEqual(domRefs.taskRepeatWeeklyAllCount.value, "1");
  });

  it("renders range fields for yearly mode", () => {
    repeatStore.repeatState = {
      unit: "year",
      interval: 1,
      yearlyRangeStartDate: "2026-01-05",
      yearlyRangeEndDate: "2026-01-10",
      end: { type: "never", date: "", count: 1 }
    };
    renderRepeatUI("task");
    assert.strictEqual(domRefs.taskRepeatYearlySection.classList.contains("hidden"), false);
    assert.strictEqual(domRefs.taskRepeatMonthlySection.classList.contains("hidden"), true);
  });

  it("renders range fields for monthly mode", () => {
    repeatStore.repeatState = {
      unit: "month",
      interval: 1,
      monthlyMode: "range",
      monthlyRangeStart: 2,
      monthlyRangeEnd: 6,
      monthlyRangeStartDate: "2026-01-02",
      monthlyRangeEndDate: "2026-01-06",
      end: { type: "never", date: "", count: 1 }
    };
    renderRepeatUI("task");
    assert.strictEqual(domRefs.taskRepeatMonthlySection.classList.contains("hidden"), false);
    assert.strictEqual(domRefs.taskRepeatMonthlyRangeWrap.classList.contains("hidden"), false);
    assert.strictEqual(domRefs.taskRepeatMonthlyDayWrap.classList.contains("hidden"), true);
    assert.strictEqual(domRefs.taskRepeatMonthlyNthWrap.classList.contains("hidden"), true);
  });

  it("sets repeat from selection for subsection target", () => {
    setRepeatFromSelection(
      {
        type: "custom",
        unit: "week",
        interval: 1,
        byWeekdays: [2, 4],
        end: { type: "after", count: 2 }
      },
      "subsection"
    );
    assert.strictEqual(repeatStore.subsectionRepeatSelection.type, "custom");
    assert.deepStrictEqual(repeatStore.repeatState.weeklyDays, [2, 4]);
  });

  it("preserves daily completion mode when setting repeats", () => {
    setRepeatFromSelection({
      type: "custom",
      unit: "day",
      interval: 2,
      dayMode: "completion",
      end: { type: "never" }
    });
    assert.strictEqual(repeatStore.repeatState.dayMode, "completion");
    assert.strictEqual(repeatStore.lastRepeatSelection.dayMode, "completion");
  });

  it("registers handlers for repeat modal actions", () => {
    const repeatModal = domRefs.repeatModal;
    repeatModal.classList.add("hidden");
    registerRepeatEventHandlers();
    const repeatSelect = domRefs.taskRepeatSelect;
    repeatSelect.value = "custom";
    repeatSelect._handlers.change();
    assert.strictEqual(repeatModal.classList.contains("hidden"), false);
  });

  it("updates ordered subtask repeat state from the modal checkbox", () => {
    registerRepeatEventHandlers();
    repeatStore.repeatTarget = "task";
    repeatStore.repeatState.unit = "week";
    domRefs.taskRepeatSubtasksInOrder.checked = true;
    domRefs.taskRepeatSubtasksInOrder._handlers.change();
    assert.strictEqual(repeatStore.repeatState.repeatSubtasksInOrder, true);
    const built = buildRepeatFromState();
    assert.strictEqual(built.repeatSubtasksInOrder, true);
  });

  it("handles repeat select and end conditions", () => {
    domRefs.taskDeadlineInput.value = "2026-01-07";
    registerRepeatEventHandlers();

    domRefs.taskRepeatSelect.value = "none";
    domRefs.taskRepeatSelect._handlers.change();
    assert.strictEqual(repeatStore.lastRepeatSelection.type, "none");

    domRefs.taskRepeatSelect.value = "custom-new";
    domRefs.taskRepeatSelect._handlers.change();
    assert.strictEqual(domRefs.repeatModal.classList.contains("hidden"), false);
    assert.strictEqual(domRefs.taskRepeatSelect.value, "none");
    assert.strictEqual(repeatStore.lastRepeatSelection.type, "none");

    domRefs.taskRepeatEndAfter.checked = true;
    domRefs.taskRepeatEndCount.value = 2;
    domRefs.taskRepeatEndAfter._handlers.change();
    assert.strictEqual(repeatStore.repeatState.end.type, "after");

    domRefs.taskRepeatEndAfter.checked = false;
    domRefs.taskRepeatEndOn.checked = true;
    domRefs.taskRepeatEndDate.value = "2026-01-01";
    domRefs.taskRepeatEndOn._handlers.change();
    assert.strictEqual(repeatStore.repeatState.end.type, "on");

    domRefs.taskRepeatEndOn.checked = false;
    domRefs.taskRepeatEndNever.checked = true;
    domRefs.taskRepeatEndNever._handlers.change();
    assert.strictEqual(repeatStore.repeatState.end.type, "never");
  });

  it("handles subsection repeat selections and modal actions", () => {
    registerRepeatEventHandlers();
    repeatStore.repeatTarget = "subsection";
    repeatStore.subsectionRepeatBeforeModal = { type: "none" };
    domRefs.repeatModalCloseBtns[0]._handlers.click();
    assert.strictEqual(repeatStore.repeatTarget, "task");

    repeatStore.repeatTarget = "subsection";
    domRefs.repeatModalSaveBtn._handlers.click();
    assert.strictEqual(repeatStore.repeatTarget, "task");
  });

  it("handles task repeat modal actions", () => {
    registerRepeatEventHandlers();
    repeatStore.repeatTarget = "task";
    repeatStore.repeatSelectionBeforeModal = { type: "custom" };
    domRefs.taskRepeatSelect.value = "custom";
    domRefs.repeatModalCloseBtns[0]._handlers.click();
    assert.strictEqual(repeatStore.repeatTarget, "task");

    repeatStore.repeatTarget = "task";
    domRefs.repeatModalSaveBtn._handlers.click();
    assert.strictEqual(repeatStore.repeatTarget, "task");
  });

  it("updates repeat state from unit and weekday changes", () => {
    domRefs.taskDeadlineInput.value = "2026-01-07";
    registerRepeatEventHandlers();

    domRefs.taskRepeatUnit.value = "year";
    domRefs.taskRepeatUnit._handlers.change();
    assert.strictEqual(repeatStore.repeatState.yearlyMonth, 1);

    repeatStore.repeatState.weeklyDays = [1];
    domRefs.taskRepeatWeekdays._handlers.click({
      target: {
        closest: () => ({ dataset: { dayValue: "1" } })
      }
    });
    assert.ok(repeatStore.repeatState.weeklyDays.length > 0);
  });

  it("renders weekday presets that toggle their days without clearing other selections", () => {
    repeatStore.repeatState = { ...defaultRepeatState(), unit: "week", weeklyDays: [1, 2, 3, 4, 5] };
    renderRepeatUI();

    const [presets, days] = domRefs.taskRepeatWeekdays.children;
    assert.strictEqual(presets.children.length, 2);
    assert.strictEqual(presets.children[0].textContent, "Weekdays");
    assert.strictEqual(presets.children[0].dataset.selected, "true");
    assert.strictEqual(presets.children[1].textContent, "Weekends");
    assert.strictEqual(presets.children[1].dataset.selected, "false");
    assert.strictEqual(days.children.length, 7);
    assert.strictEqual(days.children[1].dataset.selected, "true");

    registerRepeatEventHandlers();
    domRefs.taskRepeatWeekdays._handlers.click({
      target: {
        closest: (selector) => selector === "button[data-weekday-preset]"
          ? { dataset: { weekdayPreset: "0,6" } }
          : null
      }
    });
    assert.deepStrictEqual(repeatStore.repeatState.weeklyDays, [0, 1, 2, 3, 4, 5, 6]);

    domRefs.taskRepeatWeekdays._handlers.click({
      target: {
        closest: (selector) => selector === "button[data-weekday-preset]"
          ? { dataset: { weekdayPreset: "1,2,3,4,5" } }
          : null
      }
    });
    assert.deepStrictEqual(repeatStore.repeatState.weeklyDays, [0, 6]);

    domRefs.taskRepeatWeekdays._handlers.click({
      target: {
        closest: (selector) => selector === "button[data-weekday-preset]"
          ? { dataset: { weekdayPreset: "0,6" } }
          : null
      }
    });
    assert.deepStrictEqual(repeatStore.repeatState.weeklyDays, [new Date().getDay()]);
  });

  it("falls back when removing the last weekly day", () => {
    domRefs.taskDeadlineInput.value = "2026-01-07";
    registerRepeatEventHandlers();
    repeatStore.repeatState.weeklyDays = [1];

    domRefs.taskRepeatWeekdays._handlers.click({
      target: {
        closest: () => ({ dataset: { dayValue: "1" } })
      }
    });

    assert.strictEqual(repeatStore.repeatState.weeklyDays.length, 1);
    assert.notStrictEqual(repeatStore.repeatState.weeklyDays[0], 1);
  });

  it("respects weekly mode toggles", () => {
    registerRepeatEventHandlers();
    repeatStore.repeatState.weeklyMode = "all";

    domRefs.taskRepeatWeeklyModeAny.checked = false;
    domRefs.taskRepeatWeeklyModeAny._handlers.change();
    assert.strictEqual(repeatStore.repeatState.weeklyMode, "all");

    domRefs.taskRepeatWeeklyModeAny.checked = true;
    domRefs.taskRepeatWeeklyModeAny._handlers.change();
    assert.strictEqual(repeatStore.repeatState.weeklyMode, "any");

    domRefs.taskRepeatWeeklyModeAll.checked = false;
    domRefs.taskRepeatWeeklyModeAll._handlers.change();
    assert.strictEqual(repeatStore.repeatState.weeklyMode, "any");

    domRefs.taskRepeatWeeklyModeAll.checked = true;
    domRefs.taskRepeatWeeklyModeAll._handlers.change();
    assert.strictEqual(repeatStore.repeatState.weeklyMode, "all");
  });

  it("suspends parent modals while the repeat modal is open", () => {
    domRefs.taskFormWrap.classList.remove("hidden");
    domRefs.subsectionFormWrap.classList.add("hidden");

    openRepeatModal();

    assert.strictEqual(domRefs.taskFormWrap.classList.contains("task-modal--under-repeat"), true);
    assert.strictEqual(domRefs.taskFormWrap.attributes["aria-hidden"], "true");
    assert.strictEqual(domRefs.subsectionFormWrap.classList.contains("task-modal--under-repeat"), false);

    closeRepeatModal();

    assert.strictEqual(domRefs.taskFormWrap.classList.contains("task-modal--under-repeat"), false);
    assert.strictEqual(domRefs.taskFormWrap.attributes["aria-hidden"], "false");
  });

  it("suspends parent modals immediately when the repeat modal opens", () => {
    domRefs.taskFormWrap.classList.remove("hidden");

    openRepeatModal();

    assert.strictEqual(domRefs.repeatModal.classList.contains("hidden"), false);
    assert.strictEqual(domRefs.taskFormWrap.classList.contains("task-modal--under-repeat"), true);

    closeRepeatModal();
  });

  it("opens task detail repeat editing without opening the edit task modal", () => {
    domRefs.taskFormWrap.classList.add("hidden");

    const opened = openTaskDetailRepeatModal({
      id: "task-detail-repeat",
      deadline: "2026-02-15T12:00:00.000Z",
      repeat: { type: "none" }
    });

    assert.strictEqual(opened, true);
    assert.strictEqual(repeatStore.repeatTarget, "task-detail");
    assert.strictEqual(domRefs.repeatModal.classList.contains("hidden"), false);
    assert.strictEqual(domRefs.taskFormWrap.classList.contains("hidden"), true);
    assert.strictEqual(domRefs.taskFormWrap.classList.contains("task-modal--under-repeat"), false);
    assert.strictEqual(global.document.body.classList.contains("modal-open"), true);

    cancelRepeatModalChanges();

    assert.strictEqual(repeatStore.repeatTarget, "task");
    assert.strictEqual(global.document.body.classList.contains("modal-open"), false);
  });

  it("updates weekly count inputs and persists them in repeat payloads", () => {
    registerRepeatEventHandlers();
    repeatStore.repeatState.unit = "week";

    domRefs.taskRepeatWeeklyAnyCount.value = "2";
    domRefs.taskRepeatWeeklyAnyCount._handlers.input();
    domRefs.taskRepeatWeeklyAllCount.value = "3";
    domRefs.taskRepeatWeeklyAllCount._handlers.input();
    domRefs.taskRepeatWeeklyMinimumGap.value = "6";
    domRefs.taskRepeatWeeklyMinimumGap._handlers.input();

    assert.strictEqual(repeatStore.repeatState.weeklyAnyCount, 2);
    assert.strictEqual(repeatStore.repeatState.weeklyAllCount, 3);
    assert.strictEqual(repeatStore.repeatState.weeklyMinimumGapHours, 6);

    const built = buildRepeatFromState();
    assert.strictEqual(built.weeklyAnyCount, 2);
    assert.strictEqual(built.weeklyAllCount, 3);
    assert.strictEqual(built.weeklyMinimumGapHours, 6);

    setRepeatFromSelection({
      type: "custom",
      unit: "week",
      weeklyAnyCount: 4,
      weeklyAllCount: 5,
      weeklyMinimumGapHours: 7
    });
    assert.strictEqual(repeatStore.repeatState.weeklyAnyCount, 4);
    assert.strictEqual(repeatStore.repeatState.weeklyAllCount, 5);
    assert.strictEqual(repeatStore.repeatState.weeklyMinimumGapHours, 7);
    assert.strictEqual(domRefs.taskRepeatWeeklyAnyCount.value, "4");
    assert.strictEqual(domRefs.taskRepeatWeeklyAllCount.value, "5");
    assert.strictEqual(domRefs.taskRepeatWeeklyMinimumGap.value, "7");
  });

  it("updates yearly range fields and keeps invalid values", () => {
    domRefs.taskDeadlineInput.value = "2026-01-07";
    registerRepeatEventHandlers();

    repeatStore.repeatState.yearlyMonth = 5;
    repeatStore.repeatState.yearlyDay = 20;

    domRefs.taskRepeatYearlyRangeEnd.value = "2026-02-14";
    domRefs.taskRepeatYearlyRangeEnd._handlers.input();
    assert.strictEqual(repeatStore.repeatState.yearlyMonth, 2);
    assert.strictEqual(repeatStore.repeatState.yearlyDay, 14);

    domRefs.taskRepeatYearlyRangeEnd.value = "bad";
    domRefs.taskRepeatYearlyRangeEnd._handlers.input();
    assert.strictEqual(repeatStore.repeatState.yearlyMonth, 2);
    assert.strictEqual(repeatStore.repeatState.yearlyDay, 14);
  });

  it("updates monthly range values from inputs", () => {
    domRefs.taskDeadlineInput.value = "2026-01-10";
    registerRepeatEventHandlers();
    repeatStore.repeatState.monthlyRangeStart = 1;
    repeatStore.repeatState.monthlyRangeEnd = 1;

    domRefs.taskRepeatMonthlyRangeStart.value = "2026-01-03";
    domRefs.taskRepeatMonthlyRangeEnd.value = "2026-01-05";
    domRefs.taskRepeatMonthlyRangeStart._handlers.input();

    assert.strictEqual(repeatStore.repeatState.monthlyRangeStart, 3);
    assert.strictEqual(repeatStore.repeatState.monthlyRangeEnd, 5);
    assert.strictEqual(repeatStore.repeatState.monthlyRangeStartDate, "2026-01-03");
    assert.strictEqual(repeatStore.repeatState.monthlyRangeEndDate, "2026-01-05");
  });

  it("handles numeric monthly range values with fallbacks", () => {
    domRefs.taskDeadlineInput.value = "2026-01-10";
    registerRepeatEventHandlers();
    repeatStore.repeatState.monthlyRangeStart = 4;
    repeatStore.repeatState.monthlyRangeEnd = 6;
    repeatStore.repeatState.monthlyRangeStartDate = "";
    repeatStore.repeatState.monthlyRangeEndDate = "";

    domRefs.taskRepeatMonthlyRangeStart.value = "";
    domRefs.taskRepeatMonthlyRangeEnd.value = "8";
    domRefs.taskRepeatMonthlyRangeEnd._handlers.input();

    assert.strictEqual(repeatStore.repeatState.monthlyRangeStart, 4);
    assert.strictEqual(repeatStore.repeatState.monthlyRangeEnd, 8);
    assert.strictEqual(repeatStore.repeatState.monthlyRangeStartDate, "2026-01-04");
    assert.strictEqual(repeatStore.repeatState.monthlyRangeEndDate, "2026-01-08");
  });

  it("accepts date objects in monthly range inputs", () => {
    domRefs.taskDeadlineInput.value = "2026-01-10";
    registerRepeatEventHandlers();
    repeatStore.repeatState.monthlyRangeStart = 1;
    repeatStore.repeatState.monthlyRangeEnd = 1;
    repeatStore.repeatState.monthlyRangeStartDate = "";
    repeatStore.repeatState.monthlyRangeEndDate = "";

    domRefs.taskRepeatMonthlyRangeStart.value = new Date(2026, 0, 2);
    domRefs.taskRepeatMonthlyRangeEnd.value = new Date(2026, 0, 4);
    domRefs.taskRepeatMonthlyRangeStart._handlers.input();

    assert.strictEqual(repeatStore.repeatState.monthlyRangeStart, 2);
    assert.strictEqual(repeatStore.repeatState.monthlyRangeEnd, 4);
    assert.strictEqual(repeatStore.repeatState.monthlyRangeStartDate, "2026-01-02");
    assert.strictEqual(repeatStore.repeatState.monthlyRangeEndDate, "2026-01-04");
  });

  it("falls back on invalid monthly range inputs", () => {
    domRefs.taskDeadlineInput.value = "2026-01-10";
    registerRepeatEventHandlers();
    repeatStore.repeatState.monthlyRangeStart = 5;
    repeatStore.repeatState.monthlyRangeEnd = 7;
    repeatStore.repeatState.monthlyRangeStartDate = "";
    repeatStore.repeatState.monthlyRangeEndDate = "";

    domRefs.taskRepeatMonthlyRangeStart.value = "bad";
    domRefs.taskRepeatMonthlyRangeEnd.value = "";
    domRefs.taskRepeatMonthlyRangeStart._handlers.input();

    assert.strictEqual(repeatStore.repeatState.monthlyRangeStart, 5);
    assert.strictEqual(repeatStore.repeatState.monthlyRangeEnd, 7);
    assert.strictEqual(repeatStore.repeatState.monthlyRangeStartDate, "2026-01-05");
    assert.strictEqual(repeatStore.repeatState.monthlyRangeEndDate, "2026-01-07");
  });

  it("updates repeat unit and interval inputs", () => {
    domRefs.taskDeadlineInput.value = "2026-01-07";
    registerRepeatEventHandlers();
    const expectedDay = new Date(domRefs.taskDeadlineInput.value).getDate();

    repeatStore.repeatState.weeklyDays = [];
    domRefs.taskRepeatUnit.value = "week";
    domRefs.taskRepeatUnit._handlers.change();
    assert.strictEqual(repeatStore.repeatState.weeklyDays.length, 1);

    domRefs.taskRepeatUnit.value = "month";
    domRefs.taskRepeatUnit._handlers.change();
    assert.strictEqual(repeatStore.repeatState.monthlyDay, expectedDay);
    assert.strictEqual(repeatStore.repeatState.monthlyRangeStart, expectedDay);

    domRefs.taskRepeatInterval.value = 0;
    domRefs.taskRepeatInterval._handlers.input();
    assert.strictEqual(repeatStore.repeatState.interval, 1);
    assert.strictEqual(domRefs.taskRepeatInterval.value, 1);
  });

  it("selects the repeat interval value on focus and click", () => {
    registerRepeatEventHandlers();

    domRefs.taskRepeatInterval._selected = false;
    domRefs.taskRepeatInterval._handlers.focus();
    assert.strictEqual(domRefs.taskRepeatInterval._selected, true);

    domRefs.taskRepeatInterval._selected = false;
    domRefs.taskRepeatInterval._handlers.click();
    assert.strictEqual(domRefs.taskRepeatInterval._selected, true);
  });

  it("updates daily mode from the repeat modal", () => {
    registerRepeatEventHandlers();
    domRefs.taskRepeatDayMode.value = "completion";
    domRefs.taskRepeatDayMode._handlers.change();
    assert.strictEqual(repeatStore.repeatState.dayMode, "completion");

    domRefs.taskRepeatDayMode.value = "anchor";
    domRefs.taskRepeatDayMode._handlers.change();
    assert.strictEqual(repeatStore.repeatState.dayMode, "anchor");
  });

  it("updates monthly inputs and yearly range start", () => {
    domRefs.taskDeadlineInput.value = "2026-01-07";
    registerRepeatEventHandlers();

    domRefs.taskRepeatMonthlyMode.value = "range";
    domRefs.taskRepeatMonthlyMode._handlers.change();
    assert.strictEqual(repeatStore.repeatState.monthlyMode, "range");

    domRefs.taskRepeatMonthlyDay.value = "40";
    domRefs.taskRepeatMonthlyDay._handlers.input();
    assert.strictEqual(repeatStore.repeatState.monthlyDay, 31);
    assert.strictEqual(domRefs.taskRepeatMonthlyDay.value, 31);

    domRefs.taskRepeatMonthlyNth.value = "2";
    domRefs.taskRepeatMonthlyNth._handlers.change();
    assert.strictEqual(repeatStore.repeatState.monthlyNth, 2);

    domRefs.taskRepeatMonthlyWeekday.value = "4";
    domRefs.taskRepeatMonthlyWeekday._handlers.change();
    assert.strictEqual(repeatStore.repeatState.monthlyWeekday, 4);

    domRefs.taskRepeatYearlyRangeStart.value = "2026-02-01";
    domRefs.taskRepeatYearlyRangeStart._handlers.input();
    assert.strictEqual(repeatStore.repeatState.yearlyRangeStartDate, "2026-02-01");
  });

  it("ignores weekday clicks without matching buttons", () => {
    registerRepeatEventHandlers();
    repeatStore.repeatState.weeklyDays = [1];

    domRefs.taskRepeatWeekdays._handlers.click({
      target: {
        closest: () => null
      }
    });

    assert.deepStrictEqual(repeatStore.repeatState.weeklyDays, [1]);
  });

  it("renders the shared icon beside the repeat end date", () => {
    const input = domRefs.taskRepeatEndDate;
    const parent = input.parentElement;
    const icon = new FakeElement("span");
    icon.firstElementChild = new FakeElement("svg");
    input.parentElement = {
      querySelector: (selector) => selector === '[data-test-skedpal="task-repeat-end-date-icon"]' ? icon : null
    };
    const cleanup = registerRepeatEventHandlers();
    try {
      assert.equal(icon.innerHTML, calendarIconSvg);
      assert.equal(icon.firstElementChild.attributes["data-test-skedpal"], "field-date-icon-svg");
    } finally {
      cleanup();
      input.parentElement = parent;
    }
  });

  it("updates repeat end from date input and cleans up handlers", () => {
    domRefs.taskDeadlineInput.value = "2026-01-07";
    const cleanup = registerRepeatEventHandlers();

    domRefs.taskRepeatEndOn.checked = true;
    domRefs.taskRepeatEndDate.value = "2026-03-03";
    domRefs.taskRepeatEndDate._handlers.input();
    assert.strictEqual(repeatStore.repeatState.end.type, "on");

    cleanup();
    assert.strictEqual(domRefs.taskRepeatSelect._handlers.change, undefined);
    assert.strictEqual(domRefs.taskRepeatEndDate._handlers.input, undefined);
    assert.strictEqual(domRefs.taskRepeatInterval._handlers.focus, undefined);
    assert.strictEqual(domRefs.taskRepeatInterval._handlers.click, undefined);
    assert.strictEqual(domRefs.taskRepeatWeeklyAnyCount._handlers.input, undefined);
    assert.strictEqual(domRefs.taskRepeatWeeklyAllCount._handlers.input, undefined);
    assert.strictEqual(domRefs.taskRepeatWeeklyMinimumGap._handlers.input, undefined);
  });

  it("handles repeat end count changes", () => {
    registerRepeatEventHandlers();

    domRefs.taskRepeatEndAfter.checked = true;
    domRefs.taskRepeatEndCount.value = 0;
    domRefs.taskRepeatEndCount._handlers.input();
    assert.strictEqual(domRefs.taskRepeatEndCount.value, 1);
    assert.strictEqual(repeatStore.repeatState.end.type, "after");
  });

  it("adds weekly days on repeat weekday clicks", () => {
    registerRepeatEventHandlers();
    repeatStore.repeatState.weeklyDays = [1];

    domRefs.taskRepeatWeekdays._handlers.click({
      target: {
        closest: () => ({ dataset: { dayValue: "2" } })
      }
    });

    assert.ok(repeatStore.repeatState.weeklyDays.includes(2));
  });

  it("handles subsection repeat selection changes", () => {
    registerRepeatEventHandlers();

    domRefs.subsectionTaskRepeatSelect.value = "custom-new";
    domRefs.subsectionTaskRepeatSelect._handlers.change();
    assert.strictEqual(repeatStore.repeatTarget, "subsection");
    assert.strictEqual(domRefs.repeatModal.classList.contains("hidden"), false);

    domRefs.subsectionTaskRepeatSelect.value = "none";
    domRefs.subsectionTaskRepeatSelect._handlers.change();
    assert.strictEqual(repeatStore.subsectionRepeatSelection.type, "none");
  });

  it("syncs subsection modal close and save actions", () => {
    registerRepeatEventHandlers();
    repeatStore.repeatTarget = "subsection";
    repeatStore.subsectionRepeatBeforeModal = {
      type: "custom",
      unit: "week",
      interval: 1,
      weeklyDays: [1],
      end: { type: "never" }
    };
    domRefs.subsectionTaskRepeatSelect.value = "none";
    domRefs.repeatModalCloseBtns[0]._handlers.click();
    assert.strictEqual(domRefs.subsectionTaskRepeatSelect.value, "custom");
    assert.strictEqual(repeatStore.repeatTarget, "task");

    repeatStore.repeatTarget = "subsection";
    domRefs.subsectionTaskRepeatSelect.value = "none";
    domRefs.repeatModalSaveBtn._handlers.click();
    assert.strictEqual(domRefs.subsectionTaskRepeatSelect.value, "custom");
  });

  it("restores task repeat selections on modal close", () => {
    registerRepeatEventHandlers();
    repeatStore.repeatTarget = "task";
    repeatStore.repeatSelectionBeforeModal = {
      type: "custom",
      unit: "week",
      interval: 1,
      weeklyDays: [1],
      end: { type: "never" }
    };
    domRefs.taskRepeatSelect.value = "none";
    domRefs.repeatModalCloseBtns[0]._handlers.click();
    assert.strictEqual(domRefs.taskRepeatSelect.value, "custom");
  });

  it("keeps new repeat drafts uncommitted until the repeat modal is saved", () => {
    registerRepeatEventHandlers();
    repeatStore.lastRepeatSelection = { type: "none" };
    domRefs.taskRepeatSelect.value = "custom-new";

    domRefs.taskRepeatSelect._handlers.change();

    assert.strictEqual(domRefs.repeatModal.classList.contains("hidden"), false);
    assert.strictEqual(repeatStore.repeatState.unit, "week");
    assert.strictEqual(repeatStore.lastRepeatSelection.type, "none");
    assert.strictEqual(domRefs.taskRepeatSelect.value, "none");

    domRefs.repeatModalCloseBtns[0]._handlers.click();

    assert.strictEqual(repeatStore.lastRepeatSelection.type, "none");
    assert.strictEqual(domRefs.taskRepeatSelect.value, "none");

    domRefs.taskRepeatSelect.value = "custom-new";
    domRefs.taskRepeatSelect._handlers.change();
    domRefs.repeatModalSaveBtn._handlers.click();

    assert.strictEqual(repeatStore.lastRepeatSelection.type, "custom");
    assert.strictEqual(domRefs.taskRepeatSelect.value, "custom");
  });

  it("edits an existing repeat schedule and preserves the interval on cancel", async () => {
    registerRepeatEventHandlers();
    setRepeatFromSelection({ type: "custom", unit: "day", interval: 6, dayMode: "completion" });
    const { taskRepeatSelect, taskRepeatInterval, repeatModal } = domRefs;
    const editOption = taskRepeatSelect.querySelector('option[value="custom-new"]');
    const currentOption = taskRepeatSelect.querySelector('option[value="custom"]');
    assert.strictEqual(taskRepeatSelect.value, "custom");
    assert.strictEqual(editOption.textContent, "Edit schedule...");
    assert.strictEqual(editOption.hidden, false);
    assert.strictEqual(editOption.disabled, false);

    taskRepeatSelect.value = "custom-new";
    taskRepeatSelect._handlers.change();
    assert.strictEqual(repeatModal.classList.contains("hidden"), false);
    assert.strictEqual(Number(taskRepeatInterval.value), 6);
    taskRepeatInterval.value = "3";
    taskRepeatInterval._handlers.input();
    domRefs.repeatModalCloseBtns[0]._handlers.click();
    assert.strictEqual(taskRepeatSelect.value, "custom");
    assert.match(currentOption.textContent, /Every 6 days/);

    taskRepeatSelect.value = "custom-new";
    taskRepeatSelect._handlers.change();
    taskRepeatInterval.value = "3";
    taskRepeatInterval._handlers.input();
    await domRefs.repeatModalSaveBtn._handlers.click();
    assert.strictEqual(repeatModal.classList.contains("hidden"), true);
    assert.strictEqual(taskRepeatSelect.value, "custom");
    assert.match(currentOption.textContent, /Every 3 days, from last completed day/);
  });

  it("updates repeat end count from the after toggle", () => {
    registerRepeatEventHandlers();
    domRefs.taskRepeatEndAfter.checked = true;
    domRefs.taskRepeatEndCount.value = 5;
    domRefs.taskRepeatEndAfter._handlers.change();
    assert.strictEqual(repeatStore.repeatState.end.count, 5);
  });

  it("updates yearly range inputs with fallbacks", () => {
    domRefs.taskDeadlineInput.value = "2026-01-07";
    registerRepeatEventHandlers();

    domRefs.taskRepeatYearlyRangeStart.value = "";
    domRefs.taskRepeatYearlyRangeStart._handlers.input();
    assert.ok(repeatStore.repeatState.yearlyRangeStartDate);

    domRefs.taskRepeatYearlyRangeEnd.value = "";
    domRefs.taskRepeatYearlyRangeEnd._handlers.input();
    assert.ok(repeatStore.repeatState.yearlyRangeEndDate);
  });

  it("enables the deadline picker with showPicker and focus fallbacks", () => {
    let showPickerCalled = 0;
    let focusCalled = 0;
    domRefs.taskDeadlineInput.showPicker = () => {
      showPickerCalled += 1;
    };
    domRefs.taskDeadlineInput.focus = () => {
      focusCalled += 1;
    };

    const cleanup = enableDeadlinePicker();
    domRefs.taskDeadlineInput._handlers.click({ isTrusted: true });
    assert.strictEqual(showPickerCalled, 1);

    domRefs.taskDeadlineInput.showPicker = null;
    domRefs.taskDeadlineInput._handlers.keydown({ key: "Enter", isTrusted: true });
    assert.strictEqual(focusCalled, 1);

    cleanup();
    assert.strictEqual(domRefs.taskDeadlineInput._handlers.click, undefined);
    assert.strictEqual(domRefs.taskDeadlineInput._handlers.keydown, undefined);
  });

  it("ignores untrusted picker events and handles space keydown", () => {
    let showPickerCalled = 0;
    domRefs.taskDeadlineInput.showPicker = () => {
      showPickerCalled += 1;
    };
    const cleanup = enableDeadlinePicker();
    domRefs.taskDeadlineInput._handlers.click({ isTrusted: false });
    assert.strictEqual(showPickerCalled, 0);
    domRefs.taskDeadlineInput._handlers.keydown({ key: " ", isTrusted: true });
    assert.strictEqual(showPickerCalled, 1);
    cleanup();
  });

  it("renders safely when repeat UI refs are missing", () => {
    const originalUnit = domRefs.taskRepeatUnit;
    domRefs.taskRepeatUnit = null;
    assert.doesNotThrow(() => renderRepeatUI("task"));
    domRefs.taskRepeatUnit = originalUnit;
  });

  it("skips label sync when selects are missing", () => {
    const originalSelect = domRefs.taskRepeatSelect;
    const originalSubSelect = domRefs.subsectionTaskRepeatSelect;
    domRefs.taskRepeatSelect = null;
    domRefs.subsectionTaskRepeatSelect = null;
    assert.doesNotThrow(() => syncRepeatSelectLabel());
    assert.doesNotThrow(() => syncSubsectionRepeatLabel());
    domRefs.taskRepeatSelect = originalSelect;
    domRefs.subsectionTaskRepeatSelect = originalSubSelect;
  });

  it("builds weekly rules using start date fallbacks and handles unknown units", () => {
    domRefs.taskDeadlineInput.value = "2026-01-07";
    repeatStore.repeatState = {
      unit: "week",
      interval: 1,
      weeklyDays: null,
      end: { type: "never" }
    };
    const weekly = buildRepeatFromState();
    assert.ok(weekly.rrule.includes("BYDAY="));

    repeatStore.repeatState = { unit: "unknown", interval: 1 };
    const unknown = buildRepeatFromState();
    assert.strictEqual(unknown.rrule, "");
  });

  it("falls back to start dates when yearly fields are missing", () => {
    domRefs.taskDeadlineInput.value = "2026-01-07";
    repeatStore.repeatState = {
      unit: "year",
      interval: 1,
      yearlyMonth: 0,
      yearlyDay: 0,
      yearlyRangeEndDate: "",
      end: { type: "never" }
    };
    const yearly = buildRepeatFromState();
    assert.ok(yearly.rrule.includes("BYMONTH=1"));
  });

  it("shows the edit action next to the current subsection repeat", () => {
    repeatStore.subsectionRepeatSelection = {
      type: "custom",
      unit: "week",
      interval: 1,
      weeklyDays: [1],
      end: { type: "never" }
    };
    syncSubsectionRepeatLabel();
    const customOpt = domRefs.subsectionTaskRepeatSelect.querySelector('option[value="custom"]');
    const customNewOpt = domRefs.subsectionTaskRepeatSelect.querySelector('option[value="custom-new"]');
    assert.ok(customOpt);
    assert.strictEqual(customOpt.hidden, false);
    assert.strictEqual(customOpt.disabled, false);
    assert.strictEqual(customOpt.attributes["aria-hidden"], undefined);
    assert.strictEqual(customNewOpt.textContent, "Edit schedule...");
    assert.strictEqual(customNewOpt.hidden, false);
    assert.strictEqual(customNewOpt.disabled, false);
    assert.strictEqual(customNewOpt.attributes["aria-hidden"], undefined);
  });

  it("hides saved repeat options when no custom repeat exists", () => {
    repeatStore.lastRepeatSelection = { type: "none" };
    repeatStore.subsectionRepeatSelection = { type: "none" };
    syncRepeatSelectLabel();
    syncSubsectionRepeatLabel();
    const taskCustomOpt = domRefs.taskRepeatSelect.querySelector('option[value="custom"]');
    const taskCustomNewOpt = domRefs.taskRepeatSelect.querySelector('option[value="custom-new"]');
    const customOpt = domRefs.subsectionTaskRepeatSelect.querySelector('option[value="custom"]');
    const customNewOpt = domRefs.subsectionTaskRepeatSelect.querySelector('option[value="custom-new"]');
    assert.strictEqual(taskCustomOpt.textContent, "Saved pattern");
    assert.strictEqual(taskCustomOpt.hidden, true);
    assert.strictEqual(taskCustomOpt.disabled, true);
    assert.strictEqual(taskCustomOpt.attributes["aria-hidden"], undefined);
    assert.strictEqual(taskCustomNewOpt.textContent, "Custom...");
    assert.strictEqual(taskCustomNewOpt.hidden, false);
    assert.strictEqual(taskCustomNewOpt.disabled, false);
    assert.strictEqual(taskCustomNewOpt.attributes["aria-hidden"], undefined);
    assert.strictEqual(customOpt.textContent, "Saved pattern");
    assert.strictEqual(customOpt.hidden, true);
    assert.strictEqual(customOpt.disabled, true);
    assert.strictEqual(customOpt.attributes["aria-hidden"], undefined);
    assert.strictEqual(customNewOpt.textContent, "Custom...");
    assert.strictEqual(customNewOpt.hidden, false);
    assert.strictEqual(customNewOpt.disabled, false);
    assert.strictEqual(customNewOpt.attributes["aria-hidden"], undefined);
  });

  it("syncs repeat labels when selects only expose option arrays", () => {
    const originalTaskSelect = domRefs.taskRepeatSelect;
    const originalSubsectionSelect = domRefs.subsectionTaskRepeatSelect;
    const taskOptions = [
      { value: "none", textContent: "" },
      { value: "custom", textContent: "" },
      { value: "custom-new", textContent: "" }
    ];
    const subsectionOptions = [
      { value: "none", textContent: "" },
      { value: "custom", textContent: "" },
      { value: "custom-new", textContent: "" }
    ];

    domRefs.taskRepeatSelect = { options: taskOptions };
    domRefs.subsectionTaskRepeatSelect = { children: subsectionOptions };
    repeatStore.lastRepeatSelection = { type: "none" };
    repeatStore.subsectionRepeatSelection = {
      type: "custom",
      unit: "week",
      interval: 1,
      weeklyDays: [1],
      end: { type: "never" }
    };

    syncRepeatSelectLabel();
    syncSubsectionRepeatLabel();

    assert.strictEqual(taskOptions[0].textContent, "Does not repeat");
    assert.strictEqual(taskOptions[1].textContent, "Saved pattern");
    assert.strictEqual(taskOptions[1].hidden, true);
    assert.strictEqual(taskOptions[1].disabled, true);
    assert.strictEqual(taskOptions[2].textContent, "Custom...");
    assert.strictEqual(taskOptions[2].hidden, false);
    assert.strictEqual(taskOptions[2].disabled, false);
    assert.strictEqual(subsectionOptions[0].textContent, "Does not repeat");
    assert.ok(subsectionOptions[1].textContent.includes("Every"));
    assert.strictEqual(subsectionOptions[1].hidden, false);
    assert.strictEqual(subsectionOptions[1].disabled, false);
    assert.strictEqual(subsectionOptions[2].textContent, "Edit schedule...");
    assert.strictEqual(subsectionOptions[2].hidden, false);
    assert.strictEqual(subsectionOptions[2].disabled, false);

    domRefs.taskRepeatSelect = originalTaskSelect;
    domRefs.subsectionTaskRepeatSelect = originalSubsectionSelect;
  });

  it("tolerates repeat label sync when selects expose no query helpers or option arrays", () => {
    const originalTaskSelect = domRefs.taskRepeatSelect;
    const originalSubsectionSelect = domRefs.subsectionTaskRepeatSelect;

    domRefs.taskRepeatSelect = {};
    domRefs.subsectionTaskRepeatSelect = {};

    assert.doesNotThrow(() => syncRepeatSelectLabel());
    assert.doesNotThrow(() => syncSubsectionRepeatLabel());

    domRefs.taskRepeatSelect = originalTaskSelect;
    domRefs.subsectionTaskRepeatSelect = originalSubsectionSelect;
  });

  it("uses yearly range end dates when setting repeats", () => {
    setRepeatFromSelection({
      type: "custom",
      unit: "year",
      interval: 1,
      yearlyRangeEndDate: "2026-03-14",
      end: { type: "never" }
    });
    assert.strictEqual(repeatStore.repeatState.yearlyMonth, 3);
    assert.strictEqual(repeatStore.repeatState.yearlyDay, 14);
  });

  it("defaults repeat target when none is provided", () => {
    repeatStore.repeatTarget = "";
    setRepeatFromSelection({
      type: "custom",
      unit: "week",
      interval: 1,
      weeklyDays: [1],
      end: { type: "never" }
    });
    assert.strictEqual(repeatStore.lastRepeatSelection.type, "custom");
  });

  it("syncs repeat end controls when dates are set", () => {
    repeatStore.repeatState = {
      unit: "week",
      interval: 1,
      weeklyDays: [1],
      end: { type: "on", date: "2026-04-01", count: 2 }
    };
    renderRepeatUI("task");
    assert.strictEqual(domRefs.taskRepeatEndDate.value, "2026-04-01");
    assert.strictEqual(domRefs.taskRepeatEndCount.value, 2);
  });

  it("omits UNTIL when the repeat end date is invalid", () => {
    repeatStore.repeatState = {
      unit: "week",
      interval: 1,
      weeklyDays: [1],
      end: { type: "on", date: "bad-date" }
    };
    const built = buildRepeatFromState();
    assert.strictEqual(built.rrule, "FREQ=WEEKLY;INTERVAL=1;BYDAY=MO");
  });

  it("does not include dayMode for non-daily repeats", () => {
    repeatStore.repeatState = {
      unit: "week",
      interval: 2,
      weeklyDays: [1],
      end: { type: "never" }
    };
    const built = buildRepeatFromState();
    assert.strictEqual(Object.prototype.hasOwnProperty.call(built, "dayMode"), false);
  });

  it("returns a noop cleanup when the deadline input is missing", () => {
    const originalDeadlineInput = domRefs.taskDeadlineInput;
    domRefs.taskDeadlineInput = null;
    const cleanup = enableDeadlinePicker();
    assert.doesNotThrow(() => cleanup());
    domRefs.taskDeadlineInput = originalDeadlineInput;
  });

  it("handles showPicker errors without crashing", () => {
    let throws = 0;
    domRefs.taskDeadlineInput.showPicker = () => {
      throws += 1;
      throw new Error("blocked");
    };
    const cleanup = enableDeadlinePicker();
    assert.doesNotThrow(() => domRefs.taskDeadlineInput._handlers.click({ isTrusted: true }));
    assert.strictEqual(throws, 1);
    cleanup();
  });

  it("handles repeat modal task actions when the task repeat select is missing", () => {
    const originalTaskRepeatSelect = domRefs.taskRepeatSelect;
    domRefs.taskRepeatSelect = null;
    const cleanup = registerRepeatEventHandlers();

    repeatStore.repeatTarget = "task";
    repeatStore.repeatSelectionBeforeModal = { type: "none" };
    assert.doesNotThrow(() => domRefs.repeatModalCloseBtns[0]._handlers.click());

    repeatStore.repeatTarget = "task";
    assert.doesNotThrow(() => domRefs.repeatModalSaveBtn._handlers.click());

    cleanup();
    domRefs.taskRepeatSelect = originalTaskRepeatSelect;
  });
});
