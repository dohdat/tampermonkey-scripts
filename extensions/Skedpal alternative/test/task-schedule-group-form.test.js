import assert from "assert";
import { describe, it } from "mocha";

import {
  closeTaskScheduleGroupPanel,
  filterTaskScheduleGroupOptions,
  getTaskScheduleGroupEditValues,
  getTaskScheduleGroupFormValues,
  openTaskScheduleGroupPanel,
  positionTaskScheduleGroupPanel,
  renderTaskScheduleGroupOptions,
  setTaskScheduleGroupValue,
  syncTaskScheduleGroupIdFromName,
  syncTaskScheduleGroupClearButton
} from "../src/ui/tasks/task-schedule-group-form.js";
import { setupTaskScheduleGroupListeners } from "../src/ui/tasks/task-schedule-group-listeners.js";
import { state } from "../src/ui/state/page-state.js";

describe("task schedule group form", () => {
  class FakeClassList {
    constructor() {
      this.values = new Set();
    }

    add(name) {
      this.values.add(name);
    }

    toggle(name, force) {
      if (force) {
        this.values.add(name);
      } else {
        this.values.delete(name);
      }
    }

    contains(name) {
      return this.values.has(name);
    }
  }

  class FakeElement {
    constructor() {
      this.attributes = {};
      this.children = [];
      this.classList = new FakeClassList();
      this.dataset = {};
      this.hidden = false;
      this.listeners = {};
      this.nextSibling = null;
      this.parentNode = null;
      this.style = {};
      this.textContent = "";
      this.value = "";
    }

    appendChild(child) {
      child.parentNode = this;
      child.nextSibling = null;
      this.children.push(child);
      return child;
    }

    insertBefore(child, nextSibling) {
      child.parentNode = this;
      child.nextSibling = nextSibling || null;
      const index = this.children.indexOf(nextSibling);
      if (index === -1) {
        this.children.push(child);
      } else {
        this.children.splice(index, 0, child);
      }
      return child;
    }

    addEventListener(type, handler) {
      this.listeners[type] = this.listeners[type] || [];
      this.listeners[type].push(handler);
    }

    removeEventListener(type, handler) {
      this.listeners[type] = (this.listeners[type] || []).filter((entry) => entry !== handler);
    }

    dispatchEvent(event) {
      (this.listeners[event.type] || []).forEach((handler) => handler(event));
    }

    focus() {
      this.dispatchEvent(new Event("focus"));
    }

    closest(selector) {
      return this.attributes[selector] ? this : null;
    }

    contains(target) {
      return target === this || this.children.includes(target);
    }

    setAttribute(name, value) {
      this.attributes[name] = String(value);
    }
  }

  function withFakeDocument(callback) {
    const originalDocument = global.document;
    global.document = {
      createElement: () => ({
        dataset: {},
        attributes: {},
        classList: new FakeClassList(),
        value: "",
        textContent: "",
        setAttribute(name, value) {
          this.attributes[name] = String(value);
          if (name.startsWith("data-")) {
            const key = name.slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
            this.dataset[key] = String(value);
          }
        }
      })
    };
    try {
      callback();
    } finally {
      global.document = originalDocument;
    }
  }

  it("reads same-day schedule group values from task form refs", () => {
    const domRefs = {
      taskScheduleGroupIdInput: { value: "group-1" },
      taskScheduleGroupNameInput: { value: " Parents errands " }
    };

    assert.deepStrictEqual(getTaskScheduleGroupFormValues(domRefs), {
      scheduleGroupId: "group-1",
      scheduleGroupName: "Parents errands",
      scheduleGroupMode: "same-day"
    });
  });

  it("clears schedule group id and mode when the name is blank", () => {
    const domRefs = {
      taskScheduleGroupIdInput: { value: "group-1" },
      taskScheduleGroupNameInput: { value: "  " }
    };

    assert.deepStrictEqual(getTaskScheduleGroupFormValues(domRefs), {
      scheduleGroupId: "",
      scheduleGroupName: "",
      scheduleGroupMode: ""
    });
  });

  it("handles missing form refs while reading schedule group values", () => {
    assert.deepStrictEqual(getTaskScheduleGroupFormValues({}), {
      scheduleGroupId: "",
      scheduleGroupName: "",
      scheduleGroupMode: ""
    });
    assert.deepStrictEqual(getTaskScheduleGroupFormValues({
      taskScheduleGroupNameInput: { value: "Parents errands" }
    }), {
      scheduleGroupId: "",
      scheduleGroupName: "Parents errands",
      scheduleGroupMode: "same-day"
    });
  });

  it("writes schedule group fields and syncs clear button visibility", () => {
    const idInput = { value: "" };
    const nameInput = { value: "" };
    const clearBtn = new FakeElement();
    const toggleCalls = [];

    setTaskScheduleGroupValue(
      {
        taskScheduleGroupIdInput: idInput,
        taskScheduleGroupNameInput: nameInput,
        taskScheduleGroupClearBtn: clearBtn
      },
      { scheduleGroupId: "group-1", scheduleGroupName: "Parents errands" },
      (input, button) => toggleCalls.push({ input, button })
    );

    assert.strictEqual(idInput.value, "group-1");
    assert.strictEqual(nameInput.value, "Parents errands");
    assert.deepStrictEqual(toggleCalls, []);
    assert.strictEqual(clearBtn.classList.contains("hidden"), false);
    assert.strictEqual(clearBtn.hidden, false);
  });

  it("defaults missing schedule group values to empty strings", () => {
    const idInput = { value: "old-id" };
    const nameInput = { value: "old name" };
    const clearBtn = new FakeElement();
    const summary = new FakeElement();
    setTaskScheduleGroupValue(
      {
        taskScheduleGroupIdInput: idInput,
        taskScheduleGroupNameInput: nameInput,
        taskScheduleGroupClearBtn: clearBtn,
        taskScheduleGroupSummary: summary
      },
      {},
      () => {}
    );

    assert.strictEqual(idInput.value, "");
    assert.strictEqual(nameInput.value, "");
    assert.strictEqual(summary.textContent, "No task batch");
    assert.strictEqual(summary.classList.contains("task-schedule-group-summary--placeholder"), true);
    assert.strictEqual(clearBtn.classList.contains("hidden"), true);
    assert.strictEqual(clearBtn.hidden, true);
  });

  it("renders sorted unique existing schedule group options", () => {
    withFakeDocument(() => {
      const originalSettings = state.settingsCache;
      state.settingsCache = { taskBatches: [] };
      const options = {
        innerHTML: "old",
        children: [],
        appendChild(child) {
          this.children.push(child);
        }
      };

      renderTaskScheduleGroupOptions({ taskScheduleGroupOptions: options }, [
        { scheduleGroupId: "group-2", scheduleGroupName: "Zoo errands" },
        { scheduleGroupId: "group-1", scheduleGroupName: "Parents errands" },
        { scheduleGroupId: "group-1", scheduleGroupName: "Duplicate ignored" },
        { scheduleGroupId: "", scheduleGroupName: "No id" },
        { scheduleGroupId: "group-3", scheduleGroupName: "" }
      ]);

      assert.strictEqual(options.innerHTML, "");
      assert.deepStrictEqual(options.children.map((child) => child.textContent), [
        "Parents errands",
        "Zoo errands"
      ]);
      assert.strictEqual(options.children[0].dataset.scheduleGroupId, "group-1");
      assert.strictEqual(options.children[0].dataset.scheduleGroupName, "Parents errands");
      assert.strictEqual(options.children[0].attributes["data-task-schedule-group-option"], "true");
      assert.strictEqual(options.children[0].attributes["data-test-skedpal"], "task-schedule-group-option");
      state.settingsCache = {
        taskBatches: [{ id: "saved-batch", name: "Saved batch" }]
      };
      const savedOptions = {
        innerHTML: "",
        children: [],
        appendChild(child) {
          this.children.push(child);
        }
      };
      renderTaskScheduleGroupOptions({ taskScheduleGroupOptions: savedOptions }, []);
      assert.deepStrictEqual(savedOptions.children.map((child) => child.textContent), ["Saved batch"]);
      assert.strictEqual(savedOptions.children[0].dataset.scheduleGroupId, "saved-batch");
      state.settingsCache = originalSettings;

      const selectedOptions = {
        innerHTML: "",
        children: [],
        appendChild(child) {
          this.children.push(child);
        }
      };
      renderTaskScheduleGroupOptions({
        taskScheduleGroupIdInput: { value: "group-2" },
        taskScheduleGroupNameInput: { value: "" },
        taskScheduleGroupOptions: selectedOptions
      }, [
        { scheduleGroupId: "group-2", scheduleGroupName: "Zoo errands" }
      ]);
      assert.strictEqual(selectedOptions.children[0].attributes["aria-selected"], "true");
      assert.strictEqual(selectedOptions.children[0].classList.contains("task-subsection-search-option--active"), true);
    });
  });

  it("filters custom schedule group dropdown options", () => {
    withFakeDocument(() => {
      const options = {
        innerHTML: "old",
        children: [],
        appendChild(child) {
          this.children.push(child);
        }
      };
      const emptyState = { classList: new FakeClassList() };

      renderTaskScheduleGroupOptions(
        {
          taskScheduleGroupOptions: options,
          taskScheduleGroupEmptyState: emptyState,
          taskScheduleGroupNameInput: { value: "" }
        },
        [
          { scheduleGroupId: "parents", scheduleGroupName: "Parents" },
          { scheduleGroupId: "aquarium", scheduleGroupName: "Aquarium" }
        ]
      );

      assert.strictEqual(filterTaskScheduleGroupOptions({
        taskScheduleGroupOptions: options,
        taskScheduleGroupEmptyState: emptyState
      }, "aqua"), true);
      assert.strictEqual(options.children[0].classList.contains("hidden"), false);
      assert.strictEqual(options.children[0].hidden, false);
      assert.strictEqual(options.children[0].attributes["aria-hidden"], "false");
      assert.strictEqual(options.children[1].classList.contains("hidden"), true);
      assert.strictEqual(options.children[1].hidden, true);
      assert.strictEqual(options.children[1].attributes["aria-hidden"], "true");
      assert.strictEqual(emptyState.classList.contains("hidden"), true);

      filterTaskScheduleGroupOptions({
        taskScheduleGroupOptions: options,
        taskScheduleGroupEmptyState: emptyState
      }, "missing");

      assert.strictEqual(options.children[0].classList.contains("hidden"), true);
      assert.strictEqual(options.children[0].hidden, true);
      assert.strictEqual(options.children[1].classList.contains("hidden"), true);
      assert.strictEqual(options.children[1].hidden, true);
      assert.strictEqual(emptyState.classList.contains("hidden"), false);
    });
  });

  it("opens and closes the custom schedule group dropdown panel", () => {
    const panel = { classList: new FakeClassList() };
    const input = {
      value: "",
      attributes: {},
      setAttribute(name, value) {
        this.attributes[name] = String(value);
      }
    };
    const domRefs = {
      taskScheduleGroupPanel: panel,
      taskScheduleGroupNameInput: input,
      taskScheduleGroupOptions: { children: [] },
      taskScheduleGroupEmptyState: { classList: new FakeClassList() }
    };

    openTaskScheduleGroupPanel(domRefs);

    assert.strictEqual(panel.classList.contains("hidden"), false);
    assert.strictEqual(input.attributes["aria-expanded"], "true");

    closeTaskScheduleGroupPanel(domRefs);

    assert.strictEqual(panel.classList.contains("hidden"), true);
    assert.strictEqual(input.attributes["aria-expanded"], "false");
  });

  it("positions the task schedule group panel against the viewport", () => {
    const originalWindow = global.window;
    const originalDocument = global.document;
    global.window = { innerWidth: 600, innerHeight: 480 };
    const body = new FakeElement();
    global.document = {
      body,
      documentElement: { clientWidth: 600, clientHeight: 480 }
    };
    const input = {
      value: "",
      getBoundingClientRect: () => ({
        left: 48,
        bottom: 140,
        width: 260
      })
    };
    const originalParent = new FakeElement();
    const panel = new FakeElement();
    originalParent.appendChild(panel);
    const domRefs = {
      taskScheduleGroupNameInput: input,
      taskScheduleGroupPanel: panel,
      taskScheduleGroupOptions: { children: [] },
      taskScheduleGroupEmptyState: { classList: new FakeClassList() }
    };

    try {
      assert.strictEqual(positionTaskScheduleGroupPanel(domRefs), true);
      assert.strictEqual(panel.parentNode, body);
      assert.strictEqual(panel.classList.contains("task-schedule-group-panel--floating"), true);
      assert.strictEqual(panel.style.left, "48px");
      assert.strictEqual(panel.style.top, "146px");
      assert.strictEqual(panel.style.width, "260px");
      assert.strictEqual(panel.style.maxHeight, "260px");

      closeTaskScheduleGroupPanel(domRefs);
      assert.strictEqual(panel.parentNode, originalParent);
      assert.strictEqual(panel.classList.contains("task-schedule-group-panel--floating"), false);
      assert.strictEqual(panel.style.left, "");
      assert.strictEqual(panel.style.top, "");
      assert.strictEqual(panel.style.width, "");
      assert.strictEqual(panel.style.maxHeight, "");
    } finally {
      global.window = originalWindow;
      global.document = originalDocument;
    }
  });

  it("closes the schedule group dropdown after selecting an option", () => {
    const originalDocument = global.document;
    const originalTasks = state.tasksCache;
    const documentListeners = {};
    global.document = {
      addEventListener: (type, handler) => {
        documentListeners[type] = handler;
      },
      removeEventListener: (type, handler) => {
        if (documentListeners[type] === handler) {
          delete documentListeners[type];
        }
      }
    };
    state.tasksCache = [
      { scheduleGroupId: "diapers", scheduleGroupName: "Refill diapers/formula" }
    ];

    const input = new FakeElement();
    const idInput = new FakeElement();
    const panel = new FakeElement();
    const options = new FakeElement();
    const clearBtn = new FakeElement();
    const emptyState = new FakeElement();
    const option = new FakeElement();
    option.dataset.scheduleGroupId = "diapers";
    option.dataset.scheduleGroupName = "Refill diapers/formula";
    option.dataset.scheduleGroupSearchText = "Refill diapers/formula";
    option.textContent = "Refill diapers/formula";
    option.closest = (selector) => (
      selector === '[data-task-schedule-group-option="true"]' ? option : null
    );
    options.children = [option];
    const cleanupFns = [];

    try {
      setupTaskScheduleGroupListeners({
        taskScheduleGroupNameInput: input,
        taskScheduleGroupIdInput: idInput,
        taskScheduleGroupPanel: panel,
        taskScheduleGroupOptions: options,
        taskScheduleGroupClearBtn: clearBtn,
        taskScheduleGroupEmptyState: emptyState
      }, cleanupFns);
      input.focus();
      assert.strictEqual(panel.classList.contains("hidden"), false);

      options.dispatchEvent({
        type: "click",
        target: option,
        preventDefault() {}
      });

      assert.strictEqual(input.value, "Refill diapers/formula");
      assert.strictEqual(idInput.value, "diapers");
      assert.strictEqual(panel.classList.contains("hidden"), true);
      assert.strictEqual(input.attributes["aria-expanded"], "false");
      assert.strictEqual(clearBtn.classList.contains("hidden"), false);
      assert.strictEqual(clearBtn.hidden, false);
    } finally {
      cleanupFns.forEach((cleanup) => cleanup());
      state.tasksCache = originalTasks;
      global.document = originalDocument;
    }
  });

  it("opens task batches from a trigger and searches inside the panel", () => {
    const originalDocument = global.document;
    const originalTasks = state.tasksCache;
    const documentListeners = {};
    global.document = {
      addEventListener: (type, handler) => {
        documentListeners[type] = handler;
      },
      removeEventListener: (type, handler) => {
        if (documentListeners[type] === handler) {
          delete documentListeners[type];
        }
      }
    };
    state.tasksCache = [
      { scheduleGroupId: "diapers", scheduleGroupName: "Refill diapers/formula" },
      { scheduleGroupId: "outside", scheduleGroupName: "Outside" }
    ];

    const input = new FakeElement();
    const idInput = new FakeElement();
    const trigger = new FakeElement();
    const summary = new FakeElement();
    const searchInput = new FakeElement();
    const searchClearBtn = new FakeElement();
    const panel = new FakeElement();
    const options = new FakeElement();
    const clearBtn = new FakeElement();
    const emptyState = new FakeElement();
    const diapersOption = new FakeElement();
    diapersOption.dataset.scheduleGroupId = "diapers";
    diapersOption.dataset.scheduleGroupName = "Refill diapers/formula";
    diapersOption.dataset.scheduleGroupSearchText = "Refill diapers/formula";
    diapersOption.textContent = "Refill diapers/formula";
    diapersOption.closest = (selector) => (
      selector === '[data-task-schedule-group-option="true"]' ? diapersOption : null
    );
    const outsideOption = new FakeElement();
    outsideOption.dataset.scheduleGroupId = "outside";
    outsideOption.dataset.scheduleGroupName = "Outside";
    outsideOption.dataset.scheduleGroupSearchText = "Outside";
    outsideOption.textContent = "Outside";
    outsideOption.closest = (selector) => (
      selector === '[data-task-schedule-group-option="true"]' ? outsideOption : null
    );
    options.children = [diapersOption, outsideOption];
    const cleanupFns = [];

    try {
      setupTaskScheduleGroupListeners({
        taskScheduleGroupNameInput: input,
        taskScheduleGroupIdInput: idInput,
        taskScheduleGroupTrigger: trigger,
        taskScheduleGroupSummary: summary,
        taskScheduleGroupSearchInput: searchInput,
        taskScheduleGroupSearchClearBtn: searchClearBtn,
        taskScheduleGroupPanel: panel,
        taskScheduleGroupOptions: options,
        taskScheduleGroupClearBtn: clearBtn,
        taskScheduleGroupEmptyState: emptyState
      }, cleanupFns);

      trigger.dispatchEvent({ type: "click" });
      assert.strictEqual(panel.classList.contains("hidden"), false);
      assert.strictEqual(trigger.attributes["aria-expanded"], "true");

      trigger.dispatchEvent({ type: "click" });
      assert.strictEqual(panel.classList.contains("hidden"), true);
      assert.strictEqual(trigger.attributes["aria-expanded"], "false");

      trigger.dispatchEvent({ type: "click" });
      assert.strictEqual(panel.classList.contains("hidden"), false);
      assert.strictEqual(trigger.attributes["aria-expanded"], "true");

      searchInput.value = "diapers";
      searchInput.dispatchEvent({ type: "input" });
      assert.strictEqual(diapersOption.classList.contains("hidden"), false);
      assert.strictEqual(diapersOption.hidden, false);
      assert.strictEqual(outsideOption.classList.contains("hidden"), true);
      assert.strictEqual(outsideOption.hidden, true);
      assert.strictEqual(searchClearBtn.classList.contains("hidden"), false);

      searchClearBtn.dispatchEvent({ type: "click" });
      assert.strictEqual(searchInput.value, "");
      assert.strictEqual(outsideOption.classList.contains("hidden"), false);
      assert.strictEqual(outsideOption.hidden, false);

      let preventDefaultCalls = 0;
      let stopPropagationCalls = 0;
      searchInput.dispatchEvent({
        type: "keydown",
        key: "Enter",
        preventDefault() {
          preventDefaultCalls += 1;
        },
        stopPropagation() {
          stopPropagationCalls += 1;
        }
      });
      assert.strictEqual(preventDefaultCalls, 1);
      assert.strictEqual(stopPropagationCalls, 1);

      options.dispatchEvent({
        type: "click",
        target: diapersOption,
        preventDefault() {}
      });
      assert.strictEqual(input.value, "Refill diapers/formula");
      assert.strictEqual(idInput.value, "diapers");
      assert.strictEqual(summary.textContent, "Refill diapers/formula");
      assert.strictEqual(summary.classList.contains("task-schedule-group-summary--placeholder"), false);
      assert.strictEqual(panel.classList.contains("hidden"), true);
    } finally {
      cleanupFns.forEach((cleanup) => cleanup());
      state.tasksCache = originalTasks;
      global.document = originalDocument;
    }
  });

  it("clears a selected schedule group and closes the dropdown on outside click", () => {
    const originalDocument = global.document;
    const originalTasks = state.tasksCache;
    const documentListeners = {};
    global.document = {
      addEventListener: (type, handler) => {
        documentListeners[type] = handler;
      },
      removeEventListener: (type, handler) => {
        if (documentListeners[type] === handler) {
          delete documentListeners[type];
        }
      }
    };
    state.tasksCache = [
      { scheduleGroupId: "diapers", scheduleGroupName: "Refill diapers/formula" }
    ];

    const input = new FakeElement();
    input.value = "Refill diapers/formula";
    const idInput = new FakeElement();
    idInput.value = "diapers";
    const panel = new FakeElement();
    const options = new FakeElement();
    const clearBtn = new FakeElement();
    const emptyState = new FakeElement();
    const summary = new FakeElement();
    const cleanupFns = [];

    try {
      setupTaskScheduleGroupListeners({
        taskScheduleGroupNameInput: input,
        taskScheduleGroupIdInput: idInput,
        taskScheduleGroupPanel: panel,
        taskScheduleGroupOptions: options,
        taskScheduleGroupClearBtn: clearBtn,
        taskScheduleGroupSummary: summary,
        taskScheduleGroupEmptyState: emptyState
      }, cleanupFns);

      clearBtn.dispatchEvent({ type: "click" });

      assert.strictEqual(input.value, "");
      assert.strictEqual(idInput.value, "");
      assert.strictEqual(summary.textContent, "No task batch");
      assert.strictEqual(summary.classList.contains("task-schedule-group-summary--placeholder"), true);
      assert.strictEqual(panel.classList.contains("hidden"), false);

      documentListeners.mousedown({
        target: {
          closest: () => null
        }
      });

      assert.strictEqual(panel.classList.contains("hidden"), true);
      assert.strictEqual(input.attributes["aria-expanded"], "false");
    } finally {
      cleanupFns.forEach((cleanup) => cleanup());
      state.tasksCache = originalTasks;
      global.document = originalDocument;
    }
  });

  it("handles schedule group listener fallback paths", () => {
    const originalDocument = global.document;
    const originalTasks = state.tasksCache;
    const documentListeners = {};
    global.document = {
      addEventListener: (type, handler) => {
        documentListeners[type] = handler;
      },
      removeEventListener: (type, handler) => {
        if (documentListeners[type] === handler) {
          delete documentListeners[type];
        }
      }
    };
    state.tasksCache = [];

    const input = new FakeElement();
    const panel = new FakeElement();
    const options = new FakeElement();
    const clearBtn = new FakeElement();
    const emptyState = new FakeElement();
    const option = new FakeElement();
    option.textContent = "Typed fallback batch";
    option.closest = (selector) => (
      selector === '[data-task-schedule-group-option="true"]' ? option : null
    );
    options.children = [option];
    const cleanupFns = [];

    try {
      setupTaskScheduleGroupListeners({}, []);
      setupTaskScheduleGroupListeners({
        taskScheduleGroupNameInput: input,
        taskScheduleGroupPanel: panel,
        taskScheduleGroupOptions: options,
        taskScheduleGroupClearBtn: clearBtn,
        taskScheduleGroupEmptyState: emptyState
      }, cleanupFns);

      input.dispatchEvent({ type: "click" });
      assert.strictEqual(panel.classList.contains("hidden"), false);

      options.dispatchEvent({
        type: "click",
        target: {
          closest: () => null
        },
        preventDefault() {
          throw new Error("Unexpected preventDefault for missing option");
        }
      });

      options.dispatchEvent({
        type: "click",
        target: option,
        preventDefault() {}
      });

      assert.strictEqual(input.value, "Typed fallback batch");
      assert.strictEqual(panel.classList.contains("hidden"), true);

      documentListeners.mousedown({
        target: {
          closest: () => true
        }
      });

      assert.strictEqual(panel.classList.contains("hidden"), true);
    } finally {
      cleanupFns.forEach((cleanup) => cleanup());
      state.tasksCache = originalTasks;
      global.document = originalDocument;
    }
  });

  it("handles missing schedule group option controls and non-list task caches", () => {
    renderTaskScheduleGroupOptions({}, [
      { scheduleGroupId: "group-1", scheduleGroupName: "Parents errands" }
    ]);
    withFakeDocument(() => {
      const options = {
        innerHTML: "old",
        children: [],
        appendChild(child) {
          this.children.push(child);
        }
      };

      renderTaskScheduleGroupOptions({ taskScheduleGroupOptions: options }, null);

      assert.strictEqual(options.innerHTML, "");
      assert.deepStrictEqual(options.children, []);
    });
  });

  it("syncs the hidden schedule group id from an existing group name", () => {
    const domRefs = {
      taskScheduleGroupIdInput: { value: "" },
      taskScheduleGroupNameInput: { value: " parents errands " }
    };

    syncTaskScheduleGroupIdFromName(domRefs, [
      { scheduleGroupId: "group-1", scheduleGroupName: "Parents errands" }
    ]);

    assert.strictEqual(domRefs.taskScheduleGroupIdInput.value, "group-1");
  });

  it("ignores missing schedule group sync inputs", () => {
    syncTaskScheduleGroupIdFromName({}, [
      { scheduleGroupId: "group-1", scheduleGroupName: "Parents errands" }
    ]);
    syncTaskScheduleGroupIdFromName({
      taskScheduleGroupNameInput: { value: "Parents errands" }
    }, [
      { scheduleGroupId: "group-1", scheduleGroupName: "Parents errands" }
    ]);
  });

  it("clears the hidden schedule group id for blank group names", () => {
    const domRefs = {
      taskScheduleGroupIdInput: { value: "group-1" },
      taskScheduleGroupNameInput: { value: " " }
    };

    syncTaskScheduleGroupIdFromName(domRefs, [
      { scheduleGroupId: "group-1", scheduleGroupName: "Parents errands" }
    ]);

    assert.strictEqual(domRefs.taskScheduleGroupIdInput.value, "");
  });

  it("keeps the hidden schedule group id when the name is a new unmatched value", () => {
    const domRefs = {
      taskScheduleGroupIdInput: { value: "group-1" },
      taskScheduleGroupNameInput: { value: "New errands" }
    };

    syncTaskScheduleGroupIdFromName(domRefs, [
      { scheduleGroupId: "group-1", scheduleGroupName: "Parents errands" }
    ]);

    assert.strictEqual(domRefs.taskScheduleGroupIdInput.value, "group-1");
  });

  it("ignores missing schedule group clear controls", () => {
    let called = false;
    syncTaskScheduleGroupClearButton(null, {}, () => {
      called = true;
    });

    assert.strictEqual(called, false);
    assert.deepStrictEqual(getTaskScheduleGroupEditValues(null), {
      scheduleGroupId: "",
      scheduleGroupName: ""
    });
    assert.deepStrictEqual(getTaskScheduleGroupEditValues({
      scheduleGroupId: "group-1",
      scheduleGroupName: "Parents errands"
    }), {
      scheduleGroupId: "group-1",
      scheduleGroupName: "Parents errands"
    });
  });
});
