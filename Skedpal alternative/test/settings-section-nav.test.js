import assert from "assert";
import { describe, it, beforeEach } from "mocha";

class FakeItem {
  constructor(keyName, keyValue, rectTop = 0) {
    this.dataset = { [keyName]: keyValue };
    this.attributes = {};
    this.className = "";
    this.hidden = false;
    this.rectTop = rectTop;
    this.style = {};
    this._classSet = new Set();
    this.classList = {
      toggle: (name, force) => {
        if (name !== "hidden") {return;}
        this.hidden = Boolean(force);
        if (this.hidden) {this._classSet.add(name);}
        else {this._classSet.delete(name);}
      }
    };
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
  }

  getBoundingClientRect() {
    return {
      top: this.rectTop,
      left: 0,
      right: 0,
      bottom: this.rectTop,
      width: 0,
      height: 0
    };
  }
}

class FakeSettingsView {
  constructor(buttons, panels, compactCard, layout) {
    this.buttons = buttons;
    this.panels = panels;
    this.compactCard = compactCard;
    this.layout = layout;
    this.listeners = {};
  }

  querySelectorAll(selector) {
    if (selector === "[data-settings-section]") {return this.buttons;}
    if (selector === "[data-settings-panel]") {return this.panels;}
    return [];
  }

  querySelector(selector) {
    if (selector === "[data-test-skedpal='settings-compact-card']") {return this.compactCard;}
    if (selector === "[data-test-skedpal='settings-section-layout']") {return this.layout;}
    if (selector === "[data-settings-section][aria-pressed='true']") {
      return this.buttons.find((button) => button.attributes["aria-pressed"] === "true") || null;
    }
    return null;
  }

  addEventListener(type, handler) {
    this.listeners[type] = handler;
  }

  removeEventListener(type, handler) {
    if (this.listeners[type] === handler) {
      delete this.listeners[type];
    }
  }
}

global.document = {
  querySelectorAll: () => [],
  getElementById: () => null,
  querySelector: () => null
};
global.window = {
  innerWidth: 1280,
  listeners: {},
  addEventListener(type, handler) {
    this.listeners[type] = handler;
  },
  removeEventListener(type, handler) {
    if (this.listeners[type] === handler) {
      delete this.listeners[type];
    }
  }
};

const { domRefs } = await import("../src/ui/constants.js");
const { state } = await import("../src/ui/state/page-state.js");
const {
  initSettingsSectionNav,
  setActiveSettingsSection,
  syncSettingsSectionNav
} = await import("../src/ui/settings-section-nav.js");

describe("settings section nav", () => {
  let buttons;
  let panels;
  let settingsView;
  let compactCard;
  let layout;

  beforeEach(() => {
    buttons = [
      new FakeItem("settingsSection", "general", 48),
      new FakeItem("settingsSection", "sections", 104),
      new FakeItem("settingsSection", "timemaps", 216)
    ];
    panels = [
      new FakeItem("settingsPanel", "general"),
      new FakeItem("settingsPanel", "sections"),
      new FakeItem("settingsPanel", "timemaps")
    ];
    compactCard = { style: {} };
    layout = {
      getBoundingClientRect() {
        return {
          top: 40,
          left: 0,
          right: 0,
          bottom: 40,
          width: 0,
          height: 0
        };
      }
    };
    settingsView = new FakeSettingsView(buttons, panels, compactCard, layout);
    domRefs.settingsView = settingsView;
    state.settingsActiveSection = "general";
    global.window.innerWidth = 1280;
    global.window.listeners = {};
  });

  it("shows only the active settings panel", () => {
    state.settingsActiveSection = "backup";
    syncSettingsSectionNav(settingsView);

    assert.strictEqual(buttons[0].attributes["aria-pressed"], "true");
    assert.strictEqual(buttons[1].attributes["aria-pressed"], "false");
    assert.strictEqual(buttons[2].attributes["aria-pressed"], "false");
    assert.strictEqual(panels[0].hidden, false);
    assert.strictEqual(panels[1].hidden, true);
    assert.strictEqual(panels[2].hidden, true);
    assert.strictEqual(compactCard.style.marginTop, "8px");
  });

  it("falls back to the general panel for invalid values", () => {
    const didChange = setActiveSettingsSection("not-real");
    syncSettingsSectionNav(settingsView);

    assert.strictEqual(didChange, false);
    assert.strictEqual(state.settingsActiveSection, "general");
    assert.strictEqual(buttons[0].attributes["aria-pressed"], "true");
    assert.strictEqual(buttons[1].attributes["aria-pressed"], "false");
    assert.strictEqual(panels[0].hidden, false);
    assert.strictEqual(panels[1].hidden, true);
  });

  it("updates the active section when a nav button is clicked", () => {
    const cleanup = initSettingsSectionNav();
    settingsView.listeners.click({
      target: {
        closest: (selector) => (selector === "[data-settings-section]" ? buttons[0] : null)
      }
    });

    assert.strictEqual(state.settingsActiveSection, "general");
    assert.strictEqual(buttons[0].attributes["aria-pressed"], "true");
    assert.strictEqual(panels[0].hidden, false);
    assert.strictEqual(compactCard.style.marginTop, "8px");

    cleanup();
    assert.strictEqual(settingsView.listeners.click, undefined);
    assert.strictEqual(global.window.listeners.resize, undefined);
  });

  it("maps old smaller section ids to general", () => {
    assert.strictEqual(setActiveSettingsSection("colors"), false);
    assert.strictEqual(state.settingsActiveSection, "general");
    assert.strictEqual(setActiveSettingsSection("calendar"), false);
    assert.strictEqual(setActiveSettingsSection("backup"), false);
    assert.strictEqual(setActiveSettingsSection("reschedule"), false);
  });

  it("offsets the settings content card to the active nav button on desktop", () => {
    state.settingsActiveSection = "timemaps";

    syncSettingsSectionNav(settingsView);

    assert.strictEqual(buttons[2].attributes["aria-pressed"], "true");
    assert.strictEqual(compactCard.style.marginTop, "176px");
  });

  it("resets the content offset on narrow layouts", () => {
    global.window.innerWidth = 900;
    state.settingsActiveSection = "timemaps";

    syncSettingsSectionNav(settingsView);

    assert.strictEqual(compactCard.style.marginTop, "");
  });
});
