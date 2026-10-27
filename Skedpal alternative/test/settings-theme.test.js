import assert from "assert";
import { beforeEach, describe, it } from "mocha";

class FakeElement {
  constructor() {
    this.dataset = {};
    this.attributes = {};
    this.children = [];
    this.id = "";
    this.textContent = "";
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
  }
}

class FakeDocument {
  constructor(buttons = [], priorityInputs = [], priorityResetButtons = []) {
    this.buttons = buttons;
    this.priorityInputs = priorityInputs;
    this.priorityResetButtons = priorityResetButtons;
    this.listeners = {};
    this.head = new FakeElement();
    this.head.children = [];
    this.documentElement = new FakeElement();
    this.documentElement.ownerDocument = this;
    this.defaultView = {
      localStorage: {
        values: new Map(),
        setItem: (key, value) => this.defaultView.localStorage.values.set(key, value)
      }
    };
  }

  querySelectorAll(selector) {
    if (selector === "[data-theme-option]") {return this.buttons;}
    if (selector === "[data-priority-color]") {return this.priorityInputs;}
    return selector === "[data-priority-colors-reset]" ? this.priorityResetButtons : [];
  }

  addEventListener(type, handler) {
    this.listeners[type] = handler;
  }

  removeEventListener(type, handler) {
    if (this.listeners[type] === handler) {delete this.listeners[type];}
  }

  getElementById(id) {
    return this.head.children.find((child) => child.id === id) || null;
  }

  createElement() {
    const element = new FakeElement();
    element.ownerDocument = this;
    return element;
  }
}

function createThemeButton(themeId) {
  const button = new FakeElement();
  button.dataset.themeOption = themeId;
  return button;
}

function createPriorityInput(priority, value = "#000000") {
  const input = new FakeElement();
  input.dataset.priorityColor = priority;
  input.value = value;
  return input;
}

FakeElement.prototype.appendChild = function appendChild(child) {
  this.children.push(child);
  return child;
};

const { state } = await import("../src/ui/state/page-state.js");
const {
  applyThemePreference,
  initThemeSettings,
  syncPriorityColorSettingUi,
  syncThemeSettingUi
} = await import("../src/ui/settings-theme.js");

describe("settings theme", () => {
  let buttons;
  let root;

  beforeEach(() => {
    buttons = [createThemeButton("dark-graphite"), createThemeButton("light-sky")];
    root = new FakeDocument(buttons);
    state.settingsCache = { themeId: "dark-graphite" };
  });

  it("synchronizes selected theme controls using the saved setting", () => {
    const selected = syncThemeSettingUi("light-sky", root);

    assert.strictEqual(selected.id, "light-sky");
    assert.strictEqual(buttons[0].attributes["aria-pressed"], "false");
    assert.strictEqual(buttons[1].attributes["aria-pressed"], "true");
  });

  it("applies a saved preference to the document root", () => {
    const selected = applyThemePreference("light-sky", root);

    assert.strictEqual(selected.mode, "light");
    assert.strictEqual(root.documentElement.dataset.themeId, "light-sky");
    assert.strictEqual(root.defaultView.localStorage.values.get("skedpal-theme-id-v1"), "light-sky");
  });

  it("persists a clicked theme and removes its listener on cleanup", () => {
    const saved = [];
    const cleanup = initThemeSettings((partial, message) => saved.push([partial, message]), root);

    root.listeners.click({ target: { closest: () => buttons[1] } });

    assert.deepStrictEqual(saved, [[{ themeId: "light-sky" }, "Failed to save theme preference."]]);
    assert.strictEqual(root.documentElement.dataset.themeId, "light-sky");
    assert.strictEqual(buttons[1].attributes["aria-pressed"], "true");
    cleanup();
    assert.strictEqual(root.listeners.click, undefined);
  });

  it("applies and persists custom priority colors", () => {
    const priorityInputs = [createPriorityInput("5")];
    root = new FakeDocument(buttons, priorityInputs);
    state.settingsCache = { themeId: "dark-graphite", priorityColors: {} };
    const saved = [];
    const cleanup = initThemeSettings((partial, message) => saved.push([partial, message]), root);

    priorityInputs[0].value = "#123456";
    root.listeners.input({ target: { closest: () => priorityInputs[0] } });

    assert.strictEqual(syncPriorityColorSettingUi({ 5: "#123456" }, root)[5], "#123456");
    assert.strictEqual(state.settingsCache.priorityColors[5], "#123456");
    assert.ok(saved.some(([partial]) => partial.priorityColors?.[5] === "#123456"));
    assert.ok(root.getElementById("skedpal-theme").textContent.includes("--color-priority-5:#123456"));
    cleanup();
  });

  it("resets priority colors to their defaults", () => {
    const priorityInputs = [createPriorityInput("5")];
    const resetButton = new FakeElement();
    root = new FakeDocument(buttons, priorityInputs, [resetButton]);
    state.settingsCache = { themeId: "dark-graphite", priorityColors: { 5: "#123456" } };
    const saved = [];
    const cleanup = initThemeSettings((partial, message) => saved.push([partial, message]), root);

    root.listeners.click({ target: { closest: () => resetButton } });

    assert.deepStrictEqual(state.settingsCache.priorityColors, {});
    assert.strictEqual(priorityInputs[0].value, "#e41e40");
    assert.deepStrictEqual(saved.at(-1), [{ priorityColors: {} }, "Failed to reset priority colors."]);
    assert.ok(root.getElementById("skedpal-theme").textContent.includes("--color-priority-5:#e41e40"));
    cleanup();
  });

  it("ignores clicks outside a theme option and tolerates missing roots", () => {
    const saved = [];
    const cleanup = initThemeSettings((partial) => saved.push(partial), root);
    root.listeners.click({ target: { closest: () => null } });

    assert.deepStrictEqual(saved, []);
    assert.doesNotThrow(() => syncThemeSettingUi("dark-graphite", null));
    assert.doesNotThrow(() => applyThemePreference("dark-graphite", null));
    cleanup();
  });
});
