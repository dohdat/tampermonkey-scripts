import assert from "assert";
import { describe, it } from "mocha";

global.document = {
  querySelectorAll: () => [],
  getElementById: () => null
};

const { getCalendarEventStyles } = await import("../src/ui/calendar-render.js");
const { applyTaskBackgroundStyle } = await import("../src/ui/tasks/task-card-styles.js");
const { state } = await import("../src/ui/state/page-state.js");
const { themeColors } = await import("../src/ui/theme.js");
const { TASK_PRIORITY_COLOR_HEX } = await import("../src/core/constants.js");

describe("calendar event styles", () => {
  it("returns null when no matching timemap color", () => {
    const previousMode = state.settingsCache.taskBackgroundMode;
    state.settingsCache.taskBackgroundMode = "timemap";
    const styles = getCalendarEventStyles({ timeMapId: "tm-1" }, new Map());
    state.settingsCache.taskBackgroundMode = previousMode;
    assert.strictEqual(styles, null);
  });

  it("returns background and colors for timemap events", () => {
    const previousMode = state.settingsCache.taskBackgroundMode;
    state.settingsCache.taskBackgroundMode = "timemap";
    const colors = new Map([["tm-1", "#22c55e"]]);
    const styles = getCalendarEventStyles({ timeMapId: "tm-1" }, colors);
    state.settingsCache.taskBackgroundMode = previousMode;
    assert.deepStrictEqual(styles, {
      backgroundColor: "color-mix(in srgb, #22c55e var(--calendar-event-tint, 12%), var(--color-slate-800))",
      borderColor: "#22c55e"
    });
  });

  it("uses shared priority colors when the background mode is priority", () => {
    const previousMode = state.settingsCache.taskBackgroundMode;
    state.settingsCache.taskBackgroundMode = "priority";
    const styles = getCalendarEventStyles({ priority: 2 }, new Map());
    state.settingsCache.taskBackgroundMode = previousMode;
    assert.deepStrictEqual(styles, {
      backgroundColor: "var(--calendar-priority-2-fill, color-mix(in srgb, rgb(var(--color-priority-2-rgb)) var(--calendar-event-tint, 12%), var(--color-slate-800)))",
      borderColor: "rgb(var(--color-priority-2-rgb))"
    });
  });

  it("keeps background sync priority colors aligned with UI priority backgrounds", () => {
    assert.strictEqual(TASK_PRIORITY_COLOR_HEX[1], themeColors.green500);
    assert.strictEqual(TASK_PRIORITY_COLOR_HEX[2], themeColors.lime400);
    assert.strictEqual(TASK_PRIORITY_COLOR_HEX[3], themeColors.sky400);
    assert.strictEqual(TASK_PRIORITY_COLOR_HEX[4], themeColors.amber400);
    assert.strictEqual(TASK_PRIORITY_COLOR_HEX[5], themeColors.orange500);
  });

  it("uses slate background when the background mode is none", () => {
    const previousMode = state.settingsCache.taskBackgroundMode;
    state.settingsCache.taskBackgroundMode = "none";
    const styles = getCalendarEventStyles({ timeMapId: "tm-1" }, new Map());
    state.settingsCache.taskBackgroundMode = previousMode;
    assert.deepStrictEqual(styles, {
      backgroundColor: `color-mix(in srgb, ${themeColors.slate400} var(--calendar-event-tint, 12%), var(--color-slate-800))`,
      borderColor: themeColors.slate400
    });
  });

  it("uses the calendar task fill on task rows for every background mode", () => {
    const previousMode = state.settingsCache.taskBackgroundMode;
    const timeMapColor = "#22c55e";
    const task = { priority: 3, timeMapIds: ["tm-1"] };
    const event = { priority: 3, timeMapId: "tm-1" };
    try {
      for (const mode of ["priority", "timemap", "none"]) {
        state.settingsCache.taskBackgroundMode = mode;
        const card = { style: {} };
        applyTaskBackgroundStyle(card, task, new Map([["tm-1", { color: timeMapColor }]]));
        const calendar = getCalendarEventStyles(event, new Map([["tm-1", timeMapColor]]));
        assert.strictEqual(card.style.backgroundColor, calendar.backgroundColor, mode);
      }
    } finally {
      state.settingsCache.taskBackgroundMode = previousMode;
    }
  });

  it("assigns consistent styles for external calendar events", () => {
    const styles = getCalendarEventStyles(
      { source: "external", calendarId: "calendar-1", colorHex: "#16a34a" },
      new Map()
    );
    assert.ok(styles);
    assert.strictEqual(styles.backgroundColor, "#16a34a");
    assert.strictEqual(styles.borderColor, "#16a34a");
    assert.strictEqual(styles.foregroundColor, themeColors.black);
  });

  it("uses cached Google calendar colors for external calendar events", () => {
    const previousCache = state.googleCalendarListCache;
    state.googleCalendarListCache = [
      { id: "calendar-green", summary: "Personal", backgroundColor: "#63ca00" }
    ];

    const styles = getCalendarEventStyles(
      { source: "external", calendarId: "calendar-green", colorHex: "#a479b1" },
      new Map()
    );

    state.googleCalendarListCache = previousCache;
    assert.ok(styles);
    assert.strictEqual(styles.backgroundColor, "#63ca00");
    assert.strictEqual(styles.borderColor, "#63ca00");
    assert.strictEqual(styles.foregroundColor, themeColors.black);
  });

  it("prefers a Google event's selected color to its calendar color", () => {
    const previousCache = state.googleCalendarListCache;
    state.googleCalendarListCache = [{ id: "calendar-green", backgroundColor: "#63ca00" }];
    const styles = getCalendarEventStyles({
      source: "external", calendarId: "calendar-green", colorId: "11", colorHex: "#a479b1"
    });
    state.googleCalendarListCache = previousCache;
    assert.strictEqual(styles.backgroundColor, "#dc2127");
    assert.strictEqual(styles.foregroundColor, themeColors.white);
  });

  it("keeps the tint for external event cards in Today", () => {
    const styles = getCalendarEventStyles(
      { source: "external", calendarId: "calendar-1", colorHex: "#16a34a" },
      undefined,
      { tintExternalFill: true }
    );
    assert.strictEqual(styles.backgroundColor, "color-mix(in srgb, #16a34a var(--calendar-event-tint, 12%), var(--color-slate-800))");
    assert.strictEqual(styles.foregroundColor, undefined);
  });

  it("uses a tinted fallback when Google supplies no usable color", () => {
    const styles = getCalendarEventStyles({ source: "external", colorId: "unknown", colorHex: "invalid" });
    assert.match(styles.backgroundColor, /^color-mix\(/);
    assert.strictEqual(styles.foregroundColor, undefined);
  });
});
