import assert from "assert";
import { describe, it } from "mocha";

import {
  applyTimeMapOverridesToSlots,
  applyAvailabilityRulesToSlots,
  normalizeAvailabilityRules,
  normalizeTimeMapOverrides
} from "../src/core/scheduler/availability-utils.js";

import {
  applyPlacementsToSlots,
  buildTaskTimeMapOverrideWindows,
  buildWindows,
  getAvailableSlotsForTask,
  getBlockingBusyForTask,
  removeBlockFromSlots,
  subtractBusy
} from "../src/core/scheduler/slots-utils.js";

function slot(start, end, extras = {}) {
  return { start: new Date(start), end: new Date(end), ...extras };
}

describe("slots utils", () => {
  it("normalizes task availability rules", () => {
    assert.deepStrictEqual(normalizeAvailabilityRules(null), []);
    assert.deepStrictEqual(
      normalizeAvailabilityRules([
        null,
        { days: [6, 0, 6], startTime: "09:00", endTime: "17:00" },
        { days: [], startTime: "09:00", endTime: "17:00" },
        { days: [1], startTime: "18:00", endTime: "09:00" },
        { days: [2], startTime: "24:00", endTime: "25:00" },
        { days: [3], startTime: "22:00", endTime: "24:00" },
        { days: ["bad", 8], startTime: 9, endTime: "10:00" }
      ]),
      [
        { days: [0, 6], startTime: "09:00", endTime: "17:00" },
        { days: [3], startTime: "22:00", endTime: "24:00" }
      ]
    );
  });

  it("intersects slots with task availability rules", () => {
    const free = applyAvailabilityRulesToSlots(
      [
        slot("2026-01-03T06:00:00.000", "2026-01-03T18:00:00.000", {
          timeMapId: "weekends"
        })
      ],
      [{ days: [6], startTime: "09:00", endTime: "17:00" }]
    );

    assert.strictEqual(free.length, 1);
    assert.strictEqual(free[0].start.getHours(), 9);
    assert.strictEqual(free[0].end.getHours(), 17);
    assert.strictEqual(free[0].timeMapId, "weekends");
  });

  it("merges overlapping task availability intersections", () => {
    const free = applyAvailabilityRulesToSlots(
      [
        slot("2026-01-03T06:00:00.000", "2026-01-03T18:00:00.000", {
          timeMapId: "weekends",
          timeMapMode: "regular"
        })
      ],
      [
        { days: [6], startTime: "09:00", endTime: "12:00" },
        { days: [6], startTime: "10:00", endTime: "14:00" }
      ]
    );

    assert.strictEqual(free.length, 1);
    assert.strictEqual(free[0].start.getHours(), 9);
    assert.strictEqual(free[0].end.getHours(), 14);
  });

  it("leaves slots unchanged when availability rules are missing or invalid", () => {
    const slots = [
      slot("2026-01-03T06:00:00.000", "2026-01-03T12:00:00.000", { timeMapId: "tm-1" }),
      null
    ];

    assert.strictEqual(applyAvailabilityRulesToSlots(slots, []), slots);
    assert.deepStrictEqual(
      applyAvailabilityRulesToSlots(slots, [{ days: [6], startTime: "18:00", endTime: "09:00" }]),
      slots
    );
  });

  it("builds windows from timemap rules and clamps active windows to now", () => {
    const now = new Date(2026, 0, 5, 10, 30, 0, 0);
    const horizonEnd = new Date(2026, 0, 6, 11, 0, 0, 0);
    const windows = buildWindows(
      [
        {
          id: "tm-1",
          rules: [{ day: 1, startTime: "10:00", endTime: "12:00" }]
        }
      ],
      now,
      horizonEnd
    );
    assert.strictEqual(windows.length, 1);
    assert.strictEqual(windows[0].timeMapId, "tm-1");
    assert.strictEqual(windows[0].timeMapMode, "regular");
    assert.strictEqual(windows[0].start.getTime(), now.getTime());
    assert.strictEqual(windows[0].end.getHours(), 12);
    assert.strictEqual(windows[0].end.getMinutes(), 0);
  });

  it("builds windows from legacy days/start/end fields", () => {
    const now = new Date(2026, 0, 5, 8, 0, 0, 0);
    const horizonEnd = new Date(2026, 0, 5, 23, 0, 0, 0);
    const windows = buildWindows(
      [
        {
          id: "tm-2",
          days: [1],
          startTime: "09:00",
          endTime: "10:00"
        }
      ],
      now,
      horizonEnd
    );
    assert.strictEqual(windows.length, 1);
    assert.strictEqual(windows[0].timeMapMode, "regular");
    assert.strictEqual(windows[0].start.getHours(), 9);
    assert.strictEqual(windows[0].start.getMinutes(), 0);
    assert.strictEqual(windows[0].end.getHours(), 10);
    assert.strictEqual(windows[0].end.getMinutes(), 0);
  });

  it("skips holiday windows only for opted-in TimeMaps", () => {
    const now = new Date(2026, 0, 5, 8, 0, 0, 0);
    const horizonEnd = new Date(2026, 0, 5, 23, 0, 0, 0);
    const windows = buildWindows(
      [
        {
          id: "work",
          skipHolidays: true,
          rules: [{ day: 1, startTime: "09:00", endTime: "10:00" }]
        },
        {
          id: "personal",
          rules: [{ day: 1, startTime: "10:00", endTime: "11:00" }]
        }
      ],
      now,
      horizonEnd,
      { holidayDates: ["2026-01-05"] }
    );

    assert.deepStrictEqual(windows.map((window) => window.timeMapId), ["personal"]);
  });

  it("donates skipped holiday windows to fallback TimeMaps", () => {
    const now = new Date(2026, 0, 5, 8, 0, 0, 0);
    const horizonEnd = new Date(2026, 0, 5, 23, 0, 0, 0);
    const windows = buildWindows(
      [
        {
          id: "work",
          skipHolidays: true,
          holidayFallbackTimeMapIds: ["personal", "errands"],
          rules: [{ day: 1, startTime: "09:00", endTime: "17:00" }]
        }
      ],
      now,
      horizonEnd,
      { holidayDates: ["2026-01-05"] }
    );

    assert.strictEqual(windows.length, 2);
    assert.deepStrictEqual(windows.map((window) => window.timeMapId), ["personal", "errands"]);
    windows.forEach((window) => {
      assert.strictEqual(window.start.getHours(), 9);
      assert.strictEqual(window.end.getHours(), 17);
    });
  });

  it("builds task-owned TimeMap override windows", () => {
    const now = new Date(2026, 0, 4, 8, 0, 0, 0);
    const horizonEnd = new Date(2026, 0, 4, 23, 0, 0, 0);
    const windows = buildTaskTimeMapOverrideWindows(
      [
        {
          id: "task-1",
          timeMapOverrides: {
            "tm-1": { rules: [{ day: 0, startTime: "12:00", endTime: "21:00" }] },
            "tm-links": {
              contentOnly: true,
              rules: [{ day: 0, startTime: "12:00", endTime: "21:00", linkOverride: "https://range.example" }]
            }
          }
        }
      ],
      now,
      horizonEnd
    );

    assert.strictEqual(windows.length, 1);
    assert.strictEqual(windows[0].taskOverrideOwnerId, "task-1");
    assert.strictEqual(windows[0].timeMapId, "tm-1");
    assert.strictEqual(windows[0].start.getHours(), 12);
    assert.strictEqual(windows[0].end.getHours(), 21);
  });

  it("applies source TimeMap holiday rules to task override windows", () => {
    const now = new Date(2026, 0, 4, 8, 0, 0, 0);
    const horizonEnd = new Date(2026, 0, 4, 23, 0, 0, 0);
    const windows = buildTaskTimeMapOverrideWindows(
      [
        {
          id: "task-1",
          timeMapOverrides: {
            "tm-1": { rules: [{ day: 0, startTime: "12:00", endTime: "21:00" }] },
            "tm-2": { rules: [{ day: 0, startTime: "13:00", endTime: "14:00" }] }
          }
        }
      ],
      [
        { id: "tm-1", skipHolidays: true },
        { id: "tm-2", skipHolidays: false }
      ],
      now,
      horizonEnd,
      { holidayDates: ["2026-01-04"] }
    );

    assert.strictEqual(windows.length, 1);
    assert.strictEqual(windows[0].timeMapId, "tm-2");
  });

  it("preserves fallback rule modes when building windows", () => {
    const now = new Date(2026, 0, 5, 8, 0, 0, 0);
    const horizonEnd = new Date(2026, 0, 5, 23, 0, 0, 0);
    const windows = buildWindows(
      [
        {
          id: "tm-fallback",
          rules: [{ day: 1, startTime: "10:00", endTime: "11:00", mode: "fallback" }]
        }
      ],
      now,
      horizonEnd
    );

    assert.strictEqual(windows.length, 1);
    assert.strictEqual(windows[0].timeMapMode, "fallback");
  });

  it("removes busy blocks from slots and keeps remaining fragments sorted", () => {
    const free = removeBlockFromSlots(
      [slot("2026-01-05T09:00:00.000Z", "2026-01-05T12:00:00.000Z")],
      slot("2026-01-05T10:00:00.000Z", "2026-01-05T11:00:00.000Z")
    );
    assert.strictEqual(free.length, 2);
    assert.strictEqual(free[0].start.toISOString(), "2026-01-05T09:00:00.000Z");
    assert.strictEqual(free[0].end.toISOString(), "2026-01-05T10:00:00.000Z");
    assert.strictEqual(free[1].start.toISOString(), "2026-01-05T11:00:00.000Z");
    assert.strictEqual(free[1].end.toISOString(), "2026-01-05T12:00:00.000Z");
  });

  it("keeps removal output sorted when the input slots are unsorted", () => {
    const free = removeBlockFromSlots(
      [
        slot("2026-01-05T13:00:00.000Z", "2026-01-05T14:00:00.000Z"),
        slot("2026-01-05T09:00:00.000Z", "2026-01-05T10:00:00.000Z")
      ],
      slot("2026-01-05T09:30:00.000Z", "2026-01-05T13:30:00.000Z")
    );

    assert.deepStrictEqual(
      free.map((entry) => [entry.start.toISOString(), entry.end.toISOString()]),
      [
        ["2026-01-05T09:00:00.000Z", "2026-01-05T09:30:00.000Z"],
        ["2026-01-05T13:30:00.000Z", "2026-01-05T14:00:00.000Z"]
      ]
    );
  });

  it("uses the sorted removal path without scanning unaffected later slots", () => {
    const free = removeBlockFromSlots(
      [
        slot("2026-01-05T09:00:00.000Z", "2026-01-05T10:00:00.000Z"),
        slot("2026-01-05T11:00:00.000Z", "2026-01-05T12:00:00.000Z"),
        slot("2026-01-05T13:00:00.000Z", "2026-01-05T14:00:00.000Z")
      ],
      slot("2026-01-05T09:15:00.000Z", "2026-01-05T09:30:00.000Z"),
      { sorted: true }
    );

    assert.deepStrictEqual(
      free.map((entry) => [entry.start.toISOString(), entry.end.toISOString()]),
      [
        ["2026-01-05T09:00:00.000Z", "2026-01-05T09:15:00.000Z"],
        ["2026-01-05T09:30:00.000Z", "2026-01-05T10:00:00.000Z"],
        ["2026-01-05T11:00:00.000Z", "2026-01-05T12:00:00.000Z"],
        ["2026-01-05T13:00:00.000Z", "2026-01-05T14:00:00.000Z"]
      ]
    );
  });

  it("subtracts multiple busy blocks across windows", () => {
    const free = subtractBusy(
      [slot("2026-01-05T09:00:00.000Z", "2026-01-05T12:00:00.000Z")],
      [
        slot("2026-01-05T09:30:00.000Z", "2026-01-05T10:00:00.000Z"),
        slot("2026-01-05T11:00:00.000Z", "2026-01-05T11:30:00.000Z")
      ]
    );
    assert.deepStrictEqual(
      free.map((entry) => [entry.start.toISOString(), entry.end.toISOString()]),
      [
        ["2026-01-05T09:00:00.000Z", "2026-01-05T09:30:00.000Z"],
        ["2026-01-05T10:00:00.000Z", "2026-01-05T11:00:00.000Z"],
        ["2026-01-05T11:30:00.000Z", "2026-01-05T12:00:00.000Z"]
      ]
    );
  });

  it("preserves touching TimeMap windows at an exact busy boundary", () => {
    const first = slot("1969-12-31T23:00:00.000Z", "1970-01-01T00:00:00.000Z", { timeMapId: "first" });
    const second = slot("1970-01-01T00:00:00.000Z", "1970-01-01T01:00:00.000Z", { timeMapId: "second" });
    const third = slot("1970-01-01T01:00:00.000Z", "1970-01-01T02:00:00.000Z", { timeMapId: "third" });
    assert.deepStrictEqual(subtractBusy([third, first, second], [second]), [first, third]);
    assert.deepStrictEqual(removeBlockFromSlots([second, first, third], third), [first, second]);
  });

  it("filters blocking busy entries by allowed external calendars", () => {
    const busy = [
      slot("2026-01-05T09:00:00.000Z", "2026-01-05T10:00:00.000Z", { calendarId: "allowed" }),
      slot("2026-01-05T10:00:00.000Z", "2026-01-05T11:00:00.000Z", { calendarId: "blocked" }),
      slot("2026-01-05T11:00:00.000Z", "2026-01-05T12:00:00.000Z", {})
    ];
    const filtered = getBlockingBusyForTask(busy, { externalCalendarIds: ["allowed"] });
    assert.strictEqual(filtered.length, 2);
    assert.ok(filtered.some((entry) => entry.calendarId === "blocked"));
    assert.ok(filtered.some((entry) => !entry.calendarId));
  });

  it("returns original slots when no blocking busy exists for task", () => {
    const slots = [slot("2026-01-05T09:00:00.000Z", "2026-01-05T10:00:00.000Z")];
    const free = getAvailableSlotsForTask(
      slots,
      [slot("2026-01-05T09:00:00.000Z", "2026-01-05T09:15:00.000Z", { calendarId: "allowed" })],
      { externalCalendarIds: ["allowed"] }
    );
    assert.strictEqual(free, slots);
  });

  it("applies task availability rules even when no busy blocks apply", () => {
    const slots = [
      slot("2026-01-03T06:00:00.000", "2026-01-03T12:00:00.000", { timeMapId: "tm-1" })
    ];
    const free = getAvailableSlotsForTask(
      slots,
      [],
      {
        externalCalendarIds: [],
        availabilityRules: [{ days: [6], startTime: "09:00", endTime: "12:00" }]
      }
    );

    assert.notStrictEqual(free, slots);
    assert.strictEqual(free[0].start.getHours(), 9);
    assert.strictEqual(free[0].end.getHours(), 12);
  });

  it("applies task TimeMap overrides only to matching TimeMap slots", () => {
    const slots = [
      slot("2026-01-03T06:00:00.000", "2026-01-03T12:00:00.000", { timeMapId: "tm-1" }),
      slot("2026-01-03T06:00:00.000", "2026-01-03T12:00:00.000", { timeMapId: "tm-2" })
    ];
    const free = getAvailableSlotsForTask(slots, [], {
      timeMapOverrides: {
        "tm-1": { rules: [{ day: 6, startTime: "09:00", endTime: "11:00" }] }
      }
    });
    assert.deepStrictEqual(
      free.map((entry) => [entry.timeMapId, entry.start.getHours(), entry.end.getHours()]),
      [["tm-2", 6, 12], ["tm-1", 9, 11]]
    );
  });

  it("subtracts overlapping unsorted busy blocks without repeatedly splitting slots", () => {
    const free = subtractBusy(
      [
        slot("2026-01-05T13:00:00.000Z", "2026-01-05T16:00:00.000Z", { timeMapId: "pm" }),
        slot("2026-01-05T09:00:00.000Z", "2026-01-05T12:00:00.000Z", { timeMapId: "am" })
      ],
      [
        slot("2026-01-05T10:30:00.000Z", "2026-01-05T11:30:00.000Z"),
        slot("2026-01-05T09:30:00.000Z", "2026-01-05T10:45:00.000Z"),
        slot("2026-01-05T14:00:00.000Z", "2026-01-05T15:00:00.000Z")
      ]
    );

    assert.deepStrictEqual(
      free.map((entry) => [entry.start.toISOString(), entry.end.toISOString(), entry.timeMapId]),
      [
        ["2026-01-05T09:00:00.000Z", "2026-01-05T09:30:00.000Z", "am"],
        ["2026-01-05T11:30:00.000Z", "2026-01-05T12:00:00.000Z", "am"],
        ["2026-01-05T13:00:00.000Z", "2026-01-05T14:00:00.000Z", "pm"],
        ["2026-01-05T15:00:00.000Z", "2026-01-05T16:00:00.000Z", "pm"]
      ]
    );
  });

  it("uses owned TimeMap override windows instead of intersecting global slots", () => {
    const slots = [
      slot("2026-01-04T17:00:00.000", "2026-01-04T23:00:00.000", { timeMapId: "tm-1" }),
      slot("2026-01-04T12:00:00.000", "2026-01-04T21:00:00.000", {
        timeMapId: "tm-1",
        taskOverrideOwnerId: "task-1"
      })
    ];
    const free = getAvailableSlotsForTask(slots, [], {
      id: "task-1",
      timeMapOverrides: {
        "tm-1": { rules: [{ day: 0, startTime: "12:00", endTime: "21:00" }] }
      }
    });

    assert.strictEqual(free.length, 1);
    assert.strictEqual(free[0].start.getHours(), 12);
    assert.strictEqual(free[0].end.getHours(), 21);
  });

  it("hides task-owned TimeMap override windows from other tasks", () => {
    const slots = [
      slot("2026-01-04T17:00:00.000", "2026-01-04T23:00:00.000", { timeMapId: "tm-1" }),
      slot("2026-01-04T12:00:00.000", "2026-01-04T21:00:00.000", {
        timeMapId: "tm-1",
        taskOverrideOwnerId: "task-1"
      })
    ];
    const free = getAvailableSlotsForTask(slots, [], { id: "task-2" });

    assert.strictEqual(free.length, 1);
    assert.strictEqual(free[0].start.getHours(), 17);
    assert.strictEqual(free[0].end.getHours(), 23);
  });

  it("normalizes and applies direct TimeMap override slots", () => {
    assert.deepStrictEqual(
      normalizeTimeMapOverrides({
        "tm-1": {
          rules: [
            { day: "6", startTime: "09:00", endTime: "18:00" },
            { day: 8, startTime: "09:00", endTime: "18:00" }
          ]
        }
      }),
      { "tm-1": { rules: [{ day: 6, startTime: "09:00", endTime: "18:00" }] } }
    );
    const constrained = applyTimeMapOverridesToSlots(
      [slot("2026-01-03T07:00:00.000", "2026-01-03T22:00:00.000", { timeMapId: "tm-1" })],
      { "tm-1": { rules: [{ day: 6, startTime: "09:00", endTime: "18:00" }] } }
    );
    assert.deepStrictEqual([constrained[0].start.getHours(), constrained[0].end.getHours()], [9, 18]);
  });

  it("preserves and applies task TimeMap overrides ending at midnight", () => {
    const overrides = normalizeTimeMapOverrides({
      "tm-1": { rules: [{ day: 6, startTime: "22:00", endTime: "24:00" }] }
    });
    assert.deepStrictEqual(overrides, {
      "tm-1": { rules: [{ day: 6, startTime: "22:00", endTime: "24:00" }] }
    });

    const constrained = applyTimeMapOverridesToSlots(
      [slot("2026-01-03T00:00:00.000", "2026-01-04T00:00:00.000", { timeMapId: "tm-1" })],
      overrides
    );
    assert.deepStrictEqual(
      [constrained[0].start.getHours(), constrained[0].end.getHours(), constrained[0].end.getDate()],
      [22, 0, 4]
    );
  });

  it("keeps display-only rules out of availability constraints", () => {
    const baseSlot = slot("2026-01-03T07:00:00", "2026-01-03T22:00:00", { timeMapId: "tm-1" });
    const timeMapOverrides = {
      "tm-1": {
        contentOnly: true,
        rules: [{ day: 6, startTime: "09:00", endTime: "18:00", linkOverride: "" }]
      }
    };

    assert.deepStrictEqual(normalizeTimeMapOverrides(timeMapOverrides), timeMapOverrides);
    assert.deepStrictEqual(getAvailableSlotsForTask([baseSlot], [], { id: "task", timeMapOverrides }), [baseSlot]);
  });

  it("merges overlapping rules for each override slot before interleaving other TimeMaps", () => {
    const overrideSlot = slot("2026-01-03T08:00:00", "2026-01-03T13:00:00", { timeMapId: "tm-1" });
    const otherSlot = slot("2026-01-03T09:30:00", "2026-01-03T10:30:00", { timeMapId: "tm-2" });
    const constrained = applyTimeMapOverridesToSlots([overrideSlot, otherSlot], {
      "tm-1": { rules: [
        { day: 6, startTime: "09:00", endTime: "11:00" },
        { day: 6, startTime: "10:00", endTime: "12:00" }
      ] }
    });

    assert.deepStrictEqual(constrained, [
      slot("2026-01-03T09:00:00", "2026-01-03T12:00:00", { timeMapId: "tm-1" }),
      otherSlot
    ]);
  });

  it("applies placement removals cumulatively", () => {
    const slots = [slot("2026-01-05T09:00:00.000Z", "2026-01-05T12:00:00.000Z")];
    const next = applyPlacementsToSlots(slots, [
      slot("2026-01-05T09:30:00.000Z", "2026-01-05T10:00:00.000Z"),
      slot("2026-01-05T11:00:00.000Z", "2026-01-05T11:30:00.000Z")
    ]);
    assert.deepStrictEqual(
      next.map((entry) => [entry.start.toISOString(), entry.end.toISOString()]),
      [
        ["2026-01-05T09:00:00.000Z", "2026-01-05T09:30:00.000Z"],
        ["2026-01-05T10:00:00.000Z", "2026-01-05T11:00:00.000Z"],
        ["2026-01-05T11:30:00.000Z", "2026-01-05T12:00:00.000Z"]
      ]
    );
  });

  it("applies overlapping placements in one pass", () => {
    const next = applyPlacementsToSlots(
      [slot("2026-01-05T09:00:00.000Z", "2026-01-05T12:00:00.000Z")],
      [
        slot("2026-01-05T10:00:00.000Z", "2026-01-05T11:00:00.000Z"),
        slot("2026-01-05T10:30:00.000Z", "2026-01-05T11:30:00.000Z")
      ]
    );

    assert.deepStrictEqual(
      next.map((entry) => [entry.start.toISOString(), entry.end.toISOString()]),
      [
        ["2026-01-05T09:00:00.000Z", "2026-01-05T10:00:00.000Z"],
        ["2026-01-05T11:30:00.000Z", "2026-01-05T12:00:00.000Z"]
      ]
    );
  });
});
