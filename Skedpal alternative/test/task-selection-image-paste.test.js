import assert from "assert";
import { beforeEach, describe, it } from "mocha";

function installDomStubs() {
  global.document = {
    createElement: () => ({
      classList: {
        add: () => {},
        remove: () => {},
        toggle: () => {}
      }
    }),
    querySelectorAll: () => [],
    querySelector: () => null,
    getElementById: () => null
  };
  global.window = {
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => true
  };
}

installDomStubs();

const { createSelectedTaskImagePasteController } = await import(
  "../src/ui/tasks/task-selection-image-paste.js"
);
const { state } = await import("../src/ui/state/page-state.js");

describe("task selection image paste", () => {
  beforeEach(() => {
    installDomStubs();
  });

  it("attaches clipboard images to a single selected task", async () => {
    const notifications = [];
    const dispatchedEvents = [];
    const task = { id: "task-selected-image", title: "Selected image task" };
    const controller = createSelectedTaskImagePasteController({
      getSelectedTaskIdsFn: () => [task.id],
      getTaskByIdFn: () => task,
      showNotificationBannerFn: (message, options) => {
        notifications.push({ message, options });
      },
      getClipboardImageFilesFn: () => [{ type: "image/png", name: "clip.png" }],
      getNavigatorClipboardImageFilesFn: async () => [],
      attachTaskImagesFn: async () => ({
        updatedTask: { ...task, imageIds: ["img-selected"] },
        taskImages: [{ id: "img-selected" }]
      }),
      dispatchTasksUpdatedFn: () => {
        dispatchedEvents.push("skedpal:tasks-updated");
      }
    });

    let prevented = false;
    const handled = await controller.handlePaste({
      target: { tagName: "DIV" },
      clipboardData: {
        items: [{ type: "image/png" }]
      },
      preventDefault: () => {
        prevented = true;
      }
    });

    assert.strictEqual(handled, true);
    assert.strictEqual(prevented, true);
    assert.deepStrictEqual(
      notifications.map((entry) => entry.message),
      ["Attaching image...", "Attachment added."]
    );
    assert.deepStrictEqual(dispatchedEvents, ["skedpal:tasks-updated"]);
  });

  it("does not intercept pastes from editable targets", async () => {
    const notifications = [];
    const controller = createSelectedTaskImagePasteController({
      getSelectedTaskIdsFn: () => ["task-editable"],
      showNotificationBannerFn: (message) => {
        notifications.push(message);
      },
      getClipboardImageFilesFn: () => [{ type: "image/png", name: "clip.png" }]
    });

    let prevented = false;
    const handled = await controller.handlePaste({
      target: { tagName: "INPUT" },
      clipboardData: {
        items: [{ type: "image/png" }]
      },
      preventDefault: () => {
        prevented = true;
      }
    });

    assert.strictEqual(handled, false);
    assert.strictEqual(prevented, false);
    assert.deepStrictEqual(notifications, []);
  });

  it("does not intercept pastes from contenteditable targets", async () => {
    const controller = createSelectedTaskImagePasteController({
      getSelectedTaskIdsFn: () => ["task-editable"],
      getClipboardImageFilesFn: () => [{ type: "image/png", name: "clip.png" }]
    });

    let prevented = false;
    const handled = await controller.handlePaste({
      target: { isContentEditable: true },
      clipboardData: {
        items: [{ type: "image/png" }]
      },
      preventDefault: () => {
        prevented = true;
      }
    });

    assert.strictEqual(handled, false);
    assert.strictEqual(prevented, false);
  });

  it("ignores non-image pastes even when tasks are selected", async () => {
    const notifications = [];
    const controller = createSelectedTaskImagePasteController({
      getSelectedTaskIdsFn: () => ["task-no-image"],
      showNotificationBannerFn: (message) => {
        notifications.push(message);
      },
      getClipboardImageFilesFn: () => [],
      getNavigatorClipboardImageFilesFn: async () => [{
        type: "image/png",
        name: "should-not-run.png"
      }]
    });

    let prevented = false;
    const handled = await controller.handlePaste({
      target: { tagName: "DIV" },
      clipboardData: {
        items: [{ type: "text/plain" }]
      },
      preventDefault: () => {
        prevented = true;
      }
    });

    assert.strictEqual(handled, false);
    assert.strictEqual(prevented, false);
    assert.deepStrictEqual(notifications, []);
  });

  it("returns without intercepting when no task is selected", async () => {
    const controller = createSelectedTaskImagePasteController({
      getSelectedTaskIdsFn: () => [],
      getClipboardImageFilesFn: () => [{ type: "image/png", name: "clip.png" }]
    });

    let prevented = false;
    const handled = await controller.handlePaste({
      clipboardData: {
        items: [{ type: "image/png" }]
      },
      preventDefault: () => {
        prevented = true;
      }
    });

    assert.strictEqual(handled, false);
    assert.strictEqual(prevented, false);
  });

  it("requires exactly one selected task for image paste", async () => {
    const notifications = [];
    const controller = createSelectedTaskImagePasteController({
      getSelectedTaskIdsFn: () => ["task-1", "task-2"],
      showNotificationBannerFn: (message, options) => {
        notifications.push({ message, options });
      },
      getClipboardImageFilesFn: () => [{ type: "image/png", name: "clip.png" }]
    });

    let prevented = false;
    const handled = await controller.handlePaste({
      target: { tagName: "DIV" },
      clipboardData: {
        items: [{ type: "image/png" }]
      },
      preventDefault: () => {
        prevented = true;
      }
    });

    assert.strictEqual(handled, true);
    assert.strictEqual(prevented, true);
    assert.strictEqual(notifications.length, 1);
    assert.strictEqual(
      notifications[0].message,
      "Select one task to paste an attachment."
    );
  });

  it("shows an error when the selected task cannot be resolved", async () => {
    const notifications = [];
    const controller = createSelectedTaskImagePasteController({
      getSelectedTaskIdsFn: () => ["task-missing"],
      getTaskByIdFn: () => null,
      showNotificationBannerFn: (message, options) => {
        notifications.push({ message, options });
      },
      getClipboardImageFilesFn: () => [{ type: "image/png", name: "clip.png" }]
    });

    let prevented = false;
    const handled = await controller.handlePaste({
      target: { tagName: "DIV" },
      clipboardData: {
        items: [{ type: "image/png" }]
      },
      preventDefault: () => {
        prevented = true;
      }
    });

    assert.strictEqual(handled, true);
    assert.strictEqual(prevented, true);
    assert.deepStrictEqual(
      notifications.map((entry) => entry.message),
      ["Couldn't attach image."]
    );
  });

  it("shows an error when selected task paste saves no attachments", async () => {
    const notifications = [];
    const task = { id: "task-no-save", title: "No save" };
    const controller = createSelectedTaskImagePasteController({
      getSelectedTaskIdsFn: () => [task.id],
      getTaskByIdFn: () => task,
      showNotificationBannerFn: (message, options) => {
        notifications.push({ message, options });
      },
      getClipboardImageFilesFn: () => [{ type: "image/png", name: "clip.png" }],
      attachTaskImagesFn: async () => ({
        updatedTask: { ...task, imageIds: ["img-unsaved"] }
      })
    });

    const handled = await controller.handlePaste({
      target: { tagName: "DIV" },
      clipboardData: {
        items: [{ type: "image/png" }]
      },
      preventDefault: () => {}
    });

    assert.strictEqual(handled, true);
    assert.deepStrictEqual(
      notifications.map((entry) => entry.message),
      ["Attaching image...", "Couldn't attach image."]
    );
  });

  it("shows an error when selected task attachment fails", async () => {
    const originalConsoleError = console.error;
    const notifications = [];
    const errors = [];
    const task = { id: "task-attach-error", title: "Selected attach error" };
    console.error = (...args) => {
      errors.push(args);
    };

    try {
      const controller = createSelectedTaskImagePasteController({
        getSelectedTaskIdsFn: () => [task.id],
        getTaskByIdFn: () => task,
        showNotificationBannerFn: (message, options) => {
          notifications.push({ message, options });
        },
        getClipboardImageFilesFn: () => [{ type: "image/png", name: "clip.png" }],
        getNavigatorClipboardImageFilesFn: async () => [],
        attachTaskImagesFn: async () => {
          throw new Error("Image read failed");
        }
      });

      const handled = await controller.handlePaste({
        target: { tagName: "DIV" },
        clipboardData: {
          items: [{ type: "image/png" }]
        },
        preventDefault: () => {}
      });

      assert.strictEqual(handled, true);
      assert.deepStrictEqual(
        notifications.map((entry) => entry.message),
        ["Attaching image...", "Couldn't attach image."]
      );
      assert.strictEqual(errors.length > 0, true);
    } finally {
      console.error = originalConsoleError;
    }
  });

  it("uses the default task lookup and Event dispatch for selected image paste", async () => {
    const notifications = [];
    const dispatchedEvents = [];
    const task = { id: "task-default-dispatch", title: "Default dispatch" };
    state.tasksCache = [task];
    global.window.dispatchEvent = (event) => {
      dispatchedEvents.push(event.type);
      return true;
    };

    const controller = createSelectedTaskImagePasteController({
      getSelectedTaskIdsFn: () => [task.id],
      showNotificationBannerFn: (message, options) => {
        notifications.push({ message, options });
      },
      getClipboardImageFilesFn: () => [{ type: "image/png", name: "clip.png" }],
      attachTaskImagesFn: async () => ({
        updatedTask: { ...task, imageIds: ["img-default-dispatch"] },
        taskImages: [{ id: "img-default-dispatch" }]
      })
    });

    const handled = await controller.handlePaste({
      target: { tagName: "DIV" },
      clipboardData: {
        items: [{ type: "image/png" }]
      },
      preventDefault: () => {}
    });

    assert.strictEqual(handled, true);
    assert.deepStrictEqual(dispatchedEvents, ["skedpal:tasks-updated"]);
    assert.deepStrictEqual(
      notifications.map((entry) => entry.message),
      ["Attaching image...", "Attachment added."]
    );
  });

  it("falls back to plain event objects when Event is unavailable", async () => {
    const originalEvent = global.Event;
    const dispatchedEvents = [];
    const task = { id: "task-fallback-dispatch", title: "Fallback dispatch" };
    state.tasksCache = [task];
    delete global.Event;
    global.window.dispatchEvent = (event) => {
      dispatchedEvents.push(event.type);
      return true;
    };

    try {
      const controller = createSelectedTaskImagePasteController({
        getSelectedTaskIdsFn: () => [task.id],
        showNotificationBannerFn: () => {},
        getClipboardImageFilesFn: () => [{ type: "image/png", name: "clip.png" }],
        attachTaskImagesFn: async () => ({
          updatedTask: { ...task, imageIds: ["img-fallback-dispatch"] },
          taskImages: [{ id: "img-fallback-dispatch" }]
        })
      });

      const handled = await controller.handlePaste({
        target: { tagName: "DIV" },
        clipboardData: {
          items: [{ type: "image/png" }]
        },
        preventDefault: () => {}
      });

      assert.strictEqual(handled, true);
      assert.deepStrictEqual(dispatchedEvents, ["skedpal:tasks-updated"]);
    } finally {
      global.Event = originalEvent;
    }
  });

  it("keeps attachment success working when dispatchEvent is unavailable", async () => {
    const notifications = [];
    const task = { id: "task-no-dispatch-event", title: "No dispatch event" };
    state.tasksCache = [task];
    global.window = {
      addEventListener: () => {},
      removeEventListener: () => {}
    };

    const controller = createSelectedTaskImagePasteController({
      getSelectedTaskIdsFn: () => [task.id],
      showNotificationBannerFn: (message, options) => {
        notifications.push({ message, options });
      },
      getClipboardImageFilesFn: () => [{ type: "image/png", name: "clip.png" }],
      attachTaskImagesFn: async () => ({
        updatedTask: { ...task, imageIds: ["img-no-dispatch-event"] },
        taskImages: [{ id: "img-no-dispatch-event" }]
      })
    });

    const handled = await controller.handlePaste({
      target: { tagName: "DIV" },
      clipboardData: {
        items: [{ type: "image/png" }]
      },
      preventDefault: () => {}
    });

    assert.strictEqual(handled, true);
    assert.deepStrictEqual(
      notifications.map((entry) => entry.message),
      ["Attaching image...", "Attachment added."]
    );
  });
});
