import assert from "assert";
import { describe, it } from "mocha";

import {
  buildCompletedOccurrenceEntries,
  removeCompletedOccurrenceEntries
} from "../src/ui/tasks/repeat-complete-history.js";

describe("repeat complete history", () => {
  it("sorts completed entries newest first and dedupes matching days", () => {
    const task = {
      completedOccurrences: [
        "2026-04-09T23:59:59.999Z",
        "2026-04-10",
        {
          occurrenceDate: "2026-04-10T23:59:59.999Z",
          completedAt: "2026-04-11T08:30:00.000Z"
        },
        "bad-value"
      ]
    };

    const entries = buildCompletedOccurrenceEntries(task);

    assert.strictEqual(entries.length, 2);
    assert.strictEqual(entries[0].key, "2026-04-10");
    assert.strictEqual(entries[0].completedAt.toISOString(), "2026-04-11T08:30:00.000Z");
    assert.strictEqual(entries[1].key, "2026-04-09");
  });

  it("removes every completion marker recorded for the selected local day", () => {
    const remaining = removeCompletedOccurrenceEntries(
      [
        "2026-04-10",
        {
          occurrenceDate: "2026-04-10T23:59:59.999Z",
          completedAt: "2026-04-11T08:30:00.000Z"
        },
        "2026-04-09T23:59:59.999Z",
        "bad-value"
      ],
      "2026-04-10T23:59:59.999Z"
    );

    assert.deepStrictEqual(remaining, ["2026-04-09T23:59:59.999Z", "bad-value"]);
  });

  it("keeps the newest recorded completion time for duplicate days", () => {
    const task = {
      completedOccurrences: [
        {
          occurrenceDate: "2026-04-10",
          completedAt: "2026-04-10T08:00:00.000Z"
        },
        {
          date: "2026-04-10",
          completedAt: "2026-04-10T09:00:00.000Z"
        },
        {
          occurrenceIso: "2026-04-09T23:59:59.999Z",
          completedAt: "bad-value"
        }
      ]
    };

    const entries = buildCompletedOccurrenceEntries(task);

    assert.strictEqual(entries.length, 2);
    assert.strictEqual(entries[0].completedAt.toISOString(), "2026-04-10T09:00:00.000Z");
    assert.strictEqual(entries[1].completedAt, null);
  });
});
