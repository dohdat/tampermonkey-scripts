import assert from "assert";
import { describe, it } from "mocha";
import {
  buildBackupExportPayload,
  hydrateBackupAttachments,
  parseBackupImportJson
} from "../src/ui/backup-transfer.js";

describe("backup transfer", () => {
  it("builds export payload with defaults", async () => {
    const payload = await buildBackupExportPayload({ tasks: [{ id: "t1" }] });
    const parsed = JSON.parse(payload);
    assert.ok(parsed.createdAt);
    assert.deepStrictEqual(parsed.tasks, [{ id: "t1" }]);
    assert.deepStrictEqual(parsed.timeMaps, []);
    assert.deepStrictEqual(parsed.taskTemplates, []);
    assert.deepStrictEqual(parsed.chatSkills, []);
    assert.deepStrictEqual(parsed.settings, {});
  });

  it("parses import JSON and normalizes shape", () => {
    const snapshot = parseBackupImportJson(JSON.stringify({ tasks: [], settings: { foo: "bar" } }));
    assert.ok(snapshot.createdAt);
    assert.deepStrictEqual(snapshot.tasks, []);
    assert.deepStrictEqual(snapshot.timeMaps, []);
    assert.deepStrictEqual(snapshot.taskTemplates, []);
    assert.deepStrictEqual(snapshot.chatSkills, []);
    assert.deepStrictEqual(snapshot.settings, { foo: "bar" });
  });

  it("normalizes missing or invalid snapshot fields", async () => {
    const payload = await buildBackupExportPayload(null);
    const parsed = JSON.parse(payload);
    assert.ok(parsed.createdAt);
    assert.deepStrictEqual(parsed.tasks, []);
    assert.deepStrictEqual(parsed.timeMaps, []);
    assert.deepStrictEqual(parsed.taskTemplates, []);
    assert.deepStrictEqual(parsed.chatSkills, []);
    assert.deepStrictEqual(parsed.settings, {});
  });

  it("drops invalid arrays and settings objects", () => {
    const snapshot = parseBackupImportJson(
      JSON.stringify({
        tasks: "nope",
        timeMaps: null,
        taskTemplates: false,
        chatSkills: "nope",
        settings: "invalid"
      })
    );
    assert.deepStrictEqual(snapshot.tasks, []);
    assert.deepStrictEqual(snapshot.timeMaps, []);
    assert.deepStrictEqual(snapshot.taskTemplates, []);
    assert.deepStrictEqual(snapshot.chatSkills, []);
    assert.deepStrictEqual(snapshot.settings, {});
  });

  it("rejects invalid JSON", () => {
    assert.throws(() => parseBackupImportJson("{not-json}"), /Invalid JSON backup file/);
  });

  it("round-trips attachment bytes through a JSON backup alongside legacy images", async () => {
    const reader = globalThis.FileReader;
    globalThis.FileReader = class {
      async readAsDataURL(blob) {
        const bytes = Buffer.from(await blob.arrayBuffer());
        this.result = `data:${blob.type};base64,${bytes.toString("base64")}`;
        this.onload();
      }
    };
    const image = { id: "i", type: "image/png", dataUrl: "data:image/png;base64,dGVzdA==" };
    const pdf = { id: "p", type: "application/pdf", blob: new Blob(["pdf"], { type: "application/pdf" }) };
    const video = { id: "v", type: "video/mp4", blob: new Blob(["video"], { type: "video/mp4" }) };
    const notesFiles = [
      { id: "notes-attachment:image", type: "image/png", blob: new Blob(["image"], { type: "image/png" }) },
      { id: "notes-attachment:file", type: "application/octet-stream", blob: new Blob(["file"], { type: "application/octet-stream" }) }
    ];
    try {
      const payload = await buildBackupExportPayload({ taskImages: [image, pdf, video, ...notesFiles] });
      const parsed = parseBackupImportJson(payload);
      assert.strictEqual(parsed.taskImages[1].dataUrl, "data:application/pdf;base64,cGRm");
      assert.strictEqual(parsed.taskImages[2].dataUrl, "data:video/mp4;base64,dmlkZW8=");
      const restored = await hydrateBackupAttachments(parsed);
      assert.deepStrictEqual(restored.taskImages[0], image);
      assert.strictEqual(restored.taskImages[1].blob.type, pdf.type);
      assert.strictEqual(await restored.taskImages[1].blob.text(), "pdf");
      assert.strictEqual(restored.taskImages[2].blob.type, video.type);
      assert.strictEqual(await restored.taskImages[2].blob.text(), "video");
      const restoredNotesFiles = restored.taskImages.slice(3);
      assert.deepStrictEqual(restoredNotesFiles.map(({ blob }) => blob.type), notesFiles.map(({ type }) => type));
      assert.deepStrictEqual(await Promise.all(restoredNotesFiles.map(({ blob }) => blob.text())), ["image", "file"]);
    } finally {
      globalThis.FileReader = reader;
    }
  });
});
