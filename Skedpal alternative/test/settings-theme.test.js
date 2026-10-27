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
  constructor(buttons = []) {
    this.buttons = buttons;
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
    return selector === "[data-theme-option]" ? this.buttons : [];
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

FakeElement.prototype.appendChild = function appendChild(child) {
  this.children.push(child);
  return child;
};

const { state } = await import("../src/ui/state/page-state.js");
const {
  applyThemePreference,
  initThemeSettings,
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
