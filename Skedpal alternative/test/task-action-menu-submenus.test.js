import assert from "assert";
import { beforeEach, describe, it } from "mocha";
import { UI_PRIORITY_COLOR_HEX_BY_VALUE } from "../src/ui/constants.js";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.className = "";
    this.textContent = "";
    this.innerHTML = "";
    this.style = {};
    this.disabled = false;
  }

  appendChild(child) {
    this.children.push(child);
    return child;
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (!name.startsWith("data-")) {return;}
    const key = name
      .slice(5)
      .replace(/-([a-z])/g, (_match, letter) => letter.toUpperCase());
    this.dataset[key] = String(value);
  }
}

function findByTestAttr(root, value) {
  if (!root) {return null;}
  if (root.attributes?.["data-test-skedpal"] === value) {return root;}
  for (const child of root.children || []) {
    const found = findByTestAttr(child, value);
    if (found) {return found;}
  }
  return null;
}

function installDomStubs() {
  global.document = {
    createElement: (tag) => new FakeElement(tag)
  };
}

installDomStubs();

const {
  buildDurationTaskMenuItem,
  buildMoveTaskMenuItem,
  buildPriorityTaskMenuItem
} = await import("../src/ui/tasks/task-action-menu-submenus.js");

describe("task action menu submenus", () => {
  beforeEach(() => {
    installDomStubs();
  });

  it("keeps the priority menu row neutral while coloring priority submenu options", () => {
    const [wrap] = buildPriorityTaskMenuItem({
      id: "task-1",
      priority: 0
    });
    const toggle = findByTestAttr(wrap, "task-menu-priority");
    const urgentOption = findByTestAttr(wrap, "task-menu-priority-option-5");
    const normalOption = findByTestAttr(wrap, "task-menu-priority-option-3");

    assert.ok(toggle);
    assert.strictEqual(toggle.style.color, undefined);
    assert.ok(urgentOption);
    assert.ok(normalOption);
    assert.strictEqual(urgentOption.style.color, UI_PRIORITY_COLOR_HEX_BY_VALUE[5]);
    assert.strictEqual(normalOption.style.color, UI_PRIORITY_COLOR_HEX_BY_VALUE[3]);
  });

  it("includes custom duration values in the duration submenu", () => {
    const [wrap] = buildDurationTaskMenuItem({
      id: "task-2",
      durationMin: 25
    });
    const customDurationOption = findByTestAttr(wrap, "task-menu-duration-option-25");

    assert.ok(customDurationOption);
    assert.strictEqual(customDurationOption.textContent, "25m");
  });

  it("falls back to generic move summaries when section metadata is unavailable", () => {
    const [wrap] = buildMoveTaskMenuItem(
      {
        id: "task-3",
        section: "missing-section",
        subsection: ""
      },
      { sections: null }
    );
    const toggle = findByTestAttr(wrap, "task-menu-move");

    assert.ok(toggle);
    assert.ok(toggle.innerHTML.includes("Section"));
  });
});
