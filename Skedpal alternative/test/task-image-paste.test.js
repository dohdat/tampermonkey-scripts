import assert from "assert";
import { describe, it } from "mocha";

const {
  attemptClipboardTaskImageAttachment,
  resolveClipboardImageFiles
} = await import("../src/ui/tasks/task-image-paste.js");

describe("task image paste helpers", () => {
  it("uses navigator clipboard fallback when clipboard items hint at an image", async () => {
    const files = await resolveClipboardImageFiles({
      clipboardData: {
        items: [{ type: "image/png" }]
      },
      getClipboardImageFilesFn: () => [],
      getNavigatorClipboardImageFilesFn: async () => [{ type: "image/png", name: "hint.png" }]
    });

    assert.deepStrictEqual(files, [{ type: "image/png", name: "hint.png" }]);
  });

  it("uses navigator clipboard fallback when clipboard files hint at an image", async () => {
    const files = await resolveClipboardImageFiles({
      clipboardData: {
        files: [{ type: "image/jpeg", name: "hint.jpg" }]
      },
      getClipboardImageFilesFn: () => [],
      getNavigatorClipboardImageFilesFn: async () => [{ type: "image/jpeg", name: "fallback.jpg" }]
    });

    assert.deepStrictEqual(files, [{ type: "image/jpeg", name: "fallback.jpg" }]);
  });

  it("returns the active task unchanged when no clipboard image files are available", async () => {
    const activeTask = { id: "task-empty-files", title: "Empty files" };
    const result = await attemptClipboardTaskImageAttachment({
      activeTask,
      imageFiles: [],
      attachTaskImagesFn: async () => ({
        updatedTask: { id: "should-not-run" },
        taskImages: [{ id: "should-not-run" }]
      }),
      getNavigatorClipboardImageFilesFn: async () => []
    });

    assert.strictEqual(result.result, null);
    assert.strictEqual(result.attachError, null);
    assert.strictEqual(result.activeTask, activeTask);
  });

  it("updates the active task and callback when direct clipboard attachment succeeds", async () => {
    const activeTask = { id: "task-direct-attach", title: "Direct attach" };
    const updatedTasks = [];
    const result = await attemptClipboardTaskImageAttachment({
      activeTask,
      imageFiles: [{ type: "image/png", name: "clip.png" }],
      attachTaskImagesFn: async (task, imageFiles) => ({
        updatedTask: { ...task, imageIds: imageFiles.map((file) => file.name) },
        taskImages: [{ id: "img-direct" }]
      }),
      onTaskUpdate: (task) => {
        updatedTasks.push(task);
      },
      getNavigatorClipboardImageFilesFn: async () => []
    });

    assert.deepStrictEqual(result.activeTask.imageIds, ["clip.png"]);
    assert.strictEqual(result.result.taskImages.length, 1);
    assert.strictEqual(updatedTasks.length, 1);
  });

  it("does not retry navigator fallback for non-reader attachment errors", async () => {
    let navigatorCalls = 0;
    const result = await attemptClipboardTaskImageAttachment({
      activeTask: { id: "task-no-retry", title: "No retry" },
      imageFiles: [{ type: "image/png", name: "clip.png" }],
      attachTaskImagesFn: async () => {
        throw new Error("QuotaExceededError");
      },
      getNavigatorClipboardImageFilesFn: async () => {
        navigatorCalls += 1;
        return [{ type: "image/png", name: "fallback.png" }];
      }
    });

    assert.strictEqual(result.attachError?.message, "QuotaExceededError");
    assert.strictEqual(navigatorCalls, 0);
  });
});
