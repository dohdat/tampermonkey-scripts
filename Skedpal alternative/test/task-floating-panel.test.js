import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";

class FakeClassList {
  constructor(initialValues = []) {
    this.values = new Set(initialValues);
  }

  add(...names) {
    names.forEach((name) => this.values.add(name));
  }

  remove(...names) {
    names.forEach((name) => this.values.delete(name));
  }

  contains(name) {
    return this.values.has(name);
  }
}

class FakeElement {
  constructor() {
    this.dataset = {};
    this.style = {};
    this.listeners = {};
    this.children = [];
    this.closestResult = {};
    this.parentElement = null;
  }

  addEventListener(type, handler) {
    this.listeners[type] = handler;
  }

  removeEventListener(type, handler) {
    if (this.listeners[type] === handler) {
      delete this.listeners[type];
    }
  }

  appendChild(child) {
    const previousParent = child.parentElement;
    if (previousParent?.children) {
      previousParent.children = previousParent.children.filter((item) => item !== child);
    }
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  closest(selector) {
    return this.closestResult?.[selector] || null;
  }
}

function installDomStubs() {
  const body = new FakeElement();
  global.document = {
    body,
    createElement: () => ({
      style: {},
      getElementsByTagName: () => []
    }),
    addEventListener: () => {},
    removeEventListener: () => {},
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => []
  };
  global.window = {
    innerWidth: 1280,
    innerHeight: 720,
    listeners: {},
    addEventListener(type, handler) {
      this.listeners[type] = handler;
    },
    removeEventListener(type, handler) {
      if (this.listeners[type] === handler) {
        delete this.listeners[type];
      }
    },
    requestAnimationFrame(handler) {
      handler();
      return 1;
    },
    cancelAnimationFrame() {}
  };
}

function createFakePanel(initialValues = ["hidden", "opacity-0", "translate-y-2", "scale-[0.98]"]) {
  return {
    classList: new FakeClassList(initialValues),
    attributes: {},
    style: {},
    setAttribute(name, value) {
      this.attributes[name] = value;
    }
  };
}

installDomStubs();
const { domRefs } = await import("../src/ui/constants.js");
const {
  cleanupTaskFloatingPanelPositioning,
  hideTaskFloatingPanel,
  initTaskFloatingPanelPositioning,
  resolveTaskFloatingPanelContainerStyles,
  setTaskFloatingPanelAnchorRect,
  showTaskFloatingPanel,
  syncTaskFloatingPanelContainer
} = await import("../src/ui/tasks/task-floating-panel.js");

describe("task floating panel", () => {
  const originalSetTimeout = global.setTimeout;
  const originalClearTimeout = global.clearTimeout;

  beforeEach(() => {
    installDomStubs();
    domRefs.taskSelectionBanner = null;
    domRefs.taskBulkEditBanner = null;
    domRefs.taskFloatingPanels = new FakeElement();
    domRefs.tasksCalendarSplitWrap = new FakeElement();
    domRefs.tasksView = new FakeElement();
    domRefs.appShell = new FakeElement();
    domRefs.appMainContent = new FakeElement();
    domRefs.tasksCalendarSplitWrap.dataset.split = "false";
    domRefs.tasksView.getBoundingClientRect = () => ({
      left: 48,
      right: 648,
      width: 600
    });
  });

  afterEach(() => {
    cleanupTaskFloatingPanelPositioning();
    global.setTimeout = originalSetTimeout;
    global.clearTimeout = originalClearTimeout;
  });

  it("shows and hides immediately when animation support is unavailable", () => {
    global.window = {};
    const panel = createFakePanel();

    showTaskFloatingPanel(panel);
    assert.strictEqual(panel.classList.contains("hidden"), false);
    assert.strictEqual(panel.classList.contains("opacity-100"), true);
    assert.strictEqual(panel.attributes["aria-hidden"], "false");
    assert.strictEqual(panel.style.pointerEvents, "");

    hideTaskFloatingPanel(panel);
    assert.strictEqual(panel.classList.contains("hidden"), true);
    assert.strictEqual(panel.classList.contains("opacity-0"), true);
    assert.strictEqual(panel.attributes["aria-hidden"], "true");
    assert.strictEqual(panel.style.pointerEvents, "none");
  });

  it("uses the animated path when requestAnimationFrame is available", () => {
    const rafQueue = [];
    const timeouts = new Map();
    let nextTimerId = 1;

    global.window = {
      requestAnimationFrame: (callback) => {
        rafQueue.push(callback);
        return rafQueue.length;
      }
    };
    global.setTimeout = (callback) => {
      const timerId = nextTimerId;
      nextTimerId += 1;
      timeouts.set(timerId, callback);
      return timerId;
    };
    global.clearTimeout = (timerId) => {
      timeouts.delete(timerId);
    };

    const panel = createFakePanel();

    showTaskFloatingPanel(panel);
    assert.strictEqual(panel.classList.contains("hidden"), false);
    assert.strictEqual(panel.classList.contains("opacity-0"), true);

    while (rafQueue.length > 0) {
      rafQueue.shift()?.();
    }
    assert.strictEqual(panel.classList.contains("opacity-100"), true);
    assert.strictEqual(panel.classList.contains("translate-y-0"), true);

    hideTaskFloatingPanel(panel);
    assert.strictEqual(panel.classList.contains("hidden"), false);
    assert.strictEqual(panel.classList.contains("opacity-0"), true);
    assert.strictEqual(panel.style.pointerEvents, "none");

    const pendingHide = [...timeouts.values()][0];
    pendingHide?.();
    assert.strictEqual(panel.classList.contains("hidden"), true);
  });

  it("can show and hide instantly even when animation support is available", () => {
    const rafQueue = [];
    const timeouts = new Map();

    global.window = {
      requestAnimationFrame: (callback) => {
        rafQueue.push(callback);
        return rafQueue.length;
      }
    };
    global.setTimeout = (callback) => {
      const timerId = timeouts.size + 1;
      timeouts.set(timerId, callback);
      return timerId;
    };
    global.clearTimeout = (timerId) => {
      timeouts.delete(timerId);
    };

    const panel = createFakePanel();

    showTaskFloatingPanel(panel, { instant: true });
    assert.strictEqual(panel.classList.contains("hidden"), false);
    assert.strictEqual(panel.classList.contains("opacity-100"), true);
    assert.strictEqual(panel.classList.contains("translate-y-0"), true);
    assert.strictEqual(panel.style.pointerEvents, "");

    hideTaskFloatingPanel(panel, { instant: true });
    assert.strictEqual(panel.classList.contains("hidden"), true);
    assert.strictEqual(panel.classList.contains("opacity-0"), true);
    assert.strictEqual(panel.style.pointerEvents, "none");
    assert.strictEqual(timeouts.size, 0);
  });

  it("shows and hides immediately when animations are disabled in settings", () => {
    let didScheduleHide = false;
    global.document.documentElement = {
      dataset: { animationsEnabled: "false" }
    };
    global.window = {
      innerWidth: 1280,
      listeners: {},
      addEventListener(type, handler) {
        this.listeners[type] = handler;
      },
      removeEventListener(type, handler) {
        if (this.listeners[type] === handler) {
          delete this.listeners[type];
        }
      },
      requestAnimationFrame(handler) {
        handler();
        return 1;
      },
      cancelAnimationFrame() {}
    };
    global.setTimeout = () => {
      didScheduleHide = true;
      return 1;
    };

    const panel = createFakePanel();

    showTaskFloatingPanel(panel);
    hideTaskFloatingPanel(panel);

    assert.strictEqual(panel.classList.contains("hidden"), true);
    assert.strictEqual(panel.classList.contains("opacity-0"), true);
    assert.strictEqual(panel.attributes["aria-hidden"], "true");
    assert.strictEqual(didScheduleHide, false);
  });

  it("returns fixed bottom styles outside split view", () => {
    assert.deepStrictEqual(
      resolveTaskFloatingPanelContainerStyles({
        isSplit: false,
        tasksRect: { left: 48, right: 648, width: 600 },
        viewportWidth: 1280,
        viewportHeight: 720
      }),
      {
        position: "fixed",
        left: "50%",
        right: "auto",
        top: "auto",
        bottom: "12px",
        width: "1152px",
        maxWidth: "1152px",
        transform: "translateX(-50%)"
      }
    );
  });

  it("returns null styles when the visible pane width collapses", () => {
    assert.strictEqual(
      resolveTaskFloatingPanelContainerStyles({
        isSplit: true,
        tasksRect: { left: 320, right: 320, width: 0 },
        viewportWidth: 1280
      }),
      null
    );
    assert.strictEqual(
      resolveTaskFloatingPanelContainerStyles({
        isSplit: true,
        tasksRect: { left: 48, right: 648, width: 600 },
        viewportWidth: null
      }),
      null
    );
  });

  it("clips floating panel styles to the visible task pane", () => {
    const styles = resolveTaskFloatingPanelContainerStyles({
      isSplit: true,
      tasksRect: { left: -96, right: 264, width: 360 },
      viewportWidth: 480
    });

  assert.deepStrictEqual(styles, {
      position: "fixed",
      left: "12px",
      right: "auto",
      top: "auto",
      bottom: "12px",
      width: "240px",
      maxWidth: "240px",
      transform: "none"
    });
  });

  it("positions the floating panel near a selected task range", () => {
    const styles = resolveTaskFloatingPanelContainerStyles({
      isSplit: false,
      anchorRect: {
        left: 120,
        top: 180,
        right: 900,
        bottom: 246,
        width: 780,
        height: 66
      },
      containerRect: { height: 44 },
      viewportWidth: 1280,
      viewportHeight: 720
    });

    assert.deepStrictEqual(styles, {
      position: "fixed",
      left: "120px",
      right: "auto",
      top: "254px",
      bottom: "auto",
      width: "780px",
      maxWidth: "780px",
      transform: "none"
    });
  });

  it("places anchored floating panels above the selection when bottom space is tight", () => {
    const styles = resolveTaskFloatingPanelContainerStyles({
      isSplit: false,
      anchorRect: {
        left: 900,
        top: 640,
        right: 1160,
        bottom: 690,
        width: 260,
        height: 50
      },
      containerRect: { height: 60 },
      viewportWidth: 1280,
      viewportHeight: 720
    });

    assert.deepStrictEqual(styles, {
      position: "fixed",
      left: "596px",
      right: "auto",
      top: "572px",
      bottom: "auto",
      width: "672px",
      maxWidth: "672px",
      transform: "none"
    });
  });

  it("keeps anchored floating panels inside the split task pane", () => {
    const styles = resolveTaskFloatingPanelContainerStyles({
      isSplit: true,
      tasksRect: { left: 360, right: 1120, width: 760 },
      anchorRect: {
        left: 420,
        top: 180,
        right: 1780,
        bottom: 398,
        width: 1360,
        height: 218
      },
      containerRect: { height: 56 },
      viewportWidth: 1920,
      viewportHeight: 900
    });

    assert.deepStrictEqual(styles, {
      position: "fixed",
      left: "372px",
      right: "auto",
      top: "406px",
      bottom: "auto",
      width: "736px",
      maxWidth: "736px",
      transform: "none"
    });
  });

  it("applies and clears inline styles as split mode changes", () => {
    domRefs.tasksCalendarSplitWrap.dataset.split = "true";

    syncTaskFloatingPanelContainer();

    assert.deepStrictEqual(domRefs.taskFloatingPanels.style, {
      position: "fixed",
      left: "60px",
      right: "auto",
      top: "auto",
      bottom: "12px",
      width: "576px",
      maxWidth: "576px",
      transform: "none"
    });

    domRefs.tasksCalendarSplitWrap.dataset.split = "false";
    syncTaskFloatingPanelContainer();

    assert.deepStrictEqual(domRefs.taskFloatingPanels.style, {
      position: "fixed",
      left: "50%",
      right: "auto",
      top: "auto",
      bottom: "12px",
      width: "1152px",
      maxWidth: "1152px",
      transform: "translateX(-50%)"
    });
  });

  it("applies selected task anchor styles through sync", () => {
    setTaskFloatingPanelAnchorRect({
      left: 80,
      top: 120,
      right: 620,
      bottom: 164,
      width: 540,
      height: 44
    });
    domRefs.taskFloatingPanels.getBoundingClientRect = () => ({ height: 48 });

    syncTaskFloatingPanelContainer();

    assert.deepStrictEqual(domRefs.taskFloatingPanels.style, {
      position: "fixed",
      left: "14px",
      right: "auto",
      top: "172px",
      bottom: "auto",
      width: "672px",
      maxWidth: "672px",
      transform: "none"
    });
  });

  it("hoists the floating panel container out of hidden app views to app main content", () => {
    const hiddenView = new FakeElement();
    hiddenView.appendChild(domRefs.taskFloatingPanels);
    domRefs.taskFloatingPanels.closestResult[".view"] = hiddenView;

    syncTaskFloatingPanelContainer();

    assert.strictEqual(domRefs.taskFloatingPanels.parentElement, domRefs.appMainContent);
    assert.deepStrictEqual(domRefs.appMainContent.children, [domRefs.taskFloatingPanels]);
    assert.deepStrictEqual(domRefs.appShell.children, []);
  });

  it("hoists the floating panel container out of the app shell to app main content", () => {
    domRefs.appShell.appendChild(domRefs.taskFloatingPanels);

    syncTaskFloatingPanelContainer();

    assert.strictEqual(domRefs.taskFloatingPanels.parentElement, domRefs.appMainContent);
    assert.deepStrictEqual(domRefs.appMainContent.children, [domRefs.taskFloatingPanels]);
    assert.deepStrictEqual(domRefs.appShell.children, []);
  });

  it("falls back to the banner parent element when the shared panel ref is missing", () => {
    const fallbackContainer = new FakeElement();
    domRefs.taskFloatingPanels = null;
    domRefs.taskSelectionBanner = { parentElement: fallbackContainer };
    domRefs.tasksCalendarSplitWrap.dataset.split = "true";

    syncTaskFloatingPanelContainer();

    assert.deepStrictEqual(fallbackContainer.style, {
      position: "fixed",
      left: "60px",
      right: "auto",
      top: "auto",
      bottom: "12px",
      width: "576px",
      maxWidth: "576px",
      transform: "none"
    });
  });

  it("registers and cleans up viewport listeners", () => {
    const cleanup = initTaskFloatingPanelPositioning();

    assert.strictEqual(typeof global.window.listeners.resize, "function");
    assert.strictEqual(typeof global.window.listeners.scroll, "function");
    assert.strictEqual(typeof domRefs.appMainContent.listeners.scroll, "function");
    assert.strictEqual(typeof cleanup, "function");

    cleanupTaskFloatingPanelPositioning();

    assert.strictEqual(global.window.listeners.resize, undefined);
    assert.strictEqual(global.window.listeners.scroll, undefined);
    assert.strictEqual(domRefs.appMainContent.listeners.scroll, undefined);
  });

  it("cleans up safely when no positioning listeners were initialized", () => {
    cleanupTaskFloatingPanelPositioning();
  });

  it("can reinitialize after direct cleanup", () => {
    const cleanup = initTaskFloatingPanelPositioning();

    cleanup();
    const nextCleanup = initTaskFloatingPanelPositioning();

    assert.notStrictEqual(nextCleanup, cleanup);
    assert.strictEqual(typeof global.window.listeners.resize, "function");
  });
});
