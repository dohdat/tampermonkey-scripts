import assert from "assert";
import { describe, it } from "mocha";

const { resolveReportRepeatDropUpdate } = await import("../src/ui/report-repeat-drop.js");

describe("report repeat drop", () => {
  it("returns cloned target repeat updates for a different repeat group", () => {
    const sourceTask = {
      id: "source-repeat",
      repeat: { type: "custom", unit: "day", interval: 7, dayMode: "completion" }
    };
    const targetTask = {
      id: "target-repeat",
      repeat: { type: "custom", unit: "day", interval: 30, dayMode: "completion" }
    };
    const updates = resolveReportRepeatDropUpdate(sourceTask, targetTask);
    assert.deepStrictEqual(updates, {
      repeat: { type: "custom", unit: "day", interval: 30, dayMode: "completion" }
    });
    assert.notStrictEqual(updates.repeat, targetTask.repeat);
  });

  it("returns null when the source is dropped onto the same repeat config", () => {
    const repeat = { type: "custom", unit: "day", interval: 7, dayMode: "completion" };
    assert.strictEqual(
      resolveReportRepeatDropUpdate(
        { id: "source-repeat", repeat },
        { id: "target-repeat", repeat: { ...repeat } }
      ),
      null
    );
  });

  it("returns null when the drop target is invalid", () => {
    assert.strictEqual(
      resolveReportRepeatDropUpdate(
        { id: "source-repeat", repeat: { type: "custom", unit: "week", interval: 1 } },
        { id: "target-repeat", repeat: { type: "none" } }
      ),
      null
    );
    assert.strictEqual(
      resolveReportRepeatDropUpdate(
        { id: "same-repeat", repeat: { type: "custom", unit: "week", interval: 1 } },
        { id: "same-repeat", repeat: { type: "custom", unit: "day", interval: 14 } }
      ),
      null
    );
  });
});
