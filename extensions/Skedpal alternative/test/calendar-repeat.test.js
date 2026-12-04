import assert from "node:assert/strict";
import { describe, it } from "mocha";
import { scheduleTasks, getUpcomingOccurrences } from "../src/core/scheduler.js";
import { refreshCalendarRepeatOccurrences } from "../src/background/calendar-repeat.js";
import { getDueOccurrenceCount } from "../src/background/schedule-helpers.js";
import { matchCalendarRepeatEvents } from "../src/core/scheduler/calendar-repeat.js";
import { addDays, endOfDay } from "../src/core/scheduler/date-utils.js";
import { GOOGLE_CALENDAR_SKEDPAL_INSTANCE_ID_KEY } from "../src/constants.js";

const now = new Date(2026, 11, 1, 8);
const calendarId = "work";
const seriesId = "demo";
const timeMaps = [{
  id: "work-hours",
  rules: Array.from({ length: 7 }, (_, day) => ({ day, startTime: "09:00", endTime: "17:00" }))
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

function schedule(task, busy = []) {
  return scheduleTasks({ tasks: [task], timeMaps, busy, schedulingHorizonDays: 14, now });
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

  it("uses an event-day slot when the day-before window has no earlier opening", () => {
    const eventStart = new Date(2026, 11, 7, 17);
    const task = buildTask("days-before", 1, eventStart);
    const outsideWindow = [
      { day: eventStart.getDay() - 1, startTime: "09:00", endTime: "12:00" },
      { day: eventStart.getDay(), startTime: "17:00", endTime: "18:00" }
    ];
    const insideWindow = { day: eventStart.getDay(), startTime: "14:00", endTime: "16:00" };
    const plan = (rules) => scheduleTasks({
      tasks: [task], timeMaps: [{ id: "work-hours", rules }], busy: [], schedulingHorizonDays: 14, now
    });
    assert.deepEqual(plan(outsideWindow).unscheduled, [task.id]);
    const [placement] = plan([...outsideWindow, insideWindow]).scheduled;
    assert.deepEqual(placement.start, new Date(2026, 11, 7, 14));
    assert.deepEqual(placement.end, new Date(2026, 11, 7, 14, 45));
  });

  it("schedules prep within the horizon when a later event's lead window is already open", () => {
    const eventStart = new Date(2026, 11, 3, 10);
    const task = buildTask("days-before", 1, eventStart);
    const result = scheduleTasks({ tasks: [task], timeMaps, busy: [], schedulingHorizonDays: 1, now });
    assert.deepEqual(result.scheduled[0]?.start, new Date(2026, 11, 2, 10));
    assert.deepEqual(getUpcomingOccurrences(task, now, 1, 1)[0]?.date, eventStart);
  });

  it("queries each series once through the largest offset and removes deleted instances", async () => {
    const tasks = [buildTask(), { ...buildTask("days-before", 10), id: "second" }];
    const horizon = endOfDay(addDays(now, 14));
    const calls = [];
    await refreshCalendarRepeatOccurrences(tasks, now, horizon, async (request) => {
      calls.push(request);
      return [];
    });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].calendarId, calendarId);
    assert.equal(calls[0].seriesId, seriesId);
    assert.equal(calls[0].timeMax, addDays(horizon, 11).toISOString());
    assert.deepEqual(tasks.map((task) => task.calendarRepeatOccurrences.instances), [[], []]);
    assert.deepEqual(schedule(tasks[0]).scheduled, []);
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
      await refreshCalendarRepeatOccurrences([task], now, horizon, async () => {throw new Error("Calendar unavailable");});
    } finally {
      console.warn = warn;
    }
    assert.equal(task.calendarRepeatOccurrences.refreshFailed, true);
    assert.deepEqual(task.calendarRepeatOccurrences.instances, prior);
    await refreshCalendarRepeatOccurrences([task], now, horizon, async () => []);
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

    await refreshCalendarRepeatOccurrences([task, sameCalendarTask], now, horizon, undefined, fetchEvents);
    assert.equal(requests.length, 1);
    assert.deepEqual(requests[0].calendarIds, [calendarId]);
    assert.equal(requests[0].timeMax, addDays(horizon, 10).toISOString());
    assert.deepEqual(task.calendarRepeatOccurrences.instances.map(({ id }) => id), ["meeting-1"]);
    assert.deepEqual(sameCalendarTask.calendarRepeatOccurrences.instances.map(({ id }) => id), ["other"]);
    const [first] = schedule(task).scheduled;
    assert.deepEqual(first.start, new Date(2026, 11, 5, 14));

    demo.start = new Date(2026, 11, 10, 14, 3);
    task.repeat.timing = "right-before";
    await refreshCalendarRepeatOccurrences([task], now, horizon, undefined, fetchEvents);
    const [moved] = schedule(task).scheduled;
    assert.equal(moved.occurrenceId, first.occurrenceId);
    assert.deepEqual(moved.end, demo.start);
    task.repeat.matchTitle = "another topic";
    assert.deepEqual(schedule(task).scheduled, []);
  });
});
