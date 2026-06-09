import assert from "assert";
import { describe, it } from "mocha";

import {
  addHours,
  addMonths,
  buildQuickPickSections,
  formatLongDateLabel,
  formatShortDateLabel,
  getMonthLabel,
  getMonthData,
  parseDateInputValue,
  parseDatePickerValue,
  toDateInputValue
} from "../src/ui/date-picker-utils.js";

describe("date picker utils", () => {
  it("formats and parses date input values", () => {
    const date = new Date(2026, 0, 10, 12, 0, 0);
    const value = toDateInputValue(date);
    assert.strictEqual(value, "2026-01-10");

    const parsed = parseDateInputValue(value);
    assert.ok(parsed);
    assert.strictEqual(parsed.getFullYear(), 2026);
    assert.strictEqual(parsed.getMonth(), 0);
    assert.strictEqual(parsed.getDate(), 10);
    assert.strictEqual(parseDateInputValue("invalid"), null);
  });

  it("handles invalid date values defensively", () => {
    assert.strictEqual(toDateInputValue("not-a-date"), "");
    assert.strictEqual(toDateInputValue(new Date("invalid")), "");
    assert.strictEqual(parseDateInputValue(""), null);
    assert.strictEqual(parseDateInputValue("2026-02-30"), null);
  });

  it("clamps addMonths to the end of the month", () => {
    const base = new Date(2025, 0, 31);
    const result = addMonths(base, 1);
    assert.strictEqual(toDateInputValue(result), "2025-02-28");
  });

  it("builds quick pick sections anchored to the base date", () => {
    const base = new Date(2026, 0, 10);
    const sections = buildQuickPickSections(base);
    assert.strictEqual(sections.length, 3);
    assert.strictEqual(sections[0].id, "soon");
    assert.strictEqual(sections[0].options[0].label, "Today");
    assert.strictEqual(toDateInputValue(sections[0].options[0].date), "2026-01-10");
  });

  it("adds hour quick picks only when requested", () => {
    const base = new Date(2026, 0, 10, 10, 15, 0, 0);
    const sections = buildQuickPickSections(base, { includeHourOptions: true });
    const soon = sections[0].options;

    assert.strictEqual(soon[0].label, "In 2 hours");
    assert.strictEqual(soon[0].value, addHours(base, 2).toISOString());
    assert.strictEqual(parseDatePickerValue(soon[0].value).getTime(), addHours(base, 2).getTime());
    assert.strictEqual(soon[1].label, "In 4 hours");
    assert.strictEqual(soon[2].label, "In 6 hours");
    assert.strictEqual(soon[3].label, "Today");
  });

  it("returns month metadata for calendar rendering", () => {
    const data = getMonthData(new Date(2026, 1, 1));
    assert.strictEqual(data.year, 2026);
    assert.strictEqual(data.monthIndex, 1);
    assert.strictEqual(data.daysInMonth, 28);
  });

  it("formats date labels for quick display", () => {
    const base = new Date(2026, 4, 15);
    assert.ok(formatShortDateLabel(base).length > 0);
    assert.ok(formatLongDateLabel(base).length > 0);
    assert.ok(getMonthLabel(base).length > 0);
  });
});
