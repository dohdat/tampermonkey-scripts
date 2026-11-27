import assert from "assert";
import { describe, it } from "mocha";
import {
  normalizeSubsectionDeadlineDays,
  normalizeSubsectionDeadlineMode,
  resolveSubsectionDeadline
} from "../src/core/subsection-deadline.js";

describe("subsection deadline defaults", () => {
  it("normalizes deadline modes and day values", () => {
    assert.strictEqual(normalizeSubsectionDeadlineMode("days"), "days");
    assert.strictEqual(normalizeSubsectionDeadlineMode("date"), "date");
    assert.strictEqual(normalizeSubsectionDeadlineMode("unknown"), "date");
    assert.strictEqual(normalizeSubsectionDeadlineDays("14"), 14);
    assert.strictEqual(normalizeSubsectionDeadlineDays("0"), 0);
    assert.strictEqual(normalizeSubsectionDeadlineDays("1.5"), null);
    assert.strictEqual(normalizeSubsectionDeadlineDays(""), null);
  });

  it("resolves relative deadlines from the task creation date", () => {
    const createdAt = new Date(2026, 6, 10, 15, 30);
    const expected = new Date(createdAt.getTime());
    expected.setHours(0, 0, 0, 0);
    expected.setDate(expected.getDate() + 14);

    assert.strictEqual(
      resolveSubsectionDeadline({ deadlineMode: "days", deadlineDays: 14 }, createdAt),
      expected.toISOString()
    );
  });

  it("preserves absolute dates and ignores invalid relative values", () => {
    assert.strictEqual(
      resolveSubsectionDeadline({ deadlineMode: "date", deadline: "2026-07-21" }),
      "2026-07-21"
    );
    assert.strictEqual(
      resolveSubsectionDeadline({ deadlineMode: "days", deadlineDays: "not-a-number" }),
      ""
    );
  });
});
