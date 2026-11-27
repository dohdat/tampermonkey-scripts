import assert from "assert";
import { describe, it } from "mocha";
import { initSidebarToggle, syncSidebarPinnedPreference } from "../src/ui/sidebar-toggle.js";

class FakeElement {
  constructor() {
    this.dataset = {};
    this.attributes = {};
    this.listeners = {};
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }

  addEventListener(type, handler) {
    this.listeners[type] = handler;
  }

  removeEventListener(type, handler) {
    if (this.listeners[type] === handler) {
      delete this.listeners[type];
    }
  }
}

describe("sidebar toggle", () => {
  it("toggles expanded state and aria labels", () => {
    const appShell = new FakeElement();
    const toggleBtn = new FakeElement();
    const backdrop = new FakeElement();
    const sidebar = new FakeElement();
    const cleanup = initSidebarToggle({
      appShell,
      sidebarToggleBtn: toggleBtn,
      sidebarBackdrop: backdrop,
      sidebar
    });

    assert.strictEqual(toggleBtn.attributes["aria-expanded"], "false");
    assert.strictEqual(toggleBtn.attributes["aria-label"], "Expand sidebar");

    toggleBtn.listeners.click();
    assert.strictEqual(appShell.dataset.sidebarExpanded, "true");
    assert.strictEqual(toggleBtn.attributes["aria-expanded"], "true");
    assert.strictEqual(toggleBtn.attributes["aria-label"], "Collapse sidebar");

    toggleBtn.listeners.click();
    assert.ok(!("sidebarExpanded" in appShell.dataset));

    backdrop.listeners.click();
    assert.ok(!("sidebarExpanded" in appShell.dataset));

    toggleBtn.listeners.click();
    assert.strictEqual(appShell.dataset.sidebarExpanded, "true");
    sidebar.listeners.click();
    assert.ok(!("sidebarExpanded" in appShell.dataset));

    cleanup();
    assert.strictEqual(toggleBtn.listeners.click, undefined);
    assert.strictEqual(backdrop.listeners.click, undefined);
    assert.strictEqual(sidebar.listeners.click, undefined);
  });

  it("collapses from supported backdrop keys and ignores unrelated keys", () => {
    const appShell = new FakeElement();
    appShell.dataset.sidebarExpanded = "true";
    const toggleBtn = new FakeElement();
    const backdrop = new FakeElement();
    const cleanup = initSidebarToggle({
      appShell,
      sidebarToggleBtn: toggleBtn,
      sidebarBackdrop: backdrop
    });

    let ignoredPrevented = false;
    backdrop.listeners.keydown({
      key: "Tab",
      preventDefault() {
        ignoredPrevented = true;
      }
    });
    assert.strictEqual(appShell.dataset.sidebarExpanded, "true");
    assert.strictEqual(ignoredPrevented, false);

    let closePrevented = false;
    backdrop.listeners.keydown({
      key: "Enter",
      preventDefault() {
        closePrevented = true;
      }
    });
    assert.strictEqual(closePrevented, true);
    assert.ok(!("sidebarExpanded" in appShell.dataset));
    assert.strictEqual(toggleBtn.attributes["aria-expanded"], "false");

    cleanup();
  });

  it("returns a no-op cleanup when required elements are missing", () => {
    const cleanup = initSidebarToggle({
      appShell: null,
      sidebarToggleBtn: null
    });

    assert.strictEqual(typeof cleanup, "function");
    assert.doesNotThrow(() => cleanup());
  });

  it("pins the side panel and restores the normal collapsed state when unpinned", () => {
    const appShell = new FakeElement();
    const toggleBtn = new FakeElement();
    const backdrop = new FakeElement();
    const sidebar = new FakeElement();
    const cleanup = initSidebarToggle({
      appShell,
      sidebarToggleBtn: toggleBtn,
      sidebarBackdrop: backdrop,
      sidebar
    });

    syncSidebarPinnedPreference(true, { appShell, sidebarToggleBtn: toggleBtn });
    assert.strictEqual(appShell.dataset.sidebarPinned, "true");
    assert.strictEqual(appShell.dataset.sidebarExpanded, "true");
    sidebar.listeners.click();
    assert.strictEqual(appShell.dataset.sidebarExpanded, "true");

    syncSidebarPinnedPreference(false, { appShell, sidebarToggleBtn: toggleBtn });
    assert.ok(!("sidebarPinned" in appShell.dataset));
    assert.ok(!("sidebarExpanded" in appShell.dataset));
    cleanup();
  });
});
