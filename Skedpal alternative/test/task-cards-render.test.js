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

const {
  getFutureTaskSeparatorIndex,
  renderTaskCards
} = await import("../src/ui/tasks/task-cards-render.js");

function buildContext(tasks) {
  return {
    tasks,
    timeMapById: new Map(),
    collapsedTasks: new Set(),
    expandedTaskDetails: new Set(),
    computeTotalDuration: () => 0,
    getTaskDepthById: () => 0,
    getSectionName: () => "",
    getSubsectionName: () => ""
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

  it("inserts a future-start separator before the first start-from-not-today task", () => {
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
        showFutureStartSeparator: true
      });

      assert.strictEqual(container.children.length, 3);
      assert.strictEqual(container.children[0].dataset.taskId, "t5");
      assert.strictEqual(
        container.children[1].attributes["data-test-skedpal"],
        "task-future-start-separator"
      );
      assert.strictEqual(container.children[1].children.length, 0);
      assert.strictEqual(container.children[2].dataset.taskId, "t6");
    } finally {
      global.Date = OriginalDate;
    }
  });

  it("skips the separator when every task starts later", () => {
    const container = new FakeElement();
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
      showFutureStartSeparator: true,
      now: new Date("2026-04-14T12:00:00.000Z")
    });

    assert.strictEqual(container.children.length, 2);
    assert.strictEqual(container.children[0].dataset.taskId, "t7");
    assert.strictEqual(container.children[1].dataset.taskId, "t8");
  });
});
