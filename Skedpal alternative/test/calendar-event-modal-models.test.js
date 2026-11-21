import assert from "assert";
import { beforeEach, describe, it } from "mocha";

describe("calendar event modal models", () => {
  let buildExternalCalendarEventModalModel = null;
  let buildRepeatOccurrenceCompletionIso = null;
  let buildTaskCalendarEventModalModel = null;
  let resolveTaskDeferValue = null;
  let resolveCalendarEventRootParentTask = null;
  let resolveCalendarEventZoomTargetTask = null;
  let resolveExternalCalendarEventLink = null;

  beforeEach(async () => {
    global.document = {
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => []
    };

    ({
      buildExternalCalendarEventModalModel,
      buildRepeatOccurrenceCompletionIso,
      buildTaskCalendarEventModalModel,
      resolveTaskDeferValue,
      resolveCalendarEventRootParentTask,
      resolveCalendarEventZoomTargetTask,
      resolveExternalCalendarEventLink
    } = await import("../src/ui/calendar-event-modal-models.js"));
  });

  it("builds task modal fields with sensible defaults", () => {
    const model = buildTaskCalendarEventModalModel(
      {
        title: "",
        completed: true,
        startFrom: "2026-04-20T12:30:00.000Z"
      },
      {},
      new Date("2026-04-10T12:00:00.000Z")
    );

    assert.strictEqual(model.title, "Untitled task");
    assert.strictEqual(model.timing, null);
    assert.strictEqual(model.completeChecked, true);
    assert.strictEqual(model.deferValue, "2026-04-20");
  });

  it("does not preselect stale defer dates before today", () => {
    const model = buildTaskCalendarEventModalModel(
      {
        title: "Task",
        startFrom: "2026-04-10T12:30:00.000Z"
      },
      {},
      new Date("2026-05-13T12:00:00.000Z")
    );

    assert.strictEqual(model.deferValue, "");
  });

  it("uses enabled Notes checklist items in the task modal title", () => {
    const model = buildTaskCalendarEventModalModel(
      {
        title: "Prep",
        checklistTitleEnabled: true,
        notes: "<ul><li>[ ] Milk</li><li>[x] Prune juice</li></ul>"
      },
      {}
    );

    assert.strictEqual(model.title, "Prep: Milk, Prune juice");
  });

  it("keeps today's and future defer dates available", () => {
    const now = new Date("2026-05-13T12:00:00.000Z");

    assert.strictEqual(
      resolveTaskDeferValue({ startFrom: "2026-05-13T07:00:00.000Z" }, now),
      "2026-05-13"
    );
    assert.strictEqual(
      resolveTaskDeferValue({ startFrom: "2026-05-18T07:00:00.000Z" }, now),
      "2026-05-18"
    );
  });

  it("builds external modal fields from cleaned event titles", () => {
    const model = buildExternalCalendarEventModalModel({
      title: "External meeting https://zoom.us/j/123",
      start: new Date(2026, 3, 20, 9, 0, 0),
      end: new Date(2026, 3, 20, 10, 0, 0)
    });

    assert.strictEqual(model.title, "External meeting");
    assert.match(model.timing.range, /9:00.*10:00/);
    assert.match(model.timing.date, /20/);
    assert.strictEqual(model.timing.duration, "1h");
  });

  it("shows inclusive dates for all-day events", () => {
    const start = new Date(2026, 10, 20);
    const end = new Date(2026, 10, 22);
    const model = buildExternalCalendarEventModalModel({ start, end, allDay: true });

    assert.strictEqual(model.timing.range, "All day");
    assert.match(model.timing.date, /20.*21/);
    assert.strictEqual(model.timing.duration, "");
  });

  it("keeps both dates visible for overnight events", () => {
    const start = new Date(2026, 10, 20, 23, 30);
    const end = new Date(2026, 10, 21, 1);
    const model = buildExternalCalendarEventModalModel({ start, end });

    assert.match(model.timing.range, /20.*21/);
    assert.strictEqual(model.timing.duration, "1h 30m");
    assert.strictEqual(model.timing.date, "");
  });

  it("resolves the zoom target to a parent task when present", () => {
    const parent = { id: "parent-1" };
    const child = { id: "child-1", subtaskParentId: "parent-1" };

    assert.strictEqual(resolveCalendarEventZoomTargetTask(child, [parent]), parent);
    assert.strictEqual(resolveCalendarEventZoomTargetTask(child, []), child);
    assert.strictEqual(resolveCalendarEventZoomTargetTask(null, []), null);
  });

  it("resolves the root parent task for nested subtasks", () => {
    const root = { id: "root-1", title: "Root task" };
    const parent = { id: "parent-1", title: "Parent task", subtaskParentId: "root-1" };
    const child = { id: "child-1", title: "Child task", subtaskParentId: "parent-1" };

    assert.strictEqual(resolveCalendarEventRootParentTask(child, [root, parent]), root);
    assert.strictEqual(resolveCalendarEventRootParentTask(parent, [root]), root);
    assert.strictEqual(resolveCalendarEventRootParentTask(root, [parent, child]), null);
  });

  it("builds repeat completion timestamps at end of day only for repeating tasks", () => {
    const eventMeta = {
      start: new Date("2026-04-20T09:15:00.000Z")
    };

    const repeatIso = buildRepeatOccurrenceCompletionIso(
      { repeat: { type: "custom", unit: "day" } },
      eventMeta
    );
    const expected = new Date(eventMeta.start);
    expected.setHours(23, 59, 59, 999);

    assert.strictEqual(repeatIso, expected.toISOString());
    assert.strictEqual(
      buildRepeatOccurrenceCompletionIso({ repeat: { type: "none" } }, eventMeta),
      ""
    );
    assert.strictEqual(buildRepeatOccurrenceCompletionIso({}, null), "");
  });

  it("uses the selected scheduled day for completion-based daily repeats", () => {
    const eventMeta = {
      start: new Date("2026-05-25T16:15:00.000Z")
    };
    const completedAt = new Date("2026-05-23T18:56:00.000Z");
    const expected = new Date(eventMeta.start);
    expected.setHours(23, 59, 59, 999);

    assert.strictEqual(
      buildRepeatOccurrenceCompletionIso(
        { repeat: { type: "custom", unit: "day", interval: 2, dayMode: "completion" } },
        eventMeta,
        completedAt
      ),
      expected.toISOString()
    );
  });

  it("resolves direct and fallback external event links", () => {
    assert.strictEqual(
      resolveExternalCalendarEventLink(
        { link: "https://calendar.google.com/direct" },
        { dataset: { eventId: "ignored" } }
      ),
      "https://calendar.google.com/direct"
    );
    assert.strictEqual(
      resolveExternalCalendarEventLink(
        {},
        { dataset: { eventExternalId: "abc123" } }
      ),
      "https://calendar.google.com/calendar/u/0/r/eventedit/abc123"
    );
    assert.strictEqual(resolveExternalCalendarEventLink({}, { dataset: {} }), "");
  });
});
