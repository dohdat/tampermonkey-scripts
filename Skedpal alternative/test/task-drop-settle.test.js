import assert from "assert";
import { describe, it } from "mocha";

class FakeTaskCard {
  constructor(taskId) {
    this.dataset = { taskId };
    this.attributes = {};
    this.classes = new Set();
    this.classList = {
      add: (className) => this.classes.add(className),
      remove: (className) => this.classes.delete(className),
      contains: (className) => this.classes.has(className)
    };
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }

  removeAttribute(name) {
    delete this.attributes[name];
  }

  getAttribute(name) {
    return this.attributes[name] || null;
  }
}

describe("task drop settle", () => {
  it("flashes matching task cards and clears the settle class", async () => {
    const card = new FakeTaskCard("task-1");
    const other = new FakeTaskCard("task-2");
    const originalDocument = global.document;
    global.document = {
      querySelectorAll: (selector) => {
        if (selector === "[data-task-id]") {return [card, other];}
        if (selector === "[data-task-drop-settle]") {return [card, other];}
        return [];
      }
    };

    try {
      const {
        clearTaskDropSettleHighlights,
        flashTaskDropSettle
      } = await import("../src/ui/tasks/task-drop-settle.js?case=flash");

      flashTaskDropSettle(["task-1", ""]);

      assert.strictEqual(card.classList.contains("task-card-shell--drop-settle"), true);
      assert.strictEqual(card.getAttribute("data-task-drop-settle"), "true");
      assert.strictEqual(other.classList.contains("task-card-shell--drop-settle"), false);

      clearTaskDropSettleHighlights();

      assert.strictEqual(card.classList.contains("task-card-shell--drop-settle"), false);
      assert.strictEqual(card.getAttribute("data-task-drop-settle"), null);
    } finally {
      global.document = originalDocument;
    }
  });
});
