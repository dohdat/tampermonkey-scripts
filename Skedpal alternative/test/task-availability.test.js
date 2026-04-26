import assert from "assert";
import { beforeEach, describe, it } from "mocha";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.parentNode = null;
    this.dataset = {};
    this.attributes = {};
    this.className = "";
    this.value = "";
    this.checked = false;
    this._handlers = {};
    this._classSet = new Set();
    this.classList = {
      add: (...names) => names.forEach((name) => this._classSet.add(name)),
      remove: (...names) => names.forEach((name) => this._classSet.delete(name)),
      toggle: (name, force) => {
        const shouldAdd = force === undefined ? !this._classSet.has(name) : Boolean(force);
        if (shouldAdd) {this._classSet.add(name);}
        else {this._classSet.delete(name);}
      },
      contains: (name) => this._classSet.has(name)
    };
  }

  set innerHTML(value) {
    this._innerHTML = String(value);
    this.children = [];
  }

  get innerHTML() {
    return this._innerHTML || "";
  }

  appendChild(child) {
    child.parentNode = this;
    this.children.push(child);
    return child;
  }

  remove() {
    if (!this.parentNode) {return;}
    this.parentNode.children = this.parentNode.children.filter((child) => child !== this);
    this.parentNode = null;
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }

  addEventListener(type, handler) {
    this._handlers[type] = handler;
  }

  removeEventListener(type, handler) {
    if (this._handlers[type] === handler) {
      delete this._handlers[type];
    }
  }

  matches(selector) {
    const match = selector.match(/^\[data-([a-z0-9-]+)='([^']+)'\]$/i);
    if (!match) {return false;}
    const key = match[1].replace(/-([a-z])/g, (_all, letter) => letter.toUpperCase());
    return String(this.dataset[key]) === match[2];
  }

  closest(selector) {
    let current = this;
    while (current) {
      if (current.matches(selector)) {return current;}
      current = current.parentNode;
    }
    return null;
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }

  querySelectorAll(selector) {
    const checkedOnly = selector.endsWith(":checked");
    const baseSelector = checkedOnly ? selector.slice(0, -":checked".length) : selector;
    const results = [];
    const visit = (node) => {
      if (node.matches(baseSelector) && (!checkedOnly || node.checked)) {
        results.push(node);
      }
      node.children.forEach(visit);
    };
    this.children.forEach(visit);
    return results;
  }
}

const elements = new Map();

function installDom() {
  elements.clear();
  [
    "task-availability-enabled",
    "task-availability-rules-wrap",
    "task-availability-rule-rows",
    "task-availability-add"
  ].forEach((id) => elements.set(id, new FakeElement(id.includes("enabled") ? "input" : "div")));
  elements.set("task-availability-add", new FakeElement("button"));
  global.document = {
    createElement: (tag) => new FakeElement(tag),
    getElementById: (id) => elements.get(id) || null,
    querySelectorAll: () => [],
    querySelector: () => null
  };
}

installDom();
const { domRefs } = await import("../src/ui/constants.js");
const {
  collectTaskAvailabilityRules,
  initTaskAvailabilityRules,
  renderTaskAvailabilityRules,
  resetTaskAvailabilityRules
} = await import("../src/ui/tasks/task-availability.js");

function wireDomRefs() {
  domRefs.taskAvailabilityEnabled = elements.get("task-availability-enabled");
  domRefs.taskAvailabilityRulesWrap = elements.get("task-availability-rules-wrap");
  domRefs.taskAvailabilityRuleRows = elements.get("task-availability-rule-rows");
  domRefs.taskAvailabilityAddBtn = elements.get("task-availability-add");
}

describe("task availability controls", () => {
  beforeEach(() => {
    installDom();
    wireDomRefs();
  });

  it("renders and collects availability rules", () => {
    renderTaskAvailabilityRules([
      { days: [0, 6], startTime: "09:00", endTime: "18:00" }
    ]);

    assert.strictEqual(domRefs.taskAvailabilityEnabled.checked, true);
    assert.strictEqual(domRefs.taskAvailabilityRulesWrap.classList.contains("hidden"), false);
    assert.strictEqual(domRefs.taskAvailabilityRuleRows.children.length, 1);
    assert.deepStrictEqual(collectTaskAvailabilityRules(), [
      { days: [0, 6], startTime: "09:00", endTime: "18:00" }
    ]);
  });

  it("resets availability rules to the disabled state", () => {
    renderTaskAvailabilityRules([
      { days: [1], startTime: "10:00", endTime: "12:00" }
    ]);

    resetTaskAvailabilityRules();

    assert.strictEqual(domRefs.taskAvailabilityEnabled.checked, false);
    assert.strictEqual(domRefs.taskAvailabilityRulesWrap.classList.contains("hidden"), true);
    assert.deepStrictEqual(collectTaskAvailabilityRules(), []);
  });

  it("adds and removes rows through registered handlers", () => {
    const cleanup = initTaskAvailabilityRules();
    domRefs.taskAvailabilityEnabled.checked = true;
    domRefs.taskAvailabilityEnabled._handlers.change();
    assert.strictEqual(domRefs.taskAvailabilityRuleRows.children.length, 1);

    domRefs.taskAvailabilityAddBtn._handlers.click();
    assert.strictEqual(domRefs.taskAvailabilityRuleRows.children.length, 2);

    const removeButton = domRefs.taskAvailabilityRuleRows.querySelector(
      "[data-availability-remove='true']"
    );
    domRefs.taskAvailabilityRuleRows._handlers.click({ target: removeButton });
    assert.strictEqual(domRefs.taskAvailabilityRuleRows.children.length, 1);

    cleanup();
    assert.deepStrictEqual(domRefs.taskAvailabilityEnabled._handlers, {});
    assert.deepStrictEqual(domRefs.taskAvailabilityAddBtn._handlers, {});
    assert.deepStrictEqual(domRefs.taskAvailabilityRuleRows._handlers, {});
  });
});
