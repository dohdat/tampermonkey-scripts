import assert from "assert";
import { beforeEach, describe, it } from "mocha";

global.document = {
  createElement: () => ({}),
  querySelector: () => null,
  querySelectorAll: () => [],
  getElementById: () => null,
  addEventListener: () => {},
  removeEventListener: () => {}
};

const { domRefs } = await import("../src/ui/constants.js");
const { state } = await import("../src/ui/state/page-state.js");
const {
  handleReportDelayClick,
  resolveReportDelayAnchor
} = await import("../src/ui/report-delay.js");

describe("report delay helpers", () => {
  beforeEach(() => {
    domRefs.reportDelayInput = null;
    state.tasksCache = [];
  });

  it("falls back to now when no task is provided", () => {
    const fallback = resolveReportDelayAnchor(null);
    assert.ok(fallback instanceof Date);
    assert.strictEqual(Number.isNaN(fallback.getTime()), false);
  });

  it("resolves anchors from repeatAnchor, startFrom, deadline, and fallback now", () => {
    const repeatAnchor = resolveReportDelayAnchor({
      repeatAnchor: "2026-04-20T00:00:00.000Z",
      startFrom: "2026-04-21T00:00:00.000Z",
      deadline: "2026-04-22T00:00:00.000Z"
    });
    assert.strictEqual(repeatAnchor.toISOString(), "2026-04-20T00:00:00.000Z");

    const startFrom = resolveReportDelayAnchor({
      startFrom: "2026-04-21T00:00:00.000Z",
      deadline: "2026-04-22T00:00:00.000Z"
    });
    assert.strictEqual(startFrom.toISOString(), "2026-04-21T00:00:00.000Z");

    const deadline = resolveReportDelayAnchor({
      deadline: "2026-04-22T00:00:00.000Z"
    });
    assert.strictEqual(deadline.toISOString(), "2026-04-22T00:00:00.000Z");

    const invalid = resolveReportDelayAnchor({ deadline: "not-a-date" });
    assert.ok(invalid instanceof Date);
    assert.strictEqual(Number.isNaN(invalid.getTime()), false);
  });

  it("ignores clicks when no report delay button is targeted", () => {
    const event = {
      target: {
        closest() {
          return null;
        }
      }
    };

    assert.strictEqual(handleReportDelayClick(event), false);
  });

  it("short-circuits when the delay input or task is unavailable", () => {
    const button = { dataset: { reportDelay: "task-1" } };
    const event = {
      target: {
        closest() {
          return button;
        }
      }
    };

    assert.strictEqual(handleReportDelayClick(event), true);

    domRefs.reportDelayInput = {
      dataset: {},
      clickCalled: false,
      click() {
        this.clickCalled = true;
      }
    };
    assert.strictEqual(handleReportDelayClick(event), true);
    assert.strictEqual(domRefs.reportDelayInput.clickCalled, false);
  });

  it("leaves the delay input untouched when the button has no task id", () => {
    const button = { dataset: { reportDelay: "" } };
    const event = {
      target: {
        closest() {
          return button;
        }
      }
    };
    domRefs.reportDelayInput = {
      dataset: {},
      value: "",
      clickCalled: false,
      click() {
        this.clickCalled = true;
      }
    };

    assert.strictEqual(handleReportDelayClick(event), true);
    assert.strictEqual(domRefs.reportDelayInput.value, "");
    assert.strictEqual(domRefs.reportDelayInput.clickCalled, false);
  });

  it("opens the delay input for the matching task", () => {
    const button = { dataset: { reportDelay: "task-1" } };
    const event = {
      target: {
        closest() {
          return button;
        }
      }
    };
    domRefs.reportDelayInput = {
      dataset: {},
      value: "",
      clickCalled: false,
      click() {
        this.clickCalled = true;
      }
    };
    state.tasksCache = [
      {
        id: "task-1",
        startFrom: "2026-04-25T12:00:00.000Z"
      }
    ];

    assert.strictEqual(handleReportDelayClick(event), true);
    assert.strictEqual(domRefs.reportDelayInput.dataset.reportDelayTask, "task-1");
    assert.strictEqual(domRefs.reportDelayInput.value, "2026-04-25");
    assert.strictEqual(domRefs.reportDelayInput.clickCalled, true);
  });
});
