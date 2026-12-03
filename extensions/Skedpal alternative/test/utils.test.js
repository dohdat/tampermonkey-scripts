import assert from "assert";
import { describe, it } from "mocha";

const {
  updateUrlWithZoom,
  parseZoomFromUrl,
  updateUrlWithView,
  parseViewFromUrl,
  parseNewTaskFromUrl,
  updateUrlWithCalendarView,
  parseCalendarViewFromUrl,
  normalizeTimeMap,
  formatDateTime,
  formatDate,
  formatRRuleDate,
  getWeekdayShortLabel,
  getNthWeekday,
  formatOrdinal,
  getSectionColorMap,
  parseLocalDateInput,
  isStartFromInFuture,
  isStartFromNotToday,
  isStartAfterDeadline,
  sortTasksByOrder,
  sortTasksByHierarchy,
  getNextOrder,
  getNextSubtaskOrder,
  getTaskDepth,
  getTaskAndDescendants,
  getSubsectionDescendantIds,
  normalizeSubtaskScheduleMode,
  resolveTimeMapIdsAfterDelete
} = await import("../src/ui/utils.js");
const { formatDurationShort, formatDurationLong } = await import("../src/ui/duration-utils.js");
const {
  buildTitleConversionPreviewHtml,
  buildTitleConversionHighlightsHtml,
  buildTitleUpdateFromInput,
  formatLocalDateInputValue,
  parseTitleDates,
  parseTitleLiteralList,
  pruneTitleLiteralList,
  resolveMergedDateRange
} = await import(
  "../src/ui/title-date-utils.js"
);

describe("utils date parsing", () => {
  it("parses date input as local midnight ISO", () => {
    const iso = parseLocalDateInput("2026-01-07");
    assert.ok(iso);
    const parsed = new Date(iso);
    assert.strictEqual(parsed.getFullYear(), 2026);
    assert.strictEqual(parsed.getMonth(), 0);
    assert.strictEqual(parsed.getDate(), 7);
    assert.strictEqual(parsed.getHours(), 0);
  });

  it("preserves valid date-time inputs", () => {
    const value = "2026-01-07T15:30:00.000Z";
    assert.strictEqual(parseLocalDateInput(value), value);
  });

  it("parses readable local date-time inputs", () => {
    const iso = parseLocalDateInput("2026-01-07 5:30 PM");
    const parsed = new Date(iso);
    assert.strictEqual(parsed.getFullYear(), 2026);
    assert.strictEqual(parsed.getMonth(), 0);
    assert.strictEqual(parsed.getDate(), 7);
    assert.strictEqual(parsed.getHours(), 17);
    assert.strictEqual(parsed.getMinutes(), 30);
  });

  it("returns null for invalid input", () => {
    assert.strictEqual(parseLocalDateInput(""), null);
    assert.strictEqual(parseLocalDateInput("2026-13-99"), null);
  });

  it("detects start after deadline", () => {
    assert.strictEqual(isStartAfterDeadline("2026-01-08", "2026-01-07"), true);
    assert.strictEqual(isStartAfterDeadline("2026-01-07", "2026-01-07"), false);
    assert.strictEqual(isStartAfterDeadline("", "2026-01-07"), false);
  });

  it("detects start-from dates that are not today", () => {
    const today = new Date(2026, 0, 7, 10, 0, 0);
    const todayStart = parseLocalDateInput("2026-01-07");
    const otherStart = parseLocalDateInput("2026-01-08");
    assert.strictEqual(isStartFromNotToday(todayStart, today), false);
    assert.strictEqual(isStartFromNotToday(otherStart, today), true);
    assert.strictEqual(isStartFromNotToday(null, today), false);
  });

  it("detects start-from timestamps later today", () => {
    const now = new Date("2026-04-14T08:00:00.000Z");
    assert.strictEqual(isStartFromInFuture("2026-04-14T14:40:00.000Z", now), true);
    assert.strictEqual(isStartFromInFuture("2026-04-14T08:00:00.000Z", now), false);
    assert.strictEqual(isStartFromInFuture("invalid", now), false);
  });

  it("formats local date input values", () => {
    const date = new Date(2026, 0, 9, 13, 45, 0);
    assert.strictEqual(formatLocalDateInputValue(date), "2026-01-09");
  });

  it("returns empty for invalid local date input values", () => {
    const badDate = new Date("bad");
    assert.strictEqual(formatLocalDateInputValue(badDate), "");
  });

  it("extracts deadlines from titles", () => {
    const referenceDate = new Date(2026, 0, 5, 9, 0, 0);
    const parsed = parseTitleDates("Pay rent tomorrow", { referenceDate });
    assert.strictEqual(parsed.title, "Pay rent");
    assert.strictEqual(parsed.deadline, parseLocalDateInput("2026-01-06"));
    assert.strictEqual(parsed.startFrom, null);
    assert.strictEqual(parsed.hasDate, true);
  });

  it("extracts start dates from titles with start keywords", () => {
    const referenceDate = new Date(2026, 0, 5, 9, 0, 0);
    const parsed = parseTitleDates("From next Monday Roadmap", { referenceDate });
    assert.strictEqual(parsed.title, "Roadmap");
    assert.strictEqual(parsed.startFrom, parseLocalDateInput("2026-01-12"));
    assert.strictEqual(parsed.deadline, null);
    assert.strictEqual(parsed.hasDate, true);
  });

  it("preserves explicit times from parsed start-date title phrases", () => {
    const referenceDate = new Date(2026, 0, 5, 9, 0, 0);
    const parsed = parseTitleDates("Test task from next week 5pm", { referenceDate });
    const startFrom = new Date(parsed.startFrom);
    assert.strictEqual(parsed.title, "Test task");
    assert.strictEqual(startFrom.getHours(), 17);
    assert.strictEqual(startFrom.getMinutes(), 0);
    assert.strictEqual(parsed.deadline, null);
  });

  it("handles titles without dates", () => {
    const parsed = parseTitleDates("Plain title");
    assert.strictEqual(parsed.title, "Plain title");
    assert.strictEqual(parsed.startFrom, null);
    assert.strictEqual(parsed.deadline, null);
    assert.strictEqual(parsed.hasDate, false);
  });

  it("keeps descriptive durations in titles and still recognizes scheduling phrases", () => {
    const referenceDate = new Date(2026, 0, 5, 9, 0, 0);
    for (const title of ["Remove 6 months clothes for cece", "Pack six month old clothes"]) {
      assert.strictEqual(buildTitleConversionPreviewHtml(title, { referenceDate }).hasRanges, false);
      assert.strictEqual(parseTitleDates(title, { referenceDate }).title, title);
      assert.strictEqual(parseTitleDates(title, { referenceDate }).deadline, null);
    }
    const withDeadline = "Pack 6 months clothes by Friday";
    assert.strictEqual(parseTitleDates(withDeadline, { referenceDate }).title, "Pack 6 months clothes");
    assert.strictEqual(parseTitleDates(withDeadline, { referenceDate }).deadline, parseLocalDateInput("2026-01-09"));
    for (const title of ["Review in 6 months", "Review 6 months", "Review by 6 months and send notes"]) {
      assert.strictEqual(parseTitleDates(title, { referenceDate }).deadline, parseLocalDateInput("2026-07-05"));
    }
  });

  it("extracts reminder days from titles", () => {
    const parsed = parseTitleDates("Call mom remind 2 days");
    assert.strictEqual(parsed.title, "Call mom");
    assert.deepStrictEqual(parsed.reminderDays, [2]);
    assert.strictEqual(parsed.hasReminder, true);
  });

  it("parses reminder keywords with chrono phrases", () => {
    const referenceDate = new Date(2026, 0, 5, 9, 0, 0);
    const tomorrowParsed = parseTitleDates("Call mom remind tomorrow", { referenceDate });
    assert.strictEqual(tomorrowParsed.title, "Call mom");
    assert.deepStrictEqual(tomorrowParsed.reminderDays, [1]);

    const nextWeekParsed = parseTitleDates("Standup remind next week", { referenceDate });
    assert.strictEqual(nextWeekParsed.title, "Standup");
    assert.deepStrictEqual(nextWeekParsed.reminderDays, [7]);
  });

  it("ignores reminder phrases without valid dates", () => {
    const referenceDate = new Date(2026, 0, 5, 9, 0, 0);
    const parsed = parseTitleDates("Ping remind", { referenceDate });
    assert.strictEqual(parsed.title, "Ping remind");
    assert.strictEqual(parsed.hasReminder, false);
  });

  it("skips reminder phrases in the past", () => {
    const referenceDate = new Date(2026, 0, 5, 9, 0, 0);
    const parsed = parseTitleDates("Ping remind yesterday", { referenceDate });
    assert.strictEqual(parsed.title, "Ping remind");
    assert.strictEqual(parsed.hasReminder, false);
  });

  it("skips reminders with invalid reference dates", () => {
    const referenceDate = new Date("bad-date");
    const parsed = parseTitleDates("Ping remind tomorrow", { referenceDate });
    assert.strictEqual(parsed.title, "Ping remind tomorrow");
    assert.strictEqual(parsed.hasReminder, false);
  });

  it("dedupes overlapping numeric reminders", () => {
    const parsed = parseTitleDates("Ping remind 2 days");
    assert.strictEqual(parsed.title, "Ping");
    assert.deepStrictEqual(parsed.reminderDays, [2]);
  });

  it("keeps empty titles empty when parsing", () => {
    const parsed = parseTitleDates("   ");
    assert.strictEqual(parsed.title, "");
    assert.strictEqual(parsed.hasDate, false);
  });

  it("handles non-string titles when parsing", () => {
    const parsed = parseTitleDates(null);
    assert.strictEqual(parsed.title, "");
    assert.strictEqual(parsed.hasDate, false);
  });

  it("extracts deadline when deadline keywords are used", () => {
    const referenceDate = new Date(2026, 0, 5, 9, 0, 0);
    const parsed = parseTitleDates("Due tomorrow Report", { referenceDate });
    assert.strictEqual(parsed.title, "Report");
    assert.strictEqual(parsed.deadline, parseLocalDateInput("2026-01-06"));
  });

  it("preserves explicit times from parsed deadline title phrases", () => {
    const referenceDate = new Date(2026, 0, 5, 9, 0, 0);
    const parsed = parseTitleDates("Submit taxes due Friday 3:30pm", { referenceDate });
    const deadline = new Date(parsed.deadline);
    assert.strictEqual(parsed.title, "Submit taxes");
    assert.strictEqual(deadline.getHours(), 15);
    assert.strictEqual(deadline.getMinutes(), 30);
    assert.strictEqual(parsed.startFrom, null);
  });

  it("extracts ranges when both start and end are present", () => {
    const parsed = parseTitleDates("Vacation Jan 10 2026 to Jan 12 2026");
    assert.strictEqual(parsed.title, "Vacation");
    assert.strictEqual(parsed.startFrom, parseLocalDateInput("2026-01-10"));
    assert.strictEqual(parsed.deadline, parseLocalDateInput("2026-01-12"));
    assert.strictEqual(parsed.hasDate, true);
  });

  it("drops start-from when it is after the deadline in merged ranges", () => {
    const startFrom = parseLocalDateInput("2026-01-10");
    const deadline = parseLocalDateInput("2026-01-05");
    const resolved = resolveMergedDateRange({
      startFrom,
      deadline,
      startFromSource: "parsed",
      deadlineSource: "existing"
    });
    assert.strictEqual(resolved.startFrom, startFrom);
    assert.strictEqual(resolved.deadline, null);
  });

  it("drops existing start-from when a parsed deadline is earlier", () => {
    const startFrom = parseLocalDateInput("2026-01-10");
    const deadline = parseLocalDateInput("2026-01-05");
    const resolved = resolveMergedDateRange({
      startFrom,
      deadline,
      startFromSource: "existing",
      deadlineSource: "parsed"
    });
    assert.strictEqual(resolved.startFrom, null);
    assert.strictEqual(resolved.deadline, deadline);
  });

  it("returns merged range when start is before deadline", () => {
    const startFrom = parseLocalDateInput("2026-01-03");
    const deadline = parseLocalDateInput("2026-01-05");
    const resolved = resolveMergedDateRange({ startFrom, deadline });
    assert.strictEqual(resolved.startFrom, startFrom);
    assert.strictEqual(resolved.deadline, deadline);
  });

  it("returns inputs when a merged range is incomplete", () => {
    const resolved = resolveMergedDateRange({ startFrom: null, deadline: null });
    assert.strictEqual(resolved.startFrom, null);
    assert.strictEqual(resolved.deadline, null);
  });

  it("returns inputs when merged dates are invalid", () => {
    const resolved = resolveMergedDateRange({
      startFrom: "not-a-date",
      deadline: "also-bad"
    });
    assert.strictEqual(resolved.startFrom, "not-a-date");
    assert.strictEqual(resolved.deadline, "also-bad");
  });

  it("keeps the title when only a date is provided", () => {
    const referenceDate = new Date(2026, 0, 5, 9, 0, 0);
    const parsed = parseTitleDates("tomorrow", { referenceDate });
    assert.strictEqual(parsed.title, "tomorrow");
    assert.strictEqual(parsed.deadline, parseLocalDateInput("2026-01-06"));
  });

  it("extracts weekly repeats with intervals", () => {
    const parsed = parseTitleDates("Clean room every 2 weeks");
    assert.strictEqual(parsed.title, "Clean room");
    assert.strictEqual(parsed.repeat.unit, "week");
    assert.strictEqual(parsed.repeat.interval, 2);
    assert.strictEqual(parsed.hasRepeat, true);
  });

  it("extracts daily repeats", () => {
    const parsed = parseTitleDates("Water plants daily");
    assert.strictEqual(parsed.title, "Water plants");
    assert.strictEqual(parsed.repeat.unit, "day");
    assert.strictEqual(parsed.repeat.interval, 1);
    assert.strictEqual(parsed.repeat.dayMode, "completion");
  });

  it("extracts weekday repeat lists", () => {
    const parsed = parseTitleDates("Standup every mon, wed and fri");
    assert.strictEqual(parsed.title, "Standup");
    assert.deepStrictEqual(parsed.repeat.weeklyDays.sort(), [1, 3, 5]);
  });

  it("extracts day lists with week intervals", () => {
    const parsed = parseTitleDates("All hands every mon, tue every 3 weeks");
    assert.strictEqual(parsed.title, "All hands");
    assert.deepStrictEqual(parsed.repeat.weeklyDays.sort(), [1, 2]);
    assert.strictEqual(parsed.repeat.interval, 3);
    assert.strictEqual(parsed.repeat.unit, "week");
  });

  it("extracts intervals before day lists", () => {
    const parsed = parseTitleDates("Ops every 3 weeks on mon, tue, wed");
    assert.strictEqual(parsed.title, "Ops");
    assert.deepStrictEqual(parsed.repeat.weeklyDays.sort(), [1, 2, 3]);
    assert.strictEqual(parsed.repeat.interval, 3);
  });

  it("extracts full-week day lists with intervals", () => {
    const parsed = parseTitleDates("Coverage every mon, tue, wed, thu, fri, sat, sun every 2 weeks");
    assert.strictEqual(parsed.title, "Coverage");
    assert.deepStrictEqual(parsed.repeat.weeklyDays.sort(), [0, 1, 2, 3, 4, 5, 6]);
    assert.strictEqual(parsed.repeat.interval, 2);
  });

  it("extracts anyday repeats with week intervals", () => {
    const parsed = parseTitleDates("Backups every 4 weeks anyday");
    assert.strictEqual(parsed.title, "Backups");
    assert.deepStrictEqual(parsed.repeat.weeklyDays.sort(), [0, 1, 2, 3, 4, 5, 6]);
    assert.strictEqual(parsed.repeat.interval, 4);
  });

  it("extracts repeats with repeat prefix", () => {
    const parsed = parseTitleDates("Clean room repeat every 2 weeks");
    assert.strictEqual(parsed.title, "Clean room");
    assert.strictEqual(parsed.repeat.unit, "week");
    assert.strictEqual(parsed.repeat.interval, 2);
  });

  it("extracts yearly ranges without setting start or deadline", () => {
    const referenceDate = new Date(2026, 0, 5, 9, 0, 0);
    const parsed = parseTitleDates(
      "File taxes repeat yearly between Mar 3 and Apr 4",
      { referenceDate }
    );
    assert.strictEqual(parsed.title, "File taxes");
    assert.strictEqual(parsed.repeat.unit, "year");
    assert.strictEqual(parsed.repeat.interval, 1);
    assert.strictEqual(parsed.repeat.yearlyRangeStartDate, "2026-03-03");
    assert.strictEqual(parsed.repeat.yearlyRangeEndDate, "2026-04-04");
    assert.strictEqual(parsed.startFrom, null);
    assert.strictEqual(parsed.deadline, null);
    assert.strictEqual(parsed.hasDate, false);
  });

  it("extracts yearly ranges when dates are hyphenated", () => {
    const referenceDate = new Date(2026, 0, 5, 9, 0, 0);
    const parsed = parseTitleDates(
      "File taxes repeat yearly between Mar 3 - Apr 4",
      { referenceDate }
    );
    assert.strictEqual(parsed.title, "File taxes");
    assert.strictEqual(parsed.repeat.unit, "year");
    assert.strictEqual(parsed.repeat.yearlyRangeStartDate, "2026-03-03");
    assert.strictEqual(parsed.repeat.yearlyRangeEndDate, "2026-04-04");
    assert.strictEqual(parsed.startFrom, null);
    assert.strictEqual(parsed.deadline, null);
    assert.strictEqual(parsed.hasDate, false);
  });

  it("extracts monthly ranges between day numbers", () => {
    const referenceDate = new Date(2026, 0, 5, 9, 0, 0);
    const parsed = parseTitleDates("Review every 2 months between 01 - 07", {
      referenceDate
    });
    assert.strictEqual(parsed.title, "Review");
    assert.strictEqual(parsed.repeat.unit, "month");
    assert.strictEqual(parsed.repeat.interval, 2);
    assert.strictEqual(parsed.repeat.monthlyMode, "range");
    assert.strictEqual(parsed.repeat.monthlyRangeStart, 1);
    assert.strictEqual(parsed.repeat.monthlyRangeEnd, 7);
    assert.strictEqual(parsed.repeat.monthlyRangeStartDate, "2026-01-01");
    assert.strictEqual(parsed.repeat.monthlyRangeEndDate, "2026-01-07");
    assert.strictEqual(parsed.startFrom, null);
    assert.strictEqual(parsed.deadline, null);
    assert.strictEqual(parsed.hasDate, false);
  });

  it("builds conversion preview html when matches are present", () => {
    const preview = buildTitleConversionPreviewHtml("Test every 2 weeks anyday");
    assert.strictEqual(preview.hasRanges, true);
    assert.ok(preview.html.includes("task-title-conversion-highlight"));
  });

  it("builds highlight-only conversion html without title text", () => {
    const preview = buildTitleConversionHighlightsHtml("Pay rent tomorrow");
    assert.strictEqual(preview.hasRanges, true);
    assert.ok(preview.html.includes("task-title-conversion-highlight"));
    assert.strictEqual(preview.html.includes("Pay rent"), false);
  });

  it("highlights date prefixes along with dates", () => {
    const preview = buildTitleConversionPreviewHtml("Test task from next 3 days");
    assert.strictEqual(preview.hasRanges, true);
    assert.ok(preview.html.includes("from next 3 days"));
  });

  it("returns empty conversion preview html when no matches exist", () => {
    const preview = buildTitleConversionPreviewHtml("Plain title");
    assert.strictEqual(preview.hasRanges, false);
    assert.strictEqual(preview.html, "");
  });

  it("skips repeat parsing for literal terms", () => {
    const parsed = parseTitleDates("Budget weekly", { literals: ["weekly"] });
    assert.strictEqual(parsed.title, "Budget weekly");
    assert.strictEqual(parsed.hasRepeat, false);
  });

  it("skips highlight for literal terms", () => {
    const preview = buildTitleConversionPreviewHtml("Budget weekly", {
      literals: ["weekly"]
    });
    assert.strictEqual(preview.hasRanges, false);
  });

  it("parses literal lists from dataset values", () => {
    assert.deepStrictEqual(parseTitleLiteralList('["weekly","monthly"]'), [
      "weekly",
      "monthly"
    ]);
  });

  it("prunes literals that are no longer present", () => {
    const pruned = pruneTitleLiteralList("Hello world", ["weekly", "world"]);
    assert.deepStrictEqual(pruned, ["world"]);
  });

  it("skips saving when parsed input is empty", () => {
    const task = { deadline: null, startFrom: null, repeat: { type: "none" } };
    const update = buildTitleUpdateFromInput({
      task,
      inputValue: "   ",
      originalTitle: "Existing",
      parsingActive: true,
      literals: [],
      maxLength: 200
    });
    assert.strictEqual(update.shouldSave, false);
    assert.strictEqual(update.nextTitle, "Existing");
  });

  it("keeps dates when parsing is inactive", () => {
    const task = { deadline: "2026-01-05", startFrom: "2026-01-04", repeat: { type: "none" } };
    const update = buildTitleUpdateFromInput({
      task,
      inputValue: "Setup weekly",
      originalTitle: "Setup weekly",
      parsingActive: false,
      literals: []
    });
    assert.strictEqual(update.nextTitle, "Setup weekly");
    assert.strictEqual(update.nextDeadline, task.deadline);
    assert.strictEqual(update.nextStartFrom, task.startFrom);
  });

  it("clears dates when parsing is active and dates are removed from the title", () => {
    const task = {
      deadline: null,
      startFrom: parseLocalDateInput("2026-01-10"),
      repeat: { type: "none" }
    };
    const update = buildTitleUpdateFromInput({
      task,
      inputValue: "Kickoff",
      originalTitle: "Kickoff from Jan 10 2026",
      parsingActive: true,
      literals: [],
      maxLength: 200
    });
    assert.strictEqual(update.nextTitle, "Kickoff");
    assert.strictEqual(update.nextStartFrom, null);
    assert.strictEqual(update.nextDeadline, null);
    assert.strictEqual(update.shouldSave, true);
  });

  it("falls back to input title when parsed title is empty", () => {
    const task = { deadline: null, startFrom: null, repeat: { type: "none" } };
    const update = buildTitleUpdateFromInput({
      task,
      inputValue: "from tomorrow",
      originalTitle: "from tomorrow",
      parsingActive: true,
      literals: [],
      maxLength: 200
    });
    assert.strictEqual(update.nextTitle, "from tomorrow");
    assert.strictEqual(update.shouldSave, true);
  });

  it("extracts weekday/weekend repeats", () => {
    const weekdayParsed = parseTitleDates("Journal every weekday");
    assert.deepStrictEqual(weekdayParsed.repeat.weeklyDays, [1, 2, 3, 4, 5]);
    const weekendParsed = parseTitleDates("Bike every weekend");
    assert.deepStrictEqual(weekendParsed.repeat.weeklyDays, [0, 6]);
  });

  it("extracts weekday repeats with intervals", () => {
    const parsed = parseTitleDates("Check email every 3 weekdays");
    assert.deepStrictEqual(parsed.repeat.weeklyDays, [1, 2, 3, 4, 5]);
    assert.strictEqual(parsed.repeat.interval, 3);
    assert.strictEqual(parsed.repeat.unit, "week");
  });

  it("handles every other week repeats", () => {
    const parsed = parseTitleDates("Review goals every other week");
    assert.strictEqual(parsed.repeat.interval, 2);
    assert.strictEqual(parsed.repeat.unit, "week");
  });

  it("handles repeats without explicit intervals", () => {
    const parsed = parseTitleDates("Weekly sync every week");
    assert.strictEqual(parsed.title, "Weekly sync");
    assert.strictEqual(parsed.repeat.unit, "week");
    assert.strictEqual(parsed.repeat.interval, 1);
  });

  it("handles monthly interval repeats", () => {
    const parsed = parseTitleDates("Budget every 3 months");
    assert.strictEqual(parsed.title, "Budget");
    assert.strictEqual(parsed.repeat.unit, "month");
    assert.strictEqual(parsed.repeat.interval, 3);
  });

  it("keeps the title when repeat phrase is the only text", () => {
    const parsed = parseTitleDates("weekly");
    assert.strictEqual(parsed.title, "weekly");
    assert.strictEqual(parsed.repeat.unit, "week");
  });
});

describe("utils url helpers", () => {
  it("round-trips zoom params", () => {
    global.window = { location: { href: "https://example.com/app" } };
    global.history = {
      replaceState: (_state, _title, url) => {
        global.window.location.href = url;
      }
    };

    updateUrlWithZoom({ type: "section", sectionId: "s1" });
    assert.deepStrictEqual(parseZoomFromUrl(), { type: "section", sectionId: "s1" });

    updateUrlWithZoom({ type: "subsection", sectionId: "s2", subsectionId: "sub1" });
    assert.deepStrictEqual(parseZoomFromUrl(), {
      type: "subsection",
      sectionId: "s2",
      subsectionId: "sub1"
    });

    updateUrlWithZoom({ type: "task", taskId: "t1", sectionId: "s3", subsectionId: "sub2" });
    assert.deepStrictEqual(parseZoomFromUrl(), {
      type: "task",
      taskId: "t1",
      sectionId: "s3",
      subsectionId: "sub2"
    });

    updateUrlWithZoom(null);
    assert.strictEqual(parseZoomFromUrl(), null);

    global.window.location.href = "https://example.com/app?zoom=weird:thing";
    assert.strictEqual(parseZoomFromUrl(), null);
  });

  it("updates and reads view params", () => {
    global.window = { location: { href: "https://example.com/app?view=tasks" } };
    global.history = {
      replaceState: (_state, _title, url) => {
        global.window.location.href = url;
      }
    };

    updateUrlWithView("schedule");
    assert.strictEqual(parseViewFromUrl(), "schedule");

    updateUrlWithView("");
    assert.strictEqual(parseViewFromUrl("tasks"), "tasks");
  });

  it("clears zoom when switching away from tasks view", () => {
    global.window = {
      location: { href: "https://example.com/app?view=tasks&zoom=task:t1:s1:sub1" }
    };
    global.history = {
      replaceState: (_state, _title, url) => {
        global.window.location.href = url;
      }
    };

    updateUrlWithView("calendar");
    assert.strictEqual(parseViewFromUrl(), "calendar");
    assert.strictEqual(parseZoomFromUrl(), null);
  });

  it("reads new task params", () => {
    global.window = {
      location: { href: "https://example.com/app?newTask=1&title=Hello&url=https%3A%2F%2Fexample.com" }
    };
    assert.deepStrictEqual(parseNewTaskFromUrl(), {
      title: "Hello",
      link: "https://example.com"
    });

    global.window = { location: { href: "https://example.com/app?newTask=0" } };
    assert.strictEqual(parseNewTaskFromUrl(), null);
  });

  it("pushes history entries when replace is false", () => {
    global.window = { location: { href: "https://example.com/app?view=tasks" } };
    let pushed = 0;
    let replaced = 0;
    global.history = {
      pushState: (_state, _title, url) => {
        pushed += 1;
        global.window.location.href = url;
      },
      replaceState: (_state, _title, url) => {
        replaced += 1;
        global.window.location.href = url;
      }
    };

    updateUrlWithView("calendar", { replace: false });
    assert.strictEqual(pushed, 1);
    assert.strictEqual(replaced, 0);

    updateUrlWithZoom({ type: "section", sectionId: "s1" }, { replace: false });
    assert.strictEqual(pushed, 2);
    assert.strictEqual(parseViewFromUrl(), "calendar");
  });

  it("updates and reads calendar view params", () => {
    global.window = {
      location: { href: "https://example.com/app?view=calendar&calendarView=day" }
    };
    global.history = {
      replaceState: (_state, _title, url) => {
        global.window.location.href = url;
      }
    };

    updateUrlWithCalendarView("three");
    assert.strictEqual(parseCalendarViewFromUrl("day"), "three");

    updateUrlWithCalendarView("week");
    assert.strictEqual(parseCalendarViewFromUrl("day"), "week");

    updateUrlWithCalendarView("month");
    assert.strictEqual(parseCalendarViewFromUrl("day"), "month");

    updateUrlWithCalendarView("");
    assert.strictEqual(parseCalendarViewFromUrl("day"), "day");
  });
});

describe("utils normalization helpers", () => {
  it("normalizes time map rules and days", () => {
    const withRules = normalizeTimeMap({ id: "tm-1", rules: [{ day: "2", startTime: "09:00" }] });
    assert.strictEqual(withRules.rules[0].day, 2);
    assert.strictEqual(withRules.rules[0].mode, "regular");

    const withDays = normalizeTimeMap({ id: "tm-2", days: [1, "3"], startTime: "08:00", endTime: "10:00" });
    assert.deepStrictEqual(withDays.rules, [
      { day: 1, startTime: "08:00", endTime: "10:00", mode: "regular" },
      { day: 3, startTime: "08:00", endTime: "10:00", mode: "regular" }
    ]);
  });
});

describe("utils formatting helpers", () => {
  it("handles date formatting fallbacks", () => {
    assert.strictEqual(formatDateTime(""), "No date");
    assert.strictEqual(formatDateTime("bad"), "Invalid Date");
    assert.strictEqual(formatDate("bad"), "Invalid Date");
    assert.strictEqual(
      formatDate("2026-11-01"),
      new Date(2026, 10, 1).toLocaleDateString()
    );
    assert.ok(formatRRuleDate("2026-01-07T00:00:00").startsWith("2026"));
    assert.strictEqual(formatRRuleDate("bad"), "");
  });

  it("formats short durations and labels", () => {
    assert.strictEqual(formatDurationShort(0), "1m");
    assert.strictEqual(formatDurationShort(30), "30m");
    assert.strictEqual(formatDurationShort(90), "1.5h");
    assert.strictEqual(formatDurationLong(0), "0m");
    assert.strictEqual(formatDurationLong(30), "30m");
    assert.strictEqual(formatDurationLong(60), "1h");
    assert.strictEqual(formatDurationLong(210), "3h 30m");
    assert.strictEqual(getWeekdayShortLabel(2), "Tue");
    assert.strictEqual(getWeekdayShortLabel(9), "Sun");
    const lastWeekday = getNthWeekday(new Date(2026, 4, 31));
    assert.strictEqual(lastWeekday.nth, -1);
    assert.strictEqual(formatOrdinal(-1), "last");
    assert.strictEqual(formatOrdinal(1), "1st");
    assert.strictEqual(formatOrdinal(2), "2nd");
    assert.strictEqual(formatOrdinal(3), "3rd");
    assert.strictEqual(formatOrdinal(4), "4th");
  });
});

describe("utils task ordering helpers", () => {
  it("sorts tasks by order and title", () => {
    const sorted = sortTasksByOrder([
      { id: "b", title: "B", order: 2 },
      { id: "a", title: "A", order: 2 },
      { id: "c", title: "C" }
    ]);
    assert.deepStrictEqual(sorted.map((t) => t.id), ["a", "b", "c"]);
  });

  it("gets next orders for containers and subtasks", () => {
    const tasks = [
      { id: "t1", section: "s1", subsection: "", order: 2 },
      { id: "t2", section: "s1", subsection: "", order: 4 },
      { id: "t3", section: "s2", subsection: "", order: 1 },
      { id: "p1", section: "s1", subsection: "", order: 6 },
      { id: "s1", section: "s1", subsection: "", subtaskParentId: "p1", order: 6.01 }
    ];

    assert.strictEqual(getNextOrder("s1", "", tasks), 7.01);
    assert.strictEqual(getNextOrder("s2", "", tasks), 2);
    assert.strictEqual(getNextSubtaskOrder(tasks[3], "s1", "", tasks), 6.02);
    assert.strictEqual(getNextSubtaskOrder(null, "s1", "", tasks), 7.01);
  });

  it("sorts tasks by hierarchy with siblings grouped", () => {
    const tasks = [
      { id: "p1", title: "Parent A", order: 1 },
      { id: "c1", title: "Child A1", subtaskParentId: "p1", order: 1.01 },
      { id: "p2", title: "Parent B", order: 2 },
      { id: "c2", title: "Child B1", subtaskParentId: "p2", order: 2.01 },
      { id: "c3", title: "Child A2", subtaskParentId: "p1", order: 1.02 },
      { id: "orphan", title: "Orphan", subtaskParentId: "missing", order: 3 }
    ];
    const ordered = sortTasksByHierarchy(tasks);
    assert.deepStrictEqual(
      ordered.map((task) => task.id),
      ["p1", "c1", "c3", "p2", "c2", "orphan"]
    );
  });

  it("computes task depth and descendants", () => {
    const tasks = [
      { id: "p1", title: "Parent" },
      { id: "c1", title: "Child", subtaskParentId: "p1" },
      { id: "c2", title: "Child2", subtaskParentId: "c1" }
    ];
    assert.strictEqual(getTaskDepth("c2", tasks), 2);
    assert.strictEqual(getTaskDepth("", tasks), 0);
    const result = getTaskAndDescendants("p1", tasks);
    assert.deepStrictEqual(result.map((t) => t.id), ["p1", "c1", "c2"]);
    assert.deepStrictEqual(getTaskAndDescendants("", tasks), []);
    assert.deepStrictEqual(getTaskAndDescendants("missing", tasks), []);
  });
});

describe("utils subsection helpers", () => {
  it("returns descendant ids for a subsection", () => {
    const subs = [
      { id: "a", parentId: "" },
      { id: "b", parentId: "a" },
      { id: "c", parentId: "b" },
      { id: "d", parentId: "a" }
    ];
    const ids = getSubsectionDescendantIds(subs, "a");
    assert.strictEqual(ids.has("a"), true);
    assert.strictEqual(ids.has("b"), true);
    assert.strictEqual(ids.has("c"), true);
    assert.strictEqual(ids.has("d"), true);
  });

  it("returns empty set when root id is missing", () => {
    const ids = getSubsectionDescendantIds([], "");
    assert.strictEqual(ids.size, 0);
  });
});

describe("utils section colors", () => {
  it("assigns unique colors per section", () => {
    const sections = [
      { id: "s-1", name: "Work" },
      { id: "s-2", name: "Personal" }
    ];
    const colorMap = getSectionColorMap(sections);
    const first = colorMap.get("s-1");
    const second = colorMap.get("s-2");
    assert.ok(first);
    assert.ok(second);
    assert.notStrictEqual(first.dot, second.dot);
    assert.notStrictEqual(first.glow, second.glow);
  });
});

describe("utils timemap fallback", () => {
  it("keeps remaining timemaps when deleting one", () => {
    const task = { timeMapIds: ["tm-1", "tm-2"], section: "s-1", subsection: "" };
    const settings = { defaultTimeMapId: "tm-3", subsections: {} };
    const timeMaps = [{ id: "tm-2" }, { id: "tm-3" }];
    const result = resolveTimeMapIdsAfterDelete(task, settings, timeMaps, "tm-1");
    assert.deepStrictEqual(result, ["tm-2"]);
  });

  it("falls back to subsection template before default", () => {
    const task = { timeMapIds: ["tm-1"], section: "s-1", subsection: "sub-1" };
    const settings = {
      defaultTimeMapId: "tm-3",
      subsections: {
        "s-1": [
          { id: "sub-1", template: { timeMapIds: ["tm-2"] } }
        ]
      }
    };
    const timeMaps = [{ id: "tm-2" }, { id: "tm-3" }];
    const result = resolveTimeMapIdsAfterDelete(task, settings, timeMaps, "tm-1");
    assert.deepStrictEqual(result, ["tm-2"]);
  });

  it("falls back to default or first available", () => {
    const task = { timeMapIds: ["tm-1"], section: "s-1", subsection: "" };
    const settings = { defaultTimeMapId: "tm-3", subsections: {} };
    const timeMaps = [{ id: "tm-4" }];
    const result = resolveTimeMapIdsAfterDelete(task, settings, timeMaps, "tm-1");
    assert.deepStrictEqual(result, ["tm-4"]);
  });

  it("uses default timemap when available", () => {
    const task = { timeMapIds: ["tm-1"], section: "s-1", subsection: "" };
    const settings = { defaultTimeMapId: "tm-3", subsections: {} };
    const timeMaps = [{ id: "tm-3" }];
    const result = resolveTimeMapIdsAfterDelete(task, settings, timeMaps, "tm-1");
    assert.deepStrictEqual(result, ["tm-3"]);
  });

  it("returns empty when no timemaps remain", () => {
    const task = { timeMapIds: ["tm-1"], section: "s-1", subsection: "" };
    const settings = { defaultTimeMapId: "", subsections: {} };
    const timeMaps = [];
    const result = resolveTimeMapIdsAfterDelete(task, settings, timeMaps, "tm-1");
    assert.deepStrictEqual(result, []);
  });
});

describe("utils subtask scheduling mode", () => {
  it("normalizes invalid schedule mode values", () => {
    assert.strictEqual(normalizeSubtaskScheduleMode("parallel"), "parallel");
    assert.strictEqual(normalizeSubtaskScheduleMode("sequential"), "sequential");
    assert.strictEqual(
      normalizeSubtaskScheduleMode("sequential-single"),
      "sequential-single"
    );
    assert.strictEqual(normalizeSubtaskScheduleMode("invalid"), "parallel");
    assert.strictEqual(normalizeSubtaskScheduleMode(null), "parallel");
  });
});
