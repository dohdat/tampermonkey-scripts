import assert from "assert";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { describe, it } from "mocha";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");

function readProjectFile(...segments) {
  return fs.readFileSync(path.join(projectRoot, ...segments), "utf8");
}

describe("navigation layout", () => {
  it("moves the shared reschedule button into the calendar toolbar", () => {
    const source = readProjectFile("src", "ui", "navigation.js");

    assert.ok(source.includes("floatingRescheduleBtn,"));
    assert.ok(source.includes("calendarRescheduleSlot"));
    assert.ok(
      source.includes('resolvedTarget === "calendar" && !showCalendarSplit')
    );
    assert.ok(
      source.includes('setHidden(floatingActions, resolvedTarget === "calendar" && !showCalendarSplit);')
    );
    assert.ok(source.includes("setSplitFlag(floatingActions, showCalendarSplit);"));
    assert.ok(source.includes("setViewFlag(floatingActions, resolvedTarget);"));
    assert.ok(source.includes('setHidden(calendarViewDayOnly, !(resolvedTarget === "calendar" && !showCalendarSplit));'));
  });
});
