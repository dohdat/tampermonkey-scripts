import assert from "assert";
import { beforeEach, describe, it } from "mocha";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.className = "";
    this.textContent = "";
    this._innerHTML = "";
    this.style = {};
    this.value = "";
    this.disabled = false;
    this.checked = false;
    this._handlers = new Map();
    this._classSet = new Set();
    this.classList = {
      add: (...names) => names.forEach((n) => this._classSet.add(n)),
      remove: (...names) => names.forEach((n) => this._classSet.delete(n)),
      contains: (name) => this._classSet.has(name)
    };
  }

  focus(options) {
    this._focused = true;
    this._focusOptions = options;
  }

  addEventListener(type, handler) {
    if (!this._handlers.has(type)) {
      this._handlers.set(type, new Set());
    }
    this._handlers.get(type).add(handler);
  }

  removeEventListener(type, handler) {
    this._handlers.get(type)?.delete(handler);
  }

  dispatchEvent(event) {
    try {
      event.target = this;
    } catch {
      // Native Event.target can be read-only in the Node test environment.
    }
    this._handlers.get(event.type)?.forEach((handler) => handler(event));
    return true;
  }

  appendChild(child) {
    const siblings = child.parentElement?.children;
    const oldIndex = siblings?.indexOf(child) ?? -1;
    if (oldIndex >= 0) {siblings.splice(oldIndex, 1);}
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  before(node) {
    const parent = this.parentElement;
    parent.children.splice(parent.children.indexOf(this), 0, node);
    node.parentElement = parent;
  }

  replaceWith(node) {
    const parent = this.parentElement;
    parent.appendChild(node);
    parent.children.pop();
    parent.children.splice(parent.children.indexOf(this), 1, node);
  }

  setAttribute(name, value) {
    const stringValue = String(value);
    this.attributes[name] = stringValue;
    if (name === "class") {
      this.className = stringValue;
      stringValue.split(/\s+/).forEach((entry) => {
        if (entry) {this._classSet.add(entry);}
      });
    }
    if (name.startsWith("data-")) {
      const key = name
        .slice(5)
        .split("-")
        .map((part, index) => (index === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1)))
        .join("");
      this.dataset[key] = stringValue;
    }
  }

  closest(selector) {
    if (selector === "form" && this.tagName === "FORM") {return this;}
    if (selector === "form") {return this.parentElement?.closest?.(selector) || null;}
    if (selector === '[data-collapsible="true"]' && this.dataset.collapsible === "true") {return this;}
    if (selector === '[data-task-property-layout="true"]' && this.dataset.taskPropertyLayout === "true") {return this;}
    return this.parentElement?.closest?.(selector) || null;
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }

  querySelectorAll(selector) {
    const matches = [];
    const isMatch = (node) => {
      const testMatch = selector.match(/^\[data-test-skedpal="([^"]+)"\]$/);
      if (testMatch) {return node.dataset.testSkedpal === testMatch[1];}
      if (selector === "[data-task-property-fields]") {return Boolean(node.dataset.taskPropertyFields);}
      if (selector === '[data-collapsible="true"]') {return node.dataset.collapsible === "true";}
      if (selector === ".task-modal__section-toggle") {return node._classSet.has("task-modal__section-toggle");}
      if (selector === ".task-modal__section-content") {return node._classSet.has("task-modal__section-content");}
      if (selector === "input, button, select, textarea, [tabindex]:not([tabindex='-1'])") {
        return ["INPUT", "BUTTON", "SELECT", "TEXTAREA"].includes(node.tagName);
      }
      return false;
    };
    const visit = (node) => {
      if (isMatch(node)) {matches.push(node);}
      node.children.forEach(visit);
    };
    this.children.forEach(visit);
    return matches;
  }

  scrollIntoView(options) {
    this._scrolled = true;
    this._scrollOptions = options;
  }
}

const elementMap = new Map([
  ["task-form-wrap", new FakeElement("div")],
  ["task-form", new FakeElement("form")],
  ["task-title", new FakeElement("input")],
  ["task-repeat", new FakeElement("select")],
  ["task-timemap-options", new FakeElement("div")]
]);

function resetElements() {
  for (const el of elementMap.values()) {
    el.children = [];
    el.dataset = {};
    el.attributes = {};
    el.className = "";
    el.textContent = "";
    el._innerHTML = "";
    el.style = {};
    el.value = "";
    el.disabled = false;
    el.checked = false;
    el._handlers = new Map();
    el._classSet = new Set();
    delete el._focused;
    delete el._scrolled;
    delete el._scrollOptions;
  }
}

function installDomStubs() {
  global.document = {
    body: new FakeElement("body"),
    querySelectorAll: () => [],
    getElementById: (id) => elementMap.get(id) || null
  };
}

installDomStubs();
const { MODAL_ACTIVE_ATTR, MODAL_FADE_OUT_ANIMATION, domRefs } = await import("../src/ui/constants.js");
const { openTaskForm, closeTaskForm } = await import("../src/ui/ui.js");
const { renderTaskTitleParserPreview } = await import("../src/ui/tasks/task-title-parser-preview.js");

describe("task form ui", () => {
  beforeEach(() => {
    installDomStubs();
    resetElements();
    domRefs.taskFormWrap = elementMap.get("task-form-wrap");
    domRefs.taskToggle = null;
    global.setTimeout = (handler) => {
      handler();
      return 0;
    };
  });

  it("opens and closes without a task toggle button", () => {
    const wrap = elementMap.get("task-form-wrap");
    wrap.classList.add("hidden");

    assert.doesNotThrow(() => openTaskForm());
    assert.strictEqual(wrap.classList.contains("hidden"), false);
    assert.strictEqual(global.document.body.classList.contains("modal-open"), true);

    assert.doesNotThrow(() => closeTaskForm());
    assert.strictEqual(wrap.classList.contains("hidden"), true);
    assert.strictEqual(global.document.body.classList.contains("modal-open"), false);
  });

  it("warns about an edited task and releases the warning when the form closes", () => {
    const title = elementMap.get("task-title");
    const form = elementMap.get("task-form");
    const duration = new FakeElement("input");
    const priority = new FakeElement("select");
    duration.value = "30m";
    priority.value = "3";
    title.value = "Original task title";
    const refs = {
      taskForm: form,
      taskMinBlockInput: new FakeElement("input"),
      taskDeadlineInput: new FakeElement("input"),
      taskStartFromInput: new FakeElement("input"),
      taskSectionSelect: new FakeElement("select"),
      taskSubsectionSelect: new FakeElement("select"),
      taskParentIdInput: new FakeElement("input")
    };
    const previousRefs = Object.fromEntries(Object.keys(refs).map((key) => [key, domRefs[key]]));
    const originalWindow = globalThis.window;
    const win = new FakeElement();
    form.elements = [title, duration, priority];
    elementMap.set("task-duration", duration);
    elementMap.set("task-priority", priority);
    Object.assign(domRefs, refs);
    globalThis.window = win;

    function shouldWarn() {
      let canceled = false;
      win.dispatchEvent({ type: "beforeunload", preventDefault() {canceled = true;} });
      return canceled;
    }

    try {
      openTaskForm();
      assert.strictEqual(shouldWarn(), false);
      title.value = "Edited task title";
      assert.strictEqual(shouldWarn(), true);
      closeTaskForm();
      assert.strictEqual(shouldWarn(), false);
    } finally {
      closeTaskForm();
      Object.assign(domRefs, previousRefs);
      delete form.elements;
      elementMap.delete("task-duration");
      elementMap.delete("task-priority");
      if (originalWindow === undefined) {delete globalThis.window;}
      else {globalThis.window = originalWindow;}
    }
  });

  it("focuses the stable task row before opening so the modal stack can remember it", () => {
    const wrap = elementMap.get("task-form-wrap");
    wrap.classList.add("hidden");
    let rowFocused = false;
    const returnFocus = {
      focus(options) {
        assert.equal(wrap.classList.contains("hidden"), true);
        assert.deepStrictEqual(options, { preventScroll: true });
        rowFocused = true;
      }
    };

    openTaskForm({ returnFocus });
    assert.equal(rowFocused, true);
    assert.equal(elementMap.get("task-title")._focused, true);
    closeTaskForm();
  });

  it("updates the task toggle label when present", () => {
    const wrap = elementMap.get("task-form-wrap");
    const toggle = new FakeElement("button");
    toggle.textContent = "Create";
    domRefs.taskToggle = toggle;

    openTaskForm();
    assert.strictEqual(wrap.classList.contains("hidden"), false);
    assert.strictEqual(toggle.textContent, "Add task");
    assert.strictEqual(
      elementMap.get("task-title")._focused,
      true
    );
    assert.deepStrictEqual(
      elementMap.get("task-title")._focusOptions,
      { preventScroll: true }
    );

    closeTaskForm();
    assert.strictEqual(wrap.classList.contains("hidden"), true);
    assert.strictEqual(toggle.textContent, "Add task");
  });

  it("focuses the handoff target without waiting for the modal animation", () => {
    const originalSetTimeout = global.setTimeout;
    global.setTimeout = () => {
      throw new Error("calendar handoff should not defer focus");
    };

    assert.doesNotThrow(() => openTaskForm({ focusImmediately: true }));
    assert.strictEqual(elementMap.get("task-title")._focused, true);

    global.setTimeout = originalSetTimeout;
  });

  it("falls back to the title when notes focus is requested", () => {
    openTaskForm({ focusTarget: "notes" });

    assert.strictEqual(
      elementMap.get("task-title")._focused,
      true
    );
    assert.deepStrictEqual(
      elementMap.get("task-title")._focusOptions,
      { preventScroll: true }
    );
  });

  it("expands and focuses the TimeMaps section when requested", () => {
    const form = elementMap.get("task-form");
    const setupSection = new FakeElement("section");
    setupSection.setAttribute("data-test-skedpal", "task-modal-section-time");
    setupSection.setAttribute("data-collapsible", "true");
    const setupToggle = new FakeElement("button");
    setupToggle.classList.add("task-modal__section-toggle");
    setupSection.appendChild(setupToggle);
    const timeMapsSection = new FakeElement("section");
    timeMapsSection.setAttribute("data-test-skedpal", "task-modal-section-timemaps");
    timeMapsSection.setAttribute("data-collapsible", "true");
    const timeMapsToggle = new FakeElement("button");
    timeMapsToggle.classList.add("task-modal__section-toggle");
    const timeMapsContent = new FakeElement("div");
    timeMapsContent.classList.add("task-modal__section-content");
    timeMapsSection.appendChild(timeMapsToggle);
    timeMapsSection.appendChild(timeMapsContent);
    form.appendChild(setupSection);
    form.appendChild(timeMapsSection);

    openTaskForm({ focusTarget: "timemaps" });

    assert.strictEqual(timeMapsSection.dataset.collapsed, "false");
    assert.strictEqual(timeMapsToggle.attributes["aria-expanded"], "true");
    assert.strictEqual(setupSection.dataset.collapsed, "true");
    assert.strictEqual(elementMap.get("task-timemap-options")._focused, true);
    assert.strictEqual(timeMapsSection._scrolled, true);
  });

  it("opens repeat editing through the task repeat select when requested", () => {
    let changed = 0;
    const repeatSelect = elementMap.get("task-repeat");
    function handleRepeatSelectChange() {
      changed += 1;
    }
    repeatSelect.addEventListener("change", handleRepeatSelectChange);

    openTaskForm({ focusTarget: "repeat" });

    assert.strictEqual(repeatSelect._focused, true);
    assert.strictEqual(repeatSelect.value, "custom-new");
    assert.strictEqual(changed, 1);
    repeatSelect.removeEventListener("change", handleRepeatSelectChange);
  });

  it("can skip the opening animation for modal handoffs", () => {
    const wrap = elementMap.get("task-form-wrap");
    wrap.classList.add("hidden");

    openTaskForm({ skipOpenAnimation: true });

    assert.strictEqual(wrap.dataset.taskFormSkipOpenAnimation, "true");

    closeTaskForm();

    assert.strictEqual(wrap.dataset.taskFormSkipOpenAnimation, undefined);
  });

  it("can skip body scroll locking for calendar modal handoffs", () => {
    const wrap = elementMap.get("task-form-wrap");
    wrap.classList.add("hidden");

    openTaskForm({ skipBodyScrollLock: true });

    assert.strictEqual(wrap.dataset.taskFormSkipBodyScrollLock, "true");
    assert.strictEqual(global.document.body.classList.contains("modal-open"), false);

    closeTaskForm();

    assert.strictEqual(wrap.dataset.taskFormSkipBodyScrollLock, undefined);
    assert.strictEqual(global.document.body.classList.contains("modal-open"), false);
  });

  it("preserves grouped task fields during the close fade and restores them after it finishes", async () => {
    const wrap = elementMap.get("task-form-wrap");
    const form = elementMap.get("task-form");
    const ownerDocument = { createComment: () => new FakeElement() };
    function add(parent, testId) {
      const node = new FakeElement();
      node.dataset.testSkedpal = testId;
      node.ownerDocument = ownerDocument;
      return parent.appendChild(node);
    }

    wrap.appendChild(form);
    const properties = add(form, "task-form-properties");
    const primaryProperties = add(properties, "task-form-primary-properties");
    const moreProperties = add(properties, "task-form-more-properties");
    const related = add(form, "task-form-related");
    const titleSection = add(form, "task-modal-section-title");
    const title = add(titleSection, "task-title-field");
    const titleHeader = add(title, "task-title-header");
    const attach = add(titleHeader, "task-form-attach-image");
    const created = add(form, "task-created-helper");
    const fields = add(form, "task-modal-section-time");
    const groups = [
      [primaryProperties, "task-form-effort", "task-duration-field task-min-block-field task-priority-field"],
      [primaryProperties, "task-form-organization", "task-section-field task-subsection-field task-schedule-group-wrap task-zone-field task-calendar-pattern-field"],
      [moreProperties, "task-form-scheduling", "task-start-from-field task-deadline-field task-repeat-field task-streak-enabled-wrap task-modal-section-timemaps"],
      [moreProperties, "task-form-setup", "task-template-field task-subtask-schedule-wrap task-guests-field"]
    ].map(([column, testId, propertyFields]) => {
      const group = add(column, testId);
      group.dataset.taskPropertyFields = propertyFields;
      return [group, propertyFields.split(" ").map((field) => add(fields, field))];
    });
    const minBlock = fields.querySelector('[data-test-skedpal="task-min-block-field"]');
    add(minBlock, "task-min-block-wrap");
    const durationSync = add(fields, "task-duration-sync-slot");
    const notes = add(form, "task-modal-section-notes");
    const attachments = add(form, "task-form-attachments");
    const attachmentHeader = add(attachments, "task-form-attachments-header");
    const originalFields = [...fields.children];
    const originalForm = [...form.children];

    const titleInput = add(title, "task-title-input");
    const titlePreview = add(title, "task-title-conversion-preview");
    titleInput.ownerDocument.defaultView = {
      getComputedStyle: () => wrap.dataset.taskPropertyLayout === "true"
        ? { fontSize: "24px", fontWeight: "700", lineHeight: "32.4px" }
        : { fontSize: "12px", fontWeight: "400", lineHeight: "18px" }
    };
    renderTaskTitleParserPreview(titleInput, titlePreview, "Pay bill tomorrow");
    assert.strictEqual(titlePreview.style.fontSize, "12px");
    const previousTitleNodes = {
      taskTitleInput: domRefs.taskTitleInput,
      taskTitleConversionPreview: domRefs.taskTitleConversionPreview
    };
    try {
      Object.assign(domRefs, { taskTitleInput: titleInput, taskTitleConversionPreview: titlePreview });
      openTaskForm({ propertyLayout: true });
      assert.strictEqual(titlePreview.style.fontSize, "24px");
      assert.strictEqual(titlePreview.style.fontWeight, "700");
      assert.strictEqual(titlePreview.style.lineHeight, "32.4px");
    } finally {
      Object.assign(domRefs, previousTitleNodes);
    }
    assert.strictEqual(wrap.dataset.taskPropertyLayout, "true");
    assert.strictEqual(properties.hidden, false);
    assert.strictEqual(related.hidden, false);
    for (const [group, groupFields] of groups) {
      assert.deepStrictEqual(group.children, groupFields);
    }
    assert.deepStrictEqual(related.children, [notes, attachments]);
    assert.strictEqual(attach.parentElement, attachmentHeader);
    assert.strictEqual(created.parentElement, titleSection);
    assert.strictEqual(durationSync.parentElement, minBlock);

    let fade = Promise.withResolvers();
    wrap.hasAttribute = (attribute) => attribute === MODAL_ACTIVE_ATTR;
    wrap.getAnimations = () => [{ animationName: MODAL_FADE_OUT_ANIMATION, finished: fade.promise }];
    try {
      const interrupted = closeTaskForm();
      await Promise.resolve();
      assert.strictEqual(wrap.classList.contains("hidden"), true);
      assert.strictEqual(wrap.dataset.taskPropertyLayout, "true");

      openTaskForm({ propertyLayout: true });
      fade.reject(new Error("Dialog reopened"));
      await interrupted;
      assert.strictEqual(wrap.dataset.taskPropertyLayout, "true");

      fade = Promise.withResolvers();
      const dismissal = closeTaskForm();
      await Promise.resolve();
      assert.strictEqual(wrap.dataset.taskPropertyLayout, "true");
      fade.resolve();
      await dismissal;
    } finally {
      delete wrap.hasAttribute;
      delete wrap.getAnimations;
    }
    assert.strictEqual(wrap.dataset.taskPropertyLayout, undefined);
    assert.strictEqual(properties.hidden, true);
    assert.strictEqual(related.hidden, true);
    assert.deepStrictEqual(form.children, originalForm);
    assert.deepStrictEqual(fields.children, originalFields);
    assert.strictEqual(attach.parentElement, titleHeader);
  });

  it("no-ops when task form wrap is missing", () => {
    domRefs.taskFormWrap = null;
    assert.doesNotThrow(() => openTaskForm());
    assert.doesNotThrow(() => closeTaskForm());
  });
});
