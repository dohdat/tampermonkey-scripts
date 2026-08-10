import assert from "node:assert/strict";

import { requestReschedule } from "../src/ui/tasks/reschedule-request.js";

describe("reschedule request", () => {
  const originalChrome = global.chrome;

  afterEach(() => {
    global.chrome = originalChrome;
  });

  it("resolves with the background reschedule response", async () => {
    global.chrome = {
      runtime: {
        lastError: null,
        sendMessage(message, callback) {
          assert.deepEqual(message, { type: "reschedule" });
          callback({ ok: true });
        }
      }
    };

    assert.deepEqual(await requestReschedule(), { ok: true });
  });

  it("rejects when the runtime reports an error", async () => {
    global.chrome = {
      runtime: {
        lastError: { message: "reschedule failed" },
        sendMessage(_message, callback) {
          callback();
        }
      }
    };

    await assert.rejects(
      requestReschedule(),
      /reschedule failed/
    );
  });
});
