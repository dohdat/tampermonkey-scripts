import assert from "assert";
import { describe, it } from "mocha";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.className = "";
    this.textContent = "";
    this.innerHTML = "";
  }

  appendChild(child) {
    this.children.push(child);
    return child;
  }

  setAttribute(name, value) {
    const stringValue = String(value);
    this.attributes[name] = stringValue;
    if (name.startsWith("data-")) {
      const key = name
        .slice(5)
        .replace(/-([a-z])/g, (_match, letter) => letter.toUpperCase());
      this.dataset[key] = stringValue;
    }
  }
}

describe("icon button helper", () => {
  it("builds accessible icon buttons with dataset and test ids", async () => {
    global.document = {
      createElement: (tagName) => new FakeElement(tagName)
    };

    const { buildIconButton } = await import("../src/ui/icon-button.js");
    const button = buildIconButton({
      label: "Delete task",
      iconSvg: "<svg></svg>",
      className: "title-icon-btn task-delete-btn",
      dataset: { removeTask: "task-1" },
      testId: "task-delete-btn",
      iconTestId: "task-delete-btn-icon",
      labelTestId: "task-delete-btn-label"
    });

    assert.strictEqual(button.type, "button");
    assert.strictEqual(button.className, "title-icon-btn task-delete-btn");
    assert.strictEqual(button.title, undefined);
    assert.strictEqual(button.attributes["data-skedpal-tooltip"], "Delete task");
    assert.strictEqual(button.attributes["aria-label"], "Delete task");
    assert.strictEqual(button.dataset.removeTask, "task-1");
    assert.strictEqual(button.attributes["data-test-skedpal"], "task-delete-btn");
    assert.strictEqual(button.children.length, 2);
    assert.strictEqual(button.children[0].innerHTML, "<svg></svg>");
    assert.strictEqual(button.children[0].attributes["data-test-skedpal"], "task-delete-btn-icon");
    assert.strictEqual(button.children[1].textContent, "Delete task");
    assert.strictEqual(button.children[1].attributes["data-test-skedpal"], "task-delete-btn-label");
  });
});
