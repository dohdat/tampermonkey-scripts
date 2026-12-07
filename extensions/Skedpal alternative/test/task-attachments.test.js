import "fake-indexeddb/auto";
import assert from "assert";
import { describe, it } from "mocha";
import { BACKUP_SNAPSHOT_STORES } from "../src/core/constants.js";
import { getAllTasks, getTaskImagesByTaskId, saveTask } from "../src/data/db.js";
import { saveAttachmentsForOwner } from "../src/data/task-attachments.js";

function saveTaskAttachments(taskId, ids) {
  const records = ids.map((id) => ({ id, taskId, blob: new Blob(["attachment"]) }));
  return saveAttachmentsForOwner(BACKUP_SNAPSHOT_STORES.tasks, taskId, taskId, records);
}

describe("task attachment writes", () => {
  it("merges concurrent uploads without losing existing attachments or task edits", async () => {
    const id = "concurrent-file-uploads";
    await saveTask({ id, title: "Current title", imageIds: ["legacy"] });
    await Promise.all([
      saveTaskAttachments(id, ["concurrent-pdf"]),
      saveTaskAttachments(id, ["concurrent-video"])
    ]);
    const task = (await getAllTasks()).find((entry) => entry.id === id);
    assert.strictEqual(task.title, "Current title");
    assert.deepStrictEqual(task.imageIds, ["legacy", "concurrent-pdf", "concurrent-video"]);
    assert.strictEqual((await getTaskImagesByTaskId(id)).length, 2);
  });

  it("rolls back a failed batch and creates no records for a deleted owner", async () => {
    const id = "failed-file-upload";
    await saveTask({ id, imageIds: [] });
    await assert.rejects(saveTaskAttachments(id, ["duplicate-attachment", "duplicate-attachment"]));
    const task = (await getAllTasks()).find((entry) => entry.id === id);
    assert.deepStrictEqual(task.imageIds, []);
    assert.deepStrictEqual(await getTaskImagesByTaskId(id), []);
    assert.strictEqual(await saveTaskAttachments("missing-file-owner", ["orphan-attachment"]), null);
    assert.deepStrictEqual(await getTaskImagesByTaskId("missing-file-owner"), []);
  });
});
