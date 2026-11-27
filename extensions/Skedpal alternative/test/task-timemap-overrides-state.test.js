import assert from "assert";
import { describe, it } from "mocha";

import {
  filterTaskTimeMapOverrides,
  hasAnyTaskTimeMapOverride,
  hasTaskTimeMapOverride,
  hasTaskTimeMapTitleOverride,
  parseTaskTimeMapOverridesValue,
  readTaskTimeMapOverrides,
  writeTaskTimeMapOverrides
} from "../src/ui/tasks/task-timemap-overrides-state.js";

describe("task TimeMap override state", () => {
  it("parses only valid override rules", () => {
    assert.deepStrictEqual(parseTaskTimeMapOverridesValue("not json"), {});
    assert.deepStrictEqual(
      parseTaskTimeMapOverridesValue(JSON.stringify({
        "tm-1": {
          rules: [
            { day: 6, startTime: "09:00", endTime: "18:00" },
            { day: 6, startTime: "18:00", endTime: "09:00" }
          ]
        }
      })),
      { "tm-1": { rules: [{ day: 6, startTime: "09:00", endTime: "18:00" }] } }
    );
  });

  it("reads writes and filters selected overrides", () => {
    const input = { value: "" };
    writeTaskTimeMapOverrides({
      "tm-1": { rules: [{ day: 0, startTime: "10:00", endTime: "12:00" }] },
      "tm-2": { rules: [{ day: 1, startTime: "10:00", endTime: "12:00" }] }
    }, input);
    const parsed = readTaskTimeMapOverrides(input);
    assert.strictEqual(hasTaskTimeMapOverride(parsed, "tm-1"), true);
    assert.strictEqual(hasAnyTaskTimeMapOverride(parsed), true);
    assert.strictEqual(hasAnyTaskTimeMapOverride({ "tm-1": { rules: [] } }), false);
    assert.strictEqual(hasTaskTimeMapTitleOverride(parsed), false);
    assert.strictEqual(hasTaskTimeMapTitleOverride({
      "tm-1": { rules: [{ day: 0, startTime: "10:00", endTime: "12:00", titleOverride: "Morning routine" }] }
    }), true);
    assert.deepStrictEqual(filterTaskTimeMapOverrides(parsed, ["tm-2"]), {
      "tm-2": { rules: [{ day: 1, startTime: "10:00", endTime: "12:00" }] }
    });
  });
});
