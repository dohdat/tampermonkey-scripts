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
    state.tasksCache = [];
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

  it("attaches a pasted link to a single selected task and restores it on undo", async () => {
    const notifications = [];
    const saveCalls = [];
    const dispatchedEvents = [];
    const task = { id: "task-selected-link", title: "Selected link task", link: "" };
    state.tasksCache = [task];
    let undoMessage = "";
    let undoHandler = null;

    const controller = createSelectedTaskImagePasteController({
      getSelectedTaskIdsFn: () => [task.id],
      getTaskByIdFn: () => task,
      showNotificationBannerFn: (message, options) => {
        notifications.push({ message, options });
      },
      showUndoBannerFn: (message, handler) => {
        undoMessage = message;
        undoHandler = handler;
      },
      getClipboardImageFilesFn: () => [],
      saveTaskFn: async (updatedTask) => {
        saveCalls.push({ ...updatedTask });
      },
      dispatchTasksUpdatedFn: () => {
        dispatchedEvents.push("skedpal:tasks-updated");
      }
    });

    let prevented = false;
    const handled = await controller.handlePaste({
      target: { tagName: "DIV" },
      clipboardData: {
        items: [{ type: "text/plain" }],
        getData: (type) => {
          if (type === "text/uri-list") {
            return "# comment\nhttps://example.com/page";
          }
          if (type === "text/plain") {
            return "Ignored plain text";
          }
          return "";
        }
      },
      preventDefault: () => {
        prevented = true;
      }
    });

    assert.strictEqual(handled, true);
    assert.strictEqual(prevented, true);
    assert.deepStrictEqual(
      notifications.map((entry) => entry.message),
      ["Attaching link..."]
    );
    assert.strictEqual(undoMessage, "Link attached.");
    assert.strictEqual(typeof undoHandler, "function");
    assert.deepStrictEqual(dispatchedEvents, ["skedpal:tasks-updated"]);
    assert.strictEqual(saveCalls.length, 1);
    assert.strictEqual(saveCalls[0].link, "https://example.com/page");
    assert.strictEqual(state.tasksCache[0].link, "https://example.com/page");

    await undoHandler();

    assert.strictEqual(saveCalls.length, 2);
    assert.strictEqual(saveCalls[1].link, "");
    assert.strictEqual(state.tasksCache[0].link, "");
    assert.deepStrictEqual(dispatchedEvents, [
      "skedpal:tasks-updated",
      "skedpal:tasks-updated"
    ]);
  });

  it("appends a pasted link when the selected task already has a link", async () => {
    const saveCalls = [];
    const task = {
      id: "task-selected-extra-link",
      title: "Selected link task",
      link: "https://existing.example"
    };
    state.tasksCache = [task];

    const controller = createSelectedTaskImagePasteController({
      getSelectedTaskIdsFn: () => [task.id],
      getTaskByIdFn: () => task,
      showNotificationBannerFn: () => {},
      showUndoBannerFn: () => {},
      getClipboardImageFilesFn: () => [],
      saveTaskFn: async (updatedTask) => {
        saveCalls.push({ ...updatedTask });
      },
      dispatchTasksUpdatedFn: () => {}
    });

    const handled = await controller.handlePaste({
      target: { tagName: "DIV" },
      clipboardData: {
        items: [{ type: "text/plain" }],
        getData: (type) => (type === "text/plain" ? "https://new.example/spec" : "")
      },
      preventDefault: () => {}
    });

    assert.strictEqual(handled, true);
    assert.strictEqual(
      saveCalls[0].link,
      "https://existing.example\nhttps://new.example/spec"
    );
  });

  it("ignores pasted text that is not a valid http link", async () => {
    const notifications = [];
    const controller = createSelectedTaskImagePasteController({
      getSelectedTaskIdsFn: () => ["task-no-link"],
      showNotificationBannerFn: (message) => {
        notifications.push(message);
      },
      getClipboardImageFilesFn: () => []
    });

    let prevented = false;
    const handled = await controller.handlePaste({
      target: { tagName: "DIV" },
      clipboardData: {
        items: [{ type: "text/plain" }],
        getData: (type) => {
          if (type === "text/plain") {
            return "not a link";
          }
          return "";
        }
      },
      preventDefault: () => {
        prevented = true;
      }
    });

    assert.strictEqual(handled, false);
    assert.strictEqual(prevented, false);
    assert.deepStrictEqual(notifications, []);
  });

  it("ignores pasted links that do not use http or https", async () => {
    const controller = createSelectedTaskImagePasteController({
      getSelectedTaskIdsFn: () => ["task-non-http-link"],
      getClipboardImageFilesFn: () => []
    });

    let prevented = false;
    const handled = await controller.handlePaste({
      target: { tagName: "DIV" },
      clipboardData: {
        items: [{ type: "text/plain" }],
        getData: (type) => {
          if (type === "text/plain") {
            return "mailto:test@example.com";
          }
          return "";
        }
      },
      preventDefault: () => {
        prevented = true;
      }
    });

    assert.strictEqual(handled, false);
    assert.strictEqual(prevented, false);
  });

  it("attaches a pasted link from the generic text clipboard fallback", async () => {
    const task = { id: "task-text-fallback-link", title: "Text fallback task", link: "" };
    const saveCalls = [];

    const controller = createSelectedTaskImagePasteController({
      getSelectedTaskIdsFn: () => [task.id],
      getTaskByIdFn: () => task,
      showNotificationBannerFn: () => {},
      showUndoBannerFn: () => {},
      getClipboardImageFilesFn: () => [],
      saveTaskFn: async (updatedTask) => {
        saveCalls.push({ ...updatedTask });
      }
    });

    const handled = await controller.handlePaste({
      target: { tagName: "DIV" },
      clipboardData: {
        items: [{ type: "text/plain" }],
        getData: (type) => {
          if (type === "text/plain") {
            return "";
          }
          if (type === "text") {
            return "https://example.com/from-text";
          }
          return "";
        }
      },
      preventDefault: () => {}
    });

    assert.strictEqual(handled, true);
    assert.strictEqual(saveCalls.length, 1);
    assert.strictEqual(saveCalls[0].link, "https://example.com/from-text");
    assert.strictEqual(state.tasksCache.length, 1);
    assert.strictEqual(state.tasksCache[0].id, task.id);
    assert.strictEqual(state.tasksCache[0].link, "https://example.com/from-text");
  });

  it("ignores selected-task link paste when clipboard text access is unavailable", async () => {
    const controller = createSelectedTaskImagePasteController({
      getSelectedTaskIdsFn: () => ["task-missing-clipboard-data"],
      getClipboardImageFilesFn: () => []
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
      "Select one task."
    );
  });

  it("requires exactly one selected task for link paste", async () => {
    const notifications = [];
    const controller = createSelectedTaskImagePasteController({
      getSelectedTaskIdsFn: () => ["task-1", "task-2"],
      showNotificationBannerFn: (message, options) => {
        notifications.push({ message, options });
      },
      getClipboardImageFilesFn: () => []
    });

    let prevented = false;
    const handled = await controller.handlePaste({
      target: { tagName: "DIV" },
      clipboardData: {
        items: [{ type: "text/plain" }],
        getData: (type) => {
          if (type === "text/plain") {
            return "https://example.com/multi";
          }
          return "";
        }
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
      "Select one task."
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
      ["Image failed."]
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
      ["Attaching image...", "Image failed."]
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
        ["Attaching image...", "Image failed."]
      );
      assert.strictEqual(errors.length > 0, true);
    } finally {
      console.error = originalConsoleError;
    }
  });

  it("shows an error when selected task link attachment fails", async () => {
    const originalConsoleError = console.error;
    const notifications = [];
    const errors = [];
    const task = { id: "task-link-error", title: "Selected link error", link: "" };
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
        getClipboardImageFilesFn: () => [],
        saveTaskFn: async () => {
          throw new Error("Link save failed");
        }
      });

      const handled = await controller.handlePaste({
        target: { tagName: "DIV" },
        clipboardData: {
          items: [{ type: "text/plain" }],
          getData: (type) => {
            if (type === "text/plain") {
              return "https://example.com/fail";
            }
            return "";
          }
        },
        preventDefault: () => {}
      });

      assert.strictEqual(handled, true);
      assert.deepStrictEqual(
        notifications.map((entry) => entry.message),
        ["Attaching link...", "Link failed."]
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
