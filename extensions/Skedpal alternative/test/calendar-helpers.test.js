import assert from "assert";
import { describe, it } from "mocha";

global.document = {
  querySelectorAll: () => [],
  getElementById: () => null,
  querySelector: () => null
};

const {
  buildEventMetaFromDataset,
  buildScheduleBounds,
  buildScheduledEvent,
  endOfDay,
  getScheduledEvents,
  isCompletedOccurrence,
  parseEventMetaDates,
  parseInstanceDates,
  resolveInstanceIndex
} = await import("../src/ui/calendar-helpers.js");

describe("calendar helper branches", () => {
  it("parses instance dates defensively", () => {
    assert.strictEqual(parseInstanceDates(null), null);
    assert.strictEqual(parseInstanceDates({ start: "", end: "2026-01-07T10:00:00Z" }), null);
    const parsed = parseInstanceDates({
      start: "2026-01-07T09:00:00Z",
      end: "2026-01-07T10:00:00Z"
    });
    assert.ok(parsed);
    assert.ok(parsed.start instanceof Date);
    assert.ok(parsed.end instanceof Date);
  });

  it("detects completed occurrences", () => {
    assert.strictEqual(isCompletedOccurrence(new Date(), null), false);
    const start = new Date("2026-01-07T10:00:00Z");
    const completed = new Set([endOfDay(start).toISOString()]);
    assert.strictEqual(isCompletedOccurrence(start, completed), true);
  });

  it("builds scheduled events with defaults", () => {
    const task = {
      id: "task-1",
      title: "",
      link: "",
      timeMapOverrides: { "tm-1": { rules: [{ day: 1, startTime: "09:00", endTime: "10:00" }] } }
    };
    const instance = {
      start: "2026-01-07T09:00:00Z",
      end: "2026-01-07T10:00:00Z",
      timeMapId: ""
    };
    const event = buildScheduledEvent(task, instance, 0, new Set());
    assert.ok(event);
    assert.strictEqual(event.title, "Untitled task");
    assert.strictEqual(event.timeMapId, "");
    assert.deepStrictEqual(event.timeMapOverrides, task.timeMapOverrides);
  });

  it("uses TimeMap content overrides only when the task starts in the corresponding range", () => {
    const task = {
      id: "task-title-override",
      title: "Original task title",
      link: "https://original.example",
      notes: "<p>Original notes</p>",
      timeMapOverrides: {
        "tm-evening": {
          rules: [{
            day: 3,
            startTime: "17:00",
            endTime: "23:00",
            titleOverride: "Evening routine",
            linkOverride: "[Evening](https://evening.example)\nhttps://second.example",
            notesOverride: "<p>Evening notes</p>"
          }, { day: 3, startTime: "23:00", endTime: "24:00", linkOverride: "", notesOverride: "" }]
        }
      }
    };
    const matching = buildScheduledEvent(task, {
      start: "2026-01-07T18:00:00",
      end: "2026-01-07T19:00:00",
      timeMapId: "tm-evening"
    }, 0, new Set());
    const nonMatching = buildScheduledEvent(task, {
      start: "2026-01-07T16:00:00",
      end: "2026-01-07T17:00:00",
      timeMapId: "tm-evening"
    }, 0, new Set());
    const noLinks = buildScheduledEvent(task, {
      start: "2026-01-07T23:00:00",
      end: "2026-01-07T23:30:00",
      timeMapId: "tm-evening"
    }, 0, new Set());

    assert.strictEqual(matching.title, "Evening routine");
    assert.strictEqual(matching.titleOverride, "Evening routine");
    assert.strictEqual(matching.originalTaskTitle, "Original task title");
    assert.strictEqual(matching.link, "[Evening](https://evening.example)\nhttps://second.example");
    assert.strictEqual(matching.notes, "<p>Evening notes</p>");
    assert.strictEqual(nonMatching.title, "Original task title");
    assert.strictEqual(nonMatching.titleOverride, "");
    assert.strictEqual(nonMatching.link, "https://original.example");
    assert.strictEqual(nonMatching.notes, "<p>Original notes</p>");
    assert.strictEqual(noLinks.title, "Original task title");
    assert.strictEqual(noLinks.link, "");
    assert.strictEqual(noLinks.notes, "");
  });

  it("uses Notes checklist progress by default in a scheduled event title", () => {
    const task = {
      id: "task-checklist-title",
      title: "Prep",
      notes: "<ul><li>[ ] Milk</li><li>[x] Prune juice</li></ul>"
    };
    const event = buildScheduledEvent(task, {
      start: "2026-01-07T18:00:00Z",
      end: "2026-01-07T18:15:00Z"
    }, 0, new Set());

    assert.strictEqual(event.title, "Prep · Checklist: 1 of 2 checked - Milk");
    assert.strictEqual(event.checklistTitleEnabled, true);
  });

  it("uses the scheduled TimeMap checklist for the title, notes, and completion state", () => {
    const task = {
      id: "task-checklist-override",
      title: "Prep",
      notes: "[ ] Default item",
      timeMapOverrides: {
        evening: { rules: [{ day: 3, startTime: "17:00", endTime: "22:00", notesOverride: "[-] Evening item" }] }
      }
    };
    const event = buildScheduledEvent(task, {
      start: "2026-01-07T18:00:00", end: "2026-01-07T18:15:00", timeMapId: "evening"
    }, 0, new Set());
    assert.strictEqual(event.title, "Prep · Checklist: 0 of 1 checked. Failed: Evening item");
    assert.strictEqual(event.notes, "[-] Evening item");
    assert.strictEqual(event.checklistNotes, event.notes);
    task.timeMapOverrides.evening.rules[0].notesOverride = "";
    const empty = buildScheduledEvent(task, {
      start: "2026-01-07T18:00:00", end: "2026-01-07T18:15:00", timeMapId: "evening"
    }, 0, new Set());
    assert.strictEqual(empty.title, "Prep");
    assert.strictEqual(empty.checklistNotes, "");
  });

  it("uses unchecked checklist state for a new completion-based daily occurrence", () => {
    const task = {
      id: "task-repeat-checklist-title",
      title: "Prep",
      checklistTitleEnabled: true,
      notes: JSON.stringify({
        blocks: [{
          type: "list",
          data: {
            style: "checklist",
            items: [{ content: "Milk", meta: { checked: true }, items: [] }]
          }
        }]
      }),
      repeat: { unit: "day", dayMode: "completion" }
    };
    const event = buildScheduledEvent(task, {
      start: "2026-01-07T18:00:00Z",
      end: "2026-01-07T18:15:00Z"
    }, 0, new Set());

    assert.strictEqual(event.title, "Prep · Checklist: 0 of 1 checked - Milk");
    assert.match(event.notes, /"checked":false/u);
  });

  it("returns null for invalid or completed scheduled events", () => {
    const task = { id: "task-1", title: "Task" };
    assert.strictEqual(buildScheduledEvent(task, { start: "", end: "" }, 0, new Set()), null);
    const start = new Date("2026-01-07T09:00:00Z");
    const completed = new Set([endOfDay(start).toISOString()]);
    const instance = {
      start: "2026-01-07T09:00:00Z",
      end: "2026-01-07T10:00:00Z"
    };
    assert.strictEqual(buildScheduledEvent(task, instance, 0, completed), null);
  });

  it("filters scheduled events with object completion markers", () => {
    const events = getScheduledEvents([
      {
        id: "task-1",
        title: "Task",
        scheduleStatus: "scheduled",
        completedOccurrences: [
          {
            occurrenceDate: "2026-01-07",
            completedAt: "2026-01-08T03:00:00.000Z"
          }
        ],
        scheduledInstances: [
          {
            start: "2026-01-07T09:00:00Z",
            end: "2026-01-07T10:00:00Z"
          }
        ]
      }
    ]);
    assert.deepStrictEqual(events, []);
  });

  it("keeps an uncompleted duplicate occurrence visible on the same day", () => {
    const events = getScheduledEvents([
      {
        id: "task-duplicate",
        title: "Twice daily",
        scheduleStatus: "scheduled",
        completedOccurrences: [{
          occurrenceDate: "2026-01-07T23:59:59.999Z",
          occurrenceId: "task-duplicate-2026-01-07",
          completedAt: "2026-01-07T10:00:00.000Z"
        }],
        scheduledInstances: [
          {
            start: "2026-01-07T09:00:00Z",
            end: "2026-01-07T09:15:00Z",
            occurrenceId: "task-duplicate-2026-01-07"
          },
          {
            start: "2026-01-07T17:00:00Z",
            end: "2026-01-07T17:15:00Z",
            occurrenceId: "task-duplicate-2026-01-07-2"
          }
        ]
      }
    ]);

    assert.strictEqual(events.length, 1);
    assert.strictEqual(events[0].occurrenceId, "task-duplicate-2026-01-07-2");
  });

  it("filters scheduled instances to the visible calendar range before building events", () => {
    const events = getScheduledEvents(
      [
        {
          id: "task-1",
          title: "Task",
          scheduleStatus: "scheduled",
          scheduledInstances: [
            {
              start: "2026-01-06T09:00:00Z",
              end: "2026-01-06T10:00:00Z"
            },
            {
              start: "2026-01-07T09:00:00Z",
              end: "2026-01-07T10:00:00Z"
            },
            {
              start: "2026-01-11T09:00:00Z",
              end: "2026-01-11T10:00:00Z"
            }
          ]
        }
      ],
      {
        start: new Date("2026-01-07T00:00:00Z"),
        end: new Date("2026-01-10T00:00:00Z")
      }
    );

    assert.strictEqual(events.length, 1);
    assert.strictEqual(events[0].start.toISOString(), "2026-01-07T09:00:00.000Z");
  });

  it("resolves instance indices from multiple hints", () => {
    const instances = [
      { occurrenceId: "occ-1", start: "2026-01-07T09:00:00Z", end: "2026-01-07T10:00:00Z" },
      { occurrenceId: "occ-2", start: "2026-01-07T10:00:00Z", end: "2026-01-07T11:00:00Z" }
    ];
    assert.strictEqual(resolveInstanceIndex(instances, { occurrenceId: "occ-2" }), 1);
    assert.strictEqual(resolveInstanceIndex(instances, { instanceIndex: 0 }), 0);
    assert.strictEqual(
      resolveInstanceIndex(instances, {
        start: new Date("2026-01-07T10:00:00Z"),
        end: new Date("2026-01-07T11:00:00Z")
      }),
      1
    );
    assert.strictEqual(resolveInstanceIndex(instances, {}), -1);
  });

  it("builds schedule bounds from valid instances", () => {
    const bounds = buildScheduleBounds([
      { start: "bad", end: "bad" },
      { start: "2026-01-07T12:00:00Z", end: "2026-01-07T13:00:00Z", timeMapId: "tm-2" },
      { start: "2026-01-07T09:00:00Z", end: "2026-01-07T10:00:00Z", timeMapId: "tm-1" }
    ]);
    assert.strictEqual(bounds.scheduledTimeMapId, "tm-1");
    assert.ok(bounds.scheduledStart.includes("09:00"));
    assert.ok(bounds.scheduledEnd.includes("13:00"));
  });

  it("returns null bounds when no valid instances exist", () => {
    const bounds = buildScheduleBounds([{ start: "bad", end: "bad" }]);
    assert.strictEqual(bounds.scheduledStart, null);
    assert.strictEqual(bounds.scheduledEnd, null);
    assert.strictEqual(bounds.scheduledTimeMapId, null);
  });

  it("parses event meta dates defensively", () => {
    const bad = parseEventMetaDates({ eventStart: "bad", eventEnd: "2026-01-07T10:00:00Z" });
    assert.strictEqual(bad.start, null);
    assert.strictEqual(bad.end, null);
    const good = parseEventMetaDates({
      eventStart: "2026-01-07T09:00:00Z",
      eventEnd: "2026-01-07T10:00:00Z"
    });
    assert.ok(good.start instanceof Date);
    assert.ok(good.end instanceof Date);
  });

  it("builds event meta from dataset when valid", () => {
    const meta = buildEventMetaFromDataset({
      eventSource: "task",
      eventTaskId: "task-1",
      eventStart: "2026-01-07T09:00:00Z",
      eventEnd: "2026-01-07T10:00:00Z",
      eventInstanceIndex: "bad"
    });
    assert.ok(meta);
    assert.strictEqual(meta.taskId, "task-1");
    assert.strictEqual(meta.instanceIndex, null);
  });

  it("returns null for invalid dataset inputs", () => {
    assert.strictEqual(buildEventMetaFromDataset(null), null);
    assert.strictEqual(
      buildEventMetaFromDataset({ eventSource: "external", eventTaskId: "task-1" }),
      null
    );
    assert.strictEqual(
      buildEventMetaFromDataset({
        eventSource: "task",
        eventTaskId: "",
        eventStart: "2026-01-07T09:00:00Z",
        eventEnd: "2026-01-07T10:00:00Z"
      }),
      null
    );
    assert.strictEqual(
      buildEventMetaFromDataset({
        eventSource: "task",
        eventTaskId: "task-1",
        eventStart: "bad",
        eventEnd: "2026-01-07T10:00:00Z"
      }),
      null
    );
  });
});
