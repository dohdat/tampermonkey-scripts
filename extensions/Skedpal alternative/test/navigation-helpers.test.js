import assert from "assert";
import { describe, it } from "mocha";

const {
  getActiveViewId,
  prepareViewStateForNavigation,
  resolveCalendarAnchorDate,
  resolveCalendarEntryAnimation,
  resolveZoomHistoryMode,
  shouldDockCalendarSidebarToggle,
  shouldHideCalendarDuringViewSwitch,
  shouldResetCalendarRuntimeForLayoutChange,
  shouldReplayViewAnimation,
  shouldResetScroll
} = await import("../src/ui/navigation-helpers.js");
const { state } = await import("../src/ui/state/page-state.js");

class FakeElement {
  constructor(id = "", hidden = false) {
    this.id = id;
    this._classSet = new Set(hidden ? ["hidden"] : []);
    this.classList = {
      contains: (name) => this._classSet.has(name)
    };
  }
}

describe("navigation helpers", () => {
  it("detects the active view id", () => {
    const views = [new FakeElement("calendar", true), new FakeElement("tasks", false)];
    assert.strictEqual(getActiveViewId(views), "tasks");
  });

  it("returns empty when no views are active", () => {
    const views = [new FakeElement("calendar", true), new FakeElement("tasks", true)];
    assert.strictEqual(getActiveViewId(views), "");
  });

  it("identifies when scroll should reset", () => {
    assert.strictEqual(shouldResetScroll("calendar", "tasks"), true);
    assert.strictEqual(shouldResetScroll("tasks", "calendar"), false);
  });

  it("replays view animation when the target stayed visible across a top-level switch", () => {
    assert.strictEqual(shouldReplayViewAnimation("tasks", "calendar", true, true), false);
    assert.strictEqual(shouldReplayViewAnimation("report", "calendar", true, true), true);
    assert.strictEqual(shouldReplayViewAnimation("calendar", "tasks", false, true), false);
    assert.strictEqual(shouldReplayViewAnimation("tasks", "tasks", true, true), false);
    assert.strictEqual(shouldReplayViewAnimation("tasks", "calendar", true, false), false);
  });

  it("uses a dedicated fade when moving from zoomed tasks to calendar", () => {
    assert.strictEqual(resolveCalendarEntryAnimation("tasks", "calendar", true), "calendar-from-zoom");
    assert.strictEqual(resolveCalendarEntryAnimation("tasks", "calendar", false), "none");
    assert.strictEqual(resolveCalendarEntryAnimation("report", "calendar", true), null);
    assert.strictEqual(resolveCalendarEntryAnimation("calendar", "tasks", false), null);
  });

  it("keeps the split calendar visible while promoting it to standalone calendar", () => {
    assert.strictEqual(
      shouldHideCalendarDuringViewSwitch("tasks", "calendar", false, true, true),
      false
    );
    assert.strictEqual(
      shouldHideCalendarDuringViewSwitch("tasks", "calendar", false, true, false),
      true
    );
    assert.strictEqual(
      shouldHideCalendarDuringViewSwitch("tasks", "calendar", true, true),
      false
    );
    assert.strictEqual(
      shouldHideCalendarDuringViewSwitch("calendar", "calendar", false, true),
      false
    );
    assert.strictEqual(
      shouldHideCalendarDuringViewSwitch("tasks", "calendar", false, false),
      false
    );
  });

  it("reuses calendar runtime when promoting split calendar to standalone view", () => {
    assert.strictEqual(
      shouldResetCalendarRuntimeForLayoutChange("tasks", "calendar", true, false, true),
      false
    );
  });

  it("resets the calendar runtime for other split layout changes", () => {
    assert.strictEqual(
      shouldResetCalendarRuntimeForLayoutChange("calendar", "tasks", false, true, true),
      true
    );
    assert.strictEqual(
      shouldResetCalendarRuntimeForLayoutChange("calendar", "calendar", false, false, true),
      false
    );
    assert.strictEqual(
      shouldResetCalendarRuntimeForLayoutChange("report", "settings", false, true, false),
      false
    );
  });

  it("retains the split calendar while visiting auxiliary workspaces", () => {
    for (const workspace of ["report", "settings", "notifications"]) {
      assert.strictEqual(
        shouldResetCalendarRuntimeForLayoutChange("tasks", workspace, true, false, true),
        false
      );
      assert.strictEqual(
        shouldResetCalendarRuntimeForLayoutChange(workspace, "tasks", false, true, false),
        false
      );
    }
  });

  it("resolves anchor dates for split calendar navigation", () => {
    const fixed = new Date(2026, 0, 14);
    assert.strictEqual(
      resolveCalendarAnchorDate(fixed, "tasks", true, "calendar"),
      fixed
    );
    const resolved = resolveCalendarAnchorDate(null, "tasks", true, "calendar");
    const now = new Date();
    assert.strictEqual(resolved.getFullYear(), now.getFullYear());
    assert.strictEqual(resolved.getMonth(), now.getMonth());
    assert.strictEqual(resolved.getDate(), now.getDate());
    assert.strictEqual(resolveCalendarAnchorDate(null, "tasks", true, "tasks"), null);
  });

  it("replaces the zoom URL update after cross-view jumps", () => {
    assert.strictEqual(resolveZoomHistoryMode("calendar", true, "push"), "replace");
    assert.strictEqual(resolveZoomHistoryMode("settings", true, "push"), "replace");
    assert.strictEqual(resolveZoomHistoryMode("report", true, "push"), "replace");
  });

  it("preserves zoom history mode when already in tasks or not updating the URL", () => {
    assert.strictEqual(resolveZoomHistoryMode("tasks", true, "push"), "push");
    assert.strictEqual(resolveZoomHistoryMode("calendar", false, "push"), "push");
    assert.strictEqual(resolveZoomHistoryMode("calendar", true, "replace"), "replace");
  });

  it("docks the sidebar toggle only on the standalone calendar view", () => {
    assert.strictEqual(shouldDockCalendarSidebarToggle("calendar"), true);
    assert.strictEqual(shouldDockCalendarSidebarToggle("tasks"), false);
    assert.strictEqual(shouldDockCalendarSidebarToggle("report"), false);
  });

  it("arms calendar refreshes without clearing cached external events on navigation", () => {
    const originalEvents = [{ id: "ext-1", calendarId: "cal-1" }];
    const originalRange = {
      start: new Date("2026-04-15T00:00:00.000Z"),
      end: new Date("2026-04-22T00:00:00.000Z")
    };
    state.calendarExternalAllowFetch = false;
    state.calendarExternalRangeKey = "calendar-ui:key";
    state.calendarExternalPendingKey = "pending:key";
    state.calendarExternalEvents = originalEvents;
    state.calendarExternalRange = originalRange;

    assert.strictEqual(prepareViewStateForNavigation("calendar"), true);
    assert.strictEqual(state.calendarExternalAllowFetch, true);
    assert.strictEqual(state.calendarExternalRangeKey, "calendar-ui:key");
    assert.strictEqual(state.calendarExternalPendingKey, "pending:key");
    assert.strictEqual(state.calendarExternalEvents, originalEvents);
    assert.strictEqual(state.calendarExternalRange, originalRange);
    assert.strictEqual(prepareViewStateForNavigation("tasks"), false);
  });
});
