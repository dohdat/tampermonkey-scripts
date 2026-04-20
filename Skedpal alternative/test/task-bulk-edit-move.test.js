import assert from "assert";
import { beforeEach, describe, it } from "mocha";

class FakeClassList {
  constructor() {
    this.values = new Set();
  }

  add(...names) {
    names.forEach((name) => this.values.add(name));
  }

  remove(...names) {
    names.forEach((name) => this.values.delete(name));
  }

  toggle(name, force) {
    if (force === undefined) {
      if (this.values.has(name)) {
        this.values.delete(name);
        return false;
      }
      this.values.add(name);
      return true;
    }
    if (force) {
      this.values.add(name);
      return true;
    }
    this.values.delete(name);
    return false;
  }

  contains(name) {
    return this.values.has(name);
  }
}

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.parentElement = null;
    this.parentNode = null;
    this.dataset = {};
    this.attributes = {};
    this.value = "";
    this.textContent = "";
    this.innerHTML = "";
    this.style = {};
    this.disabled = false;
    this.classList = new FakeClassList();
  }

  appendChild(child) {
    child.parentElement = this;
    child.parentNode = this;
    this.children.push(child);
    return child;
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (name.startsWith("data-")) {
      const key = name
        .slice(5)
        .replace(/-([a-z])/g, (_match, letter) => letter.toUpperCase());
      this.dataset[key] = String(value);
    }
  }
}

global.document = {
  createElement: (tagName = "div") => new FakeElement(tagName),
  getElementById: () => null,
  querySelector: () => null,
  querySelectorAll: () => []
};

const {
  applyBulkEditMoveUpdate,
  decodeBulkEditMoveTarget,
  validateBulkEditMoveTarget
} = await import("../src/ui/tasks/task-bulk-edit-move.js");
const {
  filterBulkEditMovePanel,
  renderBulkEditMovePanel,
  setBulkEditMovePanelValue
} = await import("../src/ui/tasks/task-bulk-edit-move-panel.js");

function buildMovePanelRefs() {
  return {
    valueInput: new FakeElement("input"),
    searchInput: new FakeElement("input"),
    optionsWrap: new FakeElement("div"),
    emptyState: new FakeElement("div")
  };
}

function buildMoveSettings() {
  return {
    sections: [
      { id: "section-a", name: "Work" },
      { id: "section-b", name: "Home" }
    ],
    subsections: {
      "section-a": [
        { id: "sub-parent", name: "Projects", parentId: "" },
        { id: "sub-leaf", name: "Planning", parentId: "sub-parent" }
      ],
      "section-b": [{ id: "sub-home", name: "", parentId: "" }]
    }
  };
}

describe("task bulk edit move helpers", () => {
  beforeEach(() => {
    global.document = {
      createElement: (tagName = "div") => new FakeElement(tagName)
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

  it("renders keep, no-section, section, and subsection destinations into the move panel", () => {
    const refs = buildMovePanelRefs();

    assert.strictEqual(renderBulkEditMovePanel(refs, buildMoveSettings()), true);
    assert.strictEqual(refs.optionsWrap.children.length, 7);
    assert.strictEqual(refs.optionsWrap.children[0].dataset.moveValue, "");
    assert.strictEqual(refs.optionsWrap.children[0].children[0].children[0].textContent, "Keep");
    assert.strictEqual(refs.optionsWrap.children[1].children[0].children[0].textContent, "No section");
    assert.strictEqual(refs.optionsWrap.children[2].children[0].children[0].textContent, "Work");
    assert.strictEqual(refs.optionsWrap.children[3].children[0].children[0].textContent, "Projects");
    assert.strictEqual(refs.optionsWrap.children[3].disabled, true);
    assert.strictEqual(refs.optionsWrap.children[4].children[0].children[0].textContent, "Planning");
    assert.strictEqual(refs.optionsWrap.children[5].children[0].children[0].textContent, "Home");
    assert.strictEqual(refs.optionsWrap.children[6].children[0].children[0].textContent, "Untitled subsection");
    assert.strictEqual(refs.emptyState.classList.contains("hidden"), true);
  });

  it("filters move destinations by search text while keeping keep and the current selection visible", () => {
    const refs = buildMovePanelRefs();
    renderBulkEditMovePanel(refs, buildMoveSettings());

    refs.valueInput.value = refs.optionsWrap.children[5].dataset.moveValue;
    assert.strictEqual(filterBulkEditMovePanel(refs, "plan"), true);

    assert.strictEqual(refs.optionsWrap.children[0].classList.contains("hidden"), false);
    assert.strictEqual(refs.optionsWrap.children[4].classList.contains("hidden"), false);
    assert.strictEqual(refs.optionsWrap.children[5].classList.contains("hidden"), false);
    assert.strictEqual(refs.optionsWrap.children[1].classList.contains("hidden"), true);
    assert.strictEqual(refs.emptyState.classList.contains("hidden"), true);
  });

  it("treats missing move search text as an empty haystack", () => {
    const refs = buildMovePanelRefs();
    renderBulkEditMovePanel(refs, buildMoveSettings());
    delete refs.optionsWrap.children[2].dataset.bulkEditMoveSearchText;

    assert.strictEqual(filterBulkEditMovePanel(refs, "work"), true);
    assert.strictEqual(refs.optionsWrap.children[2].classList.contains("hidden"), true);
  });

  it("keeps the keep option visible when no move destinations match", () => {
    const refs = buildMovePanelRefs();
    renderBulkEditMovePanel(refs, buildMoveSettings());

    assert.strictEqual(filterBulkEditMovePanel(refs, "zzz"), true);
    assert.strictEqual(refs.optionsWrap.children[0].classList.contains("hidden"), false);
    assert.strictEqual(refs.optionsWrap.children[1].classList.contains("hidden"), true);
    assert.strictEqual(refs.emptyState.classList.contains("hidden"), true);

    refs.valueInput.value = "__missing__";
    assert.strictEqual(filterBulkEditMovePanel(refs, "zzz"), true);
    assert.strictEqual(refs.emptyState.classList.contains("hidden"), true);
  });

  it("updates the selected move destination and keeps the current filter", () => {
    const refs = buildMovePanelRefs();
    renderBulkEditMovePanel(refs, buildMoveSettings());
    refs.searchInput.value = "home";

    assert.strictEqual(
      setBulkEditMovePanelValue(refs, refs.optionsWrap.children[5].dataset.moveValue),
      true
    );
    assert.strictEqual(refs.valueInput.value, refs.optionsWrap.children[5].dataset.moveValue);
    assert.strictEqual(refs.optionsWrap.children[5].attributes["aria-pressed"], "true");
    assert.strictEqual(refs.optionsWrap.children[5].classList.contains("hidden"), false);
    assert.strictEqual(refs.optionsWrap.children[2].classList.contains("hidden"), true);
  });

  it("updates panel filtering without a stored move value input", () => {
    const refs = buildMovePanelRefs();
    renderBulkEditMovePanel(refs, buildMoveSettings());
    refs.searchInput.value = "home";

    assert.strictEqual(setBulkEditMovePanelValue({ ...refs, valueInput: null }, "unused"), true);
    assert.strictEqual(refs.optionsWrap.children[5].classList.contains("hidden"), false);
  });

  it("clears stale move values when rendering the panel", () => {
    const refs = buildMovePanelRefs();
    refs.valueInput.value = "__stale__";

    assert.strictEqual(renderBulkEditMovePanel(refs, buildMoveSettings()), true);
    assert.strictEqual(refs.valueInput.value, "");
  });

  it("tolerates move panels without empty-state toggles or search inputs", () => {
    const refs = {
      valueInput: new FakeElement("input"),
      optionsWrap: new FakeElement("div"),
      emptyState: {},
      searchInput: null
    };

    assert.strictEqual(renderBulkEditMovePanel(refs, buildMoveSettings()), true);
    assert.strictEqual(setBulkEditMovePanelValue(refs, ""), true);
  });

  it("returns false when updating a panel value without an options wrap", () => {
    assert.strictEqual(
      setBulkEditMovePanelValue({ valueInput: new FakeElement("input"), optionsWrap: null }, ""),
      false
    );
  });

  it("handles missing move panel refs safely", () => {
    assert.strictEqual(renderBulkEditMovePanel({}, buildMoveSettings()), false);
    assert.strictEqual(filterBulkEditMovePanel({}, "work"), false);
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
