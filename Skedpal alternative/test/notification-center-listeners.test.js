import assert from "assert";
import { beforeEach, describe, it } from "mocha";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.textContent = "";
    this._classSet = new Set(["hidden"]);
    this.classList = {
      add: (...names) => names.forEach((name) => this._classSet.add(name)),
      remove: (...names) => names.forEach((name) => this._classSet.delete(name)),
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
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  replaceChildren(...children) {
    this.children = [];
    children.forEach((child) => this.appendChild(child));
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
  }
}

const elements = new Map();

function installDomStubs() {
  global.document = {
    createElement: (tagName) => new FakeElement(tagName),
    getElementById: (id) => {
      if (!elements.has(id)) {
        elements.set(id, new FakeElement());
      }
      return elements.get(id);
    }
  };
  global.window = {
    setTimeout: () => 1
  };
  global.clearTimeout = () => {};
}

function buildClosestTarget(matches = {}) {
  return {
    closest(selector) {
      return matches[selector] || null;
    }
  };
}

installDomStubs();

const {
  handleNotificationCenterClick,
  handleNotificationCenterDocumentClick,
  handleNotificationCenterEscape,
  handleNotificationToggleClick
} = await import("../src/ui/notification-center-listeners.js");
const { state } = await import("../src/ui/state/page-state.js");

describe("notification center listeners", () => {
  beforeEach(() => {
    installDomStubs();
    elements.set("notification-banner", new FakeElement());
    elements.set("notification-message", new FakeElement());
    elements.set("notification-undo", new FakeElement("button"));
    elements.set("notification-close", new FakeElement("button"));
    elements.set("notification-toggle", new FakeElement("button"));
    elements.set("notification-toggle-badge", new FakeElement("span"));
    elements.set("notification-center-panel", new FakeElement());
    elements.set("notification-center-content", new FakeElement());
    elements.set("notification-center-tab-notifications", new FakeElement("button"));
    elements.set("notification-center-tab-activities", new FakeElement("button"));
    state.notificationCenterOpen = false;
    state.notificationCenterTab = "notifications";
    state.notificationActivityItems = [];
    state.reminderBannerCount = 0;
  });

  it("opens the notification center from the toggle", () => {
    handleNotificationToggleClick();

    assert.strictEqual(state.notificationCenterOpen, true);
    assert.strictEqual(state.notificationCenterTab, "notifications");
    assert.strictEqual(
      elements.get("notification-center-panel").classList.contains("hidden"),
      false
    );
  });

  it("switches tabs only when a tab button was clicked", () => {
    handleNotificationCenterClick({ target: buildClosestTarget() });
    assert.strictEqual(state.notificationCenterTab, "notifications");

    const activitiesTab = elements.get("notification-center-tab-activities");
    activitiesTab.dataset.notificationCenterTab = "activities";
    handleNotificationCenterClick({
      target: buildClosestTarget({
        "[data-notification-center-tab]": activitiesTab
      })
    });

    assert.strictEqual(state.notificationCenterTab, "activities");
  });

  it("closes only for outside document clicks", () => {
    state.notificationCenterOpen = true;

    handleNotificationCenterDocumentClick({
      target: buildClosestTarget({
        "#notification-center-panel": elements.get("notification-center-panel")
      })
    });
    assert.strictEqual(state.notificationCenterOpen, true);

    handleNotificationCenterDocumentClick({
      target: buildClosestTarget({
        "#notification-toggle": elements.get("notification-toggle")
      })
    });
    assert.strictEqual(state.notificationCenterOpen, true);

    handleNotificationCenterDocumentClick({
      target: buildClosestTarget()
    });
    assert.strictEqual(state.notificationCenterOpen, false);
  });

  it("handles escape only when the notification center is open", () => {
    assert.strictEqual(handleNotificationCenterEscape({ key: "Enter" }), false);

    state.notificationCenterOpen = true;
    assert.strictEqual(handleNotificationCenterEscape({ key: "Escape" }), true);
    assert.strictEqual(state.notificationCenterOpen, false);
  });
});
