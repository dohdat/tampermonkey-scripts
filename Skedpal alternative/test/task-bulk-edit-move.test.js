import assert from "assert";
import { beforeEach, describe, it } from "mocha";

class FakeOption {
  constructor() {
    this.value = "";
    this.textContent = "";
    this.attributes = {};
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
  }
}

class FakeSelect {
  constructor() {
    this.innerHTML = "filled";
    this.children = [{ value: "stale" }];
    this.value = "stale";
  }

  appendChild(node) {
    this.children.push(node);
    return node;
  }
}

global.document = {
  createElement: () => new FakeOption(),
  getElementById: () => null,
  querySelector: () => null,
  querySelectorAll: () => []
};

const {
  applyBulkEditMoveUpdate,
  decodeBulkEditMoveTarget,
  renderBulkEditMoveOptions,
  validateBulkEditMoveTarget
} = await import("../src/ui/tasks/task-bulk-edit-move.js");

describe("task bulk edit move helpers", () => {
  beforeEach(() => {
    global.document = {
      createElement: () => new FakeOption()
    };
  });

  it("decodes keep and valid move targets", () => {
    assert.deepStrictEqual(decodeBulkEditMoveTarget(""), {
      section: undefined,
      subsection: undefined
    });
    assert.deepStrictEqual(
      decodeBulkEditMoveTarget(JSON.stringify(["section-a", "sub-1"])),
      { section: "section-a", subsection: "sub-1" }
    );
    assert.deepStrictEqual(
      decodeBulkEditMoveTarget(JSON.stringify(["", "ignored-subsection"])),
      { section: "", subsection: "" }
    );
  });

  it("rejects invalid move target payloads", () => {
    assert.deepStrictEqual(decodeBulkEditMoveTarget("not-json"), {
      section: null,
      subsection: null
    });
    assert.deepStrictEqual(decodeBulkEditMoveTarget(JSON.stringify({ section: "a" })), {
      section: null,
      subsection: null
    });
    assert.deepStrictEqual(decodeBulkEditMoveTarget(JSON.stringify(["only-one"])), {
      section: null,
      subsection: null
    });
    assert.deepStrictEqual(decodeBulkEditMoveTarget(JSON.stringify(["a", "b", "c"])), {
      section: null,
      subsection: null
    });
  });

  it("renders keep, no-section, section, and dashed subsection destinations", () => {
    const select = new FakeSelect();

    renderBulkEditMoveOptions(select, {
      sections: [
        { id: "section-a", name: "Work" },
        { id: "", name: "Ignored" },
        { id: "section-b", name: "" }
      ],
      subsections: {
        "section-a": [
          { id: "parent", name: "Projects", parentId: "" },
          { id: "leaf", name: "Planning", parentId: "parent" }
        ],
        "section-b": [{ id: "solo", name: "Errands", parentId: "" }]
      }
    });

    assert.strictEqual(select.innerHTML, "");
    assert.strictEqual(select.children.length, 7);
    assert.strictEqual(select.children[0].textContent, "Keep");
    assert.strictEqual(select.children[1].textContent, "No section");
    assert.strictEqual(select.children[2].textContent, "Work");
    assert.strictEqual(select.children[3].textContent, "-- Projects");
    assert.strictEqual(select.children[3].disabled, true);
    assert.strictEqual(select.children[4].textContent, "-- -- Planning");
    assert.strictEqual(select.children[5].textContent, "Untitled section");
    assert.strictEqual(select.children[6].textContent, "-- Errands");
    assert.strictEqual(select.value, "");
  });

  it("renders untitled subsections and tolerates non-array section data", () => {
    const select = new FakeSelect();

    renderBulkEditMoveOptions(select, {
      sections: "invalid",
      subsections: {}
    });
    assert.strictEqual(select.children.length, 2);
    assert.strictEqual(select.children[0].textContent, "Keep");
    assert.strictEqual(select.children[1].textContent, "No section");

    const secondSelect = new FakeSelect();
    renderBulkEditMoveOptions(secondSelect, {
      sections: [{ id: "section-a", name: "Work" }],
      subsections: {
        "section-a": [{ id: "child", name: "", parentId: "" }]
      }
    });
    assert.strictEqual(secondSelect.children[3].textContent, "-- Untitled subsection");
    assert.strictEqual(secondSelect.children[3].disabled, false);
  });

  it("handles missing select targets safely", () => {
    renderBulkEditMoveOptions(null, { sections: [] });
  });

  it("applies move updates only when the destination changes", () => {
    const original = { section: "section-a", subsection: "sub-1" };
    const unchanged = { ...original };

    assert.strictEqual(
      applyBulkEditMoveUpdate(unchanged, original, {
        section: undefined,
        subsection: undefined
      }),
      false
    );
    assert.strictEqual(
      applyBulkEditMoveUpdate(unchanged, original, {
        section: "section-a",
        subsection: "sub-1"
      }),
      false
    );

    const moved = { ...original };
    assert.strictEqual(
      applyBulkEditMoveUpdate(moved, original, {
        section: "section-b",
        subsection: ""
      }),
      true
    );
    assert.strictEqual(moved.section, "section-b");
    assert.strictEqual(moved.subsection, "");

    const cleared = { ...original };
    assert.strictEqual(
      applyBulkEditMoveUpdate(cleared, original, {
        section: "",
        subsection: "ignored"
      }),
      true
    );
    assert.strictEqual(cleared.section, "");
    assert.strictEqual(cleared.subsection, "");
  });

  it("treats missing current task section values as empty strings", () => {
    const task = {};
    const next = {};

    assert.strictEqual(
      applyBulkEditMoveUpdate(next, task, {
        section: "",
        subsection: ""
      }),
      false
    );
  });

  it("validates malformed destinations", () => {
    assert.strictEqual(
      validateBulkEditMoveTarget({ section: null, subsection: null }),
      "Select a valid move destination."
    );
    assert.strictEqual(
      validateBulkEditMoveTarget({ section: "section-a", subsection: "" }),
      ""
    );
  });
});
