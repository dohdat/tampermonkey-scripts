import assert from "assert";
import { describe, it } from "mocha";

const {
  getActiveViewId,
  resolveCalendarAnchorDate,
  resolveZoomHistoryMode,
  shouldDockCalendarSidebarToggle,
  shouldReplayViewAnimation,
  shouldResetScroll
} = await import("../src/ui/navigation-helpers.js");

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
    assert.strictEqual(shouldReplayViewAnimation("tasks", "calendar", true, true), true);
    assert.strictEqual(shouldReplayViewAnimation("calendar", "tasks", false, true), false);
    assert.strictEqual(shouldReplayViewAnimation("tasks", "tasks", true, true), false);
    assert.strictEqual(shouldReplayViewAnimation("tasks", "calendar", true, false), false);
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
});
