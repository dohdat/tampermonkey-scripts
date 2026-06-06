import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";

import {
  filterChatSkillSuggestions,
  initCodexChatSkillPicker
} from "../src/ui/codex-chat-skill-picker.js";

class FakeClassList {
  constructor(initial = "") {
    this.values = new Set(String(initial).split(/\s+/).filter(Boolean));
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

function dataKeyFromAttr(name) {
  return name
    .slice("data-".length)
    .split("-")
    .map((part, index) => (index === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1)))
    .join("");
}

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.attributes = {};
    this.children = [];
    this.classList = new FakeClassList();
    this.dataset = {};
    this.hidden = false;
    this.listeners = {};
    this.parentElement = null;
    this.textContent = "";
    this.value = "";
  }

  set className(value) {
    this._className = String(value || "");
    this.classList = new FakeClassList(this._className);
  }

  get className() {
    return this._className || "";
  }

  appendChild(child) {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  replaceChildren(...children) {
    this.children = [];
    children.forEach((child) => this.appendChild(child));
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (name.startsWith("data-")) {
      this.dataset[dataKeyFromAttr(name)] = String(value);
    }
  }

  addEventListener(type, handler) {
    this.listeners[type] = handler;
  }

  removeEventListener(type, handler) {
    if (this.listeners[type] === handler) {
      delete this.listeners[type];
    }
  }

  closest(selector) {
    let node = this;
    while (node) {
      const dataAttr = selector.match(/^\[data-([a-z0-9-]+)\]$/)?.[1];
      if (dataAttr && node.attributes?.[`data-${dataAttr}`] !== undefined) {
        return node;
      }
      node = node.parentElement;
    }
    return null;
  }

  focus() {
    global.document.activeElement = this;
  }
}

const originalDocument = global.document;
const originalConsoleWarn = console.warn;

function installDom() {
  global.document = {
    activeElement: null,
    createElement: (tagName) => new FakeElement(tagName)
  };
}

async function flushAsync() {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

function createPicker(options = {}) {
  const input = new FakeElement("textarea");
  const skillList = new FakeElement("div");
  skillList.hidden = true;
  const picker = initCodexChatSkillPicker({
    input,
    skillList,
    loadSkillsFn: options.loadSkillsFn || (() => options.skills || [])
  });
  return { input, picker, skillList };
}

function deferred() {
  const result = {};
  result.promise = new Promise((resolve) => {
    result.resolve = resolve;
  });
  return result;
}

describe("codex chat skill picker", () => {
  beforeEach(() => {
    installDom();
    console.warn = () => {};
  });

  afterEach(() => {
    global.document = originalDocument;
    console.warn = originalConsoleWarn;
  });

  it("filters saved skills by trigger or name and tolerates non-array input", () => {
    const skills = [
      { name: "Weekly Review", trigger: "weekly-review" },
      { name: "Daily Standup", trigger: "daily-standup" }
    ];

    assert.deepStrictEqual(filterChatSkillSuggestions(null, "daily"), []);
    assert.deepStrictEqual(
      filterChatSkillSuggestions(skills, "").map((skill) => skill.trigger),
      ["daily-standup", "weekly-review"]
    );
    assert.deepStrictEqual(
      filterChatSkillSuggestions(skills, "review").map((skill) => skill.trigger),
      ["weekly-review"]
    );
  });

  it("returns no-op behavior when the picker is initialized without DOM nodes", () => {
    const picker = initCodexChatSkillPicker({
      input: null,
      skillList: null,
      loadSkillsFn: () => []
    });

    assert.strictEqual(
      picker.handleKeydown({ key: "ArrowDown", preventDefault: () => {} }),
      false
    );
    assert.doesNotThrow(() => picker.clear());
    assert.doesNotThrow(() => picker.cleanup());
  });

  it("renders an empty state for unmatched skills and hides it with Escape", async () => {
    const { input, picker, skillList } = createPicker({
      skills: [{ name: "Daily Standup", trigger: "daily-standup" }]
    });

    input.value = "$weekly";
    input.listeners.input();
    await flushAsync();

    assert.strictEqual(skillList.hidden, false);
    assert.strictEqual(skillList.children[0].attributes["data-test-skedpal"], "codex-chatbot-skill-empty");

    let prevented = false;
    assert.strictEqual(
      picker.handleKeydown({
        key: "Escape",
        preventDefault: () => {
          prevented = true;
        }
      }),
      true
    );
    assert.strictEqual(prevented, true);
    assert.strictEqual(skillList.hidden, true);
  });

  it("uses the innerHTML clear fallback and ignores unhandled visible keys", async () => {
    const { input, picker, skillList } = createPicker({
      skills: [{ name: "Daily Standup", trigger: "daily-standup" }]
    });
    skillList.replaceChildren = undefined;
    skillList.innerHTML = "old";

    input.value = "$";
    input.listeners.input();
    await flushAsync();

    assert.strictEqual(skillList.hidden, false);
    assert.strictEqual(skillList.innerHTML, "");
    assert.strictEqual(picker.handleKeydown({ key: "a", preventDefault: () => {} }), false);
    picker.clear();
    assert.strictEqual(skillList.hidden, true);
  });

  it("does not select suggestions without usable triggers", async () => {
    const { input, picker, skillList } = createPicker({
      skills: [{ name: "", trigger: "" }]
    });

    input.value = "$";
    input.listeners.input();
    await flushAsync();

    let prevented = false;
    assert.strictEqual(skillList.children[0].children[0].textContent, "Untitled skill");
    assert.strictEqual(
      picker.handleKeydown({
        key: "Enter",
        preventDefault: () => {
          prevented = true;
        }
      }),
      false
    );
    assert.strictEqual(prevented, false);
    assert.strictEqual(input.value, "$");
  });

  it("cycles suggestions upward and selects with Tab", async () => {
    const { input, picker, skillList } = createPicker({
      skills: [
        { name: "Daily Standup", trigger: "daily-standup" },
        { name: "Weekly Review", trigger: "weekly-review" }
      ]
    });

    input.value = "$";
    input.listeners.input();
    await flushAsync();

    let preventedArrow = false;
    assert.strictEqual(
      picker.handleKeydown({
        key: "ArrowUp",
        preventDefault: () => {
          preventedArrow = true;
        }
      }),
      true
    );
    assert.strictEqual(preventedArrow, true);
    assert.strictEqual(skillList.children[1].attributes["aria-selected"], "true");

    let preventedTab = false;
    assert.strictEqual(
      picker.handleKeydown({
        key: "Tab",
        preventDefault: () => {
          preventedTab = true;
        }
      }),
      true
    );
    assert.strictEqual(preventedTab, true);
    assert.strictEqual(input.value, "$weekly-review ");
    assert.strictEqual(global.document.activeElement, input);
  });

  it("selects clicked suggestions and ignores unrelated clicks", async () => {
    const { input, picker, skillList } = createPicker({
      skills: [{ name: "Daily Standup", trigger: "daily-standup" }]
    });

    input.value = "$";
    input.listeners.input();
    await flushAsync();

    const option = skillList.children[0];
    let prevented = false;
    skillList.listeners.click({
      target: option.children[0],
      preventDefault: () => {
        prevented = true;
      }
    });

    assert.strictEqual(prevented, true);
    assert.strictEqual(input.value, "$daily-standup ");

    input.value = "$";
    input.listeners.input();
    await flushAsync();
    skillList.listeners.click({ target: new FakeElement("span"), preventDefault: () => {} });
    assert.strictEqual(input.value, "$");
    picker.cleanup();
  });

  it("clears when the loader fails or input is no longer a skill query", async () => {
    const { input, picker, skillList } = createPicker({
      loadSkillsFn: async () => {
        throw new Error("no skills");
      }
    });

    input.value = "$";
    input.listeners.input();
    await flushAsync();

    assert.strictEqual(skillList.hidden, true);

    const healthy = createPicker({ skills: [{ name: "Daily Standup", trigger: "daily-standup" }] });
    healthy.input.value = "plain text";
    healthy.input.listeners.input();
    await flushAsync();
    assert.strictEqual(healthy.skillList.hidden, true);
    picker.cleanup();
    healthy.picker.cleanup();
  });

  it("ignores stale async skill loads", async () => {
    const loads = [];
    const { input, skillList } = createPicker({
      loadSkillsFn: () => {
        const load = deferred();
        loads.push(load);
        return load.promise;
      }
    });

    input.value = "$d";
    input.listeners.input();
    input.value = "$w";
    input.listeners.input();

    loads[1].resolve([{ name: "Weekly Review", trigger: "weekly-review" }]);
    await flushAsync();
    assert.strictEqual(skillList.children[0].dataset.codexChatSkillTrigger, "weekly-review");

    loads[0].resolve([{ name: "Daily Standup", trigger: "daily-standup" }]);
    await flushAsync();
    assert.strictEqual(skillList.children[0].dataset.codexChatSkillTrigger, "weekly-review");
  });
});
