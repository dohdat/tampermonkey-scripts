import assert from "assert";
import { describe, it } from "mocha";

import {
  applyCompletedCalendarEventVisualState,
  applyCompletedTaskVisualState,
  triggerCalendarCompletionFeedback,
  triggerTaskCompletionFeedback,
  waitForTaskCompletionFeedback
} from "../src/ui/tasks/task-completion-feedback.js";
import {
  TASK_COMPLETE_FEEDBACK_HOLD_MS,
  TASK_COMPLETE_FEEDBACK_TITLE_DELAY_MS
} from "../src/ui/constants.js";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.parentElement = null;
    this.attributes = {};
    this.className = "";
    this.innerHTML = "";
    this.title = "";
    this._classSet = new Set();
    this.classList = {
      add: (...names) => names.forEach((name) => this._classSet.add(name)),
      contains: (name) => this._classSet.has(name)
    };
  }

  appendChild(child) {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }

  querySelector(selector) {
    if (selector === '[data-test-skedpal="task-title"]') {
      return this.children.find((child) => child.attributes["data-test-skedpal"] === "task-title") || null;
    }
    if (selector === '[data-test-skedpal="calendar-event-title"]') {
      return this.children.find((child) => child.attributes["data-test-skedpal"] === "calendar-event-title") || null;
    }
    if (selector === '[data-test-skedpal="calendar-event-title-link"]') {
      return this.children.find((child) => child.attributes["data-test-skedpal"] === "calendar-event-title-link") || null;
    }
    return null;
  }

  closest(selector) {
    if (
      selector !== '[data-test-skedpal="task-card"]' &&
      selector !== ".calendar-event"
    ) {
      return null;
    }
    let current = this;
    while (current) {
      if (
        (selector === '[data-test-skedpal="task-card"]' &&
          current.attributes["data-test-skedpal"] === "task-card") ||
        (selector === ".calendar-event" && current.classList.contains("calendar-event"))
      ) {
        return current;
      }
      current = current.parentElement;
    }
    return null;
  }
}

describe("task completion feedback", () => {
  it("applies the completed visual classes to existing task nodes", () => {
    const taskCard = new FakeElement("div");
    const title = new FakeElement("div");
    const completeBtn = new FakeElement("button");

    applyCompletedTaskVisualState(taskCard, title, completeBtn);

    assert.strictEqual(taskCard.classList.contains("task-card--completed"), true);
    assert.strictEqual(title.classList.contains("task-title-text--completed"), true);
    assert.strictEqual(completeBtn.classList.contains("task-complete-btn--checked"), true);
  });

  it("updates the clicked task card immediately for completion feedback", () => {
    const originalMatchMedia = globalThis.matchMedia;
    const originalSetTimeout = globalThis.setTimeout;
    let capturedCallback = null;
    let capturedDelay = null;
    const taskCard = new FakeElement("div");
    taskCard.setAttribute("data-test-skedpal", "task-card");
    const title = new FakeElement("div");
    title.setAttribute("data-test-skedpal", "task-title");
    const completeBtn = new FakeElement("button");
    completeBtn.setAttribute("data-test-skedpal", "task-complete-btn");
    taskCard.appendChild(title);
    taskCard.appendChild(completeBtn);

    globalThis.matchMedia = () => ({ matches: false });
    globalThis.setTimeout = (callback, delay) => {
      capturedCallback = callback;
      capturedDelay = delay;
      return 1;
    };

    try {
      const result = triggerTaskCompletionFeedback(completeBtn);

      assert.strictEqual(result, true);
      assert.strictEqual(taskCard.classList.contains("task-card--completed"), true);
      assert.strictEqual(taskCard.classList.contains("task-card--completing"), true);
      assert.strictEqual(title.classList.contains("task-title-text--completed"), false);
      assert.strictEqual(title.classList.contains("task-title-text--completing"), true);
      assert.strictEqual(completeBtn.classList.contains("task-complete-btn--checked"), true);
      assert.strictEqual(completeBtn.classList.contains("task-complete-btn--checking"), true);
      assert.strictEqual(completeBtn.attributes["aria-pressed"], "true");
      assert.strictEqual(completeBtn.attributes["aria-label"], "Mark incomplete");
      assert.strictEqual(completeBtn.title, "");
      assert.strictEqual(completeBtn.attributes["data-skedpal-tooltip"], "Mark incomplete");
      assert.strictEqual(capturedDelay, TASK_COMPLETE_FEEDBACK_TITLE_DELAY_MS);
      assert.ok(typeof capturedCallback === "function");
      assert.ok(completeBtn.innerHTML.length > 0);

      capturedCallback();

      assert.strictEqual(title.classList.contains("task-title-text--completed"), true);
    } finally {
      globalThis.matchMedia = originalMatchMedia;
      globalThis.setTimeout = originalSetTimeout;
    }
  });

  it("returns false when no completion button is available", () => {
    assert.strictEqual(triggerTaskCompletionFeedback(null), false);
  });

  it("applies the task strike-through immediately when reduced motion is enabled", () => {
    const originalMatchMedia = globalThis.matchMedia;
    const taskCard = new FakeElement("div");
    taskCard.setAttribute("data-test-skedpal", "task-card");
    const title = new FakeElement("div");
    title.setAttribute("data-test-skedpal", "task-title");
    const completeBtn = new FakeElement("button");
    taskCard.appendChild(title);
    taskCard.appendChild(completeBtn);

    globalThis.matchMedia = () => ({ matches: true });

    try {
      triggerTaskCompletionFeedback(completeBtn);

      assert.strictEqual(title.classList.contains("task-title-text--completed"), true);
    } finally {
      globalThis.matchMedia = originalMatchMedia;
    }
  });

  it("applies the task strike-through immediately when animations are disabled in settings", () => {
    const originalDocument = globalThis.document;
    const originalMatchMedia = globalThis.matchMedia;
    const taskCard = new FakeElement("div");
    taskCard.setAttribute("data-test-skedpal", "task-card");
    const title = new FakeElement("div");
    title.setAttribute("data-test-skedpal", "task-title");
    const completeBtn = new FakeElement("button");
    taskCard.appendChild(title);
    taskCard.appendChild(completeBtn);

    globalThis.document = {
      documentElement: {
        dataset: { animationsEnabled: "false" }
      }
    };
    globalThis.matchMedia = () => ({ matches: false });

    try {
      triggerTaskCompletionFeedback(completeBtn);

      assert.strictEqual(title.classList.contains("task-title-text--completed"), true);
    } finally {
      globalThis.document = originalDocument;
      globalThis.matchMedia = originalMatchMedia;
    }
  });

  it("applies the task strike-through immediately when timers are unavailable", () => {
    const originalMatchMedia = globalThis.matchMedia;
    const originalSetTimeout = globalThis.setTimeout;
    const taskCard = new FakeElement("div");
    taskCard.setAttribute("data-test-skedpal", "task-card");
    const title = new FakeElement("div");
    title.setAttribute("data-test-skedpal", "task-title");
    const completeBtn = new FakeElement("button");
    taskCard.appendChild(title);
    taskCard.appendChild(completeBtn);

    globalThis.matchMedia = () => ({ matches: false });
    globalThis.setTimeout = undefined;

    try {
      triggerTaskCompletionFeedback(completeBtn);

      assert.strictEqual(title.classList.contains("task-title-text--completed"), true);
    } finally {
      globalThis.matchMedia = originalMatchMedia;
      globalThis.setTimeout = originalSetTimeout;
    }
  });

  it("waits before resolving task completion feedback when animation should finish", async () => {
    const originalMatchMedia = globalThis.matchMedia;
    const originalSetTimeout = globalThis.setTimeout;
    let capturedDelay = null;

    globalThis.matchMedia = () => ({ matches: false });
    globalThis.setTimeout = (callback, delay) => {
      capturedDelay = delay;
      callback();
      return 1;
    };

    try {
      const result = await waitForTaskCompletionFeedback(true);

      assert.strictEqual(result, true);
      assert.strictEqual(capturedDelay, TASK_COMPLETE_FEEDBACK_HOLD_MS);
    } finally {
      globalThis.matchMedia = originalMatchMedia;
      globalThis.setTimeout = originalSetTimeout;
    }
  });

  it("skips the wait when reduced motion is enabled", async () => {
    const originalMatchMedia = globalThis.matchMedia;
    const originalSetTimeout = globalThis.setTimeout;
    let didScheduleTimeout = false;

    globalThis.matchMedia = () => ({ matches: true });
    globalThis.setTimeout = () => {
      didScheduleTimeout = true;
      return 1;
    };

    try {
      const result = await waitForTaskCompletionFeedback(true);

      assert.strictEqual(result, false);
      assert.strictEqual(didScheduleTimeout, false);
    } finally {
      globalThis.matchMedia = originalMatchMedia;
      globalThis.setTimeout = originalSetTimeout;
    }
  });

  it("skips the wait when animations are disabled in settings", async () => {
    const originalDocument = globalThis.document;
    const originalMatchMedia = globalThis.matchMedia;
    const originalSetTimeout = globalThis.setTimeout;
    let didScheduleTimeout = false;

    globalThis.document = {
      documentElement: {
        dataset: { animationsEnabled: "false" }
      }
    };
    globalThis.matchMedia = () => ({ matches: false });
    globalThis.setTimeout = () => {
      didScheduleTimeout = true;
      return 1;
    };

    try {
      const result = await waitForTaskCompletionFeedback(true);

      assert.strictEqual(result, false);
      assert.strictEqual(didScheduleTimeout, false);
    } finally {
      globalThis.document = originalDocument;
      globalThis.matchMedia = originalMatchMedia;
      globalThis.setTimeout = originalSetTimeout;
    }
  });

  it("skips the wait when no task animation was triggered", async () => {
    const result = await waitForTaskCompletionFeedback(false);

    assert.strictEqual(result, false);
  });

  it("applies the completed visual classes to existing calendar nodes", () => {
    const eventBlock = new FakeElement("div");
    const title = new FakeElement("div");
    const completeBtn = new FakeElement("button");

    applyCompletedCalendarEventVisualState(eventBlock, title, completeBtn);

    assert.strictEqual(eventBlock.classList.contains("calendar-event--completed"), true);
    assert.strictEqual(title.classList.contains("calendar-event-title--completed"), true);
    assert.strictEqual(completeBtn.classList.contains("calendar-event-complete--checked"), true);
  });

  it("updates the clicked calendar event immediately for completion feedback", () => {
    const eventBlock = new FakeElement("div");
    eventBlock.classList.add("calendar-event");
    const title = new FakeElement("div");
    title.setAttribute("data-test-skedpal", "calendar-event-title");
    const completeBtn = new FakeElement("button");
    completeBtn.setAttribute("data-test-skedpal", "calendar-event-complete-btn");
    eventBlock.appendChild(title);
    eventBlock.appendChild(completeBtn);

    const result = triggerCalendarCompletionFeedback(completeBtn);

    assert.strictEqual(result, true);
    assert.strictEqual(eventBlock.classList.contains("calendar-event--completed"), true);
    assert.strictEqual(eventBlock.classList.contains("calendar-event--completing"), true);
    assert.strictEqual(title.classList.contains("calendar-event-title--completed"), true);
    assert.strictEqual(title.classList.contains("calendar-event-title--completing"), true);
    assert.strictEqual(completeBtn.classList.contains("calendar-event-complete--checked"), true);
    assert.strictEqual(completeBtn.classList.contains("calendar-event-complete--checking"), true);
    assert.strictEqual(completeBtn.attributes["aria-pressed"], "true");
    assert.strictEqual(completeBtn.attributes["aria-label"], "Mark incomplete");
    assert.strictEqual(completeBtn.title, "");
    assert.strictEqual(completeBtn.attributes["data-skedpal-tooltip"], "Mark incomplete");
    assert.ok(completeBtn.innerHTML.length > 0);
  });

  it("falls back to the calendar title link when no title node exists", () => {
    const eventBlock = new FakeElement("div");
    eventBlock.classList.add("calendar-event");
    const titleLink = new FakeElement("a");
    titleLink.setAttribute("data-test-skedpal", "calendar-event-title-link");
    const completeBtn = new FakeElement("button");
    eventBlock.appendChild(titleLink);
    eventBlock.appendChild(completeBtn);

    const result = triggerCalendarCompletionFeedback(completeBtn);

    assert.strictEqual(result, true);
    assert.strictEqual(titleLink.classList.contains("calendar-event-title--completed"), true);
    assert.strictEqual(titleLink.classList.contains("calendar-event-title--completing"), true);
  });

  it("still updates the button when a calendar event title cannot be found", () => {
    const completeBtn = new FakeElement("button");

    const result = triggerCalendarCompletionFeedback(completeBtn);

    assert.strictEqual(result, true);
    assert.strictEqual(completeBtn.classList.contains("calendar-event-complete--checked"), true);
    assert.strictEqual(completeBtn.classList.contains("calendar-event-complete--checking"), true);
    assert.strictEqual(completeBtn.attributes["aria-pressed"], "true");
    assert.strictEqual(completeBtn.attributes["data-skedpal-tooltip"], "Mark incomplete");
  });

  it("returns false when no calendar completion button is available", () => {
    assert.strictEqual(triggerCalendarCompletionFeedback(null), false);
  });
});
