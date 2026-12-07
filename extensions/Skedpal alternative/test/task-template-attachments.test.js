import assert from "assert";
import { beforeEach, describe, it } from "mocha";

const { createTemplateImagePasteController } = await import(
  "../src/ui/task-template-attachments.js"
);
const {
  buildTemplateAttachImageButton,
  buildTemplateAttachmentCountButton,
  cleanupTemplateAttachmentInput,
  getTemplateImageCount,
  openTemplateAttachmentPicker
} = await import("../src/ui/task-template-attachments.js");

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.attributes = {};
    this.dataset = {};
    this.style = {};
    this.className = "";
    this.textContent = "";
    this.innerHTML = "";
    this.type = "";
    this.parentElement = null;
    this.listeners = {};
    this.clickCount = 0;
  }

  appendChild(child) {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }

  addEventListener(type, handler) {
    this.listeners[type] = handler;
  }
  removeEventListener(type, handler) {
    if (this.listeners[type] === handler) {
      delete this.listeners[type];
    }
  }
  remove() {}
  click() {
    this.clickCount += 1;
  }
}

function installDomStubs() {
  global.document = {
    body: new FakeElement("body"),
    createElement: (tagName) => new FakeElement(tagName)
  };
}

function createTemplateCard(templateId) {
  return {
    dataset: { templateId },
    isContentEditable: false,
    tagName: "DIV",
    closest(selector) {
      if (selector === "[data-template-card],[data-template-subtask-row]") {return this;}
      if (selector === "[data-template-card]") {return this;}
      return null;
    }
  };
}

function createTemplateSubtaskRow(templateId, subtaskId) {
  const card = createTemplateCard(templateId);
  return {
    dataset: { templateSubtaskRow: "true", subtaskId },
    isContentEditable: false,
    tagName: "DIV",
    closest(selector) {
      if (selector === "[data-template-card],[data-template-subtask-row]") {return this;}
      if (selector === "[data-template-card]") {return card;}
      return null;
    }
  };
}

function createPasteEvent(target) {
  let prevented = false;
  return {
    target,
    clipboardData: { items: [{ type: "image/png" }] },
    preventDefault() {
      prevented = true;
    },
    wasPrevented() {
      return prevented;
    }
  };
}

describe("task template attachment paste", () => {
  let notifications;
  let dispatchCount;
  let attachCalls;

  beforeEach(() => {
    notifications = [];
    dispatchCount = 0;
    attachCalls = [];
    cleanupTemplateAttachmentInput();
  });

  function createController(options = {}) {
    return createTemplateImagePasteController({
      getClipboardImageFilesFn: () => [{ type: "image/png", name: "clip.png" }],
      getNavigatorClipboardImageFilesFn: async () => [],
      attachTemplateImagesFn: async (templateId, subtaskId, files) => {
        attachCalls.push({ templateId, subtaskId, files });
        return { taskImages: [{ id: "img-template-paste" }] };
      },
      showNotificationBannerFn: (message, optionsArg) => {
        notifications.push({ message, options: optionsArg });
      },
      dispatchTemplatesUpdatedFn: () => {
        dispatchCount += 1;
      },
      logError: () => {},
      ...options
    });
  }

  it("attaches pasted images to the template subtask under the paste target", async () => {
    const controller = createController();
    const event = createPasteEvent(createTemplateSubtaskRow("tpl-1", "tpl-sub-1"));

    const handled = await controller.handlePaste(event);

    assert.strictEqual(handled, true);
    assert.strictEqual(event.wasPrevented(), true);
    assert.deepStrictEqual(attachCalls, [{
      templateId: "tpl-1",
      subtaskId: "tpl-sub-1",
      files: [{ type: "image/png", name: "clip.png" }]
    }]);
    assert.strictEqual(dispatchCount, 1);
    assert.strictEqual(notifications[0].message, "Attaching image...");
    assert.strictEqual(notifications[1].message, "Attachment added.");
  });

  it("attaches pasted images to the active template when the paste target is elsewhere", async () => {
    const controller = createController();
    controller.setActiveTargetFromNode(createTemplateCard("tpl-active"));
    const event = createPasteEvent({ tagName: "DIV", closest: () => null });

    const handled = await controller.handlePaste(event);

    assert.strictEqual(handled, true);
    assert.deepStrictEqual(attachCalls.map((call) => [call.templateId, call.subtaskId]), [
      ["tpl-active", ""]
    ]);
  });

  it("ignores editable targets and non-image clipboard data", async () => {
    const controller = createController({
      getClipboardImageFilesFn: () => []
    });
    controller.setActiveTargetFromNode(createTemplateCard("tpl-active"));

    assert.strictEqual(await controller.handlePaste({
      target: { tagName: "INPUT" },
      clipboardData: {},
      preventDefault() {
        throw new Error("should not prevent editable paste");
      }
    }), false);

    assert.strictEqual(await controller.handlePaste(createPasteEvent({
      tagName: "DIV",
      isContentEditable: false,
      closest: () => null
    })), false);
    assert.deepStrictEqual(attachCalls, []);
  });

  it("ignores missing template paste targets", async () => {
    const controller = createController();

    assert.strictEqual(await controller.handlePaste(null), false);
    assert.strictEqual(controller.setActiveTargetFromNode({
      tagName: "DIV",
      closest: () => ({ dataset: {} })
    }), null);
    assert.strictEqual(controller.getActiveTarget(), null);
  });

  it("falls back to navigator clipboard images when pasted image data needs it", async () => {
    const controller = createController({
      getClipboardImageFilesFn: () => [],
      getNavigatorClipboardImageFilesFn: async () => [{ type: "image/png", name: "fallback.png" }]
    });
    const event = createPasteEvent(createTemplateCard("tpl-fallback"));

    const handled = await controller.handlePaste(event);

    assert.strictEqual(handled, true);
    assert.strictEqual(event.wasPrevented(), true);
    assert.deepStrictEqual(attachCalls[0].files, [{ type: "image/png", name: "fallback.png" }]);
  });

  it("shows an error when pasted template attachment throws", async () => {
    const errors = [];
    const controller = createController({
      attachTemplateImagesFn: async () => {
        throw new Error("save failed");
      },
      logError: (...args) => {
        errors.push(args);
      }
    });
    const event = createPasteEvent(createTemplateCard("tpl-error"));

    const handled = await controller.handlePaste(event);

    assert.strictEqual(handled, true);
    assert.strictEqual(errors.length, 1);
    assert.strictEqual(notifications.at(-1).message, "Couldn't attach image.");
  });

  it("builds template attachment buttons and counts stored image ids", () => {
    installDomStubs();

    assert.strictEqual(getTemplateImageCount({ imageIds: ["img-1", "", "img-2"] }), 2);
    assert.strictEqual(getTemplateImageCount({ imageIds: null }), 0);
    assert.strictEqual(buildTemplateAttachmentCountButton({ templateId: "tpl-1", count: 0 }), null);

    const countButton = buildTemplateAttachmentCountButton({
      templateId: "tpl-1",
      subtaskId: "tpl-sub-1",
      count: 2
    });
    assert.strictEqual(countButton.attributes["data-test-skedpal"], "task-template-subtask-view-attachments");
    assert.strictEqual(countButton.dataset.templateViewAttachments, "tpl-1");
    assert.strictEqual(countButton.dataset.templateAttachmentSubtask, "tpl-sub-1");
    assert.strictEqual(countButton.children.at(-1).textContent, "2");

    const attachButton = buildTemplateAttachImageButton("tpl-2");
    assert.strictEqual(attachButton.attributes["data-test-skedpal"], "task-template-attach-image");
    assert.strictEqual(attachButton.dataset.templateAttachImage, "tpl-2");
  });

  it("opens and reuses the hidden template attachment picker", () => {
    installDomStubs();

    openTemplateAttachmentPicker("");
    assert.strictEqual(global.document.body.children.length, 0);

    openTemplateAttachmentPicker("tpl-picker", "tpl-sub-picker");
    const input = global.document.body.children[0];
    assert.strictEqual(input.type, "file");
    assert.ok(input.accept.includes("image/*"));
    assert.ok(input.accept.includes("video/*"));
    assert.ok(input.accept.includes("application/pdf"));
    assert.strictEqual(input.multiple, true);
    assert.strictEqual(input.clickCount, 1);
    assert.strictEqual(typeof input.listeners.change, "function");

    input.listeners.change({ target: { files: [] } });

    openTemplateAttachmentPicker("tpl-picker");
    assert.strictEqual(global.document.body.children.length, 1);
    assert.strictEqual(input.clickCount, 2);

    cleanupTemplateAttachmentInput();
    assert.strictEqual(input.listeners.change, undefined);
  });

  it("shows an error when pasted template images fail to save", async () => {
    const controller = createController({
      attachTemplateImagesFn: async () => ({ taskImages: [] })
    });
    const event = createPasteEvent(createTemplateCard("tpl-1"));

    const handled = await controller.handlePaste(event);

    assert.strictEqual(handled, true);
    assert.strictEqual(notifications.at(-1).message, "Couldn't attach image.");
  });
});
