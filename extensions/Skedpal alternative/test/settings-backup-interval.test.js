import assert from "node:assert/strict";
import { describe, it } from "mocha";
import { BACKUP_AUTO_SYNC_MESSAGE } from "../src/core/constants.js";
import { state } from "../src/ui/state/page-state.js";
import { initBackupIntervalSetting } from "../src/ui/settings-backup-interval.js";

describe("automatic backup settings", () => {
  it("restores the saved interval, rejects invalid edits, and syncs valid edits", async () => {
    const originalDocument = globalThis.document;
    const originalSettings = state.settingsCache;
    const originalChrome = globalThis.chrome;
    const listeners = new Map();
    const input = {
      value: "",
      addEventListener: (type, handler) => listeners.set(type, handler),
      removeEventListener: (type, handler) => {
        assert.equal(listeners.get(type), handler);
        listeners.delete(type);
      }
    };
    const statuses = [];
    const messages = [];
    const writes = [];
    try {
      globalThis.document = {
        getElementById: (id) => id === "backup-interval-days" ? input : null
      };
      state.settingsCache = { backupIntervalDays: 7 };
      globalThis.chrome = { runtime: {
        sendMessage(message, callback) {
          messages.push(message);
          callback({ ok: true });
        }
      } };
      const cleanup = initBackupIntervalSetting(async (partial) => {
        writes.push(partial);
      }, (status) => statuses.push(status), () => statuses.push("refreshed"));
      assert.equal(input.value, "7");

      input.value = "";
      await listeners.get("change")();
      assert.equal(input.value, "7");
      assert.deepEqual(writes, []);
      assert.match(statuses.at(-1), /positive whole number/);

      input.value = "3";
      await listeners.get("change")();
      assert.deepEqual(writes, [{ backupIntervalDays: 3 }]);
      assert.deepEqual(messages, [{ type: BACKUP_AUTO_SYNC_MESSAGE }]);
      assert.equal(statuses.at(-1), "refreshed");
      cleanup();
      assert.equal(listeners.size, 0);
    } finally {
      globalThis.document = originalDocument;
      state.settingsCache = originalSettings;
      globalThis.chrome = originalChrome;
    }
  });
});
