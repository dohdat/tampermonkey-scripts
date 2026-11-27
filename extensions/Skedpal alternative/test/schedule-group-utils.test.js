import assert from "assert";
import { describe, it } from "mocha";

import { FIVE } from "../src/constants.js";
import {
  buildScheduleGroupDateMap,
  buildScheduleGroupPlacementFn
} from "../src/core/scheduler/schedule-group-utils.js";

describe("schedule group placement utils", () => {
  const groupedTask = {
    id: "t1",
    scheduleGroupId: "group-1",
    scheduleGroupName: "Parents errands",
    scheduleGroupMode: "same-day",
    durationMs: 60 * 60 * 1000
  };
  const todaySlot = {
    start: new Date(2026, 0, 5, 9, 0),
    end: new Date(2026, 0, 5, 10, 0)
  };
  const tomorrowSlot = {
    start: new Date(2026, 0, 6, 9, 0),
    end: new Date(2026, 0, 6, 10, 0)
  };

  function buildDateMapContext({ failingFirst = false } = {}) {
    const calls = [];
    return {
      now: new Date(2026, 0, 5, 8, 0),
      busy: [],
      calls,
      getAvailableSlotsForTask: (slots) => slots,
      applyPlacementsToSlots: (slots) => slots.slice(1),
      placeTaskInSlots: (task, slots) => {
        calls.push({ task, slots });
        if (!slots.length || (failingFirst && slots[0].start.getDate() === FIVE)) {
          return { success: false, placements: [] };
        }
        return {
          success: true,
          placements: [{ start: slots[0].start, end: slots[0].end }]
        };
      }
    };
  }

  it("returns failed placement results without recording a group date", () => {
    const groupDates = new Map();
    const place = buildScheduleGroupPlacementFn(
      () => ({ success: false, placements: [] }),
      groupDates
    );

    const result = place(groupedTask, [todaySlot], new Date(2026, 0, 5, 8, 0));

    assert.strictEqual(result.success, false);
    assert.strictEqual(groupDates.has("group-1"), false);
  });

  it("returns an empty date map when required placement helpers are missing", () => {
    assert.deepStrictEqual(buildScheduleGroupDateMap([groupedTask], [todaySlot]), new Map());
  });

  it("ignores invalid candidate and slot lists while building group date maps", () => {
    const context = buildDateMapContext();

    assert.deepStrictEqual(buildScheduleGroupDateMap(null, null, context), new Map());
  });

  it("skips single-member schedule groups while building group date maps", () => {
    const context = buildDateMapContext();

    assert.deepStrictEqual(buildScheduleGroupDateMap([groupedTask], [todaySlot], context), new Map());
  });

  it("includes sequential task batch members while building group date maps", () => {
    const context = buildDateMapContext();
    const sequentialInfoById = new Map([
      ["t1", { groupId: "parent-1" }],
      ["t2", { groupId: "parent-1" }]
    ]);
    const dateMap = buildScheduleGroupDateMap([
      groupedTask,
      { ...groupedTask, id: "t2" }
    ], [
      todaySlot,
      { ...todaySlot, start: new Date(2026, 0, 5, 10, 0), end: new Date(2026, 0, 5, 11, 0) }
    ], { ...context, sequentialInfoById });

    assert.strictEqual(dateMap.get("group-1"), "2026-01-05");
  });

  it("finds the first date where every same-day group member can fit", () => {
    const context = buildDateMapContext({ failingFirst: true });
    const dateMap = buildScheduleGroupDateMap([
      groupedTask,
      { ...groupedTask, id: "t2" }
    ], [
      todaySlot,
      { ...todaySlot, start: new Date(2026, 0, 5, 10, 0), end: new Date(2026, 0, 5, 11, 0) },
      tomorrowSlot,
      { ...tomorrowSlot, start: new Date(2026, 0, 6, 10, 0), end: new Date(2026, 0, 6, 11, 0) }
    ], context);

    assert.strictEqual(dateMap.get("group-1"), "2026-01-06");
  });

  it("stops trying dates after finding a valid consecutive plan", () => {
    const context = buildDateMapContext();
    const dateMap = buildScheduleGroupDateMap([
      groupedTask,
      { ...groupedTask, id: "t2" }
    ], [
      todaySlot,
      { start: todaySlot.end, end: new Date(2026, 0, 5, 11, 0) },
      tomorrowSlot,
      { start: tomorrowSlot.end, end: new Date(2026, 0, 6, 11, 0) }
    ], context);

    assert.strictEqual(dateMap.get("group-1"), "2026-01-05");
    assert.ok(context.calls.length > 0);
    assert.ok(context.calls.every(({ task }) => task.startFrom.getDate() === todaySlot.start.getDate()));
  });

  it("treats null date constraints as open while planning group placement", () => {
    const context = buildDateMapContext();
    const dateMap = buildScheduleGroupDateMap([
      { ...groupedTask, id: "t1", startFrom: null, deadline: null },
      { ...groupedTask, id: "t2", startFrom: null, deadline: null }
    ], [
      todaySlot,
      { ...todaySlot, start: new Date(2026, 0, 5, 10, 0), end: new Date(2026, 0, 5, 11, 0) }
    ], context);

    assert.strictEqual(dateMap.get("group-1"), "2026-01-05");
  });

  it("falls back to normal slots when preferred group-day slots cannot fit", () => {
    const groupDates = new Map([["group-1", "2026-01-05"]]);
    const calls = [];
    const place = buildScheduleGroupPlacementFn((task, slots) => {
      calls.push(slots);
      if (calls.length === 1) {
        return { success: false, placements: [] };
      }
      return {
        success: true,
        placements: [{ start: tomorrowSlot.start, end: tomorrowSlot.end }]
      };
    }, groupDates);

    const result = place(groupedTask, [todaySlot, tomorrowSlot], new Date(2026, 0, 5, 8, 0));

    assert.strictEqual(result.success, true);
    assert.deepStrictEqual(calls[0], [todaySlot]);
    assert.deepStrictEqual(calls[1], [todaySlot, tomorrowSlot]);
    assert.strictEqual(groupDates.get("group-1"), "2026-01-05");
  });

  it("uses independent placement when a planned group has no feasible common date", () => {
    const groupDates = new Map();
    const calls = [];
    const scheduleGroupPlanKeyByCandidateKey = new Map([["t1", "group-1::2026-01-05::4"]]);
    const place = buildScheduleGroupPlacementFn(
      (task, slots) => {
        calls.push({ task, slots });
        return {
          success: true,
          placements: [{ start: tomorrowSlot.start, end: tomorrowSlot.end }]
        };
      },
      groupDates,
      new Map(),
      { scheduleGroupPlanKeyByCandidateKey }
    );

    const result = place(
      groupedTask,
      [todaySlot, tomorrowSlot],
      new Date(2026, 0, 5, 8, 0)
    );

    assert.strictEqual(result.success, true);
    assert.deepStrictEqual(calls[0].slots, [todaySlot, tomorrowSlot]);
    assert.strictEqual(groupDates.has("group-1::2026-01-05::4"), false);
  });
});
