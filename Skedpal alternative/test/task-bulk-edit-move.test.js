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
    this.listeners = {};
    this.value = "";
    this.textContent = "";
    this.innerHTML = "";
    this.style = {};
    this.disabled = false;
    this.focusCalls = 0;
    this.classList = new FakeClassList();
  }

  addEventListener(type, handler) {
    this.listeners[type] = handler;
  }

  removeEventListener(type, handler) {
    if (this.listeners[type] === handler) {
      delete this.listeners[type];
    }
  }

  appendChild(child) {
    child.parentElement = this;
    child.parentNode = this;
    this.children.push(child);
    return child;
  }

  focus() {
    this.focusCalls += 1;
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

  getAttribute(name) {
    return this.attributes[name] || null;
  }
}

let documentListeners = {};

global.document = {
  createElement: (tagName = "div") => new FakeElement(tagName),
  addEventListener: (type, handler) => {
    documentListeners[type] = handler;
  },
  removeEventListener: (type, handler) => {
    if (documentListeners[type] === handler) {
      delete documentListeners[type];
    }
  },
  getElementById: () => null,
  querySelector: () => null,
  querySelectorAll: () => []
};

const {
  applyBulkEditMoveMetadataUpdate,
  applyBulkEditMoveUpdate,
  decodeBulkEditMoveTarget,
  validateBulkEditMoveTarget
} = await import("../src/ui/tasks/task-bulk-edit-move.js");
const {
  filterBulkEditMovePanel,
  renderBulkEditMovePanel,
  setBulkEditMovePanelValue
} = await import("../src/ui/tasks/task-bulk-edit-move-panel.js");
const { setupBulkEditMoveUi } = await import("../src/ui/tasks/task-bulk-edit-move-ui.js");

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
    documentListeners = {};
    global.document = {
      createElement: (tagName = "div") => new FakeElement(tagName),
      addEventListener: (type, handler) => {
        documentListeners[type] = handler;
      },
      removeEventListener: (type, handler) => {
        if (documentListeners[type] === handler) {
          delete documentListeners[type];
        }
      },
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => []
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
      { section: null, subsection: null }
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

  it("renders only section and subsection destinations into the move panel", () => {
    const refs = buildMovePanelRefs();

    assert.strictEqual(renderBulkEditMovePanel(refs, buildMoveSettings()), true);
    assert.strictEqual(refs.optionsWrap.children.length, 5);
    assert.notStrictEqual(refs.optionsWrap.children[0].dataset.moveValue, "");
    assert.strictEqual(refs.optionsWrap.children[0].children[0].children[0].textContent, "Work");
    assert.strictEqual(refs.optionsWrap.children[1].children[0].children[0].textContent, "Projects");
    assert.strictEqual(refs.optionsWrap.children[1].disabled, true);
    assert.strictEqual(refs.optionsWrap.children[2].children[0].children[0].textContent, "Planning");
    assert.strictEqual(refs.optionsWrap.children[3].children[0].children[0].textContent, "Home");
    assert.strictEqual(refs.optionsWrap.children[4].children[0].children[0].textContent, "Untitled subsection");
    assert.strictEqual(refs.emptyState.classList.contains("hidden"), true);
  });

  it("uses fallback move destination labels for uuid-like section and subsection names", () => {
    const refs = buildMovePanelRefs();
    const uuid = "0a0bb949-8d32-46a1-9459-e173eaaeb809";
    const subsectionUuid = "63dd8b80-9cf4-45e2-bbce-cbd6a5577403";

    assert.strictEqual(renderBulkEditMovePanel(refs, {
      sections: [{ id: "section-uuid", name: uuid }],
      subsections: {
        "section-uuid": [{ id: "sub-uuid", name: subsectionUuid, parentId: "" }]
      }
    }), true);

    assert.strictEqual(refs.optionsWrap.children[0].children[0].children[0].textContent, "Untitled section");
    assert.strictEqual(
      refs.optionsWrap.children[1].children[0].children[0].textContent,
      "Untitled subsection"
    );
  });

  it("filters move destinations by search text while keeping the current selection visible", () => {
    const refs = buildMovePanelRefs();
    renderBulkEditMovePanel(refs, buildMoveSettings());

    refs.valueInput.value = refs.optionsWrap.children[3].dataset.moveValue;
    assert.strictEqual(filterBulkEditMovePanel(refs, "plan"), true);

    assert.strictEqual(refs.optionsWrap.children[2].classList.contains("hidden"), false);
    assert.strictEqual(refs.optionsWrap.children[3].classList.contains("hidden"), false);
    assert.strictEqual(refs.optionsWrap.children[0].classList.contains("hidden"), true);
    assert.strictEqual(refs.emptyState.classList.contains("hidden"), true);
  });

  it("treats missing move search text as an empty haystack", () => {
    const refs = buildMovePanelRefs();
    renderBulkEditMovePanel(refs, buildMoveSettings());
    delete refs.optionsWrap.children[1].dataset.bulkEditMoveSearchText;

    assert.strictEqual(filterBulkEditMovePanel(refs, "work"), true);
    assert.strictEqual(refs.optionsWrap.children[1].classList.contains("hidden"), true);
  });

  it("shows the empty state when no move destinations match", () => {
    const refs = buildMovePanelRefs();
    renderBulkEditMovePanel(refs, buildMoveSettings());

    assert.strictEqual(filterBulkEditMovePanel(refs, "zzz"), true);
    assert.strictEqual(refs.optionsWrap.children[0].classList.contains("hidden"), true);
    assert.strictEqual(refs.emptyState.classList.contains("hidden"), false);

    refs.valueInput.value = "__missing__";
    assert.strictEqual(filterBulkEditMovePanel(refs, "zzz"), true);
    assert.strictEqual(refs.emptyState.classList.contains("hidden"), false);
  });

  it("updates the selected move destination and keeps the current filter", () => {
    const refs = buildMovePanelRefs();
    renderBulkEditMovePanel(refs, buildMoveSettings());
    refs.searchInput.value = "home";

    assert.strictEqual(
      setBulkEditMovePanelValue(refs, refs.optionsWrap.children[3].dataset.moveValue),
      true
    );
    assert.strictEqual(refs.valueInput.value, refs.optionsWrap.children[3].dataset.moveValue);
    assert.strictEqual(refs.optionsWrap.children[3].attributes["aria-pressed"], "true");
    assert.strictEqual(refs.optionsWrap.children[3].classList.contains("hidden"), false);
    assert.strictEqual(refs.optionsWrap.children[0].classList.contains("hidden"), true);
  });

  it("updates panel filtering without a stored move value input", () => {
    const refs = buildMovePanelRefs();
    renderBulkEditMovePanel(refs, buildMoveSettings());
    refs.searchInput.value = "home";

    assert.strictEqual(setBulkEditMovePanelValue({ ...refs, valueInput: null }, "unused"), true);
    assert.strictEqual(refs.optionsWrap.children[3].classList.contains("hidden"), false);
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

  it("opens, filters, selects, and closes the move popover", () => {
    const nodes = {
      moveToPanel: new FakeElement("div"),
      moveToTrigger: new FakeElement("button"),
      moveToSearchInput: new FakeElement("input"),
      moveToInput: new FakeElement("input"),
      moveToOptions: new FakeElement("div"),
      moveToEmptyState: new FakeElement("div"),
      moveToSummary: new FakeElement("span")
    };
    nodes.moveToPanel.classList.add("hidden");
    renderBulkEditMovePanel(
      {
        valueInput: nodes.moveToInput,
        searchInput: nodes.moveToSearchInput,
        optionsWrap: nodes.moveToOptions,
        emptyState: nodes.moveToEmptyState
      },
      buildMoveSettings()
    );
    let beforeOpenCount = 0;
    const cleanup = setupBulkEditMoveUi(nodes, buildMoveSettings, {
      onBeforeOpen: () => {
        beforeOpenCount += 1;
      }
    });

    nodes.moveToTrigger.listeners.click();
    assert.strictEqual(beforeOpenCount, 1);
    assert.strictEqual(nodes.moveToTrigger.getAttribute("aria-expanded"), "true");
    assert.strictEqual(nodes.moveToPanel.classList.contains("hidden"), false);
    assert.strictEqual(nodes.moveToSearchInput.focusCalls, 1);
    assert.strictEqual(nodes.moveToSummary.textContent, "Move to");

    nodes.moveToSearchInput.value = "home";
    nodes.moveToSearchInput.listeners.input({ target: {} });
    assert.strictEqual(nodes.moveToOptions.children[3].classList.contains("hidden"), false);
    assert.strictEqual(nodes.moveToOptions.children[1].classList.contains("hidden"), false);

    nodes.moveToSearchInput.listeners.input({ target: nodes.moveToSearchInput });
    assert.strictEqual(nodes.moveToOptions.children[3].classList.contains("hidden"), false);
    assert.strictEqual(nodes.moveToOptions.children[1].classList.contains("hidden"), true);

    const disabledOption = nodes.moveToOptions.children[1];
    nodes.moveToOptions.listeners.click({
      target: {
        closest: () => disabledOption
      }
    });
    assert.strictEqual(nodes.moveToInput.value, "");
    assert.strictEqual(nodes.moveToTrigger.getAttribute("aria-expanded"), "true");

    const enabledOption = nodes.moveToOptions.children[3];
    nodes.moveToOptions.listeners.click({
      target: {
        closest: () => enabledOption
      }
    });
    assert.strictEqual(nodes.moveToInput.value, enabledOption.dataset.moveValue);
    assert.strictEqual(nodes.moveToSummary.textContent, "Move to · Home");
    assert.strictEqual(nodes.moveToSearchInput.value, "");
    assert.strictEqual(nodes.moveToTrigger.getAttribute("aria-expanded"), "false");
    assert.strictEqual(nodes.moveToPanel.classList.contains("hidden"), true);

    nodes.moveToTrigger.listeners.click();
    assert.strictEqual(beforeOpenCount, 2);
    documentListeners.mousedown({
      target: {
        closest: (selector) =>
          selector === '[data-test-skedpal="task-bulk-edit-move-to-wrap"]' ? {} : null
      }
    });
    assert.strictEqual(nodes.moveToTrigger.getAttribute("aria-expanded"), "true");

    documentListeners.mousedown({
      target: {
        closest: () => null
      }
    });
    assert.strictEqual(nodes.moveToTrigger.getAttribute("aria-expanded"), "false");

    nodes.moveToTrigger.listeners.click();
    nodes.moveToPanel.listeners.keydown({ key: "Enter" });
    assert.strictEqual(nodes.moveToTrigger.getAttribute("aria-expanded"), "true");
    nodes.moveToPanel.listeners.keydown({
      key: "Escape",
      preventDefault() {},
      stopPropagation() {}
    });
    assert.strictEqual(nodes.moveToTrigger.getAttribute("aria-expanded"), "false");
    assert.strictEqual(nodes.moveToTrigger.focusCalls, 1);

    cleanup();
    assert.strictEqual(documentListeners.mousedown, undefined);
    assert.strictEqual(nodes.moveToTrigger.listeners.click, undefined);
    assert.strictEqual(nodes.moveToTrigger.listeners.keydown, undefined);
    assert.strictEqual(nodes.moveToPanel.listeners.keydown, undefined);
    assert.strictEqual(nodes.moveToSearchInput.listeners.input, undefined);
    assert.strictEqual(nodes.moveToOptions.listeners.click, undefined);
  });

  it("handles missing move settings and summary nodes safely", () => {
    const nodes = {
      moveToPanel: new FakeElement("div"),
      moveToTrigger: new FakeElement("button"),
      moveToSearchInput: new FakeElement("input"),
      moveToInput: new FakeElement("input"),
      moveToOptions: new FakeElement("div"),
      moveToEmptyState: new FakeElement("div"),
      moveToSummary: null
    };
    nodes.moveToPanel.classList.add("hidden");
    renderBulkEditMovePanel(
      {
        valueInput: nodes.moveToInput,
        searchInput: nodes.moveToSearchInput,
        optionsWrap: nodes.moveToOptions,
        emptyState: nodes.moveToEmptyState
      },
      buildMoveSettings()
    );
    const cleanup = setupBulkEditMoveUi(nodes);

    nodes.moveToTrigger.listeners.click();
    assert.strictEqual(nodes.moveToTrigger.getAttribute("aria-expanded"), "true");

    const emptyValueOption = new FakeElement("button");
    emptyValueOption.dataset.bulkEditMoveOption = "true";
    emptyValueOption.setAttribute("data-bulk-edit-move-option", "true");
    nodes.moveToOptions.listeners.click({
      target: {
        closest: () => emptyValueOption
      }
    });
    assert.strictEqual(nodes.moveToInput.value, "");
    assert.strictEqual(nodes.moveToTrigger.getAttribute("aria-expanded"), "false");

    nodes.moveToTrigger.listeners.click();
    nodes.moveToTrigger.listeners.click();
    assert.strictEqual(nodes.moveToTrigger.getAttribute("aria-expanded"), "false");

    cleanup();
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

    const rejected = { ...original };
    assert.strictEqual(
      applyBulkEditMoveUpdate(rejected, original, {
        section: "",
        subsection: "ignored"
      }),
      false
    );
    assert.deepStrictEqual(rejected, original);
  });

  it("assigns a section to an existing unsectioned task", () => {
    const task = {};
    const next = {};

    assert.strictEqual(
      applyBulkEditMoveUpdate(next, task, {
        section: "section-a",
        subsection: ""
      }),
      true
    );
    assert.deepStrictEqual(next, { section: "section-a", subsection: "" });
  });

  it("detaches moved root subtasks and assigns a destination order", () => {
    const task = {
      id: "child",
      section: "section-a",
      subsection: "",
      subtaskParentId: "parent",
      order: 1.01
    };
    const next = { ...task };

    assert.strictEqual(
      applyBulkEditMoveMetadataUpdate(
        next,
        task,
        { section: "section-b", subsection: "" },
        {
          rootMoveIds: new Set(["child"]),
          movedTaskIds: new Set(["child", "grandchild"]),
          rootOrderByTaskId: new Map([["child", 4]])
        }
      ),
      true
    );
    assert.strictEqual(next.section, "section-b");
    assert.strictEqual(next.subtaskParentId, null);
    assert.strictEqual(next.order, 4);
  });

  it("keeps moved hierarchy intact when the parent is part of the same bulk move", () => {
    const task = {
      id: "child",
      section: "section-a",
      subsection: "",
      subtaskParentId: "parent",
      order: 1.01
    };
    const next = { ...task };

    assert.strictEqual(
      applyBulkEditMoveMetadataUpdate(
        next,
        task,
        { section: "section-b", subsection: "" },
        {
          rootMoveIds: new Set(["parent"]),
          movedTaskIds: new Set(["parent", "child"]),
          rootOrderByTaskId: new Map()
        }
      ),
      true
    );
    assert.strictEqual(next.subtaskParentId, "parent");
    assert.strictEqual(next.order, 1.01);
  });

  it("returns false when bulk move metadata does not change the destination", () => {
    const task = {
      id: "child",
      section: "section-a",
      subsection: "",
      subtaskParentId: "parent",
      order: 1.01
    };
    const next = { ...task };

    assert.strictEqual(
      applyBulkEditMoveMetadataUpdate(
        next,
        task,
        { section: "section-a", subsection: "" },
        {
          rootMoveIds: new Set(["child"]),
          movedTaskIds: new Set(["child"]),
          rootOrderByTaskId: new Map([["child", 3]])
        }
      ),
      false
    );
    assert.deepStrictEqual(next, task);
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
