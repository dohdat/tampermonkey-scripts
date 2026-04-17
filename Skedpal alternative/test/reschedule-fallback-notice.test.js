import assert from "assert";
import { beforeEach, describe, it } from "mocha";
import { state } from "../src/ui/state/page-state.js";
import {
  dismissRescheduleFallbackNotification,
  maybeShowRescheduleFallbackNotification
} from "../src/ui/tasks/reschedule-fallback-notice.js";

describe("reschedule fallback notice", () => {
  beforeEach(() => {
    state.rescheduleFallbackNoticeHydrated = true;
    state.rescheduleFallbackNoticeActive = false;
    state.rescheduleFallbackNoticeCount = 0;
    state.rescheduleFallbackNoticeMessage = "";
    state.rescheduleFallbackNoticeTaskIds = [];
    state.rescheduleFallbackNoticeSignature = "";
    state.rescheduleFallbackNoticeDismissedSignature = "";
    state.tasksCache = [];
    global.sessionStorage = {
      store: {},
      getItem(key) {
        return Object.prototype.hasOwnProperty.call(this.store, key) ? this.store[key] : null;
      },
      setItem(key, value) {
        this.store[key] = String(value);
      },
      removeItem(key) {
        delete this.store[key];
      }
    };
  });

  it("shows a persistent fallback notice and updates state", () => {
    const calls = [];
    state.tasksCache = [
      { id: "parent-a", title: "Parent A" },
      { id: "child-b", title: "Child B", subtaskParentId: "parent-a" },
      { id: "child-a", title: "Child A", subtaskParentId: "parent-a" }
    ];

    const shown = maybeShowRescheduleFallbackNotification(
      { fallbackTaskCount: 2, fallbackTaskIds: ["child-b", "child-a"] },
      {
        syncNotificationToggleState: () => calls.push("sync")
      }
    );

    assert.strictEqual(shown, true);
    assert.strictEqual(state.rescheduleFallbackNoticeActive, true);
    assert.strictEqual(state.rescheduleFallbackNoticeCount, 1);
    assert.strictEqual(
      state.rescheduleFallbackNoticeMessage,
      "Fallback TimeMap windows were used for 1 task."
    );
    assert.deepStrictEqual(state.rescheduleFallbackNoticeTaskIds, ["parent-a"]);
    assert.strictEqual(state.rescheduleFallbackNoticeSignature, "child-a|child-b");
    assert.deepStrictEqual(calls, ["sync"]);
  });

  it("does not re-show the same active fallback notice", () => {
    const calls = [];
    state.rescheduleFallbackNoticeActive = true;
    state.rescheduleFallbackNoticeSignature = "task-a|task-b";
    state.rescheduleFallbackNoticeCount = 2;
    state.rescheduleFallbackNoticeMessage = "Fallback TimeMap windows were used for 2 tasks.";
    state.rescheduleFallbackNoticeTaskIds = ["task-a", "task-b"];

    const shown = maybeShowRescheduleFallbackNotification(
      { fallbackTaskCount: 2, fallbackTaskIds: ["task-b", "task-a"] },
      {
        syncNotificationToggleState: () => calls.push("sync")
      }
    );

    assert.strictEqual(shown, false);
    assert.deepStrictEqual(calls, ["sync"]);
  });

  it("dismisses the active notice and suppresses the same signature", () => {
    const calls = [];

    maybeShowRescheduleFallbackNotification(
      { fallbackTaskCount: 1, fallbackTaskIds: ["task-a"] },
      {
        syncNotificationToggleState: () => {}
      }
    );

    dismissRescheduleFallbackNotification({
      syncNotificationToggleState: () => calls.push("dismiss-sync")
    });

    assert.strictEqual(state.rescheduleFallbackNoticeActive, false);
    assert.strictEqual(state.rescheduleFallbackNoticeCount, 0);
    assert.deepStrictEqual(state.rescheduleFallbackNoticeTaskIds, []);
    assert.strictEqual(state.rescheduleFallbackNoticeDismissedSignature, "task-a");

    const shown = maybeShowRescheduleFallbackNotification(
      { fallbackTaskCount: 1, fallbackTaskIds: ["task-a"] },
      {
        syncNotificationToggleState: () => calls.push("sync"),
      }
    );

    assert.strictEqual(shown, false);
    assert.deepStrictEqual(calls, ["dismiss-sync", "sync"]);
  });

  it("clears dismissed state when fallback usage disappears", () => {
    state.rescheduleFallbackNoticeActive = false;
    state.rescheduleFallbackNoticeDismissedSignature = "task-a";

    const cleared = maybeShowRescheduleFallbackNotification(
      { fallbackTaskCount: 0, fallbackTaskIds: [] },
      {
        syncNotificationToggleState: () => {}
      }
    );

    assert.strictEqual(cleared, false);
    assert.strictEqual(state.rescheduleFallbackNoticeDismissedSignature, "");
    assert.strictEqual(state.rescheduleFallbackNoticeSignature, "");
    assert.deepStrictEqual(state.rescheduleFallbackNoticeTaskIds, []);

    const shown = maybeShowRescheduleFallbackNotification(
      { fallbackTaskCount: 1, fallbackTaskIds: ["task-a"] },
      {
        syncNotificationToggleState: () => {}
      }
    );

    assert.strictEqual(shown, true);
  });

  it("supports explicit dismissal without a close button handler", () => {
    const calls = [];
    state.rescheduleFallbackNoticeActive = true;
    state.rescheduleFallbackNoticeCount = 3;
    state.rescheduleFallbackNoticeMessage = "Fallback TimeMap windows were used for 3 tasks.";
    state.rescheduleFallbackNoticeTaskIds = ["task-a", "task-b", "task-c"];
    state.rescheduleFallbackNoticeSignature = "count:3";

    dismissRescheduleFallbackNotification({
      syncNotificationToggleState: () => calls.push("sync")
    });

    assert.strictEqual(state.rescheduleFallbackNoticeActive, false);
    assert.deepStrictEqual(state.rescheduleFallbackNoticeTaskIds, []);
    assert.strictEqual(state.rescheduleFallbackNoticeDismissedSignature, "count:3");
    assert.deepStrictEqual(calls, ["sync"]);
  });

  it("hydrates stored active state and suppresses the same signature", () => {
    const calls = [];
    state.rescheduleFallbackNoticeHydrated = false;
    global.sessionStorage.store["skedpal:reschedule-fallback-notice"] = JSON.stringify({
      active: true,
      count: 2,
      message: "Fallback TimeMap windows were used for 2 tasks.",
      taskIds: ["task-a", "task-b"],
      signature: "task-a|task-b",
      dismissedSignature: ""
    });

    const shown = maybeShowRescheduleFallbackNotification(
      { fallbackTaskCount: 2, fallbackTaskIds: ["task-b", "task-a"] },
      {
        syncNotificationToggleState: () => calls.push("sync")
      }
    );

    assert.strictEqual(shown, false);
    assert.strictEqual(state.rescheduleFallbackNoticeHydrated, true);
    assert.strictEqual(state.rescheduleFallbackNoticeActive, true);
    assert.strictEqual(state.rescheduleFallbackNoticeCount, 2);
    assert.deepStrictEqual(state.rescheduleFallbackNoticeTaskIds, ["task-a", "task-b"]);
    assert.strictEqual(state.rescheduleFallbackNoticeSignature, "task-a|task-b");
    assert.deepStrictEqual(calls, ["sync"]);
  });

  it("ignores malformed stored state and still shows a new notice", () => {
    const calls = [];
    state.rescheduleFallbackNoticeHydrated = false;
    global.sessionStorage.getItem = () => "{";

    const shown = maybeShowRescheduleFallbackNotification(
      { fallbackTaskCount: 1, fallbackTaskIds: ["task-a"] },
      {
        syncNotificationToggleState: () => calls.push("sync"),
      }
    );

    assert.strictEqual(shown, true);
    assert.strictEqual(state.rescheduleFallbackNoticeHydrated, true);
    assert.strictEqual(state.rescheduleFallbackNoticeActive, true);
    assert.strictEqual(state.rescheduleFallbackNoticeSignature, "task-a");
    assert.deepStrictEqual(state.rescheduleFallbackNoticeTaskIds, ["task-a"]);
    assert.deepStrictEqual(calls, ["sync"]);
  });

  it("tolerates empty, primitive, and unavailable session storage", () => {
    const calls = [];

    state.rescheduleFallbackNoticeHydrated = false;
    global.sessionStorage.store = {};
    let shown = maybeShowRescheduleFallbackNotification(
      { fallbackTaskCount: 3, fallbackTaskIds: [] },
      {
        syncNotificationToggleState: () => calls.push("sync-empty"),
      }
    );

    assert.strictEqual(shown, true);
    assert.strictEqual(state.rescheduleFallbackNoticeSignature, "count:3");
    assert.deepStrictEqual(state.rescheduleFallbackNoticeTaskIds, []);

    state.rescheduleFallbackNoticeHydrated = false;
    state.rescheduleFallbackNoticeActive = false;
    state.rescheduleFallbackNoticeCount = 0;
    state.rescheduleFallbackNoticeMessage = "";
    state.rescheduleFallbackNoticeTaskIds = [];
    state.rescheduleFallbackNoticeSignature = "";
    state.rescheduleFallbackNoticeDismissedSignature = "";
    global.sessionStorage.getItem = () => "1";

    shown = maybeShowRescheduleFallbackNotification(
      { fallbackTaskCount: 1, fallbackTaskIds: ["task-c"] },
      {
        syncNotificationToggleState: () => calls.push("sync-primitive"),
      }
    );

    assert.strictEqual(shown, true);
    assert.strictEqual(state.rescheduleFallbackNoticeSignature, "task-c");
    assert.deepStrictEqual(state.rescheduleFallbackNoticeTaskIds, ["task-c"]);

    global.sessionStorage = null;
    dismissRescheduleFallbackNotification({
      syncNotificationToggleState: () => calls.push("sync-hide")
    });

    assert.strictEqual(state.rescheduleFallbackNoticeActive, false);
    assert.strictEqual(state.rescheduleFallbackNoticeDismissedSignature, "task-c");
    assert.deepStrictEqual(calls, [
      "sync-empty",
      "sync-primitive",
      "sync-hide"
    ]);
  });

  it("keeps the notice active when session storage writes fail", () => {
    const calls = [];
    global.sessionStorage = {
      getItem() {
        return null;
      },
      setItem() {
        throw new Error("storage unavailable");
      }
    };

    const shown = maybeShowRescheduleFallbackNotification(
      { fallbackTaskCount: 1, fallbackTaskIds: ["task-x"] },
      {
        syncNotificationToggleState: () => calls.push("sync"),
      }
    );

    assert.strictEqual(shown, true);
    assert.strictEqual(state.rescheduleFallbackNoticeActive, true);
    assert.deepStrictEqual(state.rescheduleFallbackNoticeTaskIds, ["task-x"]);
    assert.strictEqual(state.rescheduleFallbackNoticeSignature, "task-x");
    assert.deepStrictEqual(calls, ["sync"]);
  });
});
