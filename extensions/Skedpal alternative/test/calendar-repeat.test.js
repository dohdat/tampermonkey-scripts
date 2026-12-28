import assert from "node:assert/strict";
import { describe, it } from "mocha";
import { scheduleTasks, getUpcomingOccurrences } from "../src/core/scheduler.js";
import { refreshCalendarRepeatOccurrences } from "../src/background/calendar-repeat.js";
import { getDueOccurrenceCount, getExpectedOccurrenceCount } from "../src/background/schedule-helpers.js";
import { matchCalendarRepeatEvents } from "../src/core/scheduler/calendar-repeat.js";
import { addDays, endOfDay } from "../src/core/scheduler/date-utils.js";
import { GOOGLE_CALENDAR_SKEDPAL_INSTANCE_ID_KEY, TIME_MAP_RULE_MODE_FALLBACK } from "../src/constants.js";
import { isOccurrenceWithinHorizon } from "../src/ui/tasks/occurrence-horizon.js";

const now = new Date(2026, 11, 1, 8);
const calendarId = "work";
const seriesId = "demo";
const timeMaps = [{
  id: "work-hours",
  rules: Array.from({ length: 7 }, (_, day) => ({ day, startTime: "09:00", endTime: "17:00" }))
}];
const workWeek = [{
  ...timeMaps[0],
  skipHolidays: true,
  rules: timeMaps[0].rules.map((rule) => rule.day === 0 || rule.day === 6
    ? { ...rule, mode: TIME_MAP_RULE_MODE_FALLBACK }
    : rule)
}];

function buildTask(timing = "days-before", daysBefore = 2, start = new Date(2026, 11, 7, 14)) {
  return {
    id: "prep",
    durationMin: 45,
    minBlockMin: 15,
    timeMapIds: ["work-hours"],
    repeat: { type: "custom", unit: "calendar-event", calendarId, seriesId, timing, daysBefore },
    calendarRepeatOccurrences: { calendarId, seriesId, instances: [{ id: "instance-1", start: start.toISOString() }] }
  };
}

function schedule(task, busy = [], options = {}) {
  return scheduleTasks({ tasks: [task], timeMaps, busy, schedulingHorizonDays: 14, now, ...options });
}

describe("Google Calendar linked recurrence", () => {
  it("matches separated title keywords including simple plurals and still accepts a continuous phrase", () => {
    const events = [
      { calendarId, title: "AIDD: Incidents, Watch & Nanny – Sprint Demos" },
      { calendarId, title: "Sprint Demos about Incidents" },
      { calendarId, title: "Incidents planning" },
      { calendarId, title: "Incidents and Demoscopy" },
      { calendarId, title: "Incident follow-up and Sprint Demo" },
      { calendarId, title: "Incidental changes for Sprint Demos" }
    ];
    const expected = [events[0], events[1], events[4]];
    assert.deepEqual(matchCalendarRepeatEvents(events, { calendarId, matchTitle: " Incidents  DEMOS " }), expected);
    assert.deepEqual(matchCalendarRepeatEvents(events, { calendarId, matchTitle: "Incident Sprint Demos" }), expected);
    assert.deepEqual(matchCalendarRepeatEvents(events, { calendarId, matchTitle: "Watch & Nanny - Sprint Demo" }), [events[0]]);
  });

  it("schedules within the lead window and follows a moved instance without changing its identity", () => {
    const task = buildTask();
    const first = schedule(task).scheduled[0];
    assert.deepEqual(first.start, new Date(2026, 11, 5, 14));
    task.calendarRepeatOccurrences.instances[0].start = new Date(2026, 11, 9, 14).toISOString();
    const moved = schedule(task).scheduled[0];
    assert.deepEqual(moved.start, new Date(2026, 11, 7, 14));
    assert.equal(moved.occurrenceId, first.occurrenceId);
    task.completedOccurrences = [{ occurrenceId: first.occurrenceId, occurrenceDate: first.start.toISOString() }];
    assert.deepEqual(schedule(task).scheduled, []);
    assert.deepEqual(getUpcomingOccurrences(task, now, 10, 14), []);
    assert.equal(getDueOccurrenceCount(task, new Date(2026, 11, 10, 12), 14), 0);
  });

  it("places right-before prep as one block ending at the exact start, including off-grid times", () => {
    const eventStart = new Date(2026, 11, 7, 14, 3);
    const task = buildTask("right-before", 0, eventStart);
    const result = schedule(task);
    assert.equal(result.scheduled.length, 1);
    assert.deepEqual(result.scheduled[0].start, new Date(2026, 11, 7, 13, 18));
    assert.deepEqual(result.scheduled[0].end, eventStart);

    const conflict = { start: new Date(2026, 11, 7, 13, 30), end: new Date(2026, 11, 7, 13, 45) };
    const blocked = schedule(task, [conflict]);
    assert.deepEqual(blocked.scheduled, []);
    assert.deepEqual(blocked.unscheduled, [task.id]);

    const unavailable = schedule({ ...task, timeMapIds: [] });
    assert.deepEqual(unavailable.scheduled, []);
  });

  it("ends on the selected local date, including events later that day", () => {
    const task = buildTask("right-before", 0, new Date(2026, 11, 7, 16));
    task.repeat.end = { type: "on", date: "2026-12-07" };
    task.calendarRepeatOccurrences.instances.push({
      id: "later", start: new Date(2026, 11, 8, 10).toISOString()
    });
    const { scheduled } = schedule(task);
    assert.equal(scheduled.length, 1);
    const [placement] = scheduled;
    assert.deepEqual(placement.end, new Date(2026, 11, 7, 16));
  });

  it("counts the first matches from the saved start across later scheduler runs", async () => {
    const task = buildTask("right-before", 0);
    const start = new Date(2026, 6, 10);
    task.repeat.end = { type: "after", count: 2 };
    task.repeat.calendarCountStart = start.toISOString();
    const secondEvent = new Date(2026, 11, 7, 10);
    const instances = [
      { id: "third", start: new Date(2026, 11, 9, 10).toISOString() },
      { id: "prior", start: addDays(start, -1).toISOString() },
      { id: "second", start: secondEvent.toISOString() },
      { id: "first", start: addDays(start, 1).toISOString() }
    ];
    const requestedStarts = [];
    const fetchInstances = async ({ timeMin }) => {
      requestedStarts.push(timeMin);
      return instances.filter(({ start: eventStart }) => eventStart >= timeMin);
    };
    const horizon = endOfDay(addDays(now, 14));
    await refreshCalendarRepeatOccurrences([task], now, horizon, { fetchInstances });
    const placements = schedule(task).scheduled;
    assert.deepEqual(placements.map(({ end }) => end), [secondEvent]);
    const later = new Date(2026, 11, 8, 8);
    await refreshCalendarRepeatOccurrences([task], later, horizon, { fetchInstances });
    assert.deepEqual(requestedStarts, [start.toISOString(), start.toISOString()]);
    assert.deepEqual(getUpcomingOccurrences(task, later, 10, 14), []);
  });

  it("reserves fixed calendar prep ahead of work that can move within its TimeMap", () => {
    const eventStart = new Date(2026, 11, 7, 16);
    const prep = buildTask("right-before", 0, eventStart);
    const movable = {
      id: "movable", durationMin: 45, minBlockMin: 45, priority: 5, timeMapIds: ["work-hours"],
      timeMapOverrides: {
        "work-hours": { rules: [{ day: eventStart.getDay(), startTime: "15:30", endTime: "17:00" }] }
      }
    };
    const result = scheduleTasks({ tasks: [movable, prep], timeMaps, busy: [], schedulingHorizonDays: 14, now });
    const placements = new Map(result.scheduled.map((placement) => [placement.taskId, placement]));
    assert.deepEqual(placements.get(prep.id)?.end, eventStart);
    assert.deepEqual(placements.get(movable.id)?.start, eventStart);
    assert.deepEqual(result.unscheduled, []);
  });

  it("uses the previous regular Work day for both Monday and Thursday events", () => {
    const monday = buildTask("days-before", 1, new Date(2026, 11, 7, 17));
    const thursday = buildTask("days-before", 1, new Date(2026, 11, 10, 17));
    assert.deepEqual(schedule(monday, [], { timeMaps: workWeek }).scheduled[0]?.start, new Date(2026, 11, 4, 9));
    assert.deepEqual(schedule(thursday, [], { timeMaps: workWeek }).scheduled[0]?.start, new Date(2026, 11, 9, 9));
  });

  it("uses the preceding regular day when Friday is skipped as a holiday", () => {
    const task = buildTask("days-before", 1);
    const result = schedule(task, [], { timeMaps: workWeek, settings: { holidayDates: ["2026-12-04"] } });
    assert.deepEqual(result.scheduled[0]?.start, new Date(2026, 11, 3, 9));
  });

  it("skips prep and missed counts when holidays close every remaining window", () => {
    const eventStart = new Date(2026, 11, 31, 8);
    const runTime = new Date(2026, 11, 28, 14);
    const task = {
      ...buildTask("days-before", 1, eventStart),
      scheduleStatus: "unscheduled",
      lastScheduledRun: runTime.toISOString(),
      timeMapOverrides: { "work-hours": { rules: workWeek[0].rules } }
    };
    const settings = { holidayDates: ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31"] };
    const options = { timeMaps: workWeek, settings, now: runTime, schedulingHorizonDays: 14 };
    const result = schedule(task, [], options);
    assert.deepEqual(result.unscheduled, []);
    assert.deepEqual(result.ignored, [task.id]);
    assert.deepEqual(result.scheduled, []);
    const timeMapContext = { timeMaps: workWeek, holidayDates: settings.holidayDates };
    assert.equal(getExpectedOccurrenceCount(task, runTime, 14, [task], timeMapContext), 0);
    assert.equal(getDueOccurrenceCount(task, new Date(2026, 11, 31, 12), 14, [task], timeMapContext), 0);

    const afterWindow = new Date(2026, 11, 31, 6);
    assert.deepEqual(schedule(task, [], { ...options, now: afterWindow }).ignored, [task.id]);
  });

  it("still schedules before a holiday or reports a conflict on an allowed prep day", () => {
    const task = buildTask("days-before", 1, new Date(2026, 11, 31, 8));
    const runTime = new Date(2026, 11, 28, 14);
    const options = { timeMaps: workWeek, settings: { holidayDates: ["2026-12-29", "2026-12-30", "2026-12-31"] }, now: runTime };
    const [placement] = schedule(task, [], options).scheduled;
    assert.equal(placement.start.getDate(), 28);
    const busy = [{ start: runTime, end: new Date(2026, 11, 28, 17) }];
    assert.deepEqual(schedule(task, busy, options).unscheduled, [task.id]);
  });

  it("keeps later calendar occurrences eligible after skipping a holiday-blocked occurrence", () => {
    const task = buildTask("days-before", 1, new Date(2026, 11, 31, 8));
    task.calendarRepeatOccurrences.instances.push({
      id: "next",
      start: new Date(2027, 0, 5, 8).toISOString()
    });
    const result = schedule(task, [], {
      timeMaps: workWeek,
      now: new Date(2026, 11, 28, 14),
      settings: { holidayDates: ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31"] }
    });
    assert.deepEqual(result.scheduled.map(({ start }) => start), [new Date(2027, 0, 4, 9)]);
    assert.deepEqual(result.unscheduled, []);
  });

  it("prefers the closest weekend fallback when Friday is full", () => {
    const task = buildTask("days-before", 1);
    const fridayBusy = { start: new Date(2026, 11, 4, 9), end: new Date(2026, 11, 4, 17) };
    const sundayBusy = { start: new Date(2026, 11, 6, 9), end: new Date(2026, 11, 6, 17) };
    const [sunday] = schedule(task, [fridayBusy], { timeMaps: workWeek }).scheduled;
    assert.deepEqual(sunday.start, new Date(2026, 11, 6, 9));
    assert.equal(sunday.timeMapMode, TIME_MAP_RULE_MODE_FALLBACK);
    const [saturday] = schedule(task, [fridayBusy, sundayBusy], { timeMaps: workWeek }).scheduled;
    assert.deepEqual(saturday.start, new Date(2026, 11, 5, 9));
  });

  it("uses the nearest prior fallback day for a TimeMap with only fallback days", () => {
    const task = buildTask("days-before", 1);
    const fallbackOnly = [{ ...workWeek[0], rules: workWeek[0].rules.filter(({ mode }) => mode) }];
    const [placement] = schedule(task, [], { timeMaps: fallbackOnly }).scheduled;
    assert.deepEqual(placement.start, new Date(2026, 11, 6, 9));
  });

  it("keeps the day-before slot entirely before the event day", () => {
    const eventStart = new Date(2026, 11, 7, 17);
    const task = buildTask("days-before", 1, eventStart);
    const eventDay = { day: eventStart.getDay(), startTime: "14:00", endTime: "16:00" };
    const previousDay = { day: eventStart.getDay() - 1, startTime: "09:00", endTime: "12:00" };
    const plan = (rules) => scheduleTasks({
      tasks: [task], timeMaps: [{ id: "work-hours", rules }], busy: [], schedulingHorizonDays: 14, now
    });
    assert.deepEqual(plan([eventDay]).unscheduled, [task.id]);
    const [placement] = plan([eventDay, previousDay]).scheduled;
    assert.deepEqual(placement.start, new Date(2026, 11, 6, 9));
    assert.deepEqual(placement.end, new Date(2026, 11, 6, 9, 45));
  });

  it("schedules prep within the horizon when a later event's lead window is already open", () => {
    const eventStart = new Date(2026, 11, 3, 10);
    const task = buildTask("days-before", 1, eventStart);
    const result = scheduleTasks({ tasks: [task], timeMaps, busy: [], schedulingHorizonDays: 1, now });
    assert.deepEqual(result.scheduled[0]?.start, new Date(2026, 11, 2, 9));
    assert.deepEqual(getUpcomingOccurrences(task, now, 1, 1)[0]?.date, eventStart);
  });

  it("queries each series once through the largest offset and removes deleted instances", async () => {
    const tasks = [buildTask(), { ...buildTask("days-before", 10), id: "second" }];
    const horizon = endOfDay(addDays(now, 14));
    const calls = [];
    await refreshCalendarRepeatOccurrences(tasks, now, horizon, { fetchInstances: async (request) => {
      calls.push(request);
      return [];
    } });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].calendarId, calendarId);
    assert.equal(calls[0].seriesId, seriesId);
    assert.equal(calls[0].timeMax, addDays(horizon, 11).toISOString());
    assert.deepEqual(tasks.map((task) => task.calendarRepeatOccurrences.instances), [[], []]);
    assert.deepEqual(schedule(tasks[0]).scheduled, []);
  });

  it("fetches Monday when the horizon ends Friday and saves the prep date for the occurrence UI", async () => {
    const eventStart = new Date(2026, 11, 7, 14);
    const task = buildTask("days-before", 1, eventStart);
    const horizon = endOfDay(new Date(2026, 11, 4));
    const cached = task.calendarRepeatOccurrences.instances;
    await refreshCalendarRepeatOccurrences([task], now, horizon, {
      timeMapContext: { timeMaps: workWeek },
      fetchInstances: async ({ timeMax }) => {
        assert.equal(timeMax, new Date(2026, 11, 8).toISOString());
        return cached;
      }
    });
    assert.equal(task.calendarRepeatOccurrences.instances[0].prepStart, new Date(2026, 11, 4).toISOString());
    assert.equal(isOccurrenceWithinHorizon(task, eventStart, horizon), true);
    assert.deepEqual(getUpcomingOccurrences(task, now, 1, 3)[0]?.date, eventStart);
    const [prep] = schedule(task, [], { timeMaps: workWeek, schedulingHorizonDays: 3 }).scheduled;
    assert.deepEqual(prep.start, new Date(2026, 11, 4, 9));
  });

  it("uses stored instances only if they belong to the currently linked series", () => {
    const task = buildTask();
    task.repeat.seriesId = "replacement";
    assert.deepEqual(schedule(task).scheduled, []);
  });

  it("records refresh failures without losing last known matches and clears the failure on recovery", async () => {
    const task = buildTask();
    const horizon = endOfDay(addDays(now, 14));
    const prior = task.calendarRepeatOccurrences.instances;
    const warn = console.warn;
    console.warn = () => {};
    try {
      await refreshCalendarRepeatOccurrences([task], now, horizon, {
        fetchInstances: async () => {throw new Error("Calendar unavailable");}
      });
    } finally {
      console.warn = warn;
    }
    assert.equal(task.calendarRepeatOccurrences.refreshFailed, true);
    assert.deepEqual(task.calendarRepeatOccurrences.instances, prior);
    await refreshCalendarRepeatOccurrences([task], now, horizon, { fetchInstances: async () => [] });
    assert.equal(task.calendarRepeatOccurrences.refreshFailed, undefined);
    assert.deepEqual(task.calendarRepeatOccurrences.instances, []);
  });

  it("follows individual title matches on the chosen calendar and skips SkedPal's own events", async () => {
    const task = buildTask();
    task.repeat = {
      type: "custom", unit: "calendar-event", calendarId, matchMode: "title",
      matchTitle: "Incident Sprint Demos", daysBefore: 2
    };
    const sameCalendarTask = {
      ...buildTask(), id: "other-prep",
      repeat: { ...task.repeat, matchTitle: "Operations sync", daysBefore: 9 }
    };
    const horizon = endOfDay(addDays(now, 14));
    const demo = {
      calendarId, id: "meeting-1", title: "AIDD: Incidents, Watch & Nanny – Sprint Demos",
      start: new Date(2026, 11, 7, 14)
    };
    const events = [
      demo,
      { ...demo, id: "wrong-calendar", calendarId: "personal" },
      { ...demo, id: "cancelled", cancelled: true },
      { ...demo, id: "all-day", allDay: true },
      { ...demo, id: "self", extendedProperties: { private: { [GOOGLE_CALENDAR_SKEDPAL_INSTANCE_ID_KEY]: "prep" } } },
      { ...demo, id: "other", title: "Operations sync" }
    ];
    const requests = [];
    const fetchEvents = async (request) => {
      requests.push(request);
      return events;
    };

    await refreshCalendarRepeatOccurrences([task, sameCalendarTask], now, horizon, { fetchEvents });
    assert.equal(requests.length, 1);
    assert.deepEqual(requests[0].calendarIds, [calendarId]);
    assert.equal(requests[0].timeMax, addDays(horizon, 10).toISOString());
    assert.deepEqual(task.calendarRepeatOccurrences.instances.map(({ id }) => id), ["meeting-1"]);
    assert.deepEqual(sameCalendarTask.calendarRepeatOccurrences.instances.map(({ id }) => id), ["other"]);
    const [first] = schedule(task).scheduled;
    assert.deepEqual(first.start, new Date(2026, 11, 5, 14));

    demo.start = new Date(2026, 11, 10, 14, 3);
    task.repeat.timing = "right-before";
    await refreshCalendarRepeatOccurrences([task], now, horizon, { fetchEvents });
    const [moved] = schedule(task).scheduled;
    assert.equal(moved.occurrenceId, first.occurrenceId);
    assert.deepEqual(moved.end, demo.start);
    task.repeat.matchTitle = "another topic";
    assert.deepEqual(schedule(task).scheduled, []);
  });
});
