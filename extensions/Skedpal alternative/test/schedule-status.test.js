import assert from "assert";
import { describe, it } from "mocha";
import {
  TASK_STATUS_COMPLETED,
  TASK_STATUS_IGNORED,
  TASK_STATUS_SCHEDULED,
  TASK_STATUS_UNSCHEDULED
} from "../src/constants.js";
import { resolveScheduleStatus } from "../src/background/schedule-status.js";

describe("schedule status helper", () => {
  it("preserves completed tasks during reschedule persistence", () => {
    const status = resolveScheduleStatus(
      { id: "done-1", completed: true },
      new Set(),
      [],
      []
    );

    assert.strictEqual(status, TASK_STATUS_COMPLETED);
  });

  it("omits deleted tasks from persisted scheduling counts", () => {
    const status = resolveScheduleStatus(
      { id: "deleted-1", deleted: true },
      new Set(),
      [],
      []
    );

    assert.strictEqual(status, null);
  });

  it("keeps active scheduling outcomes unchanged", () => {
    assert.strictEqual(
      resolveScheduleStatus({ id: "ignored-1" }, new Set(), ["ignored-1"], []),
      TASK_STATUS_IGNORED
    );
    assert.strictEqual(
      resolveScheduleStatus({ id: "scheduled-1" }, new Set(), [], [{ taskId: "scheduled-1" }]),
      TASK_STATUS_SCHEDULED
    );
    assert.strictEqual(
      resolveScheduleStatus({ id: "unscheduled-1" }, new Set(), [], []),
      TASK_STATUS_UNSCHEDULED
    );
  });
});
