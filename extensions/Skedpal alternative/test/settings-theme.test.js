import assert from "assert";
import { beforeEach, describe, it } from "mocha";

class FakeElement {
  constructor() {
    this.dataset = {};
    this.attributes = {};
    this.children = [];
    this.id = "";
    this.textContent = "";
    this.style = { setProperty() {} };
    const classes = new Set(["hidden"]);
    this.classList = {
      add: (className) => classes.add(className),
      contains: (className) => classes.has(className),
      remove: (className) => classes.delete(className),
      toggle: (className, force) => force ? classes.add(className) : classes.delete(className)
    };
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
  }
}

class FakeDocument {
  constructor(buttons = [], priorityInputs = [], priorityResetButtons = [], priorityPresetButtons = [], priorityHexInputs = [], priorityOpenButtons = [], priorityModal = null, themeModeButtons = [], themeModeGroups = []) {
    this.buttons = buttons;
    this.priorityInputs = priorityInputs;
    this.priorityResetButtons = priorityResetButtons;
    this.priorityPresetButtons = priorityPresetButtons;
    this.priorityHexInputs = priorityHexInputs;
    this.priorityOpenButtons = priorityOpenButtons;
    this.priorityModal = priorityModal;
    this.themeModeButtons = themeModeButtons;
    this.themeModeGroups = themeModeGroups;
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
    if (selector === "[data-theme-mode-option]") {return this.themeModeButtons;}
    if (selector === "[data-theme-mode-group]") {return this.themeModeGroups;}
    if (selector === "[data-priority-color]") {return this.priorityInputs;}
    if (selector === "[data-priority-color-preset-container]") {return [];}
    if (selector === "[data-priority-color-preset]") {return this.priorityPresetButtons;}
    if (selector === "[data-priority-color-hex]") {return this.priorityHexInputs;}
    if (selector === "[data-priority-color-open]") {return this.priorityOpenButtons;}
    return selector === "[data-priority-colors-reset]" ? this.priorityResetButtons : [];
  }

  querySelector(selector) {
    return selector === "[data-priority-color-modal]" ? this.priorityModal : null;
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

function createThemeModeButton(mode) {
  const button = new FakeElement();
  button.dataset.themeModeOption = mode;
  return button;
}

function createThemeModeGroup(mode) {
  const group = new FakeElement();
  group.dataset.themeModeGroup = mode;
  return group;
}

function createPriorityInput(priority, value = "#000000") {
  const input = new FakeElement();
  input.dataset.priorityColor = priority;
  input.value = value;
  return input;
}

function createPriorityPresetButton(priority, value) {
  const button = new FakeElement();
  button.dataset.priorityColorPreset = priority;
  button.dataset.priorityColorValue = value;
  return button;
}

function createPriorityHexInput(priority, value = "#000000") {
  const input = new FakeElement();
  input.dataset.priorityColor = priority;
  input.value = value;
  return input;
}

function createPriorityOpenButton(priority) {
  const button = new FakeElement();
  button.dataset.priorityColorOpen = priority;
  return button;
}

function createPriorityModal(root, priorityInput, priorityHexInput) {
  const modal = new FakeElement();
  const title = new FakeElement();
  const presetContainer = new FakeElement();
  modal.ownerDocument = root;
  modal.querySelector = (selector) => selector === '[data-test-skedpal="priority-color-modal-title"]' ? title : null;
  modal.querySelectorAll = (selector) => {
    if (selector === "[data-priority-color]") {return [priorityInput];}
    if (selector === "[data-priority-color-hex]") {return [priorityHexInput];}
    return selector === "[data-priority-color-preset-container]" ? [presetContainer] : [];
  };
  return { modal, title, presetContainer };
}

FakeElement.prototype.appendChild = function appendChild(child) {
  this.children.push(child);
  return child;
};

FakeElement.prototype.replaceChildren = function replaceChildren(...children) {
  this.children = children;
};

const { state } = await import("../src/ui/state/page-state.js");
const {
  applyThemePreference,
  initThemeSettings,
  openColorPicker,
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

  it("switches the visible theme mode without changing the selected theme", () => {
    const lightModeButton = createThemeModeButton("light");
    const darkModeButton = createThemeModeButton("dark");
    const lightGroup = createThemeModeGroup("light");
    const darkGroup = createThemeModeGroup("dark");
    lightModeButton.closest = (selector) => selector === "[data-theme-mode-option]" ? lightModeButton : null;
    root = new FakeDocument(buttons, [], [], [], [], [], null, [lightModeButton, darkModeButton], [lightGroup, darkGroup]);
    const cleanup = initThemeSettings(() => {}, root);

    root.listeners.click({ target: lightModeButton });

    assert.strictEqual(lightModeButton.attributes["aria-pressed"], "true");
    assert.strictEqual(darkModeButton.attributes["aria-pressed"], "false");
    assert.strictEqual(lightGroup.classList.contains("hidden"), false);
    assert.strictEqual(darkGroup.classList.contains("hidden"), true);
    assert.strictEqual(root.documentElement.dataset.themeId, "dark-graphite");
    cleanup();
  });

  it("previews each palette using the colors it applies", () => {
    const previewColors = buttons.map((button) => {
      const colors = new Map();
      button.style.setProperty = (name, value) => colors.set(name, value);
      return colors;
    });
    const cleanup = initThemeSettings(() => {}, root);

    assert.strictEqual(previewColors[0].get("--theme-preview-page"), "#18181b");
    assert.strictEqual(previewColors[1].get("--theme-preview-page"), "#f0f9ff");
    assert.strictEqual(previewColors[1].get("--theme-preview-panel"), "#ffffff");
    assert.strictEqual(previewColors[1].get("--theme-preview-accent"), "#0284c7");
    cleanup();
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

  it("applies common swatches and custom hex colors to a priority", () => {
    const priorityInput = createPriorityInput("4");
    const priorityHexInput = createPriorityHexInput("4");
    const purplePreset = createPriorityPresetButton("4", "#8b5cf6");
    purplePreset.closest = (selector) => selector === "[data-priority-color-preset]" ? purplePreset : null;
    priorityHexInput.closest = (selector) => selector === "[data-priority-color],[data-priority-color-hex]" ? priorityHexInput : null;
    root = new FakeDocument(buttons, [priorityInput], [], [purplePreset], [priorityHexInput]);
    state.settingsCache = { themeId: "dark-graphite", priorityColors: {} };
    const saved = [];
    const cleanup = initThemeSettings((partial, message) => saved.push([partial, message]), root);

    root.listeners.click({ target: purplePreset });
    assert.strictEqual(priorityInput.value, "#8b5cf6");
    assert.strictEqual(priorityHexInput.value, "#8b5cf6");

    priorityHexInput.value = "#7c3aed";
    root.listeners.input({ target: priorityHexInput });
    assert.strictEqual(state.settingsCache.priorityColors[4], "#7c3aed");
    assert.ok(saved.some(([partial]) => partial.priorityColors?.[4] === "#7c3aed"));
    cleanup();
  });

  it("opens and closes a compact priority color picker", () => {
    const priorityInput = createPriorityInput("4");
    const priorityHexInput = createPriorityHexInput("4");
    const openButton = createPriorityOpenButton("4");
    const saveButton = new FakeElement();
    saveButton.dataset.priorityColorModalAction = "save";
    const cancelButton = new FakeElement();
    cancelButton.dataset.priorityColorModalAction = "cancel";
    openButton.closest = (selector) => selector === "[data-priority-color-open]" ? openButton : null;
    priorityHexInput.closest = (selector) => selector === "[data-priority-color],[data-priority-color-hex]" ? priorityHexInput : null;
    saveButton.closest = (selector) => selector === "[data-priority-color-modal-action]" ? saveButton : null;
    cancelButton.closest = (selector) => selector === "[data-priority-color-modal-action]" ? cancelButton : null;
    root = new FakeDocument(buttons, [priorityInput], [], [], [priorityHexInput], [openButton]);
    const { modal, title } = createPriorityModal(root, priorityInput, priorityHexInput);
    const titleFocus = [];
    title.focus = (options) => titleFocus.push(options);
    root.priorityModal = modal;
    state.settingsCache = { themeId: "dark-graphite", priorityColors: {} };
    const saved = [];
    const cleanup = initThemeSettings((partial) => saved.push(partial), root);

    root.listeners.click({ target: openButton });
    assert.strictEqual(modal.classList.contains("hidden"), false);
    assert.strictEqual(modal.attributes["aria-hidden"], "false");
    assert.strictEqual(title.textContent, "Priority 2");
    assert.deepStrictEqual(titleFocus, [{ preventScroll: true }]);

    priorityHexInput.value = "#7c3aed";
    root.listeners.input({ target: priorityHexInput });
    assert.strictEqual(state.settingsCache.priorityColors[4], undefined);
    root.listeners.click({ target: cancelButton });
    assert.strictEqual(modal.classList.contains("hidden"), true);

    root.listeners.click({ target: openButton });
    priorityHexInput.value = "#7c3aed";
    root.listeners.input({ target: priorityHexInput });
    root.listeners.click({ target: saveButton });
    assert.strictEqual(state.settingsCache.priorityColors[4], "#7c3aed");
    assert.ok(saved.some((partial) => partial.priorityColors?.[4] === "#7c3aed"));
    assert.strictEqual(modal.classList.contains("hidden"), true);
    cleanup();
  });

  it("uses the same palette for a draft color without saving priority settings", () => {
    const priorityInput = createPriorityInput("5");
    const hexInput = createPriorityHexInput("5");
    const { modal, title, presetContainer } = createPriorityModal(root, priorityInput, hexInput);
    root.priorityModal = modal;
    root.priorityInputs = [priorityInput];
    root.priorityHexInputs = [hexInput];
    const prioritySaves = [];
    const draftSaves = [];
    let returnedFocus = false;
    const trigger = { focus() { returnedFocus = true; } };
    const cleanup = initThemeSettings((partial) => prioritySaves.push(partial), root);
    const options = {
      context: "timemap", title: "TimeMap color", value: "#abcdef",
      trigger, onSave: (color) => draftSaves.push(color)
    };
    openColorPicker(options, root);
    assert.strictEqual(title.textContent, "TimeMap color");
    assert.strictEqual(hexInput.value, "#abcdef");
    const preset = presetContainer.children[0].children[0];
    preset.closest = (selector) => selector === "[data-priority-color-preset]" ? preset : null;
    root.priorityPresetButtons = [preset];
    root.listeners.click({ target: preset });
    assert.strictEqual(hexInput.value, preset.dataset.priorityColorValue);
    assert.deepStrictEqual(draftSaves, []);

    root.listeners.keydown({ key: "Escape" });
    assert.strictEqual(modal.classList.contains("hidden"), true);
    assert.strictEqual(returnedFocus, true);
    assert.deepStrictEqual(draftSaves, []);

    openColorPicker(options, root);
    assert.strictEqual(hexInput.value, "#abcdef");
    hexInput.value = "#000000";
    root.listeners.input({ target: { closest: () => hexInput } });
    const saveButton = new FakeElement();
    saveButton.dataset.priorityColorModalAction = "save";
    saveButton.closest = (selector) => selector === "[data-priority-color-modal-action]" ? saveButton : null;
    root.listeners.click({ target: saveButton });
    assert.deepStrictEqual(draftSaves, ["#000000"]);
    assert.deepStrictEqual(prioritySaves, []);
    assert.strictEqual(modal.classList.contains("hidden"), true);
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
