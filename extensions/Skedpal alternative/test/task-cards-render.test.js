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
    this.innerHTML = "";
    this.style = {};
    this._classSet = new Set();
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

  appendChild(child) {
    if (child?.tagName === "FRAGMENT") {
      (child.children || []).forEach((nested) => this.appendChild(nested));
      return child;
    }
    this.children.push(child);
    return child;
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
    if (name.startsWith("data-")) {
      const key = name
        .slice(5)
        .replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
      this.dataset[key] = value;
    }
  }

  getAttribute(name) {
    return this.attributes[name];
  }
}

function installDomStubs() {
  global.document = {
    createElement: (tag) => new FakeElement(tag),
    createDocumentFragment: () => new FakeElement("fragment"),
    querySelectorAll: () => [],
    getElementById: () => null
  };
  if (typeof global.requestAnimationFrame !== "function") {
    global.requestAnimationFrame = (callback) => callback();
  }
}

installDomStubs();

const { applyCollapsedTaskDomState } = await import("../src/ui/tasks/task-collapse-dom.js");
const {
  buildFutureTaskZoneId,
  getFutureTaskSeparatorIndex,
  renderTaskCards
} = await import("../src/ui/tasks/task-cards-render.js");

function buildContext(tasks, overrides = {}) {
  return {
    tasks,
    timeMapById: new Map(),
    collapsedTasks: new Set(),
    expandedTaskDetails: new Set(),
    computeTotalDuration: () => 0,
    getTaskDepthById: () => 0,
    getSectionName: () => "",
    getSubsectionName: () => "",
    ...overrides
  };
}

describe("task cards render", () => {
  beforeEach(() => {
    installDomStubs();
  });

  it("returns early when there are no tasks", () => {
    const container = new FakeElement();
    renderTaskCards(container, [], buildContext([]));
    assert.strictEqual(container.children.length, 0);
  });

  it("returns no separator index for short or non-upcoming task lists", () => {
    const now = new Date("2026-04-14T12:00:00.000Z");
    assert.strictEqual(getFutureTaskSeparatorIndex(null, now), -1);
    assert.strictEqual(
      getFutureTaskSeparatorIndex([{ id: "done", completed: true }], now),
      -1
    );
    assert.strictEqual(
      getFutureTaskSeparatorIndex(
        [
          { id: "invalid", scheduledStart: "bad-date", startFrom: "also-bad" },
          { id: "same-day", startFrom: "2026-04-14T00:00:00.000Z" }
        ],
        now
      ),
      -1
    );
  });

  it("skips null task entries when scanning for the future-start separator", () => {
    const now = new Date("2026-04-14T12:00:00.000Z");
    assert.strictEqual(
      getFutureTaskSeparatorIndex(
        [
          null,
          { id: "today", startFrom: "2026-04-14T00:00:00.000Z" },
          { id: "future-start", startFrom: "2026-04-16T00:00:00.000Z" }
        ],
        now
      ),
      1
    );
  });

  it("finds the first upcoming task from a future start-from date", () => {
    const now = new Date("2026-04-14T12:00:00.000Z");
    assert.strictEqual(
      getFutureTaskSeparatorIndex(
        [
          { id: "past", startFrom: "2026-04-14T00:00:00.000Z" },
          { id: "future-start-from", scheduledStart: "bad-date", startFrom: "2026-04-16T00:00:00.000Z" }
        ],
        now
      ),
      1
    );
  });

  it("puts a task that starts later today after the future-start separator", () => {
    const now = new Date("2026-04-14T08:00:00.000Z");
    assert.strictEqual(
      getFutureTaskSeparatorIndex(
        [
          { id: "available-now", startFrom: "2026-04-14T07:30:00.000Z" },
          { id: "later-today", startFrom: "2026-04-14T14:40:00.000Z" }
        ],
        now
      ),
      1
    );
  });

  it("places the separator before the reordered future-start task groups", () => {
    const now = new Date("2026-04-14T12:00:00.000Z");
    assert.strictEqual(
      getFutureTaskSeparatorIndex(
        [
          { id: "today-1", order: 1, startFrom: "2026-04-14T00:00:00.000Z" },
          { id: "future", order: 2, startFrom: "2026-04-21T00:00:00.000Z" },
          { id: "today-2", order: 3, startFrom: "2026-04-14T00:00:00.000Z" }
        ],
        now
      ),
      2
    );
  });

  it("builds a stable future-task zone id when section or subsection is missing", () => {
    assert.strictEqual(
      buildFutureTaskZoneId("", ""),
      "section:__none__|subsection:__none__"
    );
  });

  it("renders tasks directly when under the batch size", () => {
    const container = new FakeElement();
    const tasks = [
      { id: "t1", title: "One", durationMin: 30, minBlockMin: 15, timeMapIds: [] },
      { id: "t2", title: "Two", durationMin: 30, minBlockMin: 15, timeMapIds: [] }
    ];
    renderTaskCards(container, tasks, buildContext(tasks), { batchSize: 5 });
    assert.strictEqual(container.children.length, 2);
    assert.strictEqual(container.children[0].dataset.taskId, "t1");
    assert.strictEqual(container.children[1].dataset.taskId, "t2");
  });

  it("builds collapsed descendant card contents only when disclosed", () => {
    const container = new FakeElement();
    const tasks = [
      { id: "parent", title: "Parent" },
      { id: "child", title: "Child", subtaskParentId: "parent" }
    ];

    renderTaskCards(container, tasks, buildContext(tasks, {
      hasCollapsedAncestor: (taskId) => taskId === "child"
    }));

    assert.strictEqual(container.children.length, 2);
    const childCard = container.children[1];
    assert.strictEqual(childCard.dataset.taskId, "child");
    assert.strictEqual(childCard.hidden, true);
    assert.strictEqual(childCard.attributes["aria-hidden"], "true");
    assert.strictEqual(childCard.classList.contains("hidden"), true);
    assert.strictEqual(childCard.dataset.taskCollapsedHidden, "true");
    const surface = childCard.children[0];
    assert.strictEqual(surface.children.length, 0);

    global.document.querySelectorAll = () => [childCard];
    applyCollapsedTaskDomState({
      tasksCache: tasks,
      tasksTimeMapsCache: [],
      collapsedTasks: new Set(),
      expandedTaskDetails: new Set()
    });
    assert.strictEqual(container.children[1], childCard);
    assert.strictEqual(childCard.hidden, false);
    assert.ok(surface.children.length > 0);
  });

  it("renders tasks in batches when above the batch size", () => {
    const container = new FakeElement();
    const tasks = [
      { id: "t3", title: "Three", order: 1, durationMin: 30, minBlockMin: 15, timeMapIds: [] },
      { id: "t4", title: "Four", order: 2, durationMin: 30, minBlockMin: 15, timeMapIds: [] }
    ];
    renderTaskCards(container, tasks, buildContext(tasks), {
      batchSize: 1,
      shouldCancel: () => false
    });
    assert.strictEqual(container.children.length, 2);
    assert.strictEqual(container.children[0].dataset.taskId, "t3");
    assert.strictEqual(container.children[1].dataset.taskId, "t4");
  });

  it("puts the Later toggle in the header and links it to the list", () => {
    const OriginalDate = global.Date;
    const fixedNow = new OriginalDate("2026-04-14T12:00:00.000Z");
    global.Date = class extends OriginalDate {
      constructor(...args) {
        if (args.length === 0) {
          return new OriginalDate(fixedNow.getTime());
        }
        return new OriginalDate(...args);
      }

      static now() {
        return fixedNow.getTime();
      }
    };

    try {
      const container = new FakeElement();
      const header = new FakeElement();
      const tasks = [
        {
          id: "t5",
          title: "Past start",
          order: 1,
          durationMin: 30,
          minBlockMin: 15,
          timeMapIds: [],
          scheduledStart: "2026-04-14T11:15:00.000Z",
          startFrom: "2026-04-14T00:00:00.000Z"
        },
        {
          id: "t6",
          title: "Future start from",
          order: 2,
          durationMin: 30,
          minBlockMin: 15,
          timeMapIds: [],
          scheduledStart: "2026-04-14T13:15:00.000Z",
          startFrom: "2026-04-28T00:00:00.000Z"
        }
      ];

      renderTaskCards(container, tasks, buildContext(tasks), {
        batchSize: 5,
        appendFutureStartToggle: (toggle) => header.appendChild(toggle),
        futureStartZoneId: buildFutureTaskZoneId("section-1", "sub-1")
      });

      assert.deepStrictEqual(container.children.map((card) => card.dataset.taskId), ["t5", "t6"]);
      assert.strictEqual(container.children[0].dataset.taskFutureStartGroup, undefined);
      assert.strictEqual(container.children[1].dataset.taskFutureStartGroup, "true");
      const [toggle] = header.children;
      assert.strictEqual(toggle.attributes["data-test-skedpal"], "task-future-start-toggle");
      assert.strictEqual(toggle.attributes["aria-expanded"], "true");
      assert.strictEqual(toggle.attributes["aria-controls"], container.id);
      assert.strictEqual(toggle.dataset.toggleFutureStartCollapse, buildFutureTaskZoneId("section-1", "sub-1"));
    } finally {
      global.Date = OriginalDate;
    }
  });

  it("keeps active tasks ahead of future-start tasks", () => {
    const container = new FakeElement();
    const tasks = [
      {
        id: "t14",
        title: "Today first",
        order: 1,
        durationMin: 30,
        minBlockMin: 15,
        timeMapIds: [],
        startFrom: "2026-04-14T00:00:00.000Z"
      },
      {
        id: "t15",
        title: "Future middle",
        order: 2,
        durationMin: 30,
        minBlockMin: 15,
        timeMapIds: [],
        startFrom: "2026-04-21T00:00:00.000Z"
      },
      {
        id: "t16",
        title: "Today last",
        order: 3,
        durationMin: 30,
        minBlockMin: 15,
        timeMapIds: [],
        startFrom: "2026-04-14T00:00:00.000Z"
      }
    ];

    renderTaskCards(container, tasks, buildContext(tasks), {
      batchSize: 5,
      appendFutureStartToggle: () => {},
      futureStartZoneId: buildFutureTaskZoneId("section-1", "sub-1"),
      now: new Date("2026-04-14T12:00:00.000Z")
    });

    assert.deepStrictEqual(container.children.map((card) => card.dataset.taskId), ["t14", "t16", "t15"]);
  });

  it("hides future-start tasks when the header toggle is collapsed", () => {
    const container = new FakeElement();
    const header = new FakeElement();
    const tasks = [
      {
        id: "t9",
        title: "Today",
        order: 1,
        durationMin: 30,
        minBlockMin: 15,
        timeMapIds: [],
        startFrom: "2026-04-14T00:00:00.000Z"
      },
      {
        id: "t10",
        title: "Later",
        order: 2,
        durationMin: 30,
        minBlockMin: 15,
        timeMapIds: [],
        startFrom: "2026-04-16T00:00:00.000Z"
      }
    ];

    renderTaskCards(container, tasks, buildContext(tasks), {
      batchSize: 5,
      appendFutureStartToggle: (toggle) => header.appendChild(toggle),
      futureStartZoneId: buildFutureTaskZoneId("section-1", "sub-1"),
      futureStartCollapsed: true,
      now: new Date("2026-04-14T12:00:00.000Z")
    });

    const [toggle] = header.children;
    const futureCard = container.children[1];
    assert.strictEqual(toggle.attributes["aria-expanded"], "false");
    assert.strictEqual(toggle.attributes["aria-label"], "Later, 1 task");
    assert.strictEqual(futureCard.hidden, true);
    assert.strictEqual(futureCard.attributes["aria-hidden"], "true");
    assert.strictEqual(futureCard.classList.contains("hidden"), true);
    assert.strictEqual(futureCard.dataset.taskFutureStartHidden, "true");
  });

  it("honors a header toggle change while future rows are waiting to render", () => {
    const originalFrame = global.requestAnimationFrame;
    const pendingFrames = [];
    const container = new FakeElement();
    const header = new FakeElement();
    const tasks = [
      { id: "active", title: "Active task", order: 1, timeMapIds: [] },
      { id: "future", title: "Future task", order: 2, timeMapIds: [], startFrom: "2999-01-01" }
    ];
    global.requestAnimationFrame = (callback) => pendingFrames.push(callback);

    try {
      renderTaskCards(container, tasks, buildContext(tasks), {
        batchSize: 1,
        appendFutureStartToggle: (toggle) => header.appendChild(toggle)
      });

      assert.strictEqual(container.children.length, 1);
      header.children[0].setAttribute("aria-expanded", "false");
      pendingFrames[0]();
      assert.strictEqual(container.children[1].dataset.taskFutureStartHidden, "true");
    } finally {
      global.requestAnimationFrame = originalFrame;
    }
  });

  it("counts future root task groups without counting their subtasks", () => {
    const container = new FakeElement();
    const header = new FakeElement();
    const tasks = [
      {
        id: "t-parent-today",
        title: "Today",
        order: 1,
        durationMin: 30,
        minBlockMin: 15,
        timeMapIds: [],
        startFrom: "2026-04-14T00:00:00.000Z"
      },
      {
        id: "t-parent-future",
        title: "Future parent",
        order: 2,
        durationMin: 30,
        minBlockMin: 15,
        timeMapIds: [],
        startFrom: "2026-04-16T00:00:00.000Z"
      },
      {
        id: "t-child-a",
        title: "Child A",
        order: 2.01,
        durationMin: 30,
        minBlockMin: 15,
        timeMapIds: [],
        subtaskParentId: "t-parent-future",
        startFrom: "2026-04-16T00:00:00.000Z"
      },
      {
        id: "t-child-b",
        title: "Child B",
        order: 2.02,
        durationMin: 30,
        minBlockMin: 15,
        timeMapIds: [],
        subtaskParentId: "t-parent-future",
        startFrom: "2026-04-16T00:00:00.000Z"
      },
      {
        id: "t-second-future",
        title: "Second future root",
        order: 3,
        durationMin: 30,
        minBlockMin: 15,
        timeMapIds: [],
        startFrom: "2026-04-17T00:00:00.000Z"
      }
    ];

    renderTaskCards(container, tasks, buildContext(tasks), {
      batchSize: 10,
      appendFutureStartToggle: (toggle) => header.appendChild(toggle),
      futureStartZoneId: buildFutureTaskZoneId("section-1", "sub-1"),
      futureStartCollapsed: true,
      now: new Date("2026-04-14T12:00:00.000Z")
    });

    assert.strictEqual(header.children[0].attributes["aria-label"], "Later, 2 tasks");
    const futureCards = container.children.slice(1);
    assert.deepStrictEqual(futureCards.map((card) => card.dataset.taskId), [
      "t-parent-future", "t-child-a", "t-child-b", "t-second-future"
    ]);
    assert.ok(futureCards.every((card) => card.hidden && card.dataset.taskFutureStartGroup === "true"));
  });

  it("shows the label, task count, and caret when expanded", () => {
    const container = new FakeElement();
    const header = new FakeElement();
    const tasks = [
      {
        id: "t11",
        title: "Today",
        order: 1,
        durationMin: 30,
        minBlockMin: 15,
        timeMapIds: [],
        startFrom: "2026-04-14T00:00:00.000Z"
      },
      {
        id: "t12",
        title: "Tomorrow",
        order: 2,
        durationMin: 30,
        minBlockMin: 15,
        timeMapIds: [],
        startFrom: "2026-04-16T00:00:00.000Z"
      },
      {
        id: "t13",
        title: "Next week",
        order: 3,
        durationMin: 30,
        minBlockMin: 15,
        timeMapIds: [],
        startFrom: "2026-04-17T00:00:00.000Z"
      }
    ];

    renderTaskCards(container, tasks, buildContext(tasks), {
      batchSize: 5,
      appendFutureStartToggle: (toggle) => header.appendChild(toggle),
      futureStartZoneId: buildFutureTaskZoneId("section-1", "sub-1"),
      now: new Date("2026-04-14T12:00:00.000Z")
    });

    const [label, summary, caret] = header.children[0].children;
    assert.strictEqual(caret.attributes["data-test-skedpal"], "task-future-start-toggle-icon");
    assert.strictEqual(caret.attributes["aria-hidden"], "true");
    assert.strictEqual(label.textContent, "Later");
    assert.strictEqual(summary.textContent, "· 2");
  });

  it("skips the header toggle when every task starts later", () => {
    const container = new FakeElement();
    const header = new FakeElement();
    const tasks = [
      {
        id: "t7",
        title: "Later start",
        order: 1,
        durationMin: 30,
        minBlockMin: 15,
        timeMapIds: [],
        startFrom: "2026-04-16T00:00:00.000Z"
      },
      {
        id: "t8",
        title: "Even later",
        order: 2,
        durationMin: 30,
        minBlockMin: 15,
        timeMapIds: [],
        startFrom: "2026-04-17T00:00:00.000Z"
      }
    ];

    renderTaskCards(container, tasks, buildContext(tasks), {
      batchSize: 5,
      appendFutureStartToggle: (toggle) => header.appendChild(toggle),
      now: new Date("2026-04-14T12:00:00.000Z")
    });

    assert.strictEqual(container.children.length, 2);
    assert.deepStrictEqual(header.children, []);
    assert.strictEqual(container.children[0].dataset.taskId, "t7");
    assert.strictEqual(container.children[1].dataset.taskId, "t8");
  });
});
