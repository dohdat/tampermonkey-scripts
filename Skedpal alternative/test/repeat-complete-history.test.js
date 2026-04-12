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
        "2026-04-10T23:59:59.999Z",
        "bad-value"
      ]
    };

    const entries = buildCompletedOccurrenceEntries(task);

    assert.strictEqual(entries.length, 2);
    assert.strictEqual(entries[0].key, "2026-04-10");
    assert.strictEqual(entries[1].key, "2026-04-09");
  });

  it("removes every completion marker recorded for the selected local day", () => {
    const remaining = removeCompletedOccurrenceEntries(
      [
        "2026-04-10",
        "2026-04-10T23:59:59.999Z",
        "2026-04-09T23:59:59.999Z",
        "bad-value"
      ],
      "2026-04-10T23:59:59.999Z"
    );

    assert.deepStrictEqual(remaining, ["2026-04-09T23:59:59.999Z", "bad-value"]);
  });
});
