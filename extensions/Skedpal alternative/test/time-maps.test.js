import "fake-indexeddb/auto";
import assert from "assert";
import { describe, it, beforeEach, afterEach } from "mocha";
import { setTestCrypto } from "./test-crypto.js";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.className = "";
    this.textContent = "";
    this._innerHTML = "";
    this.value = "";
    this.checked = false;
    this.disabled = false;
    this.style = {};
    this._handlers = {};
    this._classSet = new Set();
    this.closestResult = {};
    this.classList = {
      add: (...names) => names.forEach((n) => this._classSet.add(n)),
      remove: (...names) => names.forEach((n) => this._classSet.delete(n)),
      toggle: (name, force) => {
        if (force === undefined) {
          if (this._classSet.has(name)) {this._classSet.delete(name);}
          else {this._classSet.add(name);}
          return;
        }
        if (force) {this._classSet.add(name);}
        else {this._classSet.delete(name);}
      },
      contains: (name) => this._classSet.has(name)
    };
  }

  get innerHTML() {
    return this._innerHTML;
  }

  set innerHTML(value) {
    this._innerHTML = value;
    this.children = [];
  }

  get options() {
    return this.children.filter((child) => child.tagName === "OPTION");
  }

  get nextSibling() {
    const siblings = this.parentNode?.children || [];
    const index = siblings.indexOf(this);
    return index >= 0 ? siblings[index + 1] || null : null;
  }

  appendChild(child) {
    if (child?.parentNode) {
      const siblings = child.parentNode.children || [];
      child.parentNode.children = siblings.filter((node) => node !== child);
    }
    this.children = this.children.filter((node) => node !== child);
    this.children.push(child);
    if (child && typeof child === "object") {
      child.parentNode = this;
    }
    return child;
  }

  insertBefore(child, before) {
    if (!before || !this.children.includes(before)) {
      return this.appendChild(child);
    }
    if (child?.parentNode) {
      const siblings = child.parentNode.children || [];
      child.parentNode.children = siblings.filter((node) => node !== child);
    }
    this.children = this.children.filter((node) => node !== child);
    const beforeIndex = this.children.indexOf(before);
    this.children.splice(beforeIndex, 0, child);
    if (child && typeof child === "object") {
      child.parentNode = this;
    }
    return child;
  }

  removeChild(child) {
    this.children = this.children.filter((node) => node !== child);
    if (child && typeof child === "object") {
      child.parentNode = null;
    }
    return child;
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
    if (name.startsWith("data-")) {
      const key = name.slice(5).replace(/-([a-z])/gu, (_, char) => char.toUpperCase());
      this.dataset[key] = value;
    }
  }

  getAttribute(name) {
    return this.attributes[name];
  }

  removeAttribute(name) {
    delete this.attributes[name];
    if (name.startsWith("data-")) {
      const key = name.slice(5).replace(/-([a-z])/gu, (_, char) => char.toUpperCase());
      delete this.dataset[key];
    }
  }

  addEventListener(type, handler) {
    this._handlers[type] = handler;
  }

  removeEventListener(type, handler) {
    if (this._handlers[type] === handler) {
      delete this._handlers[type];
    }
  }

  remove() {
    if (!this.parentNode) {return;}
    const next = this.parentNode.children.filter((child) => child !== this);
    this.parentNode.children = next;
    this.parentNode = null;
  }

  closest(selector) {
    if (this.closestResult?.[selector]) {return this.closestResult[selector];}
    let node = this;
    while (node) {
      if (matchesSelector(node, selector)) {return node;}
      node = node.parentNode;
    }
    return null;
  }

  querySelectorAll(selector) {
    const matches = [];
    const walk = (node) => {
      let matched = false;
      if (selector === "input" && node.tagName === "INPUT") {
        matches.push(node);
        matched = true;
      }
      if (selector === "input[type='checkbox']" && node.tagName === "INPUT") {
        matches.push(node);
        matched = true;
      }
      if (selector === "input[type='checkbox']:checked" && node.tagName === "INPUT" && node.checked) {
        matches.push(node);
        matched = true;
      }
      if (selector === "[data-block]" && node.dataset?.block !== undefined) {
        matches.push(node);
        matched = true;
      }
      if (!matched && matchesSelector(node, selector)) {
        matches.push(node);
      }
      (node.children || []).forEach(walk);
    };
    walk(this);
    return matches;
  }

  querySelector(selector) {
    if (selector?.startsWith("[data-day-row=")) {
      const value = selector.split('"')[1];
      return findFirst(this, (node) => node.dataset?.dayRow === value);
    }
    if (selector?.startsWith("[data-timeline-stack=")) {
      const value = selector.split('"')[1];
      return findFirst(this, (node) => node.dataset?.timelineStack === value);
    }
    if (selector?.startsWith("[data-timeline=")) {
      const value = selector.split('"')[1];
      return findFirst(this, (node) => node.dataset?.timeline === value);
    }
    return findFirst(this, (node) => matchesSelector(node, selector));
  }
}

function matchesSelector(node, selector) {
  if (selector === "[data-day-row]") {return node.dataset?.dayRow !== undefined;}
  if (selector === "[data-block-add]") {return node.dataset?.blockAdd !== undefined;}
  if (selector === "[data-block-remove]") {return node.dataset?.blockRemove !== undefined;}
  if (selector === "[data-day-duplicate]") {return node.dataset?.dayDuplicate !== undefined;}
  const testAttr = selector?.match?.(/^\[data-test-skedpal='([^']+)'\]$/u);
  if (testAttr) {return node.attributes?.["data-test-skedpal"] === testAttr[1];}
  const dataAttr = selector?.match?.(/^\[data-([a-z-]+)(?:="([^"]+)")?\]$/u);
  if (dataAttr) {
    const key = dataAttr[1].replace(/-([a-z])/gu, (_, char) => char.toUpperCase());
    if (dataAttr[2] === undefined) {return node.dataset?.[key] !== undefined;}
    return String(node.dataset?.[key]) === dataAttr[2];
  }
  if (selector === "button") {
    return node.tagName === "BUTTON";
  }
  if (selector === "input[type='checkbox']") {
    return node.tagName === "INPUT";
  }
  if (selector === "input[type='checkbox']:checked") {
    return node.tagName === "INPUT" && node.checked;
  }
  return false;
}

function findFirst(root, predicate) {
  if (predicate(root)) {return root;}
  for (const child of root.children || []) {
    const found = findFirst(child, predicate);
    if (found) {return found;}
  }
  return null;
}

function findByTestAttr(root, value) {
  return findFirst(root, (node) => node?.attributes?.["data-test-skedpal"] === value);
}

function getHolidayFallbackInputs() {
  return elements.get("timemap-holiday-fallback-options").querySelectorAll("input");
}

function selectHolidayFallbackTimeMaps(ids = []) {
  const selectedIds = new Set(ids);
  getHolidayFallbackInputs().forEach((input) => {
    input.checked = selectedIds.has(input.value);
  });
}

function createRow({
  day,
  blocks = []
}) {
  return {
    dataset: { dayRow: String(day) },
    querySelectorAll: (selector) => {
      if (selector === "[data-block]") {
        return blocks.map((block) => ({
          dataset: {
            startMinute: block.startMinute,
            endMinute: block.endMinute,
            blockMode: block.mode,
            titleOverride: block.titleOverride,
            linkOverride: block.linkOverride
          },
          querySelector: (inputSelector) => {
            if (inputSelector === "input[data-start-for]") {
              return { value: block.startTime };
            }
            if (inputSelector === "input[data-end-for]") {
              return { value: block.endTime };
            }
            return null;
          }
        }));
      }
      return [];
    }
  };
}

const elements = new Map();
elements.set("timemap-id", new FakeElement("input"));
elements.set("timemap-name", new FakeElement("input"));
elements.set("timemap-color", new FakeElement("input"));
elements.set("timemap-color-auto-assign", new FakeElement("button"));
elements.set("timemap-color-swatch", new FakeElement("div"));
elements.set("timemap-day-rows", new FakeElement("div"));
elements.set("timemap-day-chips", new FakeElement("div"));
elements.set("timemap-section-content", new FakeElement("div"));
elements.set("timemap-section-toggle", new FakeElement("button"));
elements.set("timemap-modal", new FakeElement("div"));
elements.set("timemap-modal-title", new FakeElement("h3"));
elements.set("timemap-list", new FakeElement("div"));
elements.set("timemap-form-wrap", new FakeElement("div"));
elements.set("timemap-toggle", new FakeElement("button"));
elements.set("timemap-set-default", new FakeElement("input"));
elements.set("timemap-skip-holidays", new FakeElement("input"));
elements.set("timemap-skip-holidays-label", new FakeElement("label"));
elements.set("timemap-holiday-fallback-field", new FakeElement("div"));
elements.set("timemap-holiday-fallback-options", new FakeElement("div"));
elements.set("task-timemap-options", new FakeElement("div"));

function installDomStubs() {
  const docHandlers = {};
  global.document = {
    _handlers: docHandlers,
    createElement: (tag) => new FakeElement(tag),
    createTextNode: (text) => ({ nodeType: 3, textContent: text }),
    querySelectorAll: () => [],
    getElementById: (id) => elements.get(id) || null,
    addEventListener: (type, handler) => {
      docHandlers[type] = handler;
    },
    removeEventListener: (type, handler) => {
      if (docHandlers[type] === handler) {
        delete docHandlers[type];
      }
    },
    body: new FakeElement("body")
  };
  global.alert = () => {};
  const cryptoStub = {
    randomUUID: () => "tm-uuid"
  };
  setTestCrypto(cryptoStub);
}

installDomStubs();
const { domRefs, dayOptions, MODAL_CLOSING_ATTR, MODAL_FADE_OUT_ANIMATION, TIMEMAP_DUPLICATE_DAY_PRESETS } = await import("../src/ui/constants.js");
const { state } = await import("../src/ui/state/page-state.js");
const { getAllTimeMaps, saveTask, saveTimeMap } = await import("../src/data/db.js");
domRefs.timeMapColorInput = elements.get("timemap-color");
domRefs.timeMapColorAutoAssignBtn = elements.get("timemap-color-auto-assign");
domRefs.timeMapColorSwatch = elements.get("timemap-color-swatch");
domRefs.timeMapDayRows = elements.get("timemap-day-rows");
domRefs.timeMapDayChips = elements.get("timemap-day-chips");
domRefs.timeMapSectionContent = elements.get("timemap-section-content");
domRefs.timeMapSectionToggleBtn = elements.get("timemap-section-toggle");
domRefs.timeMapModal = elements.get("timemap-modal");
domRefs.timeMapList = elements.get("timemap-list");
domRefs.timeMapFormWrap = elements.get("timemap-form-wrap");
domRefs.timeMapToggle = elements.get("timemap-toggle");
domRefs.taskTimeMapOptions = elements.get("task-timemap-options");
const timeMaps = await import("../src/ui/time-maps.js");
const timeMapDayUtils = await import("../src/ui/time-map-day-utils.js");
const timeMapDayDuplicateActions = await import("../src/ui/time-map-day-duplicate-actions.js");
const timeMapData = await import("../src/ui/time-map-data.js");
const timeMapHolidayFallback = await import("../src/ui/time-map-holiday-fallback.js");
const {
  buildTimeMapsWithUsageCounts,
  collectSelectedValues,
  collectTimeMapRules,
  handleTimeMapListClick,
  handleTimeMapSubmit,
  getTimeMapFormData,
  addTimeMapDay,
  loadTimeMaps,
  openTimeMapEditById,
  renderDayRows,
  renderTimeMaps,
  renderTaskTimeMapOptions,
  renderSubsectionTimeMapOptions,
  renderTimeMapOptions,
  refreshOpenTimeMapOptionUIs,
  initTimeMapFormInteractions,
  openTimeMapForm,
  closeTimeMapForm,
  resetTimeMapForm,
  getTimeMapUsageCounts,
  duplicateCurrentTimeMapRangesAcrossAllDays
} = timeMaps;
const {
  buildTimeMapDeletePlan,
  buildTimeMapEditModel,
  buildValidatedTimeMapFormData,
  resolveTimeMapSubmitDefaultState
} = timeMapData;
const { getDuplicatedRulesForSelectedDays } = timeMapDayUtils;
const { handleDuplicateDayPickerClick, setupDuplicateDayPickerOutsideDismiss } = timeMapDayDuplicateActions;
const {
  setupTimeMapHolidayFallbackVisibility,
  syncTimeMapHolidayFallbackOptions,
  syncTimeMapHolidayFallbackVisibility
} = timeMapHolidayFallback;

describe("time maps", () => {
  const originalElement = global.Element;
  const originalWindow = global.window;

  beforeEach(() => {
    installDomStubs();
    domRefs.timeMapColorInput = elements.get("timemap-color");
    domRefs.timeMapColorAutoAssignBtn = elements.get("timemap-color-auto-assign");
    domRefs.timeMapColorSwatch = elements.get("timemap-color-swatch");
    domRefs.timeMapDayRows = elements.get("timemap-day-rows");
    domRefs.timeMapDayChips = elements.get("timemap-day-chips");
    domRefs.timeMapSectionContent = elements.get("timemap-section-content");
    domRefs.timeMapSectionToggleBtn = elements.get("timemap-section-toggle");
    domRefs.timeMapModal = elements.get("timemap-modal");
    domRefs.timeMapList = elements.get("timemap-list");
    domRefs.timeMapFormWrap = elements.get("timemap-form-wrap");
    domRefs.timeMapToggle = elements.get("timemap-toggle");
    domRefs.taskTimeMapOptions = elements.get("task-timemap-options");
    state.settingsCache = { ...state.settingsCache, googleCalendarIds: [] };
    state.googleCalendarListCache = [];
    state.tasksCache = [];
    state.tasksTimeMapsCache = [];
    elements.get("timemap-day-rows").children = [];
    elements.get("timemap-day-chips").children = [];
    elements.get("timemap-list").children = [];
    elements.get("task-timemap-options").children = [];
    elements.get("timemap-id").value = "";
    elements.get("timemap-name").value = "";
    elements.get("timemap-color").value = "";
    elements.get("timemap-set-default").checked = false;
    elements.get("timemap-skip-holidays").checked = false;
    elements.get("timemap-skip-holidays-label").attributes = {};
    elements.get("timemap-skip-holidays-label").dataset = {};
    elements.get("timemap-skip-holidays-label").setAttribute("data-timemap-holiday-fallback-trigger", "true");
    elements.get("timemap-holiday-fallback-field").classList.remove("hidden");
    elements.get("timemap-holiday-fallback-field").attributes = {};
    elements.get("timemap-holiday-fallback-field").dataset = {};
    elements.get("timemap-holiday-fallback-field").setAttribute("data-timemap-holiday-fallback-popover", "true");
    elements.get("timemap-holiday-fallback-options").children = [];
    global.confirm = () => true;
  });

  afterEach(() => {
    global.Element = originalElement;
    global.window = originalWindow;
  });
  it("collects selected checkbox values", () => {
    const container = {
      querySelectorAll: () => [{ value: "1" }, { value: "tm-a" }, { value: "42" }]
    };
    assert.deepStrictEqual(collectSelectedValues(container), [1, "tm-a", 42]);
  });

  it("collects and sorts time map rules", () => {
    const container = {
      querySelectorAll: () => [
        createRow({
          day: 2,
          blocks: [
            { startMinute: 540, endMinute: 720, mode: "fallback" },
            { startMinute: 780, endMinute: 720 }
          ]
        }),
        createRow({
          day: 1,
          blocks: [{ startMinute: 600, endMinute: 660 }]
        })
      ]
    };
    const rules = collectTimeMapRules(container);
    assert.deepStrictEqual(rules, [
      { day: 1, startTime: "10:00", endTime: "11:00", mode: "regular" },
      { day: 2, startTime: "09:00", endTime: "12:00", mode: "fallback" }
    ]);
  });

  it("collects rules from input values when minute metadata is missing", () => {
    const container = {
      querySelectorAll: () => [
        {
          dataset: { dayRow: "2" },
          querySelectorAll: () => [
            {
              dataset: {},
              querySelector: (selector) => {
                if (selector === "input[data-start-for]") {
                  return { value: "08:00" };
                }
                if (selector === "input[data-end-for]") {
                  return { value: "10:30" };
                }
                return null;
              }
            }
          ]
        }
      ]
    };
    const rules = collectTimeMapRules(container);
    assert.deepStrictEqual(rules, [
      { day: 2, startTime: "08:00", endTime: "10:30", mode: "regular" }
    ]);
  });

  it("collects rules with fallback time strings", () => {
    const container = {
      querySelectorAll: () => [
        {
          dataset: { dayRow: "3" },
          querySelectorAll: () => [
            {
              dataset: {},
              querySelector: () => null
            }
          ]
        }
      ]
    };
    const rules = collectTimeMapRules(container);
    assert.strictEqual(rules.length, 1);
  });

  it("builds time map form data and validates inputs", () => {
    let alertMessage = "";
    global.alert = (msg) => {
      alertMessage = msg;
    };

    elements.get("timemap-name").value = "";
    elements.get("timemap-day-rows").querySelectorAll = () => [];
    assert.strictEqual(getTimeMapFormData(), null);
    assert.strictEqual(alertMessage, "Select at least one day and a valid time window.");

    alertMessage = "";
    elements.get("timemap-name").value = "Work";
    elements.get("timemap-color").value = "#22c55e";
    elements.get("timemap-day-rows").querySelectorAll = () => [
      createRow({
        day: 1,
        blocks: [{ startMinute: 540, endMinute: 720 }]
      })
    ];
    const data = getTimeMapFormData();
    assert.strictEqual(alertMessage, "");
    assert.deepStrictEqual(data, {
      id: "tm-uuid",
      name: "Work",
      rules: [{ day: 1, startTime: "09:00", endTime: "12:00", mode: "regular" }],
      skipHolidays: false,
      holidayFallbackTimeMapIds: [],
      color: "#22c55e",
      setAsDefault: false
    });

    alertMessage = "";
    elements.get("timemap-name").value = "";
    elements.get("timemap-day-rows").querySelectorAll = () => [
      createRow({
        day: 1,
        blocks: [{ startMinute: 540, endMinute: 720 }]
      })
    ];
    assert.strictEqual(getTimeMapFormData(), null);
    assert.strictEqual(alertMessage, "Name is required.");
  });

  it("handles missing form inputs and preserves a custom black color", () => {
    domRefs.timeMapColorInput = null;
    assert.strictEqual(getTimeMapFormData(), null);

    domRefs.timeMapColorInput = elements.get("timemap-color");
    domRefs.timeMapDayRows = elements.get("timemap-day-rows");
    elements.get("timemap-name").value = "Focus";
    elements.get("timemap-color").value = "#000000";
    elements.get("timemap-day-rows").querySelectorAll = () => [
      createRow({
        day: 1,
        blocks: [{ startMinute: 540, endMinute: 720 }]
      })
    ];
    domRefs.timeMapColorSwatch = null;
    const data = getTimeMapFormData();
    assert.strictEqual(data.name, "Focus");
    assert.strictEqual(data.color, "#000000");
    assert.strictEqual(elements.get("timemap-color").value, "#000000");
  });

  it("assigns a default color when input is empty", () => {
    elements.get("timemap-name").value = "Default Color";
    elements.get("timemap-color").value = "";
    elements.get("timemap-day-rows").querySelectorAll = () => [
      createRow({
        day: 1,
        blocks: [{ startMinute: 540, endMinute: 720 }]
      })
    ];
    const data = getTimeMapFormData();
    assert.ok(data.color);
  });

  it("normalizes validated time map form data in pure helpers", () => {
    const result = buildValidatedTimeMapFormData({
      id: "",
      name: "  Focus  ",
      color: "",
      rules: [{ day: 1, startTime: "09:00", endTime: "10:00", mode: "regular" }],
      skipHolidays: true,
      holidayFallbackTimeMapId: "tm-personal",
      timeMaps: [{ id: "tm-personal", name: "Personal" }],
      setAsDefault: 1,
      createId: () => "tm-new",
      pickColor: () => "#16a34a",
      colorSeed: "seed"
    });

    assert.deepStrictEqual(result, {
      ok: true,
      value: {
        id: "tm-new",
        name: "Focus",
        rules: [{ day: 1, startTime: "09:00", endTime: "10:00", mode: "regular" }],
        skipHolidays: true,
        holidayFallbackTimeMapIds: ["tm-personal"],
        color: "#16a34a",
        setAsDefault: true
      }
    });

    assert.strictEqual(
      buildValidatedTimeMapFormData({ rules: [], name: "Missing" }).error,
      "Select at least one day and a valid time window."
    );
    assert.strictEqual(
      buildValidatedTimeMapFormData({
        name: "",
        rules: [{ day: 1, startTime: "09:00", endTime: "10:00" }]
      }).error,
      "Name is required."
    );
    assert.deepStrictEqual(
      buildValidatedTimeMapFormData({
        id: "tm-explicit",
        name: "Explicit",
        color: "#334155",
        rules: "bad"
      }),
      {
        ok: false,
        error: "Select at least one day and a valid time window."
      }
    );
  });

  it("resolves time map edit models and submit default transitions", () => {
    const model = buildTimeMapEditModel(
      {
        id: "tm-1",
        name: "Work",
        skipHolidays: true,
        holidayFallbackTimeMapId: "tm-personal",
        rules: [{ day: 2, startTime: "09:00", endTime: "11:00" }]
      },
      {
        timeMaps: [{ id: "tm-1", name: "Work" }, { id: "tm-personal", name: "Personal" }],
        defaultTimeMapId: "tm-1",
        pickColor: () => "#0f766e"
      }
    );

    assert.deepStrictEqual(model, {
      id: "tm-1",
      name: "Work",
      color: "#0f766e",
      rules: [{ day: 2, startTime: "09:00", endTime: "11:00" }],
      skipHolidays: true,
      holidayFallbackTimeMapIds: ["tm-personal"],
      setAsDefault: true
    });
    assert.strictEqual(buildTimeMapEditModel(null), null);
    assert.deepStrictEqual(resolveTimeMapSubmitDefaultState("tm-1", "tm-2", true), {
      nextDefaultTimeMapId: "tm-2",
      defaultChanged: true
    });
    assert.deepStrictEqual(resolveTimeMapSubmitDefaultState("tm-1", "tm-1", false), {
      nextDefaultTimeMapId: null,
      defaultChanged: true
    });
    assert.deepStrictEqual(resolveTimeMapSubmitDefaultState(null, "tm-3", false), {
      nextDefaultTimeMapId: null,
      defaultChanged: false
    });
  });

  it("handles edit-model and delete-plan edge cases in pure helpers", () => {
    assert.deepStrictEqual(
      buildTimeMapEditModel({
        id: "tm-fallback-color",
        name: "Fallback Color",
        rules: [{ day: 1, startTime: "09:00", endTime: "10:00" }]
      }, {
        timeMaps: [{ id: "tm-fallback-color" }],
        defaultTimeMapId: "tm-fallback-color",
        pickColor: () => "#abcdef"
      }),
      {
        id: "tm-fallback-color",
        name: "Fallback Color",
        color: "#abcdef",
        rules: [{ day: 1, startTime: "09:00", endTime: "10:00" }],
        skipHolidays: false,
        holidayFallbackTimeMapIds: [],
        setAsDefault: true
      }
    );
    assert.deepStrictEqual(
      buildTimeMapEditModel({
        id: "tm-plain",
        name: "Plain",
        color: "#123456",
        rules: null
      }),
      {
        id: "tm-plain",
        name: "Plain",
        color: "#123456",
        rules: [],
        skipHolidays: false,
        holidayFallbackTimeMapIds: [],
        setAsDefault: false
      }
    );

    const unchangedPlan = buildTimeMapDeletePlan({
      settings: {
        defaultTimeMapId: "tm-keep",
        subsections: {
          sectionA: [
            { id: "sub-a" },
            {
              id: "sub-b",
              template: {
                timeMapIds: ["tm-keep"],
                timeMapOverrides: {
                  "tm-keep": { rules: [{ day: 1, startTime: "09:00", endTime: "12:00" }] }
                }
              }
            }
          ]
        }
      },
      remainingTimeMaps: [{ id: "tm-keep", name: "Keep" }],
      tasks: [{ id: "task-1", timeMapIds: ["tm-keep"] }],
      deletedId: "tm-delete",
      resolveTimeMapIds: () => ["tm-keep"]
    });
    assert.strictEqual(unchangedPlan.settingsChanged, false);
    assert.deepStrictEqual(unchangedPlan.taskUpdates, []);

    const subsectionOverridePlan = buildTimeMapDeletePlan({
      settings: {
        defaultTimeMapId: "tm-keep",
        subsections: {
          sectionA: [
            {
              id: "sub-c",
              template: {
                timeMapIds: ["tm-keep", "tm-delete"],
                timeMapOverrides: {
                  "tm-keep": { rules: [{ day: 1, startTime: "09:00", endTime: "12:00" }] },
                  "tm-delete": { rules: [{ day: 2, startTime: "13:00", endTime: "16:00" }] }
                }
              }
            }
          ]
        }
      },
      remainingTimeMaps: [{ id: "tm-keep", name: "Keep" }],
      deletedId: "tm-delete"
    });
    assert.strictEqual(subsectionOverridePlan.settingsChanged, true);
    assert.deepStrictEqual(
      subsectionOverridePlan.nextSettings.subsections.sectionA[0].template,
      {
        timeMapIds: ["tm-keep"],
        timeMapOverrides: {
          "tm-keep": { rules: [{ day: 1, startTime: "09:00", endTime: "12:00" }] }
        }
      }
    );

    const emptyFallbackPlan = buildTimeMapDeletePlan({
      settings: { defaultTimeMapId: "tm-delete" },
      remainingTimeMaps: [],
      tasks: [{ id: "task-2", timeMapIds: ["tm-delete"] }],
      deletedId: "tm-delete"
    });
    assert.strictEqual(emptyFallbackPlan.nextSettings.defaultTimeMapId, null);
    assert.strictEqual(emptyFallbackPlan.settingsChanged, true);
    assert.deepStrictEqual(emptyFallbackPlan.taskUpdates, [{ id: "task-2", timeMapIds: [] }]);

    const nullInputsPlan = buildTimeMapDeletePlan({
      settings: {
        defaultTimeMapId: "tm-keep",
        subsections: {
          sectionA: null
        }
      },
      remainingTimeMaps: null,
      tasks: null,
      deletedId: "tm-delete"
    });
    assert.strictEqual(nullInputsPlan.settingsChanged, false);
    assert.deepStrictEqual(nullInputsPlan.taskUpdates, []);

    const unchangedTaskPlan = buildTimeMapDeletePlan({
      settings: {},
      remainingTimeMaps: [{ id: "tm-delete" }],
      tasks: [{ id: "task-3", timeMapIds: ["tm-delete"] }],
      deletedId: "tm-delete",
      resolveTimeMapIds: () => ["tm-delete"]
    });
    assert.deepStrictEqual(unchangedTaskPlan.taskUpdates, []);
  });

  it("renders day rows and toggles blocks", () => {
    const container = elements.get("timemap-day-rows");
    renderDayRows(container, [
      { day: 2, startTime: "09:00", endTime: "12:00" },
      { day: 0, startTime: "08:00", endTime: "10:00" }
    ]);
    const rows = container.children;
    assert.ok(rows.length > 0);
    assert.strictEqual(rows[0].dataset.dayRow, "0");
    assert.strictEqual(rows[1].dataset.dayRow, "2");
    const firstRow = rows[0];
    const blocksContainer = findFirst(firstRow, (child) => child.dataset?.timeline !== undefined);
    const addBlockBtn = findFirst(firstRow, (child) => child.tagName === "BUTTON");
    assert.ok(blocksContainer.children.length > 0);
    assert.ok(addBlockBtn);
  });

  it("syncs day chips for full and partial day sets", () => {
    const dayChips = new FakeElement("div");
    domRefs.timeMapDayChips = dayChips;
    domRefs.timeMapDayRows = elements.get("timemap-day-rows");

    renderDayRows(
      elements.get("timemap-day-rows"),
      dayOptions.map((day) => ({
        day: day.value,
        startTime: "09:00",
        endTime: "10:00"
      }))
    );
    assert.strictEqual(dayChips.children.length, dayOptions.length);
    assert.ok(dayChips.children.every((chip) => !chip.disabled));
    assert.ok(dayChips.children.every((chip) => chip.attributes["aria-pressed"] === "true"));

    elements.get("timemap-day-rows").children = [];
    renderDayRows(elements.get("timemap-day-rows"), [
      { day: 1, startTime: "09:00", endTime: "10:00" },
      { day: 3, startTime: "09:00", endTime: "10:00" }
    ]);
    const tuesdayChip = dayChips.children.find((chip) => chip.dataset.dayValue === "2");
    const mondayChip = dayChips.children.find((chip) => chip.dataset.dayValue === "1");
    assert.strictEqual(tuesdayChip.disabled, false);
    assert.strictEqual(tuesdayChip.attributes["aria-pressed"], "false");
    assert.strictEqual(mondayChip.disabled, false);
    assert.strictEqual(mondayChip.attributes["aria-pressed"], "true");
  });

  it("toggles selected day chips to remove regular TimeMap days", () => {
    const dayChips = elements.get("timemap-day-chips");
    const rows = elements.get("timemap-day-rows");
    const cleanup = initTimeMapFormInteractions();

    renderDayRows(rows, [
      { day: 1, startTime: "09:00", endTime: "10:00" },
      { day: 2, startTime: "09:00", endTime: "10:00" }
    ]);
    const mondayChip = dayChips.children.find((chip) => chip.dataset.dayValue === "1");
    assert.strictEqual(mondayChip.attributes["aria-pressed"], "true");

    dayChips._handlers.click({ target: mondayChip });

    const updatedMondayChip = dayChips.children.find((chip) => chip.dataset.dayValue === "1");
    assert.ok(!rows.querySelector("[data-day-row=\"1\"]"));
    assert.ok(rows.querySelector("[data-day-row=\"2\"]"));
    assert.strictEqual(updatedMondayChip.disabled, false);
    assert.strictEqual(updatedMondayChip.attributes["aria-pressed"], "false");
    cleanup();
  });

  it("renders day rows with a container that cannot remove children", () => {
    class BareContainer {
      constructor() {
        this.children = [];
        this._innerHTML = "";
      }

      set innerHTML(value) {
        this._innerHTML = value;
        this.children = [];
      }

      appendChild(child) {
        this.children.push(child);
        return child;
      }
    }

    const container = new BareContainer();
    domRefs.timeMapDayRows = container;
    domRefs.timeMapDayChips = null;
    addTimeMapDay(1);
    addTimeMapDay(0);
    assert.strictEqual(container.children.length, 2);
  });

  it("renders time map lists and options", () => {
    const list = elements.get("timemap-list");
    renderTimeMaps([]);
    assert.match(list.innerHTML, /data-test-skedpal="timemap-list-empty">No TimeMaps yet\.<\/li>/);

    const timeMapsData = [
      {
        id: "tm-1",
        name: "Work",
        days: [1],
        startTime: "09:00",
        endTime: "11:00",
        color: "#22c55e",
        taskCount: 1,
        skipHolidays: true
      }
    ];
    state.settingsCache = { ...state.settingsCache, defaultTimeMapId: "tm-1" };
    renderTimeMaps(timeMapsData);
    assert.strictEqual(list.children.length, 1);
    assert.strictEqual(list.children[0].tagName, "LI");
    assert.strictEqual(list.children[0].className, "settings-list-row timemap-row");
    assert.strictEqual(findByTestAttr(list.children[0], "timemap-name")?.textContent, "Work");
    assert.strictEqual(findByTestAttr(list.children[0], "timemap-row-swatch")?.style.backgroundColor, "#22c55e");
    assert.strictEqual(findByTestAttr(list.children[0], "timemap-task-count")?.textContent, "1 task");
    assert.strictEqual(findByTestAttr(list.children[0], "timemap-default")?.textContent, "Default");
    assert.strictEqual(
      findByTestAttr(list.children[0], "timemap-skip-holidays-badge")?.textContent,
      "Skips holidays"
    );
    assert.strictEqual(findByTestAttr(list.children[0], "timemap-edit")?.className, "settings-list-action");
    assert.strictEqual(
      findByTestAttr(list.children[0], "timemap-delete")?.attributes["data-skedpal-tooltip"],
      "Delete TimeMap"
    );
    assert.strictEqual(findByTestAttr(list.children[0], "timemap-delete")?.className, "settings-list-action settings-list-action--danger");
    assert.strictEqual(
      findByTestAttr(list.children[0], "timemap-rules")?.attributes["data-skedpal-tooltip"],
      "Mon 09:00–11:00"
    );

    renderTaskTimeMapOptions(timeMapsData, [], "tm-1");
    assert.strictEqual(elements.get("task-timemap-options").children.length, 1);
    assert.ok(findByTestAttr(elements.get("task-timemap-options"), "task-timemap-option"));

    renderTaskTimeMapOptions([], [], "tm-1");
    assert.ok(elements.get("task-timemap-options").innerHTML.includes("Create TimeMaps first."));

    const container = new FakeElement("div");
    renderTimeMapOptions(container, ["tm-1"], timeMapsData);
    assert.strictEqual(container.children.length, 1);
  });

  it("handles missing option containers and unnamed time maps", () => {
    const originalOptions = domRefs.taskTimeMapOptions;
    domRefs.taskTimeMapOptions = null;
    renderTaskTimeMapOptions([{ id: "tm-missing", name: "Missing" }], [], "");
    domRefs.taskTimeMapOptions = originalOptions;

    renderTimeMapOptions(null, ["tm-1"], [{ id: "tm-1", name: "Work" }]);

    const container = new FakeElement("div");
    renderTimeMapOptions(container, [], [{ id: "tm-2" }]);
    assert.strictEqual(container.children.length, 1);
  });

  it("handles non-array selections in time map options", () => {
    const container = new FakeElement("div");
    renderTimeMapOptions(container, "tm-1", [{ id: "tm-1", name: "Solo" }]);
    assert.strictEqual(container.children.length, 1);
  });

  it("renders external calendar options when no regular timemaps are available", () => {
    state.settingsCache = { ...state.settingsCache, googleCalendarIds: ["cal-1"] };
    state.googleCalendarListCache = [
      { id: "cal-1", summary: "Calendar only", backgroundColor: "#4285f4" }
    ];
    const container = new FakeElement("div");

    renderTimeMapOptions(container, ["external-calendar:cal-1"], []);

    assert.ok(container.children.length >= 1);
    assert.strictEqual(findByTestAttr(container, "timemap-external-option-checkbox")?.checked, true);
  });

  it("supports explicit and implicit time map selections", () => {
    const container = elements.get("task-timemap-options");
    renderTaskTimeMapOptions([{ id: "tm-a", name: "Alpha", color: "#123456" }], "tm-a", "");
    assert.strictEqual(container.children.length, 1);
    assert.ok(findByTestAttr(container, "task-timemap-option-checkbox"));

    container.children = [];
    renderTaskTimeMapOptions([{ id: "tm-b", name: "Bravo" }], ["tm-b"], "");
    const input = findByTestAttr(container, "task-timemap-option-checkbox");
    assert.strictEqual(input.checked, true);
  });

  it("shares TimeMap pill styling across task and subsection editors", () => {
    const container = elements.get("task-timemap-options");
    const subsectionContainer = new FakeElement("div");
    const timeMapsData = [{ id: "tm-work", name: "Work", color: "#123456" }];
    const originalOptions = domRefs.subsectionTimeMapOptions;
    domRefs.subsectionTimeMapOptions = subsectionContainer;
    try {
      renderTaskTimeMapOptions(timeMapsData, [], "tm-work");
      renderSubsectionTimeMapOptions(["tm-work"], timeMapsData);
    } finally {
      domRefs.subsectionTimeMapOptions = originalOptions;
    }

    const label = findByTestAttr(container, "task-timemap-option");
    const subsectionLabel = findByTestAttr(subsectionContainer, "timemap-option");
    assert.ok(label.className.split(" ").includes("text-slate-100"));
    assert.strictEqual(subsectionLabel.className, label.className);
    assert.strictEqual(findByTestAttr(label, "task-timemap-option-label").style.color, undefined);
    assert.strictEqual(findByTestAttr(subsectionLabel, "timemap-option-label").style.color, undefined);
    assert.strictEqual(findByTestAttr(label, "task-timemap-option-color").style.backgroundColor, "#123456");
    assert.strictEqual(findByTestAttr(subsectionLabel, "timemap-option-color").style.backgroundColor, "#123456");
    const subsectionCheckbox = findByTestAttr(subsectionLabel, "timemap-option-checkbox");
    assert.strictEqual(subsectionCheckbox.checked, true);
    assert.strictEqual(subsectionCheckbox.id, "subsection-tm-tm-work");
    assert.strictEqual(subsectionLabel.htmlFor, subsectionCheckbox.id);
  });

  it("separates regular and google calendar timemaps in task options", () => {
    state.settingsCache = { ...state.settingsCache, googleCalendarIds: ["cal-1"] };
    state.googleCalendarListCache = [
      { id: "cal-1", summary: "Personal", backgroundColor: "#4285f4" }
    ];
    const container = elements.get("task-timemap-options");
    renderTaskTimeMapOptions(
      [{ id: "tm-regular", name: "Work", color: "#22c55e" }],
      ["external-calendar:cal-1"],
      ""
    );
    assert.strictEqual(container.children.length, 2);
    assert.strictEqual(
      findByTestAttr(container, "task-timemap-regular-heading")?.textContent,
      "Regular TimeMaps"
    );
    assert.strictEqual(
      findByTestAttr(container, "task-timemap-google-calendar-heading")?.textContent,
      "Google Calendar TimeMaps"
    );
    assert.strictEqual(
      findByTestAttr(container, "timemap-external-option-checkbox")?.checked,
      true
    );
  });

  it("omits hidden google calendar timemaps from new task options", () => {
    state.settingsCache = {
      ...state.settingsCache,
      googleCalendarIds: ["cal-1"],
      googleCalendarTaskSettings: {
        "cal-1": { showInAllowedTimeMaps: false }
      }
    };
    state.googleCalendarListCache = [
      { id: "cal-1", summary: "Personal", backgroundColor: "#4285f4" }
    ];
    const container = elements.get("task-timemap-options");
    renderTaskTimeMapOptions([{ id: "tm-regular", name: "Work", color: "#22c55e" }], [], "");
    assert.strictEqual(container.children.length, 1);
    assert.strictEqual(
      findByTestAttr(container, "task-timemap-google-calendar-heading"),
      null
    );
    assert.strictEqual(findByTestAttr(container, "timemap-external-option"), null);
  });

  it("refreshes mounted timemap option UIs after google calendar setting changes", () => {
    const taskContainer = elements.get("task-timemap-options");
    const bulkContainer = new FakeElement("div");
    const subsectionContainer = new FakeElement("div");
    domRefs.taskBulkEditTimeMapOptions = bulkContainer;
    domRefs.subsectionTimeMapOptions = subsectionContainer;
    state.settingsCache = {
      ...state.settingsCache,
      googleCalendarIds: ["cal-1", "cal-2"],
      googleCalendarTaskSettings: {
        "cal-1": { showInAllowedTimeMaps: true },
        "cal-2": { showInAllowedTimeMaps: true }
      }
    };
    state.googleCalendarListCache = [
      { id: "cal-1", summary: "My tasks", backgroundColor: "#4285f4" },
      { id: "cal-2", summary: "Skedpal", backgroundColor: "#22c55e" }
    ];

    renderTaskTimeMapOptions([{ id: "tm-regular", name: "Work", color: "#22c55e" }], [], "");
    renderTimeMapOptions(
      bulkContainer,
      ["external-calendar:cal-1"],
      [{ id: "tm-regular", name: "Work", color: "#22c55e" }]
    );
    renderTimeMapOptions(
      subsectionContainer,
      [],
      [{ id: "tm-regular", name: "Work", color: "#22c55e" }]
    );

    state.settingsCache = {
      ...state.settingsCache,
      googleCalendarTaskSettings: {
        "cal-1": { showInAllowedTimeMaps: false },
        "cal-2": { showInAllowedTimeMaps: false }
      }
    };

    refreshOpenTimeMapOptionUIs([{ id: "tm-regular", name: "Work", color: "#22c55e" }]);

    assert.strictEqual(findByTestAttr(taskContainer, "timemap-external-option"), null);
    assert.ok(findByTestAttr(bulkContainer, "timemap-external-option"));
    assert.strictEqual(findByTestAttr(subsectionContainer, "timemap-external-option"), null);
  });

  it("renders fallback timemap content and handles missing lists", () => {
    domRefs.timeMapList = null;
    renderTimeMaps([{ id: "tm-2", name: "No List" }]);

    domRefs.timeMapList = elements.get("timemap-list");
    renderTimeMaps([{ id: "tm-3", name: "Empty", rules: [] }]);
    assert.strictEqual(elements.get("timemap-list").children.length, 1);
    assert.strictEqual(
      findByTestAttr(elements.get("timemap-list").children[0], "timemap-rules")?.textContent,
      "No time ranges yet."
    );
    assert.strictEqual(
      findByTestAttr(elements.get("timemap-list").children[0], "timemap-rules")?.attributes["data-skedpal-tooltip"],
      "No time ranges yet."
    );

    elements.get("timemap-list").children = [];
    renderTimeMaps([
      {
        id: "tm-4",
        name: "Fallback",
        rules: [{ day: 9, startTime: "09:00", endTime: "11:00", mode: "fallback" }]
      }
    ]);
    assert.strictEqual(elements.get("timemap-list").children.length, 1);
    assert.ok(
      findByTestAttr(elements.get("timemap-list").children[0], "timemap-rules")?.textContent.includes(
        "(Fallback)"
      )
    );
  });

  it("groups matching weekly hours and keeps fallback hours distinct", () => {
    const weekdayRules = [5, 3, 1, 4, 2].map((day) => ({
      day, startTime: "17:00", endTime: "23:00"
    }));
    const weekendRules = [0, 6].map((day) => ({
      day, startTime: "07:00", endTime: "23:00"
    }));
    const fallbackRule = { ...weekendRules[0], mode: "fallback" };
    const disjointRules = [1, 3].map((day) => ({
      day, startTime: "10:00", endTime: "12:00"
    }));

    renderTimeMaps([
      { id: "non-working", rules: [...weekendRules, ...weekdayRules, fallbackRule] },
      { id: "daily", days: [0, 1, 2, 3, 4, 5, 6], startTime: "07:00", endTime: "22:00" },
      { id: "disjoint", rules: [...disjointRules, disjointRules[0]] }
    ]);

    const cases = [
      "Mon–Fri 17:00–23:00 · Sat–Sun 07:00–23:00 · Sun 07:00–23:00 (Fallback)",
      "Every day 07:00–22:00",
      "Mon, Wed 10:00–12:00"
    ];
    for (const [index, expected] of cases.entries()) {
      const row = elements.get("timemap-list").children[index];
      const summary = findByTestAttr(row, "timemap-rules");
      assert.strictEqual(summary.textContent, expected);
      assert.strictEqual(summary.attributes["data-skedpal-tooltip"], expected);
    }
  });

  it("renders holiday fallback TimeMap options defensively", () => {
    syncTimeMapHolidayFallbackOptions();
    const container = new FakeElement("div");
    syncTimeMapHolidayFallbackOptions({ container, timeMaps: null });
    assert.ok(findByTestAttr(container, "timemap-holiday-fallback-empty"));

    syncTimeMapHolidayFallbackOptions({
      container,
      timeMaps: [
        { id: "tm-work", name: "Work" },
        { id: "tm-personal" }
      ],
      currentTimeMapId: "tm-work",
      selectedIds: "tm-personal"
    });

    const inputs = container.querySelectorAll("input");
    assert.strictEqual(inputs.length, 1);
    assert.strictEqual(inputs[0].value, "tm-personal");
    assert.strictEqual(inputs[0].checked, true);
    const option = findByTestAttr(container, "timemap-holiday-fallback-option");
    assert.ok(option);
    assert.strictEqual(option.className, "timemap-editor-fallback-option-row");
    assert.ok(findByTestAttr(container, "timemap-holiday-fallback-option-label"));
  });

  it("counts timemap usage excluding external ids", () => {
    const tasks = [
      { id: "t1", timeMapIds: ["tm-1", "external-calendar:cal-1"] },
      { id: "t2", timeMapIds: ["tm-1"], subtaskParentId: "t1" },
      { id: "t3", timeMapIds: ["tm-2"] }
    ];
    const counts = getTimeMapUsageCounts(tasks);
    assert.strictEqual(counts.get("tm-1"), 1);
    assert.strictEqual(counts.get("tm-2"), 1);
    assert.strictEqual(counts.has("external-calendar:cal-1"), false);
  });

  it("returns empty usage counts for missing tasks", () => {
    const counts = getTimeMapUsageCounts();
    assert.strictEqual(counts.size, 0);
  });

  it("counts timemap usage for parent tasks only", () => {
    const tasks = [
      { id: "t1", timeMapIds: ["tm-1", "tm-2"] },
      { id: "t2", timeMapIds: ["tm-1"], subtaskParentId: "t1" },
      { id: "t3", timeMapIds: ["tm-2"] }
    ];
    const counts = getTimeMapUsageCounts(tasks);
    assert.strictEqual(counts.get("tm-1"), 1);
    assert.strictEqual(counts.get("tm-2"), 2);
  });

  it("builds time map usage rows from cached tasks", () => {
    const tasks = [
      { id: "t1", timeMapIds: ["tm-2"] },
      { id: "t2", timeMapIds: ["tm-1", "external-calendar:cal-1"] },
      { id: "t3", timeMapIds: ["tm-1"], subtaskParentId: "t2" }
    ];
    const rows = buildTimeMapsWithUsageCounts(tasks, [
      { id: "tm-1", name: "Alpha" },
      { id: "tm-2", name: "Bravo" }
    ]);

    assert.deepStrictEqual(
      rows.map((row) => ({ id: row.id, taskCount: row.taskCount })),
      [
        { id: "tm-1", taskCount: 1 },
        { id: "tm-2", taskCount: 1 }
      ]
    );
  });

  it("loads timemaps with provided tasks and updates cached options", async () => {
    const timeMapId = `tm-load-provided-${Date.now()}`;
    await saveTimeMap({
      id: timeMapId,
      name: "Loaded Provided",
      rules: [{ day: 1, startTime: "09:00", endTime: "11:00" }],
      color: "#22c55e"
    });

    await loadTimeMaps({
      tasks: [{ id: "task-load-1", timeMapIds: [timeMapId] }]
    });

    assert.ok(state.tasksTimeMapsCache.some((timeMap) => timeMap.id === timeMapId));
    assert.ok(findByTestAttr(elements.get("timemap-list"), "timemap-name"));
    assert.ok(findByTestAttr(elements.get("task-timemap-options"), "task-timemap-option-checkbox"));
  });

  it("reloads tasks from storage when loading timemaps with reloadTasks", async () => {
    const timeMapId = `tm-load-reload-${Date.now()}`;
    await saveTimeMap({
      id: timeMapId,
      name: "Loaded Reloaded",
      rules: [{ day: 2, startTime: "10:00", endTime: "12:00" }],
      color: "#0f766e"
    });
    await saveTask({
      id: `task-load-${Date.now()}`,
      title: "TimeMap loader",
      timeMapIds: [timeMapId]
    });
    state.tasksCache = [];

    await loadTimeMaps({ reloadTasks: true });

    assert.ok(state.tasksTimeMapsCache.some((timeMap) => timeMap.id === timeMapId));
    assert.ok(elements.get("timemap-list").children.length >= 1);
  });

  it("opens, closes, and resets the time map form", () => {
    const modal = elements.get("timemap-modal");
    const formWrap = elements.get("timemap-form-wrap");
    const toggle = elements.get("timemap-toggle");
    const dayRows = elements.get("timemap-day-rows");
    const sectionContent = elements.get("timemap-section-content");
    sectionContent.appendChild(modal);
    const sectionToggle = elements.get("timemap-section-toggle");
    toggle.title = "Add TimeMap";
    modal.classList.add("hidden");
    formWrap.classList.add("hidden");
    sectionContent.classList.add("hidden");
    sectionToggle.textContent = "Expand";
    openTimeMapForm();
    assert.strictEqual(modal.parentNode, document.body);
    assert.strictEqual(modal.classList.contains("hidden"), false);
    assert.strictEqual(modal.attributes["aria-hidden"], "false");
    assert.strictEqual(formWrap.classList.contains("hidden"), false);
    assert.strictEqual(sectionContent.classList.contains("hidden"), false);
    assert.strictEqual(sectionToggle.title, undefined);
    assert.strictEqual(sectionToggle.attributes["data-skedpal-tooltip"], "Collapse TimeMaps");
    assert.strictEqual(sectionToggle.attributes["aria-expanded"], "true");
    assert.strictEqual(toggle.title, "Add TimeMap");
    assert.strictEqual(document.body.classList.contains("modal-open"), true);
    closeTimeMapForm();
    assert.strictEqual(modal.parentNode, sectionContent);
    assert.strictEqual(modal.classList.contains("hidden"), true);
    assert.strictEqual(modal.attributes["aria-hidden"], "true");
    assert.strictEqual(formWrap.classList.contains("hidden"), true);
    assert.strictEqual(toggle.title, "Add TimeMap");
    assert.strictEqual(document.body.classList.contains("modal-open"), false);

    elements.get("timemap-id").value = "tm-1";
    elements.get("timemap-name").value = "Work";
    elements.get("timemap-set-default").checked = true;
    elements.get("timemap-skip-holidays").checked = true;
    elements.get("timemap-holiday-fallback-options").children = [new FakeElement("label")];
    resetTimeMapForm();
    assert.strictEqual(elements.get("timemap-modal-title").textContent, "Add TimeMap");
    assert.strictEqual(elements.get("timemap-id").value, "");
    assert.strictEqual(elements.get("timemap-name").value, "");
    assert.strictEqual(elements.get("timemap-set-default").checked, false);
    assert.strictEqual(elements.get("timemap-skip-holidays").checked, false);
    assert.strictEqual(elements.get("timemap-holiday-fallback-field").classList.contains("hidden"), true);
    assert.strictEqual(elements.get("timemap-holiday-fallback-field").attributes["aria-hidden"], "true");
    assert.ok(elements.get("timemap-holiday-fallback-options").children.length >= 1);
    assert.strictEqual(dayRows.children.length, dayOptions.length);
    dayRows.children.forEach((row, index) => {
      const block = row.querySelectorAll("[data-block]")[0];
      assert.ok(block, `expected default time block for day index ${index}`);
      assert.strictEqual(block.dataset.startMinute, "420");
      assert.strictEqual(block.dataset.endMinute, "1380");
    });
  });

  for (const dismiss of ["Cancel", "close button", "Escape"]) {
    it(`keeps the edited TimeMap visible through ${dismiss} dismissal`, async () => {
      const modal = elements.get("timemap-modal");
      const section = elements.get("timemap-section-content");
      const name = elements.get("timemap-name");
      const rows = elements.get("timemap-day-rows");
      const previousCloseButtons = domRefs.timeMapModalCloseButtons;
      const cancel = new FakeElement("button");
      const close = new FakeElement("button");
      domRefs.timeMapModalCloseButtons = [cancel, close];
      section.appendChild(modal);
      let finishFade;
      const finished = new Promise((resolve) => { finishFade = resolve; });
      modal.getAnimations = () => [{ animationName: MODAL_FADE_OUT_ANIMATION, finished }];

      const cleanup = initTimeMapFormInteractions();
      try {
        const timeMap = { id: "tm-evening", name: "Evening", rules: [{ day: 1, startTime: "17:00", endTime: "23:00" }] };
        await openTimeMapEditById(timeMap.id, [timeMap], { openInPlace: true });
        name.value = "Evening draft";
        const rulesBeforeClose = collectTimeMapRules(rows);

        if (dismiss === "Escape") {
          document._handlers.keydown({ key: "Escape", preventDefault() {}, stopPropagation() {} });
        } else {
          const button = dismiss === "Cancel" ? cancel : close;
          button._handlers.click();
        }
        await Promise.resolve();

        assert.strictEqual(modal.classList.contains("hidden"), true);
        assert.strictEqual(modal.parentNode, document.body);
        assert.strictEqual(elements.get("timemap-modal-title").textContent, "Edit TimeMap");
        assert.strictEqual(name.value, "Evening draft");
        assert.deepStrictEqual(collectTimeMapRules(rows), rulesBeforeClose);

        finishFade();
        await Promise.resolve();
        assert.strictEqual(modal.parentNode, section);

        openTimeMapForm();
        assert.strictEqual(name.value, "");
        assert.strictEqual(elements.get("timemap-modal-title").textContent, "Add TimeMap");
        assert.strictEqual(rows.children.length, dayOptions.length);
      } finally {
        finishFade();
        delete modal.getAnimations;
        closeTimeMapForm();
        cleanup();
        domRefs.timeMapModalCloseButtons = previousCloseButtons;
      }
    });
  }

  it("keeps a reopened TimeMap in the body when its previous fade completes", async () => {
    const modal = elements.get("timemap-modal");
    const section = elements.get("timemap-section-content");
    section.appendChild(modal);
    let finishFade;
    const finished = new Promise((resolve) => { finishFade = resolve; });
    modal.getAnimations = () => [{ animationName: MODAL_FADE_OUT_ANIMATION, finished }];

    try {
      openTimeMapForm();
      const dismissal = closeTimeMapForm();
      await Promise.resolve();
      openTimeMapForm();
      finishFade();
      await dismissal;

      assert.strictEqual(modal.parentNode, document.body);
      assert.strictEqual(modal.classList.contains("hidden"), false);
    } finally {
      finishFade();
      delete modal.getAnimations;
      closeTimeMapForm();
    }
    assert.strictEqual(modal.parentNode, section);
  });

  it("includes the default checkbox state in time map form data", () => {
    elements.get("timemap-name").value = "Defaultable";
    elements.get("timemap-color").value = "#22c55e";
    elements.get("timemap-set-default").checked = true;
    elements.get("timemap-day-rows").querySelectorAll = () => [
      createRow({
        day: 1,
        blocks: [{ startMinute: 540, endMinute: 720 }]
      })
    ];

    const data = getTimeMapFormData();
    assert.strictEqual(data?.setAsDefault, true);
  });

  it("includes the skip holidays checkbox state in time map form data", () => {
    state.tasksTimeMapsCache = [
      { id: "tm-personal", name: "Personal" },
      { id: "tm-errands", name: "Errands" }
    ];
    elements.get("timemap-name").value = "Holiday-aware";
    elements.get("timemap-color").value = "#22c55e";
    elements.get("timemap-skip-holidays").checked = true;
    resetTimeMapForm();
    elements.get("timemap-name").value = "Holiday-aware";
    elements.get("timemap-color").value = "#22c55e";
    elements.get("timemap-skip-holidays").checked = true;
    selectHolidayFallbackTimeMaps(["tm-personal", "tm-errands"]);
    elements.get("timemap-day-rows").querySelectorAll = () => [
      createRow({
        day: 1,
        blocks: [{ startMinute: 540, endMinute: 720 }]
      })
    ];

    const data = getTimeMapFormData();
    assert.strictEqual(data?.skipHolidays, true);
    assert.deepStrictEqual(data?.holidayFallbackTimeMapIds, ["tm-personal", "tm-errands"]);
  });

  it("submits a timemap create flow and updates the default selection", async () => {
    let prevented = false;
    const savedTimeMaps = [];
    const savedSettings = [];
    const loadTasksCalls = [];
    state.settingsCache = { ...state.settingsCache, defaultTimeMapId: null };
    state.tasksTimeMapsCache = [{ id: "tm-1", color: "#22c55e" }];
    elements.get("timemap-name").value = "Deep Work";
    elements.get("timemap-color").value = "#22c55e";
    elements.get("timemap-set-default").checked = true;
    elements.get("timemap-day-rows").querySelectorAll = () => [
      createRow({
        day: 1,
        blocks: [{ startMinute: 540, endMinute: 720 }]
      })
    ];

    await handleTimeMapSubmit(
      {
        preventDefault: () => {
          prevented = true;
        }
      },
      {
        saveTimeMapFn: async (timeMap) => {
          savedTimeMaps.push(timeMap);
        },
        saveSettingsFn: async (settings) => {
          savedSettings.push(settings);
        },
        loadTasksFn: async (options) => {
          loadTasksCalls.push(options);
        }
      }
    );

    assert.strictEqual(prevented, true);
    assert.deepStrictEqual(savedTimeMaps, [{
      id: "tm-uuid",
      name: "Deep Work",
      rules: [{ day: 1, startTime: "09:00", endTime: "12:00", mode: "regular" }],
      skipHolidays: false,
      holidayFallbackTimeMapIds: [],
      color: "#22c55e"
    }]);
    assert.strictEqual(savedSettings[0]?.defaultTimeMapId, "tm-uuid");
    assert.strictEqual(state.settingsCache.defaultTimeMapId, "tm-uuid");
    assert.deepStrictEqual(loadTasksCalls, [{ reloadTimeMaps: true, renderTimeMapList: true }]);
    assert.strictEqual(elements.get("timemap-name").value, "Deep Work");
    assert.strictEqual(elements.get("timemap-set-default").checked, true);
  });

  it("refreshes the saved TimeMap before fading out the editor", async () => {
    const modal = elements.get("timemap-modal");
    const section = elements.get("timemap-section-content");
    const name = elements.get("timemap-name");
    const list = elements.get("timemap-list");
    const timeMap = { id: "tm-shopping", name: "Shopping", rules: [{ day: 1, startTime: "17:00", endTime: "21:00" }] };
    section.appendChild(modal);
    renderTimeMaps([timeMap]);
    await openTimeMapEditById(timeMap.id, [timeMap], { openInPlace: true });
    name.value = "Shopping and errands";

    const refreshStarted = Promise.withResolvers();
    const finishRefresh = Promise.withResolvers();
    const fadeStarted = Promise.withResolvers();
    const finishFade = Promise.withResolvers();
    modal.getAnimations = () => {
      modal.setAttribute(MODAL_CLOSING_ATTR, "");
      fadeStarted.resolve();
      return [{ animationName: MODAL_FADE_OUT_ANIMATION, finished: finishFade.promise }];
    };
    const submit = handleTimeMapSubmit({ preventDefault() {} }, {
      saveTimeMapFn: async () => {},
      loadTasksFn: async () => {
        refreshStarted.resolve();
        await finishRefresh.promise;
        renderTimeMaps([{ ...timeMap, name: name.value }]);
      }
    });

    try {
      await refreshStarted.promise;
      assert.strictEqual(modal.classList.contains("hidden"), false);
      assert.strictEqual(findByTestAttr(list, "timemap-name").textContent, "Shopping");
      await handleTimeMapSubmit({ preventDefault() {} }, {
        saveTimeMapFn: async () => assert.fail("A second submit must wait for the current save")
      });

      finishRefresh.resolve();
      await fadeStarted.promise;
      assert.strictEqual(findByTestAttr(list, "timemap-name").textContent, "Shopping and errands");
      assert.strictEqual(name.value, "Shopping and errands");
      assert.strictEqual(modal.parentNode, document.body);
    } finally {
      finishRefresh.resolve();
      finishFade.resolve();
      await submit;
      delete modal.getAnimations;
    }
    assert.strictEqual(modal.parentNode, section);
    assert.strictEqual(modal.getAttribute(MODAL_CLOSING_ATTR), undefined);
  });

  it("keeps a reopened TimeMap editor open when an earlier save finishes", async () => {
    const modal = elements.get("timemap-modal");
    const timeMap = { id: "tm-shopping", name: "Shopping", rules: [{ day: 1, startTime: "17:00", endTime: "21:00" }] };
    await openTimeMapEditById(timeMap.id, [timeMap], { openInPlace: true });

    const refreshStarted = Promise.withResolvers();
    const finishRefresh = Promise.withResolvers();
    const submit = handleTimeMapSubmit({ preventDefault() {} }, {
      saveTimeMapFn: async () => {},
      loadTasksFn: () => {
        refreshStarted.resolve();
        return finishRefresh.promise;
      }
    });

    try {
      await refreshStarted.promise;
      await closeTimeMapForm();
      await openTimeMapEditById(timeMap.id, [timeMap], { openInPlace: true });
      finishRefresh.resolve();
      await submit;
      assert.strictEqual(modal.classList.contains("hidden"), false);
    } finally {
      finishRefresh.resolve();
      await submit;
      await closeTimeMapForm();
    }
  });

  it("prefills the timemap form for edit flows", async () => {
    let switchedView = "";
    state.settingsCache = { ...state.settingsCache, defaultTimeMapId: "tm-1" };

    await openTimeMapEditById(
      "tm-1",
      [{
        id: "tm-1",
        name: "Office",
        skipHolidays: true,
        holidayFallbackTimeMapIds: ["tm-personal"],
        rules: [{ day: 2, startTime: "10:00", endTime: "12:00" }]
      }, {
        id: "tm-personal",
        name: "Personal",
        rules: [{ day: 2, startTime: "18:00", endTime: "20:00" }]
      }],
      {
        switchViewFn: (viewId) => {
          switchedView = viewId;
        }
      }
    );

    assert.strictEqual(elements.get("timemap-id").value, "tm-1");
    assert.strictEqual(elements.get("timemap-name").value, "Office");
    assert.strictEqual(elements.get("timemap-set-default").checked, true);
    assert.strictEqual(elements.get("timemap-skip-holidays").checked, true);
    assert.strictEqual(elements.get("timemap-holiday-fallback-field").classList.contains("hidden"), true);
    assert.strictEqual(elements.get("timemap-holiday-fallback-field").attributes["aria-hidden"], "true");
    assert.strictEqual(elements.get("timemap-skip-holidays-label").attributes["aria-expanded"], "false");
    assert.ok(
      getHolidayFallbackInputs()
        .some((input) => input.value === "tm-personal" && input.checked)
    );
    assert.ok(elements.get("timemap-color").value);
    assert.strictEqual(elements.get("timemap-day-rows").children.length, 1);
    assert.strictEqual(switchedView, "settings");
    assert.strictEqual(elements.get("timemap-modal").classList.contains("hidden"), false);
  });

  it("opens timemap edits in place without switching to settings", async () => {
    let switchedView = "";
    const originalParent = new FakeElement("div");
    const modal = elements.get("timemap-modal");
    originalParent.appendChild(modal);
    state.settingsCache = { ...state.settingsCache, defaultTimeMapId: "tm-1" };

    await openTimeMapEditById(
      "tm-1",
      [{
        id: "tm-1",
        name: "Office",
        rules: [{ day: 2, startTime: "10:00", endTime: "12:00" }]
      }],
      {
        openInPlace: true,
        switchViewFn: (viewId) => {
          switchedView = viewId;
        }
      }
    );

    assert.strictEqual(elements.get("timemap-id").value, "tm-1");
    assert.strictEqual(elements.get("timemap-name").value, "Office");
    assert.strictEqual(elements.get("timemap-modal-title").textContent, "Edit TimeMap");
    assert.strictEqual(switchedView, "");
    assert.strictEqual(modal.parentNode, document.body);
    assert.strictEqual(document.body.children.includes(modal), true);
    assert.strictEqual(originalParent.children.includes(modal), false);

    closeTimeMapForm();

    assert.strictEqual(modal.parentNode, originalParent);
    assert.strictEqual(originalParent.children.includes(modal), true);
  });

  it("returns early when opening a timemap edit without an id", async () => {
    elements.get("timemap-name").value = "";
    await openTimeMapEditById("");
    assert.strictEqual(elements.get("timemap-name").value, "");
  });

  it("returns early when opening a timemap edit for a missing cached id", async () => {
    state.tasksTimeMapsCache = [{
      id: "tm-known",
      name: "Known",
      rules: [{ day: 2, startTime: "09:00", endTime: "10:00" }]
    }];

    await openTimeMapEditById("tm-missing");

    assert.strictEqual(elements.get("timemap-id").value, "");
    assert.strictEqual(elements.get("timemap-name").value, "");
  });

  it("builds delete plans and deletes timemaps through the list flow", async () => {
    const plan = buildTimeMapDeletePlan({
      settings: {
        defaultTimeMapId: "tm-1",
        subsections: {
          sectionA: [
            {
              id: "sub-1",
              template: { timeMapIds: ["tm-1", "tm-2"] }
            }
          ]
        }
      },
      remainingTimeMaps: [{ id: "tm-2", name: "Backup" }],
      tasks: [{
        id: "task-1",
        timeMapIds: ["tm-1"]
      }],
      deletedId: "tm-1",
      resolveTimeMapIds: () => ["tm-2"]
    });
    assert.strictEqual(plan.nextSettings.defaultTimeMapId, "tm-2");
    assert.deepStrictEqual(plan.taskUpdates, [{
      id: "task-1",
      timeMapIds: ["tm-2"]
    }]);

    let deletedId = "";
    const savedTasks = [];
    const savedSettings = [];
    const loadTasksCalls = [];
    state.settingsCache = {
      ...state.settingsCache,
      defaultTimeMapId: "tm-1",
      subsections: {
        sectionA: [
          {
            id: "sub-1",
            template: { timeMapIds: ["tm-1", "tm-2"] }
          }
        ]
      }
    };

    await handleTimeMapListClick(
      {
        target: {
          closest: (selector) => (
            selector === "button" ? { dataset: { delete: "tm-1" } } : null
          )
        }
      },
      [{ id: "tm-1", name: "Delete me" }],
      {
        confirmFn: () => true,
        deleteTimeMapFn: async (id) => {
          deletedId = id;
        },
        getAllTimeMapsFn: async () => [{ id: "tm-2", name: "Backup" }],
        getAllTasksFn: async () => [
          { id: "task-1", timeMapIds: ["tm-1"] },
          { id: "task-2", timeMapIds: ["tm-2"] }
        ],
        saveSettingsFn: async (settings) => {
          savedSettings.push(settings);
        },
        saveTaskFn: async (task) => {
          savedTasks.push(task);
        },
        loadTasksFn: async (options) => {
          loadTasksCalls.push(options);
        }
      }
    );

    assert.strictEqual(deletedId, "tm-1");
    assert.strictEqual(savedSettings[0]?.defaultTimeMapId, "tm-2");
    assert.deepStrictEqual(savedTasks, [{ id: "task-1", timeMapIds: ["tm-2"] }]);
    assert.deepStrictEqual(loadTasksCalls, [{ reloadTimeMaps: true, renderTimeMapList: true }]);
    assert.strictEqual(state.settingsCache.defaultTimeMapId, "tm-2");
  });

  it("skips delete flows when confirmation is rejected", async () => {
    let deleted = false;
    let loaded = false;

    await handleTimeMapListClick(
      {
        target: {
          closest: (selector) => (
            selector === "button" ? { dataset: { delete: "tm-cancel" } } : null
          )
        }
      },
      [{ id: "tm-cancel", name: "Cancel delete" }],
      {
        confirmFn: () => false,
        deleteTimeMapFn: async () => {
          deleted = true;
        },
        loadTasksFn: async () => {
          loaded = true;
        }
      }
    );

    assert.strictEqual(deleted, false);
    assert.strictEqual(loaded, false);
  });

  it("uses default delete dependencies when explicit overrides are absent", async () => {
    const timeMapId = `tm-delete-default-${Date.now()}`;
    await saveTimeMap({
      id: timeMapId,
      name: "Delete Default",
      rules: [{ day: 1, startTime: "09:00", endTime: "10:00" }],
      color: "#22c55e"
    });
    const loadTasksCalls = [];
    global.confirm = () => true;

    await handleTimeMapListClick(
      {
        target: {
          closest: (selector) => (
            selector === "button" ? { dataset: { delete: timeMapId } } : null
          )
        }
      },
      [],
      {
        loadTasksFn: async (options) => {
          loadTasksCalls.push(options);
        }
      }
    );

    const remaining = await getAllTimeMaps();
    assert.strictEqual(remaining.some((timeMap) => timeMap.id === timeMapId), false);
    assert.deepStrictEqual(loadTasksCalls, [{ reloadTimeMaps: true, renderTimeMapList: true }]);
  });

  it("routes edit clicks through the time map list handler", async () => {
    let switchedView = "";

    await handleTimeMapListClick(
      {
        target: {
          closest: (selector) => (
            selector === "button" ? { dataset: { edit: "tm-9" } } : null
          )
        }
      },
      [{
        id: "tm-9",
        name: "Review",
        color: "#334155",
        rules: [{ day: 4, startTime: "13:00", endTime: "15:00" }]
      }],
      {
        switchViewFn: (viewId) => {
          switchedView = viewId;
        }
      }
    );

    assert.strictEqual(elements.get("timemap-id").value, "tm-9");
    assert.strictEqual(elements.get("timemap-name").value, "Review");
    assert.strictEqual(switchedView, "settings");
  });

  it("ignores time map list clicks that do not come from buttons", async () => {
    await handleTimeMapListClick(
      {
        target: {
          closest: () => null
        }
      },
      []
    );
    assert.strictEqual(elements.get("timemap-id").value, "");
  });

  it("duplicates the current time range only to visible days", () => {
    const dayRows = elements.get("timemap-day-rows");
    renderDayRows(dayRows, [
      { day: 1, startTime: "08:00", endTime: "10:30" },
      { day: 3, startTime: "12:00", endTime: "14:30" },
      { day: 5, startTime: "16:00", endTime: "18:00" }
    ]);
    dayRows.children[2].hidden = true;
    duplicateCurrentTimeMapRangesAcrossAllDays();
    assert.strictEqual(dayRows.children.length, 2);
    const rules = collectTimeMapRules({
      querySelectorAll: () => dayRows.children
    });
    assert.strictEqual(rules.length, 2);
    const uniqueDays = new Set(rules.map((rule) => rule.day));
    assert.deepStrictEqual([...uniqueDays], [1, 3]);
    rules.forEach((rule) => {
      assert.strictEqual(rule.startTime, "08:00");
      assert.strictEqual(rule.endTime, "10:30");
    });
  });

  it("duplicates the current time range to selected days and preserves the rest", () => {
    const sourceRow = createRow({
      day: 1,
      blocks: [{
        startTime: "08:00",
        endTime: "10:30",
        titleOverride: "Morning errands",
        linkOverride: "https://morning.example"
      }]
    });
    const rows = [
      sourceRow,
      createRow({ day: 3, blocks: [{ startTime: "12:00", endTime: "14:30" }] }),
      createRow({ day: 5, blocks: [{ startTime: "16:00", endTime: "18:00" }] })
    ];

    const rules = getDuplicatedRulesForSelectedDays(
      { children: rows, querySelectorAll: () => rows },
      sourceRow,
      [2, 5],
      collectTimeMapRules
    );
    assert.deepStrictEqual(
      rules.map((rule) => `${rule.day}:${rule.startTime}-${rule.endTime}:${rule.titleOverride || ""}`),
      [
        "1:08:00-10:30:Morning errands",
        "2:08:00-10:30:Morning errands",
        "3:12:00-14:30:",
        "5:08:00-10:30:Morning errands"
      ]
    );
    assert.deepStrictEqual(rules.map((rule) => rule.linkOverride), [
      "https://morning.example", "https://morning.example", undefined, "https://morning.example"
    ]);
  });

  it("handles duplicate day picker toggle, selection, apply, and cancel actions", () => {
    const rows = new FakeElement("div");
    const dayRow = new FakeElement("div");
    dayRow.dataset.dayRow = "1";
    const otherDayRow = new FakeElement("div");
    otherDayRow.dataset.dayRow = "2";
    const picker = new FakeElement("div");
    picker.dataset.dayDuplicatePicker = "true";
    picker.dataset.duplicatePresetMode = "true";
    picker.hidden = true;
    const otherPicker = new FakeElement("div");
    otherPicker.dataset.dayDuplicatePicker = "true";
    otherPicker.hidden = false;
    const duplicateButton = new FakeElement("button");
    duplicateButton.dataset.dayDuplicate = "true";
    const optionZero = new FakeElement("button");
    optionZero.dataset.duplicateTargetDay = "0";
    optionZero.dataset.selected = "false";
    const optionOne = new FakeElement("button");
    optionOne.dataset.duplicateTargetDay = "1";
    optionOne.dataset.selected = "false";
    optionOne.dataset.sourceDay = "true";
    const optionTwo = new FakeElement("button");
    optionTwo.dataset.duplicateTargetDay = "2";
    optionTwo.dataset.selected = "false";
    const optionThree = new FakeElement("button");
    optionThree.dataset.duplicateTargetDay = "3";
    optionThree.dataset.selected = "true";
    const optionFour = new FakeElement("button");
    optionFour.dataset.duplicateTargetDay = "4";
    optionFour.dataset.selected = "true";
    const optionFive = new FakeElement("button");
    optionFive.dataset.duplicateTargetDay = "5";
    optionFive.dataset.selected = "true";
    const optionSix = new FakeElement("button");
    optionSix.dataset.duplicateTargetDay = "6";
    optionSix.dataset.selected = "false";
    const weekdaysPreset = new FakeElement("button");
    weekdaysPreset.dataset.duplicateDayPreset = "1,2,3,4,5";
    weekdaysPreset.dataset.selected = "true";
    const weekendsPreset = new FakeElement("button");
    weekendsPreset.dataset.duplicateDayPreset = "0,6";
    weekendsPreset.dataset.selected = "false";
    const emptyPreset = new FakeElement("button");
    emptyPreset.dataset.duplicateDayPreset = "";
    emptyPreset.dataset.selected = "false";
    const applyButton = new FakeElement("button");
    applyButton.dataset.dayDuplicateApply = "true";
    const cancelButton = new FakeElement("button");
    cancelButton.dataset.dayDuplicateCancel = "true";
    rows.appendChild(dayRow);
    rows.appendChild(otherDayRow);
    dayRow.appendChild(duplicateButton);
    dayRow.appendChild(picker);
    otherDayRow.appendChild(otherPicker);
    picker.appendChild(optionZero);
    picker.appendChild(optionOne);
    picker.appendChild(optionTwo);
    picker.appendChild(optionThree);
    picker.appendChild(optionFour);
    picker.appendChild(optionFive);
    picker.appendChild(optionSix);
    picker.appendChild(weekdaysPreset);
    picker.appendChild(weekendsPreset);
    picker.appendChild(emptyPreset);
    picker.appendChild(applyButton);
    picker.appendChild(cancelButton);

    assert.strictEqual(handleDuplicateDayPickerClick(duplicateButton, rows, () => false), true);
    assert.strictEqual(picker.hidden, false);
    assert.strictEqual(otherPicker.hidden, true);
    assert.strictEqual(applyButton.textContent, "Copy to 3 days");
    assert.strictEqual(applyButton.disabled, false);
    assert.strictEqual(applyButton.attributes["aria-disabled"], "false");

    assert.strictEqual(handleDuplicateDayPickerClick(optionOne, rows, () => false), true);
    assert.strictEqual(optionOne.dataset.selected, "false");

    assert.strictEqual(handleDuplicateDayPickerClick(optionTwo, rows, () => false), true);
    assert.strictEqual(optionTwo.dataset.selected, "true");
    assert.strictEqual(optionTwo.attributes["aria-pressed"], "true");
    assert.strictEqual(applyButton.textContent, "Copy to 4 days");
    assert.strictEqual(handleDuplicateDayPickerClick(optionThree, rows, () => false), true);
    assert.strictEqual(optionThree.dataset.selected, "false");
    assert.strictEqual(optionThree.attributes["aria-pressed"], "false");
    assert.strictEqual(handleDuplicateDayPickerClick(optionThree, rows, () => false), true);
    assert.strictEqual(optionThree.dataset.selected, "true");
    assert.strictEqual(optionThree.attributes["aria-pressed"], "true");

    assert.strictEqual(handleDuplicateDayPickerClick(weekdaysPreset, rows, () => false), true);
    assert.strictEqual(optionZero.dataset.selected, "false");
    assert.strictEqual(optionOne.dataset.selected, "false");
    assert.strictEqual(optionTwo.dataset.selected, "false");
    assert.strictEqual(optionThree.dataset.selected, "false");
    assert.strictEqual(optionFour.dataset.selected, "false");
    assert.strictEqual(optionFive.dataset.selected, "false");
    assert.strictEqual(optionSix.dataset.selected, "false");
    assert.strictEqual(optionSix.attributes["aria-pressed"], "false");
    assert.strictEqual(weekdaysPreset.dataset.selected, "false");
    assert.strictEqual(weekdaysPreset.attributes["aria-pressed"], "false");
    assert.strictEqual(weekendsPreset.dataset.selected, "false");
    assert.strictEqual(applyButton.textContent, "Copy to 0 days");
    assert.strictEqual(applyButton.disabled, true);
    assert.strictEqual(applyButton.attributes["aria-disabled"], "true");
    let didApplyEmptySelection = false;
    assert.strictEqual(handleDuplicateDayPickerClick(applyButton, rows, () => {
      didApplyEmptySelection = true;
      return true;
    }), true);
    assert.strictEqual(didApplyEmptySelection, false);
    assert.strictEqual(picker.hidden, false);
    applyButton.disabled = false;
    applyButton.setAttribute("aria-disabled", "true");
    assert.strictEqual(handleDuplicateDayPickerClick(applyButton, rows, () => {
      didApplyEmptySelection = true;
      return true;
    }), true);
    assert.strictEqual(didApplyEmptySelection, false);
    applyButton.setAttribute("aria-disabled", "false");

    picker.dataset.duplicatePresetMode = "false";
    assert.strictEqual(handleDuplicateDayPickerClick(weekendsPreset, rows, () => false), true);
    assert.strictEqual(optionZero.dataset.selected, "true");
    assert.strictEqual(optionOne.dataset.selected, "false");
    assert.strictEqual(optionTwo.dataset.selected, "false");
    assert.strictEqual(optionThree.dataset.selected, "false");
    assert.strictEqual(optionFour.dataset.selected, "false");
    assert.strictEqual(optionFive.dataset.selected, "false");
    assert.strictEqual(optionSix.dataset.selected, "true");
    assert.strictEqual(weekdaysPreset.dataset.selected, "false");
    assert.strictEqual(weekendsPreset.dataset.selected, "true");
    assert.strictEqual(weekendsPreset.attributes["aria-pressed"], "true");
    assert.strictEqual(applyButton.textContent, "Copy to 2 days");
    assert.strictEqual(applyButton.disabled, false);
    assert.strictEqual(applyButton.attributes["aria-disabled"], "false");

    assert.strictEqual(handleDuplicateDayPickerClick(weekendsPreset, rows, () => false), true);
    assert.strictEqual(optionZero.dataset.selected, "false");
    assert.strictEqual(optionOne.dataset.selected, "false");
    assert.strictEqual(optionSix.dataset.selected, "false");
    assert.strictEqual(weekdaysPreset.dataset.selected, "false");
    assert.strictEqual(weekendsPreset.dataset.selected, "false");

    assert.strictEqual(handleDuplicateDayPickerClick(weekendsPreset, rows, () => false), true);
    assert.strictEqual(optionZero.dataset.selected, "true");
    assert.strictEqual(optionSix.dataset.selected, "true");
    assert.strictEqual(weekendsPreset.dataset.selected, "true");
    assert.strictEqual(handleDuplicateDayPickerClick(emptyPreset, rows, () => false), true);
    assert.strictEqual(emptyPreset.dataset.selected, "false");

    let appliedDays = [];
    assert.strictEqual(handleDuplicateDayPickerClick(applyButton, rows, ({ selectedDays }) => {
      appliedDays = selectedDays;
      return true;
    }), true);
    assert.deepStrictEqual(appliedDays, [0, 6]);
    assert.strictEqual(picker.hidden, true);

    picker.hidden = false;
    dayRow.appendChild(picker);
    let appliedDayRow = null;
    assert.strictEqual(handleDuplicateDayPickerClick(applyButton, rows, ({ dayRow: sourceDayRow }) => {
      appliedDayRow = sourceDayRow;
      return false;
    }), true);
    assert.strictEqual(appliedDayRow, dayRow);

    picker.hidden = false;
    assert.strictEqual(handleDuplicateDayPickerClick(cancelButton, rows, () => false), true);
    assert.strictEqual(picker.hidden, true);
    assert.strictEqual(handleDuplicateDayPickerClick(new FakeElement("button"), rows, () => false), false);
  });

  it("positions duplicate day pickers as fixed overlays", () => {
    global.window = {
      innerHeight: 400,
      innerWidth: 500
    };
    const rows = new FakeElement("div");
    const dayRow = new FakeElement("div");
    dayRow.dataset.dayRow = "1";
    const duplicateButton = new FakeElement("button");
    duplicateButton.dataset.dayDuplicate = "true";
    duplicateButton.getBoundingClientRect = () => ({ top: 50, right: 260, bottom: 80 });
    const picker = new FakeElement("div");
    picker.dataset.dayDuplicatePicker = "true";
    picker.hidden = true;
    picker.getBoundingClientRect = () => ({ width: 200, height: 100, top: 0, bottom: 100 });
    const removeButton = new FakeElement("button");
    removeButton.dataset.blockRemove = "true";
    rows.appendChild(dayRow);
    dayRow.appendChild(duplicateButton);
    dayRow.appendChild(picker);
    dayRow.appendChild(removeButton);

    assert.strictEqual(handleDuplicateDayPickerClick(duplicateButton, rows, () => false), true);
    assert.strictEqual(picker.classList.contains("timemap-day-duplicate-picker--floating"), true);
    assert.strictEqual(picker.classList.contains("timemap-day-duplicate-picker--above"), false);
    assert.strictEqual(picker.parentNode, document.body);
    assert.strictEqual(picker.style.position, "fixed");
    assert.strictEqual(picker.style.left, "60px");
    assert.strictEqual(picker.style.top, "92px");
    assert.strictEqual(handleDuplicateDayPickerClick(duplicateButton, rows, () => false), true);
    assert.strictEqual(picker.parentNode, dayRow);
    assert.deepStrictEqual(dayRow.children, [duplicateButton, picker, removeButton]);
    assert.strictEqual(picker.hidden, true);
    assert.strictEqual(picker.classList.contains("timemap-day-duplicate-picker--floating"), false);
    assert.strictEqual(picker.classList.contains("timemap-day-duplicate-picker--above"), false);

    const clippedRows = new FakeElement("div");
    const clippedDayRow = new FakeElement("div");
    clippedDayRow.dataset.dayRow = "2";
    const clippedButton = new FakeElement("button");
    clippedButton.dataset.dayDuplicate = "true";
    const clippedPicker = new FakeElement("div");
    clippedPicker.dataset.dayDuplicatePicker = "true";
    clippedPicker.hidden = true;
    clippedButton.getBoundingClientRect = () => ({ top: 260, right: 360, bottom: 290 });
    clippedPicker.getBoundingClientRect = () => ({ width: 240, height: 90, top: 0, bottom: 90 });
    global.window = {
      innerHeight: 360,
      innerWidth: 420,
      getComputedStyle: () => ({ overflow: "hidden", overflowY: "hidden" })
    };
    clippedRows.appendChild(clippedDayRow);
    clippedDayRow.appendChild(clippedButton);
    clippedDayRow.appendChild(clippedPicker);
    assert.strictEqual(handleDuplicateDayPickerClick(clippedButton, clippedRows, () => false), true);
    assert.strictEqual(clippedPicker.classList.contains("timemap-day-duplicate-picker--above"), true);
    assert.strictEqual(clippedPicker.classList.contains("timemap-day-duplicate-picker--floating"), true);
    assert.strictEqual(clippedPicker.style.position, "fixed");
    assert.strictEqual(clippedPicker.style.left, "120px");
    assert.strictEqual(clippedPicker.style.top, "158px");
    assert.strictEqual(handleDuplicateDayPickerClick(clippedButton, clippedRows, () => false), true);
    assert.strictEqual(clippedPicker.hidden, true);

    const invalidRows = new FakeElement("div");
    const invalidDayRow = new FakeElement("div");
    invalidDayRow.dataset.dayRow = "3";
    const invalidButton = new FakeElement("button");
    invalidButton.dataset.dayDuplicate = "true";
    invalidButton.getBoundingClientRect = () => ({});
    const invalidPicker = new FakeElement("div");
    invalidPicker.dataset.dayDuplicatePicker = "true";
    invalidPicker.hidden = true;
    invalidPicker.getBoundingClientRect = () => ({ width: 120, height: 80 });
    invalidRows.appendChild(invalidDayRow);
    invalidDayRow.appendChild(invalidButton);
    invalidDayRow.appendChild(invalidPicker);
    assert.strictEqual(handleDuplicateDayPickerClick(invalidButton, invalidRows, () => false), true);
    assert.strictEqual(invalidPicker.style.left, "12px");
    assert.strictEqual(invalidPicker.style.top, "12px");
    assert.strictEqual(handleDuplicateDayPickerClick(invalidButton, invalidRows, () => false), true);
    assert.strictEqual(invalidPicker.hidden, true);
  });

  it("handles duplicate day picker defensive fallback paths", () => {
    const fallbackButton = new FakeElement("button");
    fallbackButton.dataset.dayDuplicate = "true";
    const fallbackPicker = new FakeElement("div");
    fallbackPicker.dataset.dayDuplicatePicker = "true";
    fallbackPicker.hidden = true;
    fallbackButton.__timemapDuplicatePicker = fallbackPicker;

    assert.strictEqual(handleDuplicateDayPickerClick(fallbackButton, null, null), true);
    assert.strictEqual(fallbackPicker.hidden, false);
    assert.strictEqual(fallbackPicker.__timemapDuplicateSourceDayRow, null);
    assert.strictEqual(fallbackPicker.__timemapDuplicateRows, null);
    assert.strictEqual(fallbackPicker.__timemapDuplicateApplySelection, null);

    const applyButton = new FakeElement("button");
    applyButton.dataset.dayDuplicateApply = "true";
    fallbackPicker.appendChild(applyButton);
    assert.strictEqual(handleDuplicateDayPickerClick(applyButton, null, null), true);
    assert.strictEqual(fallbackPicker.hidden, false);
    assert.strictEqual(handleDuplicateDayPickerClick(fallbackButton, null, null), true);
    assert.strictEqual(fallbackPicker.hidden, true);

    const originalDocument = global.document;
    try {
      const noDocumentRows = new FakeElement("div");
      const noDocumentDayRow = new FakeElement("div");
      noDocumentDayRow.dataset.dayRow = "4";
      const noDocumentButton = new FakeElement("button");
      noDocumentButton.dataset.dayDuplicate = "true";
      const noDocumentPicker = new FakeElement("div");
      noDocumentPicker.dataset.dayDuplicatePicker = "true";
      noDocumentPicker.hidden = true;
      noDocumentRows.appendChild(noDocumentDayRow);
      noDocumentDayRow.appendChild(noDocumentButton);
      noDocumentDayRow.appendChild(noDocumentPicker);
      global.document = undefined;
      assert.strictEqual(handleDuplicateDayPickerClick(noDocumentButton, noDocumentRows, () => false), true);
      assert.strictEqual(noDocumentPicker.hidden, false);
      assert.strictEqual(noDocumentPicker.parentNode, noDocumentDayRow);
    } finally {
      global.document = originalDocument;
    }

    const zeroRows = new FakeElement("div");
    const zeroDayRow = new FakeElement("div");
    zeroDayRow.dataset.dayRow = "5";
    const zeroButton = new FakeElement("button");
    zeroButton.dataset.dayDuplicate = "true";
    zeroButton.getBoundingClientRect = () => ({ top: 20, right: 60, bottom: 40 });
    const zeroPicker = new FakeElement("div");
    zeroPicker.dataset.dayDuplicatePicker = "true";
    zeroPicker.hidden = true;
    zeroPicker.getBoundingClientRect = () => ({});
    zeroRows.appendChild(zeroDayRow);
    zeroDayRow.appendChild(zeroButton);
    zeroDayRow.appendChild(zeroPicker);
    assert.strictEqual(handleDuplicateDayPickerClick(zeroButton, zeroRows, () => false), true);
    assert.strictEqual(zeroPicker.style.left, "60px");
    assert.strictEqual(zeroPicker.style.top, "52px");
  });

  it("closes duplicate day pickers on outside clicks and cleans up the listener", () => {
    const rows = new FakeElement("div");
    const dayRow = new FakeElement("div");
    dayRow.dataset.dayRow = "1";
    const picker = new FakeElement("div");
    picker.dataset.dayDuplicatePicker = "true";
    picker.hidden = false;
    picker.getBoundingClientRect = () => ({ width: 200, height: 100, top: 0, bottom: 100 });
    const pickerButton = new FakeElement("button");
    pickerButton.dataset.duplicateTargetDay = "2";
    pickerButton.dataset.selected = "false";
    const secondPickerButton = new FakeElement("button");
    secondPickerButton.dataset.duplicateTargetDay = "3";
    secondPickerButton.dataset.selected = "false";
    const presetButton = new FakeElement("button");
    presetButton.dataset.duplicateDayPreset = "2,3";
    presetButton.dataset.selected = "false";
    const duplicateButton = new FakeElement("button");
    duplicateButton.dataset.dayDuplicate = "true";
    duplicateButton.getBoundingClientRect = () => ({ top: 50, right: 260, bottom: 80 });
    rows.appendChild(dayRow);
    dayRow.appendChild(duplicateButton);
    dayRow.appendChild(picker);
    picker.appendChild(presetButton);
    picker.appendChild(pickerButton);
    picker.appendChild(secondPickerButton);

    const cleanupFns = [];
    const cleanup = setupDuplicateDayPickerOutsideDismiss(rows, cleanupFns);
    picker.hidden = true;
    handleDuplicateDayPickerClick(duplicateButton, rows, () => false);
    assert.strictEqual(picker.parentNode, document.body);
    assert.strictEqual(typeof picker._handlers.click, "function");
    picker._handlers.click({ target: pickerButton, currentTarget: picker, stopPropagation: () => {} });
    assert.strictEqual(pickerButton.dataset.selected, "true");
    picker._handlers.click({ target: { parentElement: pickerButton }, currentTarget: picker, stopPropagation: () => {} });
    assert.strictEqual(pickerButton.dataset.selected, "false");
    let ignoredStopped = false;
    picker._handlers.click({
      target: new FakeElement("span"),
      currentTarget: picker,
      stopPropagation: () => {
        ignoredStopped = true;
      }
    });
    assert.strictEqual(ignoredStopped, false);
    let stopped = false;
    document._handlers.click({
      target: { parentElement: pickerButton },
      stopPropagation: () => {
        stopped = true;
      }
    });
    assert.strictEqual(picker.hidden, false);
    assert.strictEqual(pickerButton.dataset.selected, "false");
    assert.strictEqual(stopped, false);
    picker._handlers.click({ target: presetButton, currentTarget: picker, stopPropagation: () => {} });
    assert.strictEqual(presetButton.dataset.selected, "true");
    document._handlers.click({ target: new FakeElement("button") });
    assert.strictEqual(picker.hidden, true);
    assert.strictEqual(picker._handlers.click, undefined);
    picker.hidden = false;
    const cancelButton = new FakeElement("button");
    cancelButton.dataset.dayDuplicateCancel = "true";
    picker.appendChild(cancelButton);
    handleDuplicateDayPickerClick(cancelButton, rows, () => false);
    assert.strictEqual(picker.hidden, true);
    picker.hidden = false;
    document._handlers.click({ target: duplicateButton });
    assert.strictEqual(picker.hidden, false);
    document._handlers.click({ target: new FakeElement("button") });
    assert.strictEqual(picker.hidden, true);

    cleanup();
    assert.strictEqual(document._handlers.click, undefined);
    assert.strictEqual(cleanupFns.length, 1);
    assert.strictEqual(setupDuplicateDayPickerOutsideDismiss(null, [])(), undefined);
  });

  it("keeps inline day actions free of native hover titles", () => {
    const dayRows = elements.get("timemap-day-rows");
    renderDayRows(dayRows, [
      { day: 1, startTime: "08:00", endTime: "10:30" }
    ]);

    const addButton = findByTestAttr(dayRows, "timemap-block-add");
    const duplicateButton = findByTestAttr(dayRows, "timemap-day-duplicate");
    const pickerDays = findByTestAttr(dayRows, "timemap-day-duplicate-picker-days");
    const pickerLabel = findByTestAttr(dayRows, "timemap-day-duplicate-picker-label");
    const pickerSubtitle = findByTestAttr(dayRows, "timemap-day-duplicate-picker-subtitle");
    const pickerApply = findByTestAttr(dayRows, "timemap-day-duplicate-picker-apply");
    const pickerCancel = findByTestAttr(dayRows, "timemap-day-duplicate-picker-cancel");
    const pickerFooter = findByTestAttr(dayRows, "timemap-day-duplicate-picker-footer");
    const pickerCancelIcon = findByTestAttr(pickerCancel, "timemap-day-duplicate-picker-cancel-icon");

    assert.strictEqual(addButton.attributes["aria-label"], "Add time range");
    assert.strictEqual(duplicateButton.attributes["aria-label"], "Duplicate");
    assert.strictEqual(addButton.title, undefined);
    assert.strictEqual(duplicateButton.title, undefined);
    assert.strictEqual(pickerLabel.textContent, "Copy schedule");
    assert.strictEqual(pickerSubtitle.textContent, "From Mon");
    assert.strictEqual(pickerDays.attributes["aria-label"], "Destination days");
    assert.deepStrictEqual(pickerFooter.children, [pickerApply]);
    assert.strictEqual(pickerApply.className, "btn primary");
    assert.strictEqual(pickerApply.textContent, "Copy to 4 days");
    assert.strictEqual(pickerApply.disabled, false);
    assert.strictEqual(pickerApply.attributes["aria-disabled"], "false");
    assert.strictEqual(pickerCancel.className, "dialog-close-btn");
    assert.ok(pickerCancelIcon.innerHTML.includes("modal-close-icon"));
    assert.strictEqual(pickerCancel.attributes["aria-label"], "Close");
    assert.strictEqual(pickerDays.children.length, dayOptions.length);
    assert.deepStrictEqual(
      pickerDays.children.map((button) => button.dataset.selected),
      ["false", "false", "true", "true", "true", "true", "false"]
    );
    assert.strictEqual(
      pickerDays.children.filter((button) => button.dataset.sourceDay === "true").length,
      1
    );
    assert.strictEqual(pickerDays.children[1].disabled, true);
    assert.strictEqual(pickerDays.children[1].attributes["aria-label"], "Mon, source day");
    assert.strictEqual(pickerDays.children[1].attributes["aria-disabled"], "true");
    const pickerPresets = findByTestAttr(dayRows, "timemap-day-duplicate-picker-presets");
    assert.strictEqual(pickerPresets.children.length, TIMEMAP_DUPLICATE_DAY_PRESETS.length);
    assert.deepStrictEqual(
      pickerPresets.children.map((button) => button.textContent),
      ["Weekdays", "Weekends"]
    );
    assert.strictEqual(pickerPresets.children[0].dataset.selected, "true");
    assert.strictEqual(pickerPresets.children[0].attributes["aria-pressed"], "true");
    assert.strictEqual(pickerPresets.children[1].dataset.selected, "false");
    assert.strictEqual(pickerPresets.children[1].attributes["aria-pressed"], "false");
  });

  it("defaults duplicate time ranges from weekend days to the weekends preset", () => {
    const dayRows = elements.get("timemap-day-rows");

    [0, 6].forEach((sourceDay) => {
      renderDayRows(dayRows, [{ day: sourceDay, startTime: "08:00", endTime: "10:30" }]);

      const pickerDays = findByTestAttr(dayRows, "timemap-day-duplicate-picker-days");
      const pickerPresets = findByTestAttr(dayRows, "timemap-day-duplicate-picker-presets");
      const pickerApply = findByTestAttr(dayRows, "timemap-day-duplicate-picker-apply");

      assert.deepStrictEqual(
        pickerDays.children.map((button) => button.dataset.selected),
        sourceDay === 0
          ? ["false", "false", "false", "false", "false", "false", "true"]
          : ["true", "false", "false", "false", "false", "false", "false"]
      );
      assert.strictEqual(pickerPresets.children[0].dataset.selected, "false");
      assert.strictEqual(pickerPresets.children[1].dataset.selected, "true");
      assert.strictEqual(pickerApply.textContent, "Copy to 1 day");
    });
  });

  it("renders day actions on the bottom time range row", () => {
    const dayRows = elements.get("timemap-day-rows");
    renderDayRows(dayRows, [
      { day: 1, startTime: "08:00", endTime: "10:30" },
      { day: 1, startTime: "12:00", endTime: "13:30" }
    ]);

    const renderedDayRow = dayRows.querySelector("[data-day-row=\"1\"]");
    const timelineStack = renderedDayRow.querySelector("[data-timeline-stack=\"1\"]");
    const timelineRows = timelineStack.children;
    assert.strictEqual(timelineRows.length, 2);
    assert.strictEqual(timelineRows[0].querySelector("[data-block-add]"), null);
    assert.ok(timelineRows[1].querySelector("[data-block-add]"));
    assert.ok(timelineRows[1].querySelector("[data-day-duplicate]"));
    assert.ok(timelineRows[1].querySelector("[data-day-duplicate-picker]"));
  });

  it("wires day list interactions and cleans up listeners", () => {
    global.Element = FakeElement;
    global.window = {
      addEventListener: () => {},
      removeEventListener: () => {}
    };

    const dayChips = new FakeElement("div");
    const colorAutoAssign = elements.get("timemap-color-auto-assign");
    const dayRows = new FakeElement("div");
    domRefs.timeMapDayChips = dayChips;
    domRefs.timeMapColorAutoAssignBtn = colorAutoAssign;
    domRefs.timeMapDayRows = dayRows;
    domRefs.timeMapColorInput.value = "";

    const dayRow = new FakeElement("div");
    dayRow.dataset.dayRow = "1";
    const timelineStack = new FakeElement("div");
    timelineStack.dataset.timelineStack = "1";
    const timelineRow = new FakeElement("div");
    const timeline = new FakeElement("div");
    timeline.dataset.timeline = "1";
    timelineRow.appendChild(timeline);
    timelineStack.appendChild(timelineRow);
    dayRow.appendChild(timelineStack);
    dayRows.appendChild(dayRow);

    const addBlockBtn = new FakeElement("button");
    addBlockBtn.dataset.day = "1";
    addBlockBtn.closestResult = { "[data-day-row]": dayRow, "[data-block-add]": addBlockBtn };
    const duplicateDayBtn = new FakeElement("button");
    duplicateDayBtn.closestResult = {
      "[data-day-duplicate]": duplicateDayBtn,
      "[data-day-row]": dayRow
    };
    const block = new FakeElement("div");
    block.dataset.block = "1";
    const removeBlockBtn = new FakeElement("button");
    removeBlockBtn.closestResult = {
      "[data-block]": block,
      "[data-block-remove]": removeBlockBtn,
      "[data-day-row]": dayRow
    };
    timeline.appendChild(block);

    const cleanup = initTimeMapFormInteractions();
    dayRows._handlers.click({ target: {} });
    dayRows._handlers.click({ target: addBlockBtn });
    assert.strictEqual(timelineStack.children.length, 2);
    dayRows._handlers.click({ target: removeBlockBtn });
    dayRows._handlers.click({ target: duplicateDayBtn });
    colorAutoAssign._handlers.click();
    cleanup();
  });

  it("handles day-add interactions without backdrop dismissal", () => {
    global.Element = FakeElement;
    global.window = {
      addEventListener: () => {},
      removeEventListener: () => {}
    };

    const dayRows = new FakeElement("div");
    const dayChips = new FakeElement("div");
    domRefs.timeMapDayRows = dayRows;
    domRefs.timeMapDayChips = dayChips;
    domRefs.timeMapColorAutoAssignBtn = elements.get("timemap-color-auto-assign");
    openTimeMapForm();
    elements.get("timemap-name").value = "Dismiss me";
    elements.get("timemap-id").value = "tm-dismiss";

    const cleanup = initTimeMapFormInteractions();
    assert.strictEqual(dayRows.children.length, dayOptions.length);

    dayRows.children = [];
    renderDayRows(dayRows, []);
    const tuesdayChip = dayChips.children.find((chip) => chip.dataset.dayValue === "2");
    dayChips._handlers.click({ target: tuesdayChip });
    assert.strictEqual(dayRows.children.length, 1);

    assert.strictEqual(domRefs.timeMapModal._handlers.click, undefined);
    assert.strictEqual(elements.get("timemap-id").value, "tm-dismiss");
    assert.strictEqual(elements.get("timemap-name").value, "Dismiss me");
    assert.strictEqual(elements.get("timemap-modal").classList.contains("hidden"), false);

    cleanup();
  });

  it("auto-assigns an unused color when the color button is clicked", () => {
    global.Element = FakeElement;
    global.window = {
      addEventListener: () => {},
      removeEventListener: () => {}
    };
    const dayRows = new FakeElement("div");
    const dayChips = new FakeElement("div");
    const colorAutoAssign = elements.get("timemap-color-auto-assign");
    domRefs.timeMapDayRows = dayRows;
    domRefs.timeMapDayChips = dayChips;
    domRefs.timeMapColorAutoAssignBtn = colorAutoAssign;
    domRefs.timeMapColorInput = elements.get("timemap-color");
    elements.get("timemap-color").value = "#123456";
    state.tasksTimeMapsCache = [{ id: "tm-1", color: "#22c55e" }];

    const cleanup = initTimeMapFormInteractions();
    colorAutoAssign._handlers.click();
    assert.notStrictEqual(elements.get("timemap-color").value.toLowerCase(), "#123456");
    cleanup();
  });

  it("opens holiday fallback options from skip holidays and closes the popover", () => {
    global.Element = FakeElement;
    global.window = {
      addEventListener: () => {},
      removeEventListener: () => {}
    };
    const skipHolidays = elements.get("timemap-skip-holidays");
    const skipHolidaysLabel = elements.get("timemap-skip-holidays-label");
    const fallbackField = elements.get("timemap-holiday-fallback-field");

    const cleanup = initTimeMapFormInteractions();
    assert.strictEqual(fallbackField.classList.contains("hidden"), true);
    assert.strictEqual(fallbackField.attributes["aria-hidden"], "true");
    assert.strictEqual(skipHolidaysLabel.attributes["aria-expanded"], "false");

    skipHolidays.checked = true;
    skipHolidays._handlers.change();
    assert.strictEqual(fallbackField.classList.contains("hidden"), false);
    assert.strictEqual(fallbackField.attributes["aria-hidden"], "false");
    assert.strictEqual(skipHolidaysLabel.attributes["aria-expanded"], "true");

    const closeButton = new FakeElement("button");
    closeButton.closestResult = {
      "[data-timemap-holiday-fallback-close]": closeButton
    };
    fallbackField._handlers.click({
      target: closeButton,
      preventDefault() {}
    });
    assert.strictEqual(fallbackField.classList.contains("hidden"), true);
    assert.strictEqual(fallbackField.attributes["aria-hidden"], "true");

    let prevented = false;
    skipHolidaysLabel._handlers.click({
      target: skipHolidaysLabel,
      preventDefault() {
        prevented = true;
      }
    });
    assert.strictEqual(prevented, true);
    assert.strictEqual(fallbackField.classList.contains("hidden"), false);
    assert.strictEqual(fallbackField.attributes["aria-hidden"], "false");

    const popoverTarget = new FakeElement("div");
    popoverTarget.closestResult = {
      "[data-timemap-holiday-fallback-popover]": fallbackField
    };
    document._handlers.click({ target: popoverTarget });
    assert.strictEqual(fallbackField.classList.contains("hidden"), false);
    assert.strictEqual(fallbackField.attributes["aria-hidden"], "false");

    document._handlers.click({ target: new FakeElement("div") });
    assert.strictEqual(fallbackField.classList.contains("hidden"), true);
    assert.strictEqual(fallbackField.attributes["aria-hidden"], "true");

    skipHolidays.checked = false;
    skipHolidays._handlers.change();
    assert.strictEqual(fallbackField.classList.contains("hidden"), true);
    assert.strictEqual(fallbackField.attributes["aria-hidden"], "true");

    cleanup();
    assert.strictEqual(skipHolidays._handlers.change, undefined);
    assert.strictEqual(skipHolidaysLabel._handlers.click, undefined);
    assert.strictEqual(fallbackField._handlers.click, undefined);
    assert.strictEqual(document._handlers.click, undefined);
  });

  it("handles holiday fallback popover defensive branches", () => {
    const skipHolidays = elements.get("timemap-skip-holidays");
    const skipHolidaysLabel = elements.get("timemap-skip-holidays-label");
    const fallbackField = elements.get("timemap-holiday-fallback-field");
    const cleanupFns = [];
    setupTimeMapHolidayFallbackVisibility(null, cleanupFns);
    assert.strictEqual(cleanupFns.length, 0);

    setupTimeMapHolidayFallbackVisibility(skipHolidays, cleanupFns);
    skipHolidays.checked = true;
    skipHolidaysLabel._handlers.click({
      target: skipHolidays
    });
    assert.strictEqual(fallbackField.classList.contains("hidden"), false);

    fallbackField._handlers.click({
      target: new FakeElement("div")
    });
    assert.strictEqual(fallbackField.classList.contains("hidden"), false);

    document._handlers.click({ target: {} });
    assert.strictEqual(fallbackField.classList.contains("hidden"), false);

    const originalGetElementById = document.getElementById;
    document.getElementById = (id) =>
      id === "timemap-holiday-fallback-field" ? null : originalGetElementById(id);
    syncTimeMapHolidayFallbackVisibility();
    document.getElementById = originalGetElementById;

    cleanupFns.forEach((cleanup) => cleanup());
  });

  it("handles day row click edge cases and fallback labels", () => {
    global.Element = FakeElement;
    global.window = {
      addEventListener: () => {},
      removeEventListener: () => {}
    };
    const dayRows = new FakeElement("div");
    domRefs.timeMapDayRows = dayRows;
    domRefs.timeMapDayChips = new FakeElement("div");
    const addBlockBtn = new FakeElement("button");
    addBlockBtn.closestResult = { "[data-block-add]": addBlockBtn };
    const addBlockNoTimeline = new FakeElement("button");
    addBlockNoTimeline.dataset.day = "1";
    addBlockNoTimeline.closestResult = {
      "[data-block-add]": addBlockNoTimeline,
      "[data-day-row]": { querySelector: () => null }
    };
    const removeBlockBtn = new FakeElement("button");
    removeBlockBtn.closestResult = { "[data-block-remove]": removeBlockBtn };

    const cleanup = initTimeMapFormInteractions();
    dayRows._handlers.click({ target: addBlockBtn });
    dayRows._handlers.click({ target: addBlockNoTimeline });
    dayRows._handlers.click({ target: removeBlockBtn });
    addTimeMapDay(99);
    cleanup();
  });

  it("adds a separate timeline row when adding another time range", () => {
    global.Element = FakeElement;
    global.window = {
      addEventListener: () => {},
      removeEventListener: () => {}
    };

    const dayRows = new FakeElement("div");
    const dayChips = new FakeElement("div");
    const colorAutoAssign = elements.get("timemap-color-auto-assign");
    domRefs.timeMapDayRows = dayRows;
    domRefs.timeMapDayChips = dayChips;
    domRefs.timeMapColorAutoAssignBtn = colorAutoAssign;

    const dayRow = new FakeElement("div");
    dayRow.dataset.dayRow = "1";
    const timelineStack = new FakeElement("div");
    timelineStack.dataset.timelineStack = "1";
    const firstTimelineRow = new FakeElement("div");
    const firstTimeline = new FakeElement("div");
    firstTimeline.dataset.timeline = "1";
    const firstActions = new FakeElement("div");
    firstActions.setAttribute("data-test-skedpal", "timemap-timeline-actions");
    const addBlockBtn = new FakeElement("button");
    addBlockBtn.setAttribute("data-block-add", "true");
    addBlockBtn.dataset.day = "1";
    const duplicateBtn = new FakeElement("button");
    duplicateBtn.setAttribute("data-day-duplicate", "true");
    const duplicatePicker = new FakeElement("div");
    duplicatePicker.setAttribute("data-day-duplicate-picker", "true");
    const firstRemoveBtn = new FakeElement("button");
    firstRemoveBtn.setAttribute("data-block-remove", "true");
    firstActions.appendChild(addBlockBtn);
    firstActions.appendChild(duplicateBtn);
    firstActions.appendChild(duplicatePicker);
    firstActions.appendChild(firstRemoveBtn);
    firstTimelineRow.appendChild(firstTimeline);
    firstTimelineRow.appendChild(firstActions);
    timelineStack.appendChild(firstTimelineRow);
    addBlockBtn.closestResult = { "[data-day-row]": dayRow, "[data-block-add]": addBlockBtn };
    dayRow.appendChild(timelineStack);
    dayRows.appendChild(dayRow);

    const cleanup = initTimeMapFormInteractions();
    dayRows._handlers.click({ target: addBlockBtn });

    assert.strictEqual(timelineStack.children.length, 2);
    const bottomActions = timelineStack.children[1].querySelector("[data-test-skedpal='timemap-timeline-actions']");
    assert.strictEqual(bottomActions.querySelector("[data-block-add]"), addBlockBtn);
    assert.strictEqual(bottomActions.querySelector("[data-day-duplicate]"), duplicateBtn);
    assert.strictEqual(bottomActions.querySelector("[data-day-duplicate-picker]"), duplicatePicker);

    cleanup();
  });

  it("removes the whole timeline row when its last block is deleted", () => {
    global.Element = FakeElement;
    global.window = {
      addEventListener: () => {},
      removeEventListener: () => {}
    };

    const dayRows = new FakeElement("div");
    const dayChips = new FakeElement("div");
    const colorAutoAssign = elements.get("timemap-color-auto-assign");
    domRefs.timeMapDayRows = dayRows;
    domRefs.timeMapDayChips = dayChips;
    domRefs.timeMapColorAutoAssignBtn = colorAutoAssign;

    const dayRow = new FakeElement("div");
    dayRow.dataset.dayRow = "1";
    const timelineStack = new FakeElement("div");
    timelineStack.dataset.timelineStack = "1";
    const timelineRow = new FakeElement("div");
    const timeline = new FakeElement("div");
    timeline.dataset.timeline = "1";
    const block = new FakeElement("div");
    block.dataset.block = "1";
    const removeBlockBtn = new FakeElement("button");
    removeBlockBtn.closestResult = {
      "[data-block]": block,
      "[data-block-remove]": removeBlockBtn,
      "[data-day-row]": dayRow
    };

    timeline.appendChild(block);
    timelineRow.appendChild(timeline);
    timelineStack.appendChild(timelineRow);
    dayRow.appendChild(timelineStack);
    dayRows.appendChild(dayRow);

    const cleanup = initTimeMapFormInteractions();
    dayRows._handlers.click({ target: removeBlockBtn });

    assert.strictEqual(dayRows.children.length, 0);

    cleanup();
  });

  it("keeps day actions on the bottom range after removing the action row", () => {
    global.Element = FakeElement;
    global.window = {
      addEventListener: () => {},
      removeEventListener: () => {}
    };

    const dayRows = new FakeElement("div");
    const dayChips = new FakeElement("div");
    const colorAutoAssign = elements.get("timemap-color-auto-assign");
    domRefs.timeMapDayRows = dayRows;
    domRefs.timeMapDayChips = dayChips;
    domRefs.timeMapColorAutoAssignBtn = colorAutoAssign;

    const dayRow = new FakeElement("div");
    dayRow.dataset.dayRow = "1";
    const timelineStack = new FakeElement("div");
    timelineStack.dataset.timelineStack = "1";
    const firstTimelineRow = new FakeElement("div");
    const firstTimeline = new FakeElement("div");
    const firstBlock = new FakeElement("div");
    firstBlock.dataset.block = "1";
    const firstActions = new FakeElement("div");
    firstActions.setAttribute("data-test-skedpal", "timemap-timeline-actions");
    const addBlockBtn = new FakeElement("button");
    addBlockBtn.setAttribute("data-block-add", "true");
    const duplicateBtn = new FakeElement("button");
    duplicateBtn.setAttribute("data-day-duplicate", "true");
    const duplicatePicker = new FakeElement("div");
    duplicatePicker.setAttribute("data-day-duplicate-picker", "true");
    const firstRemoveBtn = new FakeElement("button");
    firstRemoveBtn.setAttribute("data-block-remove", "true");
    firstRemoveBtn.closestResult = {
      "[data-block]": firstBlock,
      "[data-block-remove]": firstRemoveBtn,
      "[data-day-row]": dayRow
    };

    firstTimeline.appendChild(firstBlock);
    firstActions.appendChild(addBlockBtn);
    firstActions.appendChild(duplicateBtn);
    firstActions.appendChild(duplicatePicker);
    firstActions.appendChild(firstRemoveBtn);
    firstTimelineRow.appendChild(firstTimeline);
    firstTimelineRow.appendChild(firstActions);

    const secondTimelineRow = new FakeElement("div");
    const secondTimeline = new FakeElement("div");
    const secondBlock = new FakeElement("div");
    secondBlock.dataset.block = "1";
    const secondActions = new FakeElement("div");
    secondActions.setAttribute("data-test-skedpal", "timemap-timeline-actions");
    const secondRemoveBtn = new FakeElement("button");
    secondRemoveBtn.setAttribute("data-block-remove", "true");
    secondTimeline.appendChild(secondBlock);
    secondActions.appendChild(secondRemoveBtn);
    secondTimelineRow.appendChild(secondTimeline);
    secondTimelineRow.appendChild(secondActions);

    timelineStack.appendChild(firstTimelineRow);
    timelineStack.appendChild(secondTimelineRow);
    dayRow.appendChild(timelineStack);
    dayRows.appendChild(dayRow);

    const cleanup = initTimeMapFormInteractions();
    dayRows._handlers.click({ target: firstRemoveBtn });

    assert.strictEqual(timelineStack.children.length, 1);
    assert.strictEqual(secondActions.querySelector("[data-block-add]"), addBlockBtn);
    assert.strictEqual(secondActions.querySelector("[data-day-duplicate]"), duplicateBtn);
    assert.strictEqual(secondActions.querySelector("[data-day-duplicate-picker]"), duplicatePicker);

    cleanup();
  });

  it("adds day rows defensively", () => {
    const container = elements.get("timemap-day-rows");
    addTimeMapDay("bad");
    assert.strictEqual(container.children.length, 0);
    addTimeMapDay(1);
    assert.strictEqual(container.children.length, 1);
    addTimeMapDay(1);
    assert.strictEqual(container.children.length, 1);

    domRefs.timeMapDayRows = null;
    addTimeMapDay(2);
  });
});
