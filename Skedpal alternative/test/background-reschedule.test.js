import assert from "assert";
import { describe, it } from "mocha";

import {
  canRequestBackgroundReschedule,
  requestBackgroundReschedule
} from "../src/ui/background-reschedule.js";

describe("background reschedule", () => {
  it("returns false and resolves null when runtime messaging is unavailable", async () => {
    delete global.chrome;

    assert.strictEqual(canRequestBackgroundReschedule(), false);
    assert.strictEqual(await requestBackgroundReschedule(), null);
  });

  it("sends the reschedule message when runtime messaging is available", async () => {
    let sentMessage = null;
    global.chrome = {
      runtime: {
        lastError: null,
        sendMessage: (message, callback) => {
          sentMessage = message;
          callback({
            ok: true,
            scheduled: 1,
            fallbackTaskCount: 2,
            fallbackPlacements: 3,
            fallbackTaskIds: ["task-a", "task-b"]
          });
        }
      }
    };

    assert.strictEqual(canRequestBackgroundReschedule(), true);
    const result = await requestBackgroundReschedule();
    assert.deepStrictEqual(sentMessage, { type: "reschedule" });
    assert.deepStrictEqual(result, {
      ok: true,
      scheduled: 1,
      fallbackTaskCount: 2,
      fallbackPlacements: 3,
      fallbackTaskIds: ["task-a", "task-b"]
    });
  });

  it("surfaces runtime errors as a non-throwing result", async () => {
    global.chrome = {
      runtime: {
        lastError: null,
        sendMessage: (_message, callback) => {
          global.chrome.runtime.lastError = { message: "reschedule failed" };
          callback(null);
          global.chrome.runtime.lastError = null;
        }
      }
    };

    const result = await requestBackgroundReschedule();
    assert.deepStrictEqual(result, { ok: false, error: "reschedule failed" });
  });

  it("returns null when runtime messaging resolves without a payload", async () => {
    global.chrome = {
      runtime: {
        lastError: null,
        sendMessage: (_message, callback) => {
          callback(null);
        }
      }
    };

    const result = await requestBackgroundReschedule();
    assert.strictEqual(result, null);
  });
});
