import assert from "assert";
import { describe, it, beforeEach } from "mocha";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.className = "";
    this._textContent = "";
    this.innerHTML = "";
    this.value = "";
    this.checked = false;
    this.disabled = false;
    this.style = {};
    this.onclick = null;
    this._handlers = {};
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

  get textContent() {
    return `${this._textContent}${this.children.map((child) => child.textContent || "").join("")}`;
  }

  set textContent(value) {
    this._textContent = String(value ?? "");
    this.children = [];
  }

  appendChild(child) {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  insertBefore(child, referenceNode) {
    child.parentElement = this;
    const index = this.children.indexOf(referenceNode);
    if (index === -1) {
      this.children.push(child);
      return child;
    }
    this.children.splice(index, 0, child);
    return child;
  }

  replaceChildren(...children) {
    this.children = [];
    children.forEach((child) => {
      (child?.isDocumentFragment ? child.children : [child]).forEach((entry) => this.appendChild(entry));
    });
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
  }

  addEventListener(type, handler) {
    this._handlers[type] = handler;
  }

  querySelector(selector) {
    if (!selector) {return null;}
    if (selector.startsWith(".")) {
      const className = selector.slice(1);
      if ((this.className || "").split(" ").includes(className)) {
        return this;
      }
    }
    const dataTestMatch = selector.match(/^\[data-test-skedpal=["'](.+)["']\]$/);
    if (dataTestMatch && this.attributes["data-test-skedpal"] === dataTestMatch[1]) {
      return this;
    }
    for (const child of this.children) {
      const match = child.querySelector?.(selector);
      if (match) {return match;}
    }
    return null;
  }

  querySelectorAll(selector) {
    const matches = [];
    const visit = (node) => {
      if (node !== this && node.matchesSelector?.(selector)) {
        matches.push(node);
      }
      (node.children || []).forEach(visit);
    };
    visit(this);
    return matches;
  }

  matchesSelector(selector) {
    if (!selector) {return false;}
    if (selector.startsWith(".")) {
      return (this.className || "").split(" ").includes(selector.slice(1));
    }
    const dataTestMatch = selector.match(/^\[data-test-skedpal=["'](.+)["']\]$/);
    if (dataTestMatch) {
      return this.attributes["data-test-skedpal"] === dataTestMatch[1];
    }
    const dataAttrMatch = selector.match(/^\[([a-zA-Z0-9-]+)(?:=["'](.+)["'])?\]$/);
    if (!dataAttrMatch) {return false;}
    const [, attrName, attrValue] = dataAttrMatch;
    const datasetKey = attrName.replace(/^data-/, "").replace(/-([a-z])/g, (_, char) => char.toUpperCase());
    const resolvedValue = this.attributes[attrName] ?? this.dataset?.[datasetKey];
    return attrValue === undefined ? resolvedValue !== undefined : resolvedValue === attrValue;
  }
}

const elements = new Map();
elements.set("notification-banner", new FakeElement("div"));
elements.set("notification-message", new FakeElement("div"));
elements.set("notification-undo", new FakeElement("button"));
elements.set("notification-close", new FakeElement("button"));
elements.set("notification-toggle", new FakeElement("button"));
elements.set("notification-toggle-badge", new FakeElement("span"));
elements.set("notification-center-panel", new FakeElement("div"));
elements.set("notification-center-content", new FakeElement("div"));
elements.set("notification-center-tab-notifications", new FakeElement("button"));
elements.set("notification-center-tab-activities", new FakeElement("button"));
elements.set("notification-center-select-all", new FakeElement("button"));
elements.set("notification-center-mark-read", new FakeElement("button"));

function findByTestId(root, testId) {
  const matches = [];
  const visit = (node) => {
    if (node?.attributes?.["data-test-skedpal"] === testId) {
      matches.push(node);
    }
    (node?.children || []).forEach(visit);
  };
  visit(root);
  return matches;
}

function toLocalDateKey(date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0")
  ].join("-");
}

function installDomStubs() {
  global.document = {
    title: "Personal SkedPal Scheduler",
    createElement: (tagName) => new FakeElement(tagName),
    createDocumentFragment: () => {
      const fragment = new FakeElement("#document-fragment");
      fragment.isDocumentFragment = true;
      return fragment;
    },
    querySelectorAll: () => [],
    getElementById: (id) => {
      if (!elements.has(id)) {
        elements.set(id, new FakeElement("div"));
      }
      return elements.get(id);
    }
  };
  global.window = {
    setTimeout: (fn) => {
      global.__testTimeout = fn;
      return 1;
    }
  };
  global.clearTimeout = () => {};
  global.requestAnimationFrame = (cb) => cb();
}

installDomStubs();

const notifications = await import("../src/ui/notifications.js");
const {
  appendTaskRowSelection,
  buildNotificationCenterActivityItem,
  buildNotificationCenterItem
} = await import("../src/ui/notification-center-dom.js");
const {
  getNotificationItemReadId,
  getNotificationReadIds
} = await import("../src/ui/notification-read-state.js");
const {
  appendNotificationActivity,
  clearStoredNotificationActivityUndo,
  hydrateNotificationActivities,
  registerNotificationActivityUndoAction
} = await import("../src/ui/notification-activity.js");
const {
  closeNotificationCenter,
  isNotificationCenterOpen,
  isTypingTarget,
  openNotificationCenter,
  markAllNotificationCenterRead,
  hideNotificationBanner,
  openLatestNotification,
  selectAllNotificationCenterRead,
  setNotificationActivityPage,
  setNotificationCenterTab,
  showNotificationBanner,
  showUndoBanner,
  syncNotificationToggleState,
  toggleNotificationCenterSelection,
  undoNotificationActivity
} =
  notifications;
const { domRefs } = await import("../src/ui/constants.js");
const {
  TASK_IMAGE_DELETED_ALL_LABEL,
  TASK_IMAGE_DELETED_LABEL,
  TASK_LINK_ATTACHED_LABEL,
  TASK_DEADLINE_NOTIFICATION_SOURCE,
  NOTIFICATION_TYPE_OVERDUE,
  STALE_ONE_OFF_NOTIFICATION_SNOOZES_KEY
} = await import("../src/ui/constants.js");
const {
  TASK_TITLE_GRAMMAR_UNDO_BANNER_MESSAGE
} = await import("../src/constants.js");
const { formatRescheduledMessage } = await import("../src/ui/calendar-helpers.js");
const {
  buildUnscheduledCalendarMessage
} = await import("../src/ui/tasks/task-calendar-feedback.js");
const { state } = await import("../src/ui/state/page-state.js");

function countWords(message) {
  return String(message || "")
    .trim()
    .split(/\s+/u)
    .filter(Boolean)
    .length;
}

describe("notifications", () => {
  beforeEach(() => {
    installDomStubs();
    elements.set("notification-center-panel", new FakeElement("div"));
    elements.set("notification-center-content", new FakeElement("div"));
    elements.set("notification-center-tab-notifications", new FakeElement("button"));
    elements.set("notification-center-tab-activities", new FakeElement("button"));
    elements.set("notification-center-select-all", new FakeElement("button"));
    elements.set("notification-center-mark-read", new FakeElement("button"));
    elements.get("notification-banner").classList.remove("hidden");
    elements.get("notification-message").textContent = "";
    elements.get("notification-undo").disabled = false;
    elements.get("notification-toggle-badge").classList.add("hidden");
    elements.get("notification-center-panel").classList.add("hidden");
    elements.get("notification-center-content").replaceChildren();
    state.notificationHideTimeout = null;
    state.notificationUndoHandler = null;
    state.notificationRestoreHandler = null;
    state.rescheduleFallbackNoticeHydrated = true;
    state.rescheduleFallbackNoticeActive = false;
    state.rescheduleFallbackNoticeCount = 0;
    state.rescheduleFallbackNoticeMessage = "";
    state.rescheduleFallbackNoticeTaskIds = [];
    state.rescheduleFallbackNoticeSignature = "";
    state.rescheduleFallbackNoticeDismissedSignature = "";
    state.scheduleIssueNotificationsEnabled = false;
    state.needsSchedulingNoticeSignature = "";
    state.needsSchedulingNoticeCount = 0;
    state.needsSchedulingNoticeRunAt = "";
    state.notificationCenterOpen = false;
    state.notificationCenterTab = "notifications";
    state.notificationActivityPage = 1;
    state.notificationActivityItems = [];
    state.notificationReadIds = new Set();
    state.notificationReadTimestamps = new Map();
    state.notificationSelectedReadIds = new Set();
    state.reminderBannerCount = 0;
    state.tasksCache = [];
    domRefs.appShell = null;
  });

  it("detects typing targets", () => {
    assert.strictEqual(isTypingTarget(null), false);
    assert.strictEqual(isTypingTarget({}), false);
    assert.strictEqual(isTypingTarget({ tagName: "INPUT" }), true);
    assert.strictEqual(isTypingTarget({ tagName: "TEXTAREA" }), true);
    assert.strictEqual(isTypingTarget({ tagName: "SELECT" }), true);
    assert.strictEqual(isTypingTarget({ tagName: "OPTION" }), true);
    assert.strictEqual(isTypingTarget({ tagName: "DIV", isContentEditable: true }), true);
    assert.strictEqual(isTypingTarget({ tagName: "DIV" }), false);
  });

  it("defers notification page content rendering when requested", () => {
    const content = elements.get("notification-center-content");
    const staleChild = new FakeElement("div");
    staleChild.setAttribute("data-test-skedpal", "stale-notification-content");
    content.appendChild(staleChild);
    let scheduledRender = null;
    const originalRequestAnimationFrame = global.requestAnimationFrame;
    const originalCancelAnimationFrame = global.cancelAnimationFrame;
    global.requestAnimationFrame = (callback) => {
      scheduledRender = callback;
      return 42;
    };
    global.cancelAnimationFrame = () => {};

    try {
      openNotificationCenter({ tab: "notifications", deferContent: true });

      assert.strictEqual(state.notificationCenterOpen, true);
      assert.strictEqual(state.notificationCenterTab, "notifications");
      assert.strictEqual(content.children[0], staleChild);
      assert.strictEqual(typeof scheduledRender, "function");

      scheduledRender();

      assert.strictEqual(findByTestId(content, "notification-center-empty").length, 1);
      assert.strictEqual(findByTestId(content, "stale-notification-content").length, 0);
    } finally {
      global.requestAnimationFrame = originalRequestAnimationFrame;
      global.cancelAnimationFrame = originalCancelAnimationFrame;
    }
  });

  it("returns early when undo nodes are missing", () => {
    const originalGetElementById = global.document.getElementById;
    const originalUndoRef = domRefs.notificationUndoButton;
    domRefs.notificationUndoButton = null;
    global.document.getElementById = (id) => {
      if (id === "notification-undo") {return null;}
      return originalGetElementById(id);
    };

    try {
      showUndoBanner("Saved!", () => {});
      assert.strictEqual(state.notificationUndoHandler, null);
    } finally {
      domRefs.notificationUndoButton = originalUndoRef;
      global.document.getElementById = originalGetElementById;
    }
  });

  it("shows and hides undo banner", async () => {
    let undoCalled = 0;
    showUndoBanner("Saved!", async () => {
      undoCalled += 1;
    });

    const banner = elements.get("notification-banner");
    const message = elements.get("notification-message");
    const undoButton = elements.get("notification-undo");
    const closeButton = elements.get("notification-close");

    assert.strictEqual(message.textContent, "Saved!");
    assert.strictEqual(banner.classList.contains("hidden"), false);
    assert.ok(state.notificationHideTimeout);
    assert.strictEqual(closeButton.classList.contains("hidden"), false);

    await undoButton.onclick();
    assert.strictEqual(undoCalled, 1);
    assert.strictEqual(state.notificationUndoHandler, null);
    assert.strictEqual(banner.classList.contains("hidden"), true);

    hideNotificationBanner();
    assert.strictEqual(banner.classList.contains("hidden"), true);
  });

  it("supports top-positioned banners", () => {
    const banner = elements.get("notification-banner");

    showUndoBanner("Saved!", () => {}, { position: "top" });
    assert.strictEqual(banner.classList.contains("notification-banner--top"), true);

    showNotificationBanner("Saved", { position: "bottom" });
    assert.strictEqual(banner.classList.contains("notification-banner--top"), false);
  });

  it("can skip activity tracking for undo banners", () => {
    showUndoBanner("Grammar fixed.", () => {}, { trackActivity: false });

    assert.deepStrictEqual(state.notificationActivityItems, []);
  });

  it("closes the undo banner when the close button is clicked", () => {
    showUndoBanner("Saved!", () => {});
    const banner = elements.get("notification-banner");
    const closeButton = elements.get("notification-close");

    assert.strictEqual(banner.classList.contains("hidden"), false);
    closeButton.onclick();
    assert.strictEqual(banner.classList.contains("hidden"), true);
  });

  it("shows a status banner without undo", () => {
    showNotificationBanner("Saving...", { autoHideMs: 2000 });

    const banner = elements.get("notification-banner");
    const message = elements.get("notification-message");
    const undoButton = elements.get("notification-undo");
    const closeButton = elements.get("notification-close");

    assert.strictEqual(message.textContent, "Saving...");
    assert.strictEqual(banner.classList.contains("hidden"), false);
    assert.strictEqual(undoButton.classList.contains("hidden"), true);
    assert.strictEqual(undoButton.disabled, true);
    assert.strictEqual(closeButton.classList.contains("hidden"), false);
    assert.ok(state.notificationHideTimeout);
  });

  it("does not truncate banner messages at runtime", () => {
    const longMessage = "One two three four";

    showNotificationBanner(longMessage, { autoHideMs: 0 });
    assert.strictEqual(elements.get("notification-message").textContent, longMessage);

    showUndoBanner(longMessage, () => {});
    assert.strictEqual(elements.get("notification-message").textContent, longMessage);
  });

  it("keeps shared banner copy within three words", () => {
    const bannerMessages = [
      formatRescheduledMessage(new Date("2026-01-08T16:00:00")),
      buildUnscheduledCalendarMessage(new Date("2026-04-07T12:00:00")),
      TASK_TITLE_GRAMMAR_UNDO_BANNER_MESSAGE,
      TASK_LINK_ATTACHED_LABEL,
      TASK_IMAGE_DELETED_LABEL,
      TASK_IMAGE_DELETED_ALL_LABEL,
      "Undo failed.",
      "Update failed.",
      "Delete failed.",
      "No slot available.",
      "No duplicates.",
      "No changes.",
      "Already complete.",
      "1 overdue reminder",
      "2 tasks reminded"
    ];

    bannerMessages.forEach((message) => {
      assert.ok(countWords(message) <= 3, `expected <= 3 words: ${message}`);
    });
  });

  it("closes the banner when the close button is clicked", () => {
    showNotificationBanner("Saved", { autoHideMs: 0 });
    const banner = elements.get("notification-banner");
    const closeButton = elements.get("notification-close");

    assert.strictEqual(banner.classList.contains("hidden"), false);
    closeButton.onclick();
    assert.strictEqual(banner.classList.contains("hidden"), true);
  });

  it("syncs the header notification toggle state", () => {
    const button = elements.get("notification-toggle");
    const badge = elements.get("notification-toggle-badge");
    const banner = elements.get("notification-banner");

    banner.classList.add("hidden");
    syncNotificationToggleState();
    assert.strictEqual(button.attributes["aria-pressed"], "false");
    assert.strictEqual(button.attributes["aria-label"], "Notifications");
    assert.strictEqual(button.attributes["data-skedpal-tooltip"], "Notifications");
    assert.strictEqual(button.attributes.title, undefined);
    assert.strictEqual(badge.classList.contains("hidden"), true);
    assert.strictEqual(button.classList.contains("notification-toggle--alert"), false);

    showNotificationBanner("Saved");
    assert.strictEqual(button.attributes["aria-pressed"], "false");
    assert.strictEqual(button.attributes["aria-label"], "Notifications");
    assert.strictEqual(badge.classList.contains("hidden"), true);
    assert.strictEqual(document.title, "Personal SkedPal Scheduler");
    assert.strictEqual(button.classList.contains("notification-toggle--alert"), true);

    hideNotificationBanner();
    state.notificationCenterOpen = true;
    syncNotificationToggleState();
    assert.strictEqual(button.attributes["aria-pressed"], "true");
    assert.strictEqual(button.classList.contains("notification-toggle--alert"), false);

    state.notificationCenterOpen = false;
    state.reminderBannerCount = 2;
    syncNotificationToggleState();
    assert.strictEqual(button.attributes["aria-pressed"], "false");
    assert.strictEqual(button.attributes["aria-label"], "Notifications (1 alert)");
    assert.strictEqual(button.attributes["data-skedpal-tooltip"], "Notifications (1 alert)");
    assert.strictEqual(button.attributes.title, undefined);
    assert.strictEqual(badge.classList.contains("hidden"), false);
    assert.strictEqual(badge.textContent, "1");
    assert.strictEqual(button.classList.contains("notification-toggle--alert"), true);

    state.notificationCenterOpen = true;
    syncNotificationToggleState();
    assert.strictEqual(button.attributes["aria-pressed"], "true");
  });

  it("syncs notification state to the collapsed-sidebar header toggle", () => {
    const originalQuerySelectorAll = global.document.querySelectorAll;
    const sidebarButton = elements.get("notification-toggle");
    const sidebarBadge = elements.get("notification-toggle-badge");
    const headerButton = new FakeElement("button");
    const headerBadge = new FakeElement("span");

    global.document.querySelectorAll = (selector) => {
      if (selector === "[data-notification-toggle]") {
        return [sidebarButton, headerButton];
      }
      if (selector === "[data-notification-toggle-badge]") {
        return [sidebarBadge, headerBadge];
      }
      return [];
    };

    try {
      state.reminderBannerCount = 2;
      syncNotificationToggleState();

      assert.strictEqual(sidebarButton.attributes["aria-label"], "Notifications (1 alert)");
      assert.strictEqual(headerButton.attributes["aria-label"], "Notifications (1 alert)");
      assert.strictEqual(headerButton.attributes["data-skedpal-tooltip"], "Notifications (1 alert)");
      assert.strictEqual(headerButton.attributes.title, undefined);
      assert.strictEqual(sidebarBadge.textContent, "1");
      assert.strictEqual(headerBadge.textContent, "1");
      assert.strictEqual(headerBadge.classList.contains("hidden"), false);
      assert.strictEqual(headerButton.classList.contains("notification-toggle--alert"), true);
    } finally {
      global.document.querySelectorAll = originalQuerySelectorAll;
    }
  });

  it("replaces the unread count in the tab title and clears it at zero", () => {
    const badge = elements.get("notification-toggle-badge");
    syncNotificationToggleState({ issueCount: 103 });
    assert.strictEqual(badge.textContent, "99+");
    assert.strictEqual(document.title, "(99+) Personal SkedPal Scheduler");

    syncNotificationToggleState({ issueCount: 2 });
    syncNotificationToggleState({ issueCount: 2 });
    assert.strictEqual(document.title, "(2) Personal SkedPal Scheduler");

    syncNotificationToggleState({ issueCount: 0 });
    assert.strictEqual(document.title, "Personal SkedPal Scheduler");
  });

  it("keeps undo banners out of alert state and alert rows", () => {
    const button = elements.get("notification-toggle");
    const badge = elements.get("notification-toggle-badge");
    const content = elements.get("notification-center-content");

    showUndoBanner("1 task completed", () => {});
    syncNotificationToggleState();
    assert.strictEqual(button.classList.contains("notification-toggle--alert"), false);
    assert.strictEqual(badge.classList.contains("hidden"), true);

    openNotificationCenter({ tab: "notifications" });
    assert.strictEqual(findByTestId(content, "notification-center-item").length, 0);
    assert.strictEqual(
      findByTestId(content, "notification-center-empty-title")[0].textContent,
      "No unread alerts"
    );

    setNotificationCenterTab("activities");
    assert.strictEqual(
      findByTestId(content, "notification-center-activity-message-0")[0].textContent,
      "1 task completed"
    );
  });

  it("counts active fallback notices in the badge and notification center", () => {
    const badge = elements.get("notification-toggle-badge");
    const content = elements.get("notification-center-content");

    state.rescheduleFallbackNoticeActive = true;
    state.rescheduleFallbackNoticeCount = 1;
    state.rescheduleFallbackNoticeMessage = "Fallback TimeMap windows were used for 1 task.";
    state.rescheduleFallbackNoticeTaskIds = ["parent-a"];
    state.tasksCache = [
      { id: "parent-a", title: "Parent A", section: "sec-1", subsection: "sub-1" },
      { id: "child-a", title: "Child A", subtaskParentId: "parent-a", section: "sec-1", subsection: "sub-1" }
    ];

    syncNotificationToggleState();
    assert.strictEqual(badge.classList.contains("hidden"), false);
    assert.strictEqual(badge.textContent, "1");

    openNotificationCenter({ tab: "notifications" });
    const title = findByTestId(content, "notification-center-item-title-0");
    const icon = findByTestId(content, "notification-center-item-type-icon");
    const itemBadge = findByTestId(content, "notification-center-item-badge-0");
    const dismissButton = findByTestId(content, "notification-center-item-dismiss-0");
    const message = findByTestId(content, "notification-center-item-message-0");
    const focusButton = findByTestId(content, "notification-center-item-focus-0-0");
    assert.strictEqual(title[0].textContent, "Fallback TimeMaps");
    assert.strictEqual(icon[0].dataset.notificationType, "fallback");
    assert.strictEqual(itemBadge[0].textContent, "1");
    assert.strictEqual(dismissButton.length, 0);
    assert.strictEqual(message[0].textContent, "Fallback TimeMap windows were used for 1 task.");
    assert.strictEqual(focusButton[0].textContent, "Parent A");
    assert.strictEqual(focusButton[0].dataset.taskId, "parent-a");
  });

  it("counts a needs-scheduling item once at the bell and shows affected count in the center", () => {
    const badge = elements.get("notification-toggle-badge");
    const content = elements.get("notification-center-content");

    state.needsSchedulingNoticeSignature = "task-a|task-b";
    state.needsSchedulingNoticeCount = 2;

    syncNotificationToggleState();
    assert.strictEqual(badge.classList.contains("hidden"), false);
    assert.strictEqual(badge.classList.contains("bg-[color:var(--color-red-600)]"), false);
    assert.strictEqual(badge.textContent, "1");

    openNotificationCenter({ tab: "notifications" });
    const title = findByTestId(content, "notification-center-item-title-0");
    const icon = findByTestId(content, "notification-center-item-type-icon");
    const itemBadge = findByTestId(content, "notification-center-item-badge-0");
    const message = findByTestId(content, "notification-center-item-message-0");
    assert.strictEqual(title[0].textContent, "Needs a schedule");
    assert.strictEqual(icon[0].dataset.notificationType, "needs-scheduling");
    assert.strictEqual(itemBadge[0].textContent, "2");
    assert.strictEqual(message[0].textContent, "2 tasks need scheduling.");
  });

  it("shows affected tasks for needs-scheduling notices", () => {
    const content = elements.get("notification-center-content");
    state.needsSchedulingNoticeSignature = "task-a";
    state.needsSchedulingNoticeCount = 1;
    state.tasksCache = [
      {
        id: "task-a",
        title: "Sprint Demo",
        completed: false,
        scheduleStatus: "unscheduled",
        lastScheduledRun: "2026-07-05T21:00:00.000Z",
        durationMin: 30,
        section: "section-work-default",
        subsection: "subsection-work",
        repeat: { type: "none" },
        timeMapIds: ["work-map"]
      }
    ];

    openNotificationCenter({ tab: "notifications" });

    const focusButton = findByTestId(content, "notification-center-item-focus-0-0");
    assert.strictEqual(focusButton.length, 1);
    assert.strictEqual(focusButton[0].textContent, "Sprint Demo");
    assert.strictEqual(focusButton[0].dataset.taskId, "task-a");
    assert.strictEqual(focusButton[0].dataset.sectionId, "section-work-default");
    assert.strictEqual(focusButton[0].dataset.subsectionId, "subsection-work");
  });

  it("shows one alert for an unscheduled calendar occurrence and keeps unrelated tasks in the notice", () => {
    const content = elements.get("notification-center-content");
    const badge = elements.get("notification-toggle-badge");
    const now = new Date();
    const event = new Date(now);
    event.setDate(event.getDate() + 1);
    event.setHours(17, 0, 0, 0);
    const common = { scheduleStatus: "unscheduled", lastScheduledRun: now.toISOString(), durationMin: 60, timeMapIds: [] };
    const prep = {
      ...common, id: "prep", title: "Sprint Demo",
      repeat: { type: "custom", unit: "calendar-event", timing: "right-before", calendarId: "work", seriesId: "demo" },
      calendarRepeatOccurrences: { calendarId: "work", seriesId: "demo", instances: [{ id: "event", start: event.toISOString() }] }
    };
    state.scheduleIssueNotificationsEnabled = true;
    state.needsSchedulingNoticeSignature = "one-off|prep";
    state.needsSchedulingNoticeCount = 2;
    state.settingsCache = { sections: [], subsections: {}, schedulingHorizonDays: 14 };
    state.tasksCache = [prep, { ...common, id: "one-off", title: "One-off", repeat: { type: "none" } }];

    openNotificationCenter({ tab: "notifications" });
    const issue = findByTestId(content, "notification-center-task-first-unscheduled");
    const focusButton = findByTestId(content, "notification-center-item-focus-0-0");
    const timeLabel = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(event);
    assert.strictEqual(issue.length, 1);
    assert.ok(issue[0].textContent.startsWith(`No available slot ending at ${timeLabel}`));
    assert.strictEqual(focusButton[0].dataset.taskId, "one-off");
    assert.strictEqual(findByTestId(content, "notification-center-item-focus-0-1").length, 0);
    assert.strictEqual(badge.textContent, "2");

    state.tasksCache = [prep];
    openNotificationCenter({ tab: "notifications" });
    assert.strictEqual(findByTestId(content, "notification-center-item-title-0").length, 0);
    assert.strictEqual(badge.textContent, "1");
  });

  it("hides needs-scheduling notices when affected tasks are dated in the future", () => {
    const OriginalDate = Date;
    const fixedNow = new OriginalDate("2026-06-29T12:00:00.000Z");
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
      const badge = elements.get("notification-toggle-badge");
      const content = elements.get("notification-center-content");
      state.needsSchedulingNoticeSignature = "future-a|future-b";
      state.needsSchedulingNoticeCount = 2;
      state.settingsCache = {
        ...state.settingsCache,
        schedulingHorizonDays: 21
      };
      state.tasksCache = [
        {
          id: "future-a",
          title: "Book Internal Sprint Demo",
          completed: false,
          scheduleStatus: "unscheduled",
          durationMin: 30,
          deadline: "2026-07-06T09:00:00.000Z",
          repeat: { type: "none" }
        },
        {
          id: "future-b",
          title: "Prep for the Demo",
          completed: false,
          scheduleStatus: "unscheduled",
          durationMin: 30,
          repeatAnchor: "2026-07-06T10:00:00.000Z",
          repeat: { type: "custom", unit: "week", interval: 1 }
        }
      ];

      syncNotificationToggleState();
      openNotificationCenter({ tab: "notifications" });

      assert.strictEqual(badge.classList.contains("hidden"), true);
      assert.strictEqual(findByTestId(content, "notification-center-item").length, 0);
      assert.strictEqual(findByTestId(content, "notification-center-empty").length, 1);
    } finally {
      global.Date = OriginalDate;
    }
  });

  it("keeps new needs-scheduling signatures unread when the count is unchanged", () => {
    const badge = elements.get("notification-toggle-badge");
    const content = elements.get("notification-center-content");
    const readOldTwoTaskNoticeId = getNotificationItemReadId({
      id: "needs-scheduling:old-a|old-b",
      message: "2 tasks need scheduling.",
      count: 2
    });
    state.notificationReadIds = new Set([readOldTwoTaskNoticeId]);
    state.needsSchedulingNoticeSignature = "holiday-a|holiday-b";
    state.needsSchedulingNoticeCount = 2;

    openNotificationCenter({ tab: "notifications" });

    assert.strictEqual(findByTestId(content, "notification-center-item").length, 1);
    assert.strictEqual(badge.classList.contains("hidden"), false);
    assert.strictEqual(badge.textContent, "1");
  });

  it("keeps needs-scheduling notices unread after a newer scheduler run", () => {
    const badge = elements.get("notification-toggle-badge");
    const content = elements.get("notification-center-content");
    const readPreviousRunNoticeId = getNotificationItemReadId({
      id: "needs-scheduling:task-a|task-b:run:2026-07-06T21:00:00.000Z",
      message: "2 tasks need scheduling.",
      count: 2
    });
    state.notificationReadIds = new Set([readPreviousRunNoticeId]);
    state.needsSchedulingNoticeSignature = "task-a|task-b";
    state.needsSchedulingNoticeCount = 2;
    state.needsSchedulingNoticeRunAt = "2026-07-07T06:14:19.000Z";

    openNotificationCenter({ tab: "notifications" });

    assert.strictEqual(findByTestId(content, "notification-center-item").length, 1);
    assert.strictEqual(badge.classList.contains("hidden"), false);
    assert.strictEqual(badge.textContent, "1");
  });

  it("counts first-occurrence unscheduled repeat tasks at the bell", () => {
    const OriginalDate = Date;
    const fixedNow = new OriginalDate(2026, 3, 21, 12, 0, 0, 0);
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
      const badge = elements.get("notification-toggle-badge");
      const content = elements.get("notification-center-content");
      elements.get("notification-banner").classList.add("hidden");
      state.scheduleIssueNotificationsEnabled = true;
      state.settingsCache = {
        ...state.settingsCache,
        schedulingHorizonDays: 14
      };
      state.tasksCache = [
        {
          id: "daily-repeat",
          title: "Daily repeat",
          scheduleStatus: "scheduled",
          priority: 3,
          durationMin: 30,
          timeMapIds: [],
          repeatAnchor: new OriginalDate(2026, 3, 21, 9, 0, 0, 0).toISOString(),
          repeat: { type: "custom", unit: "day", interval: 1 },
          completedOccurrences: [],
          scheduledInstances: [
            {
              start: new OriginalDate(2026, 3, 22, 9, 0, 0, 0).toISOString(),
              end: new OriginalDate(2026, 3, 22, 9, 30, 0, 0).toISOString(),
              occurrenceId: "daily-repeat-2026-04-22"
            }
          ]
        }
      ];

      syncNotificationToggleState();
      assert.strictEqual(badge.classList.contains("hidden"), false);
      assert.strictEqual(badge.textContent, "1");

      openNotificationCenter({ tab: "notifications" });
      assert.strictEqual(
        findByTestId(content, "notification-center-task-first-unscheduled").length,
        1
      );
    } finally {
      global.Date = OriginalDate;
    }
  });

  it("reopens the latest stored notification", () => {
    const banner = elements.get("notification-banner");
    const message = elements.get("notification-message");

    showNotificationBanner("Saved", { autoHideMs: 2000 });
    hideNotificationBanner();

    banner.classList.add("hidden");
    message.textContent = "";

    assert.strictEqual(openLatestNotification(), true);
    assert.strictEqual(banner.classList.contains("hidden"), false);
    assert.strictEqual(message.textContent, "Saved");
  });

  it("opens the notification center with an empty state", () => {
    const panel = elements.get("notification-center-panel");
    const content = elements.get("notification-center-content");
    const button = elements.get("notification-toggle");
    const replaceChildren = content.replaceChildren;
    const swaps = [];
    content.replaceChildren = (...children) => {
      swaps.push(children);
      return replaceChildren.call(content, ...children);
    };

    openNotificationCenter({ tab: "notifications" });

    const empty = findByTestId(content, "notification-center-empty");
    const emptyTitle = findByTestId(content, "notification-center-empty-title");
    assert.strictEqual(panel.classList.contains("hidden"), false);
    assert.strictEqual(button.attributes["aria-pressed"], "true");
    assert.strictEqual(swaps[0][0].isDocumentFragment, true);
    assert.strictEqual(empty.length, 1);
    assert.strictEqual(emptyTitle[0].textContent, "No unread alerts");
    assert.strictEqual(empty[0].attributes.role, "status");
    assert.strictEqual(findByTestId(empty[0], "notification-center-empty-art")[0].attributes["aria-hidden"], "true");
    assert.strictEqual(elements.get("notification-center-select-all").hidden, true);
    assert.strictEqual(elements.get("notification-center-mark-read").hidden, true);
  });

  it("renders activities inside the notification center", () => {
    const content = elements.get("notification-center-content");
    const selectAllButton = elements.get("notification-center-select-all");
    const markReadButton = elements.get("notification-center-mark-read");

    showNotificationBanner("Saved");
    openNotificationCenter({ tab: "activities" });

    const activity = findByTestId(content, "notification-center-activity-item");
    const activityMessage = findByTestId(content, "notification-center-activity-message-0");
    assert.strictEqual(activity.length, 1);
    assert.strictEqual(activityMessage[0].textContent, "Saved");
    assert.strictEqual(activity[0].children[0], activityMessage[0]);
    assert.strictEqual(
      findByTestId(content, "notification-center-activity-meta-0")[0].textContent,
      new Date(state.notificationActivityItems[0].createdAt).toLocaleTimeString([], {
        hour: "numeric", minute: "2-digit"
      })
    );
    assert.strictEqual(selectAllButton.hidden, true);
    assert.strictEqual(markReadButton.hidden, true);

    let replaceCount = 0;
    const replaceChildren = content.replaceChildren;
    content.replaceChildren = (...children) => {
      replaceCount += 1;
      return replaceChildren.call(content, ...children);
    };
    setNotificationCenterTab("activities");
    assert.strictEqual(replaceCount, 0);

    setNotificationCenterTab("notifications");
    assert.strictEqual(selectAllButton.hidden, false);
    assert.strictEqual(markReadButton.hidden, false);

    setNotificationCenterTab("activities");
    assert.strictEqual(findByTestId(content, "notification-center-activity-item")[0], activity[0]);

    showNotificationBanner("Updated");
    setNotificationCenterTab("notifications");
    setNotificationCenterTab("activities");
    const refreshed = findByTestId(content, "notification-center-activity-item");
    assert.notStrictEqual(refreshed[0], activity[0]);
    assert.strictEqual(findByTestId(content, "notification-center-activity-message-0")[0].textContent, "Updated");

    closeNotificationCenter();
    assert.strictEqual(elements.get("notification-center-panel").classList.contains("hidden"), true);
  });

  it("paginates activities after the first twenty entries", () => {
    const content = elements.get("notification-center-content");
    state.notificationActivityItems = Array.from({ length: 21 }, (_, index) => ({
      id: `activity-${index + 1}`,
      message: `Activity ${index + 1}`,
      createdAt: new Date().toISOString()
    }));

    openNotificationCenter({ tab: "activities" });

    assert.strictEqual(findByTestId(content, "notification-center-activity-item").length, 20);
    assert.strictEqual(
      findByTestId(content, "notification-center-activity-page-label")[0].textContent,
      "Page 1 of 2 · 21 activities"
    );
    assert.strictEqual(
      findByTestId(content, "notification-center-activity-page-previous")[0].disabled,
      true
    );
    setNotificationActivityPage(2);
    assert.strictEqual(findByTestId(content, "notification-center-activity-item").length, 1);
    assert.strictEqual(
      findByTestId(content, "notification-center-activity-message-20")[0].textContent,
      "Activity 21"
    );
    assert.strictEqual(
      findByTestId(content, "notification-center-activity-page-next")[0].disabled,
      true
    );
    setNotificationActivityPage(0);
    assert.strictEqual(state.notificationActivityPage, 1);
    state.notificationActivityPage = 0;
    openNotificationCenter({ tab: "activities" });
    assert.strictEqual(state.notificationActivityPage, 1);
    setNotificationActivityPage(99);
    assert.strictEqual(state.notificationActivityPage, 2);
    assert.strictEqual(
      findByTestId(content, "notification-center-activity-page-label")[0].textContent,
      "Page 2 of 2 · 21 activities"
    );
    setNotificationCenterTab("notifications");
    setNotificationCenterTab("activities");
    assert.strictEqual(state.notificationActivityPage, 1);
  });

  it("renders reminder summaries and empty activities states in the notification center", () => {
    const content = elements.get("notification-center-content");
    const badge = elements.get("notification-toggle-badge");

    state.reminderBannerCount = 2;
    openNotificationCenter({ tab: "notifications" });

    const items = findByTestId(content, "notification-center-item");
    const messages = findByTestId(content, "notification-center-item-message-0");
    assert.strictEqual(items.length, 1);
    assert.strictEqual(messages[0].textContent, "You have 2 overdue reminders.");
    assert.strictEqual(badge.textContent, "1");

    setNotificationCenterTab("activities");
    const emptyTitle = findByTestId(content, "notification-center-empty-title");
    assert.strictEqual(emptyTitle[0].textContent, "No activity yet");
  });

  it("renders reminder tasks and ignores invalid tab changes", () => {
    const content = elements.get("notification-center-content");
    const badge = elements.get("notification-toggle-badge");
    const banner = elements.get("notification-banner");
    const originalDateNow = Date.now;
    const now = new Date(2026, 4, 1, 12, 0, 0);
    const past = new Date(now.getTime() - 3600000).toISOString();
    const olderPast = new Date(now.getTime() - 7200000).toISOString();
    const future = new Date(now.getTime() + 3600000).toISOString();
    const deadline = new Date(2026, 5, 14).toISOString();
    const deadlineLabel = new Date(2026, 5, 14).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric"
    });

    try {
      Date.now = () => now.getTime();
      state.tasksCache = [
        { id: "done", title: "Done", completed: true, reminders: [{ remindAt: past }] },
        { id: "skip", title: "Skip", reminders: [{ remindAt: future }, { remindAt: past, dismissedAt: past }] },
        { id: "task-1", title: "Standup", reminders: [{ remindAt: past, dismissedAt: "" }] },
        {
          id: "task-2",
          title: "Deep work",
          deadline,
          reminders: [
            {
              remindAt: olderPast,
              dismissedAt: "",
              deadline,
              source: TASK_DEADLINE_NOTIFICATION_SOURCE
            }
          ]
        }
      ];

      showNotificationBanner(`Due soon: ${deadlineLabel}`, { autoHideMs: 0 });
      content.replaceChildren = undefined;
      content.children = [new FakeElement("div")];
      content.textContent = "stale";
      openNotificationCenter();
      assert.strictEqual(isNotificationCenterOpen(), true);
      setNotificationCenterTab("bogus");

      const rows = findByTestId(content, "notification-center-task-row");
      const cards = findByTestId(content, "task-card");
      const summaries = findByTestId(content, "notification-center-task-summary-text-0")
        .map((entry) => entry.textContent)
        .sort();
      assert.strictEqual(rows.length, 2);
      assert.strictEqual(cards.length, 2);
      assert.deepStrictEqual(summaries, [`Due ${deadlineLabel}`]);
      assert.strictEqual(findByTestId(content, "notification-center-item").length, 0);
      assert.strictEqual(banner.classList.contains("hidden"), true);
      assert.strictEqual(badge.textContent, "2");
    } finally {
      Date.now = originalDateNow;
    }
  });

  it("deduplicates activities and handles undo failures", async () => {
    const content = elements.get("notification-center-content");
    const undoButton = elements.get("notification-undo");
    const banner = elements.get("notification-banner");
    const originalConsoleError = console.error;
    console.error = () => {};

    showNotificationBanner("Saved");
    showNotificationBanner("Saved");
    showUndoBanner("Revert changes", async () => {
      throw new Error("Undo failed");
    });
    await undoButton.onclick();
    showUndoBanner("Retry changes", async () => {});
    global.__testTimeout?.();

    openNotificationCenter({ tab: "activities" });
    const activityItems = findByTestId(content, "notification-center-activity-item");
    const activityMessages = findByTestId(content, "notification-center-activity-message-0");
    assert.ok(activityItems.length >= 1);
    assert.strictEqual(activityMessages[0].textContent, "Retry changes");
    assert.strictEqual(banner.classList.contains("hidden"), true);
    console.error = originalConsoleError;
  });

  it("renders undo actions for activity rows with rollback handlers", async () => {
    const content = elements.get("notification-center-content");
    let undoCalled = 0;

    showUndoBanner("Codex changes applied.", async () => {
      undoCalled += 1;
    }, {
      activityMessage: 'Codex changed: Created task "Restart phone".'
    });

    openNotificationCenter({ tab: "activities" });
    assert.strictEqual(
      findByTestId(content, "notification-center-activity-message-0")[0].textContent,
      'Codex changed: Created task "Restart phone".'
    );
    const undoButtons = findByTestId(content, "notification-center-activity-undo-0");
    assert.strictEqual(undoButtons.length, 1);

    await undoNotificationActivity(undoButtons[0].dataset.undoActivityId);

    assert.strictEqual(undoCalled, 1);
    assert.strictEqual(findByTestId(content, "notification-center-activity-undo-0").length, 0);
    assert.strictEqual(state.notificationUndoHandler, null);
  });

  it("restores a named deleted task, its child and its image after activity hydration", async () => {
    const { default: FDBFactory } = await import("fake-indexeddb/lib/FDBFactory");
    const { getAllTasks, getSettings, getTaskImagesByTaskId, saveTasks, saveTaskImage } =
      await import("../src/data/db.js");
    const { deleteTaskWithUndo } = await import("../src/ui/tasks/task-delete-actions.js");
    const previousIndexedDb = globalThis.indexedDB;
    const previousState = { ...state };
    globalThis.indexedDB = new FDBFactory();
    const ids = ["activity-delete-parent", "activity-delete-child"];
    state.settingsCache = await getSettings();
    const [section] = state.settingsCache.sections;
    const parent = { id: ids[0], section: section.id, title: "Pack a bag" };
    const child = { id: ids[1], section: section.id, title: "Find the charger", subtaskParentId: ids[0] };
    const image = { id: "activity-delete-image", taskId: child.id, dataUrl: "data:image/png;base64,AA==" };
    try {
      await saveTasks([parent, child]);
      await saveTaskImage(image);
      state.tasksCache = [parent, child];

      await deleteTaskWithUndo(parent.id);
      await state.pendingSettingsSave;
      assert.ok((await getAllTasks()).every((task) => !ids.includes(task.id)));
      assert.deepStrictEqual(await getTaskImagesByTaskId(child.id), []);

      hydrateNotificationActivities(await getSettings());
      openNotificationCenter({ tab: "activities" });
      const content = elements.get("notification-center-content");
      assert.strictEqual(
        findByTestId(content, "notification-center-activity-message-0")[0].textContent,
        'Deleted "Pack a bag".'
      );
      const [undoButton] = findByTestId(content, "notification-center-activity-undo-0");
      assert.ok(undoButton);
      await undoNotificationActivity(undoButton.dataset.undoActivityId);

      const restored = (await getAllTasks()).filter((task) => ids.includes(task.id));
      assert.strictEqual(restored.length, 2);
      assert.strictEqual(restored.find((task) => task.id === child.id).subtaskParentId, parent.id);
      assert.deepStrictEqual(await getTaskImagesByTaskId(child.id), [image]);
      hydrateNotificationActivities(await getSettings());
      assert.strictEqual(state.notificationActivityItems[0].undoHandler, null);
      assert.strictEqual(state.notificationActivityItems[0].undoAction, undefined);
    } finally {
      globalThis.indexedDB = previousIndexedDb;
      Object.assign(state, previousState);
    }
  });

  it("restores deleted and cleared reminders from Activities after hydration", async () => {
    const { default: FDBFactory } = await import("fake-indexeddb/lib/FDBFactory");
    const { getAllTasks, getSettings, saveTask } = await import("../src/data/db.js");
    const { TASK_DEADLINE_NOTIFICATION_SOURCE } = await import("../src/constants.js");
    const { deleteQuickTaskReminder } = await import("../src/ui/tasks/task-quick-reminder.js");
    const { clearTaskReminders } = await import("../src/ui/tasks/task-reminders.js");
    const { createSequentialCrypto, setTestCrypto } = await import("./test-crypto.js");
    const previousCrypto = globalThis.crypto;
    const previousIndexedDb = globalThis.indexedDB;
    const previousState = { ...state };
    globalThis.indexedDB = new FDBFactory();
    setTestCrypto(createSequentialCrypto("reminder-undo"));
    try {
      state.settingsCache = await getSettings();
      const [section] = state.settingsCache.sections;
      const date = "2027-01-05T16:30:00.000Z";
      const repeating = { id: "repeat", days: 3, cadence: "repeat", remindAt: date, message: "Ask for replies" };
      const oneTime = { id: "once", days: 1, remindAt: date, message: "Bring notes" };
      const deadline = { id: "deadline", days: 1, remindAt: date, source: TASK_DEADLINE_NOTIFICATION_SOURCE };
      const newer = { id: "new", days: 1, remindAt: date };
      const task = { id: "activity-reminder-task", section: section.id, title: "Prepare agenda", reminders: [repeating, oneTime, deadline] };
      await saveTask(task);
      const options = { reloadTasksFn: async () => {} };
      assert.strictEqual(await deleteQuickTaskReminder(task.id, repeating.id, options), true);
      assert.strictEqual(await clearTaskReminders(task.id, { ...options, preserveDeadlineReminders: true }), true);
      const readTask = async () => (await getAllTasks()).find(({ id }) => id === task.id);
      assert.deepStrictEqual((await readTask()).reminders, [deadline]);
      await saveTask({ ...await readTask(), title: "Prepare final agenda", reminders: [deadline, newer] });

      hydrateNotificationActivities(await getSettings());
      openNotificationCenter({ tab: "activities" });
      const content = elements.get("notification-center-content");
      const entries = [
        'Cleared reminders for "Prepare agenda".',
        'Deleted a reminder for "Prepare agenda".'
      ];
      const undoIds = entries.map((message, index) => {
        assert.strictEqual(findByTestId(content, `notification-center-activity-message-${index}`)[0].textContent, message);
        return findByTestId(content, `notification-center-activity-undo-${index}`)[0].dataset.undoActivityId;
      });
      assert.notStrictEqual(undoIds[0], undoIds[1]);
      assert.strictEqual(await undoNotificationActivity(undoIds[0]), true);
      assert.strictEqual(await undoNotificationActivity(undoIds[1]), true);
      const restored = await readTask();
      assert.strictEqual(restored.title, "Prepare final agenda");
      assert.deepStrictEqual(restored.reminders, [deadline, newer, oneTime, repeating]);
      hydrateNotificationActivities(await getSettings());
      assert.ok(state.notificationActivityItems.slice(0, 2).every((entry) => !entry.undoHandler));
    } finally {
      setTestCrypto(previousCrypto);
      globalThis.indexedDB = previousIndexedDb;
      Object.assign(state, previousState);
    }
  });

  it("uses one undo for the banner and its activity and reopens the same activity", async () => {
    let undoCalls = 0;
    let finishUndo;
    const activityId = showUndoBanner("Task updated", () => {
      undoCalls += 1;
      return new Promise((resolve) => { finishUndo = resolve; });
    });
    hideNotificationBanner();
    openLatestNotification();
    assert.deepStrictEqual(state.notificationActivityItems.map(({ id }) => id), [activityId]);

    const pendingUndo = elements.get("notification-undo").onclick();
    assert.strictEqual(await undoNotificationActivity(activityId), false);
    finishUndo();
    await pendingUndo;
    assert.strictEqual(undoCalls, 1);
    openLatestNotification();
    assert.strictEqual(elements.get("notification-undo").disabled, true);
  });

  it("renders active banner entries and handles invalid activity timestamps", () => {
    const content = elements.get("notification-center-content");

    showNotificationBanner("Heads up", { autoHideMs: 0 });
    openNotificationCenter({ tab: "notifications" });
    let titles = findByTestId(content, "notification-center-item-title-0");
    let messages = findByTestId(content, "notification-center-item-message-0");
    assert.strictEqual(titles[0].textContent, "Latest alert");
    assert.strictEqual(messages[0].textContent, "Heads up");

    state.notificationActivityItems = [
      {
        id: "manual-1",
        kind: "notification",
        message: "Manual item",
        createdAt: "not-a-date"
      }
    ];
    openNotificationCenter({ tab: "activities" });
    const meta = findByTestId(content, "notification-center-activity-meta-0");
    assert.strictEqual(meta[0].textContent, "Just now");
  });

  it("rerenders the active notifications view when schedule issue notices clear", () => {
    const content = elements.get("notification-center-content");
    const panel = elements.get("notification-center-panel");
    const staleChild = new FakeElement("div");
    staleChild.setAttribute("data-test-skedpal", "stale-notification");
    content.appendChild(staleChild);
    domRefs.appShell = { dataset: { activeView: "notifications" } };
    state.notificationCenterOpen = false;
    state.scheduleIssueNotificationsEnabled = true;
    state.needsSchedulingNoticeSignature = "";
    state.needsSchedulingNoticeCount = 0;
    state.tasksCache = [];

    syncNotificationToggleState();

    assert.strictEqual(panel.classList.contains("hidden"), false);
    assert.strictEqual(panel.attributes["aria-hidden"], "false");
    assert.strictEqual(findByTestId(content, "stale-notification").length, 0);
    assert.strictEqual(findByTestId(content, "notification-center-empty").length, 1);
  });

  it("renders fallback reminder entries, singular summaries, and blank activities", () => {
    const content = elements.get("notification-center-content");
    const now = new Date();
    const past = new Date(now.getTime() - 3600000).toISOString();

    state.tasksCache = [
      {
        reminders: [
          { remindAt: past, dismissedAt: "" },
          { remindAt: past, dismissedAt: "" }
        ]
      }
    ];
    openNotificationCenter({ tab: "notifications" });
    let cards = findByTestId(content, "task-card");
    let summaries = findByTestId(content, "notification-center-task-summary-text-0");
    assert.strictEqual(cards.length, 1);
    assert.strictEqual(summaries.length, 0);

    state.tasksCache = [];
    state.reminderBannerCount = 1;
    openNotificationCenter({ tab: "notifications" });
    const titles = findByTestId(content, "notification-center-item-title-0");
    const messages = findByTestId(content, "notification-center-item-message-0");
    assert.strictEqual(titles[0].textContent, "Overdue reminders");
    assert.strictEqual(messages[0].textContent, "You have 1 overdue reminder.");

    showNotificationBanner("   ", { autoHideMs: 0 });
    state.notificationActivityItems = null;
    openNotificationCenter({ tab: "activities" });
    const emptyTitle = findByTestId(content, "notification-center-empty-title");
    assert.strictEqual(emptyTitle[0].textContent, "No activity yet");
  });

  it("renders missed tasks in notifications and counts them on the bell", () => {
    const content = elements.get("notification-center-content");
    const badge = elements.get("notification-toggle-badge");

    state.settingsCache = { sections: [], subsections: {}, schedulingHorizonDays: 14 };
    state.tasksCache = [
      {
        id: "missed-1",
        title: "Fix backlog",
        scheduleStatus: "unscheduled",
        missedCount: 3,
        missedLastRun: 0,
        expectedCount: 0,
        priority: 1,
        durationMin: 30,
        timeMapIds: [],
        repeat: { type: "none" }
      }
    ];

    openNotificationCenter({ tab: "notifications" });
    const cards = findByTestId(content, "task-card");
    const summaries = findByTestId(content, "notification-center-task-summary-text-0");
    assert.strictEqual(cards.length, 1);
    assert.strictEqual(cards[0].dataset.taskId, "missed-1");
    assert.strictEqual(summaries[0].textContent, "Missed 3");
    assert.strictEqual(badge.textContent, "1");
  });

  it("renders old one-off task suggestions and counts them on the bell", () => {
    const content = elements.get("notification-center-content");
    const badge = elements.get("notification-toggle-badge");
    const originalDateNow = Date.now;
    const now = new Date(2026, 3, 20, 12, 0, 0);

    try {
      Date.now = () => now.getTime();
      state.settingsCache = { sections: [], subsections: {}, schedulingHorizonDays: 14 };
      state.tasksCache = [
        {
          id: "old-one-off",
          title: "Renew license",
          scheduleStatus: "unscheduled",
          missedCount: 0,
          missedLastRun: 0,
          expectedCount: 0,
          priority: 1,
          durationMin: 30,
          timeMapIds: [],
          startFrom: new Date(2026, 3, 1, 9, 0, 0).toISOString(),
          repeat: { type: "none" }
        }
      ];

      openNotificationCenter({ tab: "notifications" });
      const cards = findByTestId(content, "task-card");
      const summaries = findByTestId(content, "notification-center-task-summary-text-0");
      assert.strictEqual(cards.length, 1);
      assert.strictEqual(cards[0].dataset.taskId, "old-one-off");
      assert.strictEqual(
        summaries[0].textContent,
        "This task has been in backlog for more than 14 days. Please schedule it, complete it, or remove it."
      );
      assert.strictEqual(badge.textContent, "1");
    } finally {
      Date.now = originalDateNow;
    }
  });

  it("keeps the task notification checkbox separate from the card surface", () => {
    const row = new FakeElement("div");

    appendTaskRowSelection(row, { id: "fallback-row" });

    const dots = findByTestId(row, "notification-center-task-unread-dot");
    assert.strictEqual(dots.length, 1);
    assert.strictEqual(dots[0].parentElement, row);
    assert.strictEqual(dots[0].attributes.role, "checkbox");
    assert.strictEqual(dots[0].attributes["aria-label"], "Select for Mark as read");
    assert.strictEqual(dots[0].attributes["aria-checked"], "false");
  });

  it("snoozes dismissed old one-off task suggestions for the configured interval", async () => {
    const content = elements.get("notification-center-content");
    const badge = elements.get("notification-toggle-badge");
    const markReadButton = elements.get("notification-center-mark-read");
    const originalDateNow = Date.now;
    const firstShownAt = new Date(2026, 3, 20, 12, 0, 0);
    const startFrom = new Date(2026, 3, 1, 9, 0, 0).toISOString();
    let persistedSettings = null;

    try {
      Date.now = () => firstShownAt.getTime();
      state.settingsCache = {
        sections: [],
        subsections: {},
        schedulingHorizonDays: 14,
        staleOneOffTaskDays: 14
      };
      state.tasksCache = [
        {
          id: "old-one-off",
          title: "Renew license",
          scheduleStatus: "unscheduled",
          priority: 1,
          durationMin: 30,
          timeMapIds: [],
          startFrom,
          repeat: { type: "none" }
        }
      ];

      openNotificationCenter({ tab: "notifications" });
      let dots = findByTestId(content, "notification-center-task-unread-dot");
      assert.strictEqual(dots.length, 1);
      assert.strictEqual(
        dots[0].parentElement?.attributes?.["data-test-skedpal"],
        "notification-center-task-row"
      );
      assert.strictEqual(badge.textContent, "1");

      toggleNotificationCenterSelection(dots[0].dataset.notificationSelect);
      await markAllNotificationCenterRead({
        persistStaleOneOffSnoozesFn: async (settings) => {
          persistedSettings = settings;
        }
      });

      assert.strictEqual(findByTestId(content, "notification-center-task-row").length, 0);
      assert.strictEqual(findByTestId(content, "notification-center-empty").length, 1);
      assert.strictEqual(markReadButton.disabled, true);
      assert.strictEqual(badge.classList.contains("hidden"), true);
      assert.deepStrictEqual(
        persistedSettings[STALE_ONE_OFF_NOTIFICATION_SNOOZES_KEY]["old-one-off"],
        {
          dismissedAt: firstShownAt.toISOString(),
          snoozeDays: 14
        }
      );

      state.notificationReadIds = new Set();
      state.notificationReadTimestamps = new Map();
      Date.now = () => new Date(2026, 3, 21, 12, 0, 0).getTime();
      openNotificationCenter({ tab: "notifications" });
      assert.strictEqual(findByTestId(content, "notification-center-task-row").length, 0);
      assert.strictEqual(badge.classList.contains("hidden"), true);

      Date.now = () => new Date(2026, 4, 4, 12, 1, 0).getTime();
      openNotificationCenter({ tab: "notifications" });
      dots = findByTestId(content, "notification-center-task-unread-dot");
      const summaries = findByTestId(content, "notification-center-task-summary-text-0");
      assert.strictEqual(dots.length, 1);
      assert.strictEqual(
        summaries[0].textContent,
        "This task has been in backlog for more than 14 days. Please schedule it, complete it, or remove it."
      );
      assert.strictEqual(badge.textContent, "1");
    } finally {
      Date.now = originalDateNow;
    }
  });

  it("counts a task row with multiple notification reasons once at the bell", () => {
    const badge = elements.get("notification-toggle-badge");
    const originalDateNow = Date.now;
    const now = new Date(2026, 3, 20, 12, 0, 0);
    const past = new Date(now.getTime() - 3600000).toISOString();

    try {
      Date.now = () => now.getTime();
      state.settingsCache = { sections: [], subsections: {}, schedulingHorizonDays: 14 };
      state.tasksCache = [
        {
          id: "reminded-stale-one-off",
          title: "Fix backlog",
          scheduleStatus: "unscheduled",
          priority: 1,
          durationMin: 30,
          timeMapIds: [],
          startFrom: new Date(2026, 3, 1, 9, 0, 0).toISOString(),
          repeat: { type: "none" },
          reminders: [{ remindAt: past, dismissedAt: "" }]
        }
      ];

      syncNotificationToggleState();
      assert.strictEqual(badge.classList.contains("hidden"), false);
      assert.strictEqual(badge.textContent, "1");
    } finally {
      Date.now = originalDateNow;
    }
  });

  it("counts overdue deadline tasks at the bell", () => {
    const content = elements.get("notification-center-content");
    const badge = elements.get("notification-toggle-badge");
    const originalDateNow = Date.now;
    const now = new Date(2026, 6, 21, 12, 0, 0);
    const overdueDeadline = new Date(2026, 6, 20, 17, 0, 0).toISOString();

    try {
      Date.now = () => now.getTime();
      state.settingsCache = { sections: [], subsections: {}, schedulingHorizonDays: 14 };
      state.tasksCache = [
        {
          id: "overdue-deadline-task",
          title: "Pay property taxes",
          scheduleStatus: "unscheduled",
          priority: 1,
          durationMin: 30,
          timeMapIds: [],
          deadline: overdueDeadline,
          repeat: { type: "none" }
        }
      ];

      openNotificationCenter({ tab: "notifications" });
      const dots = findByTestId(content, "notification-center-task-unread-dot");
      const cards = findByTestId(content, "task-card");
      const icons = findByTestId(content, "notification-center-task-type-icon");
      assert.strictEqual(dots.length, 1);
      assert.strictEqual(cards.length, 1);
      assert.strictEqual(cards[0].dataset.taskId, "overdue-deadline-task");
      assert.strictEqual(icons[0].dataset.notificationType, NOTIFICATION_TYPE_OVERDUE);
      assert.strictEqual(badge.textContent, "1");
    } finally {
      Date.now = originalDateNow;
    }
  });

  it("renders first-occurrence unscheduled tasks in notifications and counts them on the bell", () => {
    const content = elements.get("notification-center-content");
    const badge = elements.get("notification-toggle-badge");
    const OriginalDate = Date;
    const fixedNow = new OriginalDate(2026, 3, 21, 12, 0, 0, 0);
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
      state.scheduleIssueNotificationsEnabled = true;
      state.settingsCache = { sections: [], subsections: {}, schedulingHorizonDays: 14 };
      state.tasksCache = [
        {
          id: "standup-notes",
          title: "Submit standup notes",
          scheduleStatus: "scheduled",
          priority: 3,
          durationMin: 15,
          timeMapIds: [],
          repeatAnchor: new OriginalDate(2026, 3, 21, 9, 0, 0, 0).toISOString(),
          repeat: { type: "custom", unit: "day", interval: 1 },
          completedOccurrences: [],
          scheduledInstances: [
            {
              start: new OriginalDate(2026, 3, 22, 9, 0, 0, 0).toISOString(),
              end: new OriginalDate(2026, 3, 22, 9, 15, 0, 0).toISOString(),
              occurrenceId: "standup-notes-2026-04-22"
            }
          ]
        }
      ];

      openNotificationCenter({ tab: "notifications" });
      const cards = findByTestId(content, "task-card");
      const firstOccurrenceIssue = findByTestId(content, "notification-center-task-first-unscheduled");
      const summaries = findByTestId(content, "notification-center-task-summary-text-0");
      assert.strictEqual(cards.length, 1);
      assert.strictEqual(cards[0].dataset.taskId, "standup-notes");
      assert.strictEqual(firstOccurrenceIssue.length, 1);
      assert.strictEqual(
        firstOccurrenceIssue[0].textContent,
        "No available time slot on Tue, Apr 21, 2026"
      );
      assert.strictEqual(summaries.length, 0);
      assert.strictEqual(badge.textContent, "1");
    } finally {
      global.Date = OriginalDate;
    }
  });

  it("renders at-risk streak tasks in notifications and counts them on the bell", () => {
    const content = elements.get("notification-center-content");
    const badge = elements.get("notification-toggle-badge");
    const now = new Date(2026, 3, 12, 19, 0, 0);
    const originalDateNow = Date.now;
    const yesterday = new Date(2026, 3, 11, 9, 0, 0);

    try {
      Date.now = () => now.getTime();
      state.settingsCache = { sections: [], subsections: {}, schedulingHorizonDays: 14 };
      state.tasksCache = [
        {
          id: "streak-1",
          title: "Workout",
          scheduleStatus: "unscheduled",
          priority: 1,
          durationMin: 30,
          timeMapIds: [],
          streakEnabled: true,
          repeatAnchor: yesterday.toISOString(),
          repeat: { type: "custom", unit: "day", interval: 1 },
          completedOccurrences: [toLocalDateKey(yesterday)]
        }
      ];

      openNotificationCenter({ tab: "notifications" });
      const cards = findByTestId(content, "task-card");
      const summaries = findByTestId(content, "notification-center-task-summary-text-0");
      assert.strictEqual(cards.length, 1);
      assert.strictEqual(cards[0].dataset.taskId, "streak-1");
      assert.strictEqual(summaries[0].textContent, "At risk");
      assert.strictEqual(badge.textContent, "1");
    } finally {
      Date.now = originalDateNow;
    }
  });

  it("renders checkboxes and marks selected notifications read", async () => {
    state.needsSchedulingNoticeCount = 1;

    openNotificationCenter({ tab: "notifications" });
    assert.strictEqual(document.title, "(1) Personal SkedPal Scheduler");

    const content = elements.get("notification-center-content");
    const markReadButton = elements.get("notification-center-mark-read");
    const markReadLabel = new FakeElement("span");
    markReadLabel.setAttribute("data-test-skedpal", "notification-center-mark-read-label");
    markReadButton.appendChild(markReadLabel);
    const dots = findByTestId(content, "notification-center-unread-dot");
    assert.strictEqual(dots.length, 1);
    assert.strictEqual(dots[0].tagName, "BUTTON");
    assert.strictEqual(dots[0].attributes["aria-checked"], "false");
    assert.strictEqual(markReadButton.disabled, true);

    toggleNotificationCenterSelection(dots[0].dataset.notificationSelect);

    const selectedDots = findByTestId(content, "notification-center-unread-dot");
    assert.strictEqual(selectedDots[0].attributes["aria-checked"], "true");
    assert.strictEqual(markReadButton.disabled, false);
    assert.strictEqual(markReadLabel.textContent, "Mark as read (1)");

    await markAllNotificationCenterRead();

    assert.strictEqual(findByTestId(content, "notification-center-unread-dot").length, 0);
    assert.strictEqual(findByTestId(content, "notification-center-item").length, 0);
    assert.strictEqual(findByTestId(content, "notification-center-empty").length, 1);
    assert.strictEqual(markReadButton.disabled, true);
    assert.strictEqual(markReadLabel.textContent, "Mark as read");
    assert.strictEqual(elements.get("notification-toggle-badge").classList.contains("hidden"), true);
    assert.strictEqual(document.title, "Personal SkedPal Scheduler");
  });

  it("selects all visible notifications from the header action", () => {
    state.needsSchedulingNoticeCount = 1;

    openNotificationCenter({ tab: "notifications" });

    const content = elements.get("notification-center-content");
    const selectAllButton = elements.get("notification-center-select-all");
    const markReadButton = elements.get("notification-center-mark-read");
    assert.strictEqual(selectAllButton.disabled, false);
    assert.strictEqual(markReadButton.disabled, true);

    selectAllNotificationCenterRead();

    const dots = findByTestId(content, "notification-center-unread-dot");
    assert.strictEqual(dots.length, 1);
    assert.strictEqual(dots[0].attributes["aria-checked"], "true");
    assert.strictEqual(selectAllButton.disabled, true);
    assert.strictEqual(markReadButton.disabled, false);
  });

  it("acknowledges one-time and repeating reminders together when marking read", async () => {
    const { dismissOverdueTaskReminders } = await import("../src/ui/tasks/task-reminders.js");
    const originalDateNow = Date.now;
    const now = new Date(2026, 3, 26, 10, 0, 0);
    const past = new Date(now.getTime() - 60_000).toISOString();
    const future = { id: "future", days: 1, remindAt: "2026-04-28T10:00:00.000Z" };
    const calls = [];

    try {
      Date.now = () => now.getTime();
      state.tasksCache = [
        {
          id: "reminder-1",
          title: "Follow up",
          scheduleStatus: "unscheduled",
          reminders: [
            { id: "once", days: 1, remindAt: past },
            { id: "repeat", days: 2, cadence: "repeat", remindAt: past },
            future
          ]
        }
      ];

      openNotificationCenter({ tab: "notifications" });
      const content = elements.get("notification-center-content");
      const reminderDots = findByTestId(content, "notification-center-task-unread-dot");
      assert.strictEqual(reminderDots.length, 1);

      toggleNotificationCenterSelection(reminderDots[0].dataset.notificationSelect);
      await markAllNotificationCenterRead({
        dismissOverdueReminderNotificationFn: async (taskId, options) => {
          calls.push({ taskId, options });
          await dismissOverdueTaskReminders(taskId, {
            ...options,
            nowFn: () => now,
            reloadTasksFn: async () => {},
            updateTaskRemindersFn: async (id, build) => {
              const [task] = state.tasksCache;
              assert.strictEqual(id, task.id);
              const reminders = build(task);
              state.tasksCache = [{ ...task, reminders }];
              return Boolean(reminders);
            }
          });
        }
      });

      assert.deepStrictEqual(calls, [{ taskId: "reminder-1", options: undefined }]);
      const [once, repeating, scheduled] = state.tasksCache[0].reminders;
      assert.strictEqual(once.dismissedAt, now.toISOString());
      assert.strictEqual(repeating.lastRemindedAt, now.toISOString());
      assert.strictEqual(repeating.remindAt, new Date(now.getTime() + 2 * 86_400_000).toISOString());
      assert.strictEqual(scheduled, future);
      assert.strictEqual(findByTestId(content, "notification-center-task-row").length, 0);
      assert.strictEqual(findByTestId(content, "notification-center-empty").length, 1);
      assert.strictEqual(elements.get("notification-toggle-badge").classList.contains("hidden"), true);
    } finally {
      Date.now = originalDateNow;
    }
  });

  it("dismisses selected due soon notifications when marking read", async () => {
    const originalDateNow = Date.now;
    const now = new Date(2026, 3, 26, 10, 0, 0);
    const calls = [];

    try {
      Date.now = () => now.getTime();
      state.tasksCache = [
        {
          id: "due-soon-1",
          title: "File taxes",
          deadline: new Date(2026, 3, 27).toISOString(),
          scheduleStatus: "unscheduled",
          reminders: [
            {
              id: "deadline-reminder-1",
              remindAt: new Date(now.getTime() - 60000).toISOString(),
              dismissedAt: "",
              source: TASK_DEADLINE_NOTIFICATION_SOURCE
            }
          ]
        }
      ];

      openNotificationCenter({ tab: "notifications" });
      const content = elements.get("notification-center-content");
      const dueSoonDots = findByTestId(content, "notification-center-task-unread-dot");
      assert.strictEqual(dueSoonDots.length, 1);

      toggleNotificationCenterSelection(dueSoonDots[0].dataset.notificationSelect);
      await markAllNotificationCenterRead({
        dismissDueSoonNotificationFn: async (taskId, options) => {
          calls.push({ taskId, options });
        }
      });

      assert.deepStrictEqual(calls, [
        {
          taskId: "due-soon-1",
          options: { source: TASK_DEADLINE_NOTIFICATION_SOURCE }
        }
      ]);
      assert.strictEqual(findByTestId(content, "notification-center-task-row").length, 0);
      assert.strictEqual(findByTestId(content, "notification-center-empty").length, 1);
    } finally {
      Date.now = originalDateNow;
    }
  });

  it("renders notification item fallback values and repairs read state", () => {
    state.notificationReadIds = null;
    assert.ok(getNotificationReadIds() instanceof Set);

    const item = buildNotificationCenterItem({
      id: "fallback-item",
      dismissible: true,
      affectedTasks: [{}]
    }, 0);
    const icon = findByTestId(item, "notification-center-item-type-icon")[0];
    const focusButton = findByTestId(item, "notification-center-item-focus-0-0")[0];
    assert.strictEqual(icon.dataset.notificationType, "generic");
    assert.strictEqual(focusButton.textContent, "Untitled task");
    assert.strictEqual(focusButton.dataset.taskId, "");
    assert.strictEqual(findByTestId(item, "notification-center-item-dismiss-0").length, 1);

    const activity = buildNotificationCenterActivityItem({ createdAt: "bad" }, 0, () => "");
    assert.strictEqual(
      findByTestId(activity, "notification-center-activity-message-0")[0].textContent,
      ""
    );
    assert.strictEqual(
      findByTestId(activity, "notification-center-activity-meta-0")[0].textContent,
      "Just now"
    );

    const undoActivity = buildNotificationCenterActivityItem({
      createdAt: "bad",
      undoHandler: () => {}
    }, 0, () => "");
    const undoButton = findByTestId(undoActivity, "notification-center-activity-undo-0")[0];
    assert.strictEqual(undoActivity.classList.contains("notification-center__item--activity"), true);
    assert.strictEqual(undoActivity.classList.contains("notification-center__item--undoable"), true);
    assert.strictEqual(undoButton.attributes["aria-label"], "Undo");
    assert.strictEqual(undoButton.dataset.undoActivityId, "");
    assert.strictEqual(findByTestId(undoActivity, "notification-center-activity-undo-icon-0").length, 1);
    assert.strictEqual(findByTestId(undoActivity, "notification-center-activity-undo-label-0")[0].textContent, "Undo");

    const linkedActivity = buildNotificationCenterActivityItem({
      message: "Event deleted:",
      title: "[Cisco] Incidents design sync",
      link: "https://cisco.webex.com/cisco/j.php?MTID=abc"
    }, 0, () => "");
    const activityLink = findByTestId(linkedActivity, "notification-center-activity-link-0")[0];
    assert.strictEqual(activityLink.textContent, "[Cisco] Incidents design sync");
    assert.strictEqual(activityLink.href, "https://cisco.webex.com/cisco/j.php?MTID=abc");
    assert.strictEqual(
      findByTestId(linkedActivity, "notification-center-activity-link-icon-0").length,
      1
    );

    const legacyLinkedActivity = buildNotificationCenterActivityItem({
      message: "Event deleted:",
      undoAction: {
        removed: {
          event: {
            title: "[Cisco] Incidents design sync #UID:abc https://cisco.webex.com/cisco/j.php?MTID=abc"
          }
        }
      }
    }, 0, () => "");
    assert.strictEqual(
      findByTestId(legacyLinkedActivity, "notification-center-activity-link-0")[0].textContent,
      "[Cisco] Incidents design sync"
    );
    assert.strictEqual(
      findByTestId(legacyLinkedActivity, "notification-center-activity-message-0")[0].textContent,
      "Event deleted: [Cisco] Incidents design sync"
    );

    const legacyRestoredActivity = buildNotificationCenterActivityItem({
      message: "Event restored."
    }, 0, () => "", {
      undoAction: {
        removed: {
          event: {
            title: "[Cisco] Incidents design sync #UID:abc https://cisco.webex.com/cisco/j.php?MTID=abc"
          }
        }
      }
    });
    assert.strictEqual(
      findByTestId(legacyRestoredActivity, "notification-center-activity-message-0")[0].textContent,
      "Event restored. [Cisco] Incidents design sync"
    );
  });

  it("handles activity helper fallback branches", () => {
    assert.strictEqual(appendNotificationActivity("   "), "");

    state.notificationActivityItems = [];
    const id = appendNotificationActivity("Saved", "notification");
    assert.ok(id);
    assert.strictEqual(appendNotificationActivity("Saved", "notification"), id);

    state.notificationActivityItems = [{ message: "Saved", kind: "notification" }];
    assert.strictEqual(appendNotificationActivity("Saved", "notification"), "");
    assert.strictEqual(clearStoredNotificationActivityUndo(""), false);

    state.notificationActivityItems = null;
    assert.strictEqual(clearStoredNotificationActivityUndo("missing"), false);
  });

  it("persists activities for two days and restores their durable data after refresh", async () => {
    let savedSettings = null;
    const saveSettingsFn = async (settings) => {
      savedSettings = structuredClone(settings);
    };
    state.settingsCache = {};
    const activityId = appendNotificationActivity("Event deleted: Planning.", "undo", {
      undoAction: {
        type: "external-calendar-delete",
        deleteKey: "calendar:planning",
        removed: { event: { id: "planning" } }
      },
      undoHandler: () => {},
      saveSettingsFn
    });
    await state.pendingSettingsSave;

    assert.ok(activityId);
    assert.deepStrictEqual(
      savedSettings.notificationActivities.map((item) => item.message),
      ["Event deleted: Planning."]
    );
    assert.strictEqual(savedSettings.notificationActivities[0].undoHandler, undefined);

    state.notificationActivityItems = [];
    hydrateNotificationActivities(savedSettings);

    assert.strictEqual(state.notificationActivityItems.length, 1);
    assert.strictEqual(state.notificationActivityItems[0].message, "Event deleted: Planning.");

    state.settingsCache = savedSettings;
    hydrateNotificationActivities({
      notificationActivities: [
        {
          id: "expired",
          kind: "notification",
          message: "Expired activity",
          createdAt: new Date(Date.now() - (48 * 60 * 60 * 1000) - 1).toISOString()
        },
        {
          id: "routine-calendar-update",
          kind: "undo",
          message: "Event moved.",
          createdAt: new Date().toISOString()
        }
      ]
    });
    assert.deepStrictEqual(state.notificationActivityItems, []);

    registerNotificationActivityUndoAction("", () => {});
    registerNotificationActivityUndoAction("invalid-notification-activity", null);
    hydrateNotificationActivities({
      notificationActivities: [
        {
          id: "",
          kind: "notification",
          message: "Malformed activity",
          createdAt: new Date().toISOString()
        },
        {
          id: "display-only",
          kind: "notification",
          message: "Activity without Undo",
          createdAt: new Date().toISOString()
        }
      ]
    }, { now: Date.now() });
    assert.strictEqual(state.notificationActivityItems[0].undoHandler, null);

    state.settingsCache = null;
    appendNotificationActivity("Activity without prior settings", "notification", { saveSettingsFn });
    await state.pendingSettingsSave;
    assert.strictEqual(savedSettings.notificationActivities[0].message, "Activity without prior settings");
  });

  it("supports notification center fallback DOM helpers", () => {
    const panel = elements.get("notification-center-panel");
    const button = elements.get("notification-toggle");
    const badge = elements.get("notification-toggle-badge");
    const notificationsTab = elements.get("notification-center-tab-notifications");
    const activitiesTab = elements.get("notification-center-tab-activities");

    panel.setAttribute = undefined;
    button.setAttribute = undefined;
    notificationsTab.setAttribute = undefined;
    activitiesTab.setAttribute = undefined;
    panel.classList.toggle = undefined;
    button.classList.toggle = undefined;
    badge.classList.toggle = undefined;
    notificationsTab.classList.toggle = undefined;
    activitiesTab.classList.toggle = undefined;
    state.reminderBannerCount = 1;

    openNotificationCenter({ tab: "activities" });
    assert.strictEqual(panel.attributes["aria-hidden"], "false");
    assert.strictEqual(button.attributes["aria-pressed"], "true");
    assert.strictEqual(badge.classList.contains("hidden"), false);
    assert.strictEqual(
      notificationsTab.classList.contains("notification-center__tab--active"),
      false
    );
    assert.strictEqual(
      activitiesTab.classList.contains("notification-center__tab--active"),
      true
    );

    closeNotificationCenter();
    closeNotificationCenter();
    assert.strictEqual(panel.attributes["aria-hidden"], "true");
  });

  it("tolerates missing document helper functions and DOM refs", () => {
    const originalDocument = global.document;
    const originals = {
      notificationBanner: domRefs.notificationBanner,
      notificationMessage: domRefs.notificationMessage,
      notificationUndoButton: domRefs.notificationUndoButton,
      notificationCloseButton: domRefs.notificationCloseButton,
      notificationToggleButton: domRefs.notificationToggleButton,
      notificationToggleBadge: domRefs.notificationToggleBadge,
      notificationCenterPanel: domRefs.notificationCenterPanel,
      notificationCenterContent: domRefs.notificationCenterContent,
      notificationCenterNotificationsTab: domRefs.notificationCenterNotificationsTab,
      notificationCenterActivitiesTab: domRefs.notificationCenterActivitiesTab
    };
    global.document = {};
    domRefs.notificationBanner = {};
    domRefs.notificationMessage = null;
    domRefs.notificationUndoButton = null;
    domRefs.notificationCloseButton = null;
    domRefs.notificationToggleButton = {};
    domRefs.notificationToggleBadge = {};
    domRefs.notificationCenterPanel = null;
    domRefs.notificationCenterContent = null;
    domRefs.notificationCenterNotificationsTab = null;
    domRefs.notificationCenterActivitiesTab = null;

    try {
      state.notificationCenterOpen = true;
      assert.doesNotThrow(() => hideNotificationBanner());
      assert.doesNotThrow(() => syncNotificationToggleState());
      assert.doesNotThrow(() => openNotificationCenter());
    } finally {
      global.document = originalDocument;
      Object.assign(domRefs, originals);
    }
  });

  it("returns false when there is no stored notification to reopen", () => {
    state.notificationRestoreHandler = null;
    assert.strictEqual(openLatestNotification(), false);
  });
});
