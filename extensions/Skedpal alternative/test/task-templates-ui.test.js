import assert from "assert";
import { describe, it } from "mocha";
import {
  setDisclosureButtonState,
  toggleTemplateSubtaskList,
  getExpandedTemplateIds,
  getExpandedTemplateSubtaskIds,
  getNextTemplateOrder,
  getTemplateCardFromNode,
  renderTemplateSubtaskTree
} from "../src/ui/task-templates-utils.js";

class FakeElement {
  constructor() {
    this.className = "";
    this.textContent = "";
    this.dataset = {};
    this.attributes = {};
    this.children = [];
    this._classSet = new Set();
    this.classList = {
      add: (...names) => names.forEach((name) => this._classSet.add(name)),
      remove: (...names) => names.forEach((name) => this._classSet.delete(name)),
      toggle: (name) => {
        if (this._classSet.has(name)) {
          this._classSet.delete(name);
          return false;
        }
        this._classSet.add(name);
        return true;
      },
      contains: (name) => this._classSet.has(name)
    };
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
  }

  appendChild(child) {
    this.children.push(child);
  }
}

class FakeNode {
  constructor({ dataset = {}, parent = null } = {}) {
    this.dataset = dataset;
    this.parent = parent;
  }

  closest(selector) {
    if (selector !== "[data-template-card]") {return null;}
    let current = this;
    while (current) {
      if (current.dataset?.templateCard === "true") {return current;}
      current = current.parent;
    }
    return null;
  }
}

describe("task template ui", () => {
  it("toggles template subtask list visibility", () => {
    const list = new FakeElement();
    list.dataset.templateSubtaskList = "template-1";
    list.classList.add("hidden");
    const card = {
      querySelector: (selector) => (selector === "[data-template-subtask-list]" ? list : null)
    };
    const btn = new FakeElement();
    setDisclosureButtonState(btn, false);

    const expanded = toggleTemplateSubtaskList(card, btn);
    assert.strictEqual(list.classList.contains("hidden"), false);
    assert.strictEqual(expanded, true);
    assert.strictEqual(btn.title, undefined);
    assert.strictEqual(btn.attributes["data-skedpal-tooltip"], "Collapse");
    assert.strictEqual(btn.attributes["aria-expanded"], "true");
    assert.ok(btn.innerHTML.includes("<svg"));

    const collapsed = toggleTemplateSubtaskList(card, btn);
    assert.strictEqual(list.classList.contains("hidden"), true);
    assert.strictEqual(collapsed, false);
    assert.strictEqual(btn.title, undefined);
    assert.strictEqual(btn.attributes["data-skedpal-tooltip"], "Expand");
    assert.strictEqual(btn.attributes["aria-expanded"], "false");
  });

  it("collects expanded template ids from the list", () => {
    const expandedList = new FakeElement();
    expandedList.dataset.templateSubtaskList = "t1";
    const collapsedList = new FakeElement();
    collapsedList.dataset.templateSubtaskList = "t2";
    collapsedList.classList.add("hidden");

    const cards = [
      {
        dataset: { templateId: "t1", templateCard: "true" },
        querySelector: (selector) =>
          selector === "[data-template-subtask-list]" ? expandedList : null
      },
      {
        dataset: { templateId: "t2", templateCard: "true" },
        querySelector: (selector) =>
          selector === "[data-template-subtask-list]" ? collapsedList : null
      }
    ];

    const list = {
      querySelectorAll: (selector) => (selector === "[data-template-card]" ? cards : [])
    };

    const expanded = getExpandedTemplateIds(list);
    assert.deepStrictEqual([...expanded], ["t1"]);
  });

  it("computes the next template order from existing items", () => {
    const templates = [{ order: 2 }, { order: "5" }, { order: null }];
    assert.strictEqual(getNextTemplateOrder(templates), 6);
  });

  it("restores open subsections when rebuilding a reordered template", () => {
    const previousDocument = global.document;
    global.document = { createElement: () => new FakeElement() };
    const buildSubtaskRow = (_subtask, _templateId, { isExpanded }) => {
      const row = new FakeElement();
      row.setAttribute("aria-expanded", String(isExpanded));
      return row;
    };
    const [mr, create, review, verify, check] = [
      { id: "mr" },
      { id: "create", subtaskParentId: "mr" },
      { id: "review", subtaskParentId: "mr" },
      { id: "verify" },
      { id: "check", subtaskParentId: "verify" }
    ];
    const isOpen = (branch) => !branch.className.split(" ").includes("hidden");
    try {
      const container = new FakeElement();
      container.dataset.templateId = "story";
      renderTemplateSubtaskTree(container, [mr, create, review, verify, check], { buildSubtaskRow });
      const [, oldBranch] = container.children[0].children;
      assert.ok(!isOpen(oldBranch));
      oldBranch.className = "task-template-branch";

      const openSubtasks = getExpandedTemplateSubtaskIds({
        querySelectorAll(selector) {
          assert.strictEqual(selector, "[data-test-skedpal='task-template-subtask-children']:not(.hidden)");
          return container.children.map((node) => node.children[1]).filter(isOpen);
        }
      });
      const rebuilt = new FakeElement();
      rebuilt.dataset.templateId = "story";
      renderTemplateSubtaskTree(rebuilt, [mr, review, create, verify, check], {
        buildSubtaskRow,
        expandedSubtaskIds: openSubtasks.get("story")
      });

      const [row, branch] = rebuilt.children[0].children;
      assert.ok(isOpen(branch));
      assert.strictEqual(row.attributes["aria-expanded"], "true");
      assert.deepStrictEqual(branch.children.map((node) => node.dataset.subtaskId), ["review", "create"]);
      assert.ok(!isOpen(rebuilt.children[1].children[1]));
    } finally {
      global.document = previousDocument;
    }
  });

  it("defaults to order 1 for empty template lists", () => {
    assert.strictEqual(getNextTemplateOrder([]), 1);
  });

  it("finds the template card from a subtask container", () => {
    const card = new FakeNode({ dataset: { templateCard: "true", templateId: "t1" } });
    const container = new FakeNode({
      dataset: { templateId: "t1" },
      parent: card
    });
    assert.strictEqual(getTemplateCardFromNode(container), card);
  });
});
