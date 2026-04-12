import assert from "assert";
import { describe, it, beforeEach } from "mocha";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.className = "";
    this.textContent = "";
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

  appendChild(child) {
    this.children.push(child);
    return child;
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
  }

  addEventListener(type, handler) {
    this._handlers[type] = handler;
  }

  querySelector() {
    return null;
  }

  querySelectorAll() {
    return [];
  }
}

const elements = new Map();
elements.set("notification-banner", new FakeElement("div"));
elements.set("notification-message", new FakeElement("div"));
elements.set("notification-undo", new FakeElement("button"));
elements.set("notification-close", new FakeElement("button"));
elements.set("notification-toggle", new FakeElement("button"));
elements.set("notification-toggle-badge", new FakeElement("span"));

function installDomStubs() {
  global.document = {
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
}

installDomStubs();

const notifications = await import("../src/ui/notifications.js");
const {
  isTypingTarget,
  hideNotificationBanner,
  openLatestNotification,
  showNotificationBanner,
  showUndoBanner,
  syncNotificationToggleState
} =
  notifications;
const { state } = await import("../src/ui/state/page-state.js");

describe("notifications", () => {
  beforeEach(() => {
    installDomStubs();
    elements.get("notification-banner").classList.remove("hidden");
    elements.get("notification-message").textContent = "";
    elements.get("notification-undo").disabled = false;
    elements.get("notification-toggle-badge").classList.add("hidden");
    state.notificationHideTimeout = null;
    state.notificationUndoHandler = null;
    state.notificationRestoreHandler = null;
    state.reminderBannerCount = 0;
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

  it("returns early when undo nodes are missing", () => {
    const originalGetElementById = global.document.getElementById;
    global.document.getElementById = (id) => {
      if (id === "notification-undo") {return null;}
      return originalGetElementById(id);
    };

    showUndoBanner("Saved!", () => {});
    assert.strictEqual(state.notificationUndoHandler, null);

    global.document.getElementById = originalGetElementById;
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
    assert.strictEqual(badge.classList.contains("hidden"), true);

    showNotificationBanner("Saved");
    assert.strictEqual(button.attributes["aria-pressed"], "true");
    assert.strictEqual(badge.classList.contains("hidden"), false);

    hideNotificationBanner();
    state.reminderBannerCount = 2;
    syncNotificationToggleState();
    assert.strictEqual(button.attributes["aria-pressed"], "true");
    assert.strictEqual(badge.classList.contains("hidden"), false);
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
});
