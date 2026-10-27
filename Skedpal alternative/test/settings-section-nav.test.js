import assert from "assert";
import { describe, it, beforeEach } from "mocha";

class FakeItem {
  constructor(keyName, keyValue) {
    this.dataset = { [keyName]: keyValue };
    this.attributes = {};
    this.className = "";
    this.hidden = false;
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
}

class FakeSettingsView {
  constructor(buttons, panels) {
    this.buttons = buttons;
    this.panels = panels;
    this.listeners = {};
  }

  querySelectorAll(selector) {
    if (selector === "[data-settings-section]") {return this.buttons;}
    if (selector === "[data-settings-panel]") {return this.panels;}
    return [];
  }

  querySelector(_selector) {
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

  beforeEach(() => {
    buttons = [
      new FakeItem("settingsSection", "general"),
      new FakeItem("settingsSection", "sections"),
      new FakeItem("settingsSection", "timemaps")
    ];
    panels = [
      new FakeItem("settingsPanel", "general"),
      new FakeItem("settingsPanel", "sections"),
      new FakeItem("settingsPanel", "timemaps")
    ];
    settingsView = new FakeSettingsView(buttons, panels);
    domRefs.settingsView = settingsView;
    state.settingsActiveSection = "general";
    state.settingsCache = { codexChatEnabled: false };
  });

  it("shows only the active settings panel", () => {
    state.settingsActiveSection = "backup";
    syncSettingsSectionNav(settingsView);

    assert.strictEqual(buttons[0].attributes["aria-pressed"], "true");
    assert.ok(buttons[0].className.includes("inline-flex"));
    assert.strictEqual(buttons[1].attributes["aria-pressed"], "false");
    assert.strictEqual(buttons[2].attributes["aria-pressed"], "false");
    assert.strictEqual(panels[0].hidden, false);
    assert.strictEqual(panels[1].hidden, true);
    assert.strictEqual(panels[2].hidden, true);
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

    cleanup();
    assert.strictEqual(settingsView.listeners.click, undefined);
  });

  it("maps the legacy colors section to theme and other smaller sections to general", () => {
    assert.strictEqual(setActiveSettingsSection("colors"), true);
    assert.strictEqual(state.settingsActiveSection, "theme");
    assert.strictEqual(setActiveSettingsSection("calendar"), true);
    assert.strictEqual(state.settingsActiveSection, "general");
    assert.strictEqual(setActiveSettingsSection("backup"), false);
    assert.strictEqual(setActiveSettingsSection("reschedule"), false);
  });

  it("treats task batches as a first-class settings section", () => {
    buttons = [
      new FakeItem("settingsSection", "zones"),
      new FakeItem("settingsSection", "task-batches"),
      new FakeItem("settingsSection", "skills")
    ];
    panels = [
      new FakeItem("settingsPanel", "zones"),
      new FakeItem("settingsPanel", "task-batches"),
      new FakeItem("settingsPanel", "skills")
    ];
    settingsView = new FakeSettingsView(buttons, panels);

    assert.strictEqual(setActiveSettingsSection("task-batches"), true);
    syncSettingsSectionNav(settingsView);

    assert.strictEqual(state.settingsActiveSection, "task-batches");
    assert.strictEqual(buttons[0].attributes["aria-pressed"], "false");
    assert.strictEqual(buttons[1].attributes["aria-pressed"], "true");
    assert.strictEqual(panels[0].hidden, true);
    assert.strictEqual(panels[1].hidden, false);
  });

  it("hides the skills section until chat skills are enabled", () => {
    buttons = [
      new FakeItem("settingsSection", "general"),
      new FakeItem("settingsSection", "skills")
    ];
    panels = [
      new FakeItem("settingsPanel", "general"),
      new FakeItem("settingsPanel", "skills")
    ];
    settingsView = new FakeSettingsView(buttons, panels);
    state.settingsActiveSection = "skills";
    state.settingsCache = { codexChatEnabled: false };

    syncSettingsSectionNav(settingsView);

    assert.strictEqual(buttons[0].attributes["aria-pressed"], "true");
    assert.strictEqual(buttons[1].hidden, true);
    assert.strictEqual(panels[0].hidden, false);
    assert.strictEqual(panels[1].hidden, true);

    state.settingsCache = { codexChatEnabled: true };
    setActiveSettingsSection("skills");
    syncSettingsSectionNav(settingsView);

    assert.strictEqual(buttons[1].hidden, false);
    assert.strictEqual(buttons[1].attributes["aria-pressed"], "true");
    assert.strictEqual(panels[1].hidden, false);
  });
});
