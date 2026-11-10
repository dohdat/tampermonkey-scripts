import assert from "assert";
import { describe, it } from "mocha";

global.document = {
  querySelectorAll: () => [],
  getElementById: () => null
};

const {
  buildDayEventLayout,
  getEventsOverlappingCalendarDay,
  getCalendarItemHorizontalLayout,
  getCalendarItemRightExpression
} = await import("../src/ui/calendar-layout.js");

function buildEvent(id, startIso, endIso) {
  return {
    taskId: id,
    title: `Task ${id}`,
    start: new Date(startIso),
    end: new Date(endIso),
    timeMapId: "tm-1",
    occurrenceId: `occ-${id}`,
    instanceIndex: 0
  };
}

describe("calendar overlap layout", () => {
  it("splits overlapping events into columns", () => {
    const day = new Date(2026, 0, 6, 0, 0, 0);
    const events = [
      buildEvent("a", "2026-01-06T12:00:00.000Z", "2026-01-06T13:00:00.000Z"),
      buildEvent("b", "2026-01-06T12:00:00.000Z", "2026-01-06T13:00:00.000Z"),
      buildEvent("c", "2026-01-06T12:00:00.000Z", "2026-01-06T13:00:00.000Z")
    ];

    const layout = buildDayEventLayout(events, day);
    const columns = new Set(layout.map((item) => item.columnIndex));
    const columnCounts = new Set(layout.map((item) => item.columnCount));

    assert.strictEqual(layout.length, 3);
    assert.strictEqual(columns.size, 3);
    assert.deepStrictEqual(Array.from(columnCounts), [3]);
  });

  it("keeps separate columns for non-overlapping events", () => {
    const day = new Date(2026, 0, 6, 0, 0, 0);
    const events = [
      buildEvent("a", "2026-01-06T08:00:00.000Z", "2026-01-06T09:00:00.000Z"),
      buildEvent("b", "2026-01-06T10:00:00.000Z", "2026-01-06T11:00:00.000Z")
    ];

    const layout = buildDayEventLayout(events, day);
    const columnCounts = new Set(layout.map((item) => item.columnCount));

    assert.strictEqual(layout.length, 2);
    assert.deepStrictEqual(Array.from(columnCounts), [1]);
  });

  it("renders overnight events in each day they overlap", () => {
    const overnight = buildEvent("overnight", "2026-01-06T20:30:00", "2026-01-07T00:30:00");
    const firstDay = new Date(2026, 0, 6, 0, 0, 0);
    const secondDay = new Date(2026, 0, 7, 0, 0, 0);

    const firstDayLayout = buildDayEventLayout(
      getEventsOverlappingCalendarDay([overnight], firstDay),
      firstDay
    );
    const secondDayLayout = buildDayEventLayout(
      getEventsOverlappingCalendarDay([overnight], secondDay),
      secondDay
    );

    assert.strictEqual(firstDayLayout.length, 1);
    assert.strictEqual(firstDayLayout[0].startMinutes, 20 * 60 + 30);
    assert.strictEqual(firstDayLayout[0].endMinutes, 24 * 60);
    assert.strictEqual(secondDayLayout.length, 1);
    assert.strictEqual(secondDayLayout[0].startMinutes, 0);
    assert.strictEqual(secondDayLayout[0].endMinutes, 30);
  });

  it("keeps overlapped cards aligned to the same outer edge as single cards", () => {
    const single = getCalendarItemHorizontalLayout({ columnCount: 1, columnIndex: 0 });
    const firstOverlap = getCalendarItemHorizontalLayout({ columnCount: 2, columnIndex: 0 });
    const secondOverlap = getCalendarItemHorizontalLayout({ columnCount: 2, columnIndex: 1 });

    assert.strictEqual(firstOverlap.left, single.left);
    assert.strictEqual(firstOverlap.left, "8px");
    assert.strictEqual(firstOverlap.width, "calc((100% - 16px - 2px) / 2)");
    assert.strictEqual(secondOverlap.left, "calc(8px + 1 * ((100% - 16px - 2px) / 2) + 2px)");
    assert.strictEqual(
      getCalendarItemRightExpression({ columnCount: 2, columnIndex: 1 }),
      "calc(8px + 2 * ((100% - 16px - 2px) / 2) + 2px)"
    );
  });

  it("uses stable fallback geometry for incomplete layout items", () => {
    assert.deepStrictEqual(getCalendarItemHorizontalLayout(null), {
      left: "8px",
      right: "8px",
      width: ""
    });
    assert.strictEqual(
      getCalendarItemHorizontalLayout({ columnCount: 2, columnIndex: -1 }).left,
      "8px"
    );
    assert.strictEqual(
      getCalendarItemRightExpression({ columnCount: 1, columnIndex: 0 }),
      "calc(100% - 8px)"
    );
    assert.strictEqual(
      getCalendarItemRightExpression({ columnCount: 2 }),
      "calc(8px + 1 * ((100% - 16px - 2px) / 2) + 0px)"
    );
  });
});
