import assert from "assert";
import { afterEach, describe, it } from "mocha";
import {
  buildCreateTaskUrl,
  ensureContextMenu,
  extractUrlFromText,
  findLinkTextInPage,
  getConfiguredNotepadPageUrl,
  handleContextMenuClick,
  openSkedpalCreateTaskOverlayInPage
} from "../src/background/context-menu.js";
import {
  CREATE_TASK_MENU_ID,
  CREATE_TASK_QUICK_MENU_ID,
  CREATE_TASK_MENU_TITLE,
  CREATE_TASK_QUICK_MENU_TITLE,
  ONLINE_NOTEPAD_URL,
  OPEN_NOTEPAD_MENU_ID,
  OPEN_NOTEPAD_MENU_TITLE
} from "../src/constants.js";

describe("background context menu helpers", () => {
  const originalChrome = globalThis.chrome;
  const originalWindow = globalThis.window;
  const originalDocument = globalThis.document;

  afterEach(() => {
    globalThis.chrome = originalChrome;
    globalThis.window = originalWindow;
    globalThis.document = originalDocument;
  });

  it("extracts the first URL from text", () => {
    assert.strictEqual(extractUrlFromText("no url here"), "");
    assert.strictEqual(
      extractUrlFromText("See https://example.com/path for details"),
      "https://example.com/path"
    );
  });

  it("builds a create task URL with a link target", () => {
    const result = buildCreateTaskUrl(
      {
        selectionText: "Read docs",
        linkUrl: "https://example.com/docs",
        pageUrl: "https://example.com"
      },
      "https://extension/pages/index.html",
      "Example Page"
    );
    const url = new URL(result);
    assert.strictEqual(url.searchParams.get("newTask"), "1");
    assert.strictEqual(url.searchParams.get("title"), "Read docs");
    assert.strictEqual(url.searchParams.get("url"), "https://example.com/docs");
  });

  it("prefers link text over the page title when no selection exists", () => {
    const result = buildCreateTaskUrl(
      {
        selectionText: "",
        linkText: "Docs link",
        linkUrl: "https://example.com/docs",
        pageUrl: "https://example.com"
      },
      "https://extension/pages/index.html",
      "Example Home"
    );
    const url = new URL(result);
    assert.strictEqual(url.searchParams.get("title"), "Docs link");
    assert.strictEqual(url.searchParams.get("url"), "https://example.com/docs");
  });

  it("uses the page title when no selection or link text exists", () => {
    const result = buildCreateTaskUrl(
      {
        selectionText: "",
        linkText: "",
        linkUrl: "",
        pageUrl: "https://example.com"
      },
      "https://extension/pages/index.html",
      "Example Home"
    );
    const url = new URL(result);
    assert.strictEqual(url.searchParams.get("title"), "Example Home");
    assert.strictEqual(url.searchParams.get("url"), "https://example.com");
  });

  it("falls back to a URL-based title when no selection exists", () => {
    const result = buildCreateTaskUrl(
      {
        selectionText: "",
        linkUrl: "https://example.com/docs/getting-started",
        pageUrl: "https://example.com"
      },
      "https://extension/pages/index.html",
      ""
    );
    const url = new URL(result);
    assert.strictEqual(url.searchParams.get("title"), "getting-started");
    assert.strictEqual(url.searchParams.get("url"), "https://example.com/docs/getting-started");
  });

  it("falls back to selection URLs when no link target exists", () => {
    const result = buildCreateTaskUrl(
      {
        selectionText: "https://example.com/path",
        pageUrl: "https://example.com"
      },
      "https://extension/pages/index.html"
    );
    const url = new URL(result);
    assert.strictEqual(url.searchParams.get("url"), "https://example.com/path");
  });

  it("uses raw URLs as titles when parsing fails", () => {
    const result = buildCreateTaskUrl(
      {
        selectionText: "",
        linkUrl: "not-a-url",
        pageUrl: ""
      },
      "https://extension/pages/index.html",
      ""
    );
    const url = new URL(result);
    assert.strictEqual(url.searchParams.get("title"), "not-a-url");
  });

  it("omits the url param when no link is available", () => {
    const result = buildCreateTaskUrl(
      {
        selectionText: "",
        linkUrl: "",
        pageUrl: ""
      },
      "https://extension/pages/index.html",
      "Untitled"
    );
    const url = new URL(result);
    assert.strictEqual(url.searchParams.get("title"), "Untitled");
    assert.strictEqual(url.searchParams.get("url"), null);
  });

  it("uses link text when no selection or page title exists", () => {
    const result = buildCreateTaskUrl(
      {
        selectionText: "",
        linkText: "Docs link",
        linkUrl: "https://example.com/docs"
      },
      "https://extension/pages/index.html",
      ""
    );
    const url = new URL(result);
    assert.strictEqual(url.searchParams.get("title"), "Docs link");
  });

  it("finds matching page link text by normalized href", () => {
    const docsLink = {
      href: "https://example.com/docs",
      innerText: "  Docs\nlink  ",
      textContent: "",
      getAttribute: () => ""
    };
    globalThis.document = {
      baseURI: "https://example.com/home",
      querySelectorAll(selector) {
        return selector === "a[href]" ? [docsLink] : [];
      }
    };

    assert.strictEqual(findLinkTextInPage("https://example.com/docs"), "Docs link");
  });

  it("falls back to link aria labels when the matched link has no visible text", () => {
    const iconLink = {
      href: "/docs",
      innerText: "",
      textContent: "",
      getAttribute(name) {
        return name === "aria-label" ? "Open docs" : "";
      }
    };
    globalThis.document = {
      baseURI: "https://example.com/home",
      querySelectorAll(selector) {
        return selector === "a[href]" ? [iconLink] : [];
      }
    };

    assert.strictEqual(findLinkTextInPage("https://example.com/docs"), "Open docs");
  });

  it("falls back to the hostname when the URL has no path", () => {
    const result = buildCreateTaskUrl(
      {
        selectionText: "",
        linkUrl: "https://example.com/",
        pageUrl: ""
      },
      "https://extension/pages/index.html",
      ""
    );
    const url = new URL(result);
    assert.strictEqual(url.searchParams.get("title"), "example.com");
  });

  it("omits the title when no source is available", () => {
    const result = buildCreateTaskUrl(
      {
        selectionText: "",
        linkText: "",
        linkUrl: "",
        pageUrl: ""
      },
      "https://extension/pages/index.html",
      ""
    );
    const url = new URL(result);
    assert.strictEqual(url.searchParams.get("title"), null);
  });

  it("builds a title from the page URL when needed", () => {
    const result = buildCreateTaskUrl(
      {
        selectionText: "",
        linkText: "",
        linkUrl: "",
        pageUrl: "https://example.com/path/"
      },
      "https://extension/pages/index.html",
      ""
    );
    const url = new URL(result);
    assert.strictEqual(url.searchParams.get("title"), "path");
  });

  it("falls back to the raw URL when no hostname or path exists", () => {
    const result = buildCreateTaskUrl(
      {
        selectionText: "",
        linkText: "",
        linkUrl: "data:",
        pageUrl: ""
      },
      "https://extension/pages/index.html",
      ""
    );
    const url = new URL(result);
    assert.strictEqual(url.searchParams.get("title"), "data:");
  });

  it("creates the browser context menu when the API is available", () => {
    const calls = [];
    globalThis.chrome = {
      contextMenus: {
        removeAll(callback) {
          calls.push({ type: "removeAll" });
          callback();
        },
        create(payload) {
          calls.push({ type: "create", payload });
        }
      }
    };

    ensureContextMenu();

    assert.strictEqual(calls[0].type, "removeAll");
    assert.deepStrictEqual(calls[1].payload, {
      id: CREATE_TASK_QUICK_MENU_ID,
      title: CREATE_TASK_QUICK_MENU_TITLE,
      contexts: ["page", "selection", "link"]
    });
    assert.deepStrictEqual(calls[2].payload, {
      id: CREATE_TASK_MENU_ID,
      title: CREATE_TASK_MENU_TITLE,
      contexts: ["page", "selection", "link"]
    });
    assert.deepStrictEqual(calls[3].payload, {
      id: OPEN_NOTEPAD_MENU_ID,
      title: OPEN_NOTEPAD_MENU_TITLE,
      contexts: ["page", "selection", "link"]
    });
  });

  it("skips context menu setup when the API is unavailable", () => {
    globalThis.chrome = {};

    assert.doesNotThrow(() => ensureContextMenu());
  });

  it("opens Online Notepad beside the clicked tab in Chrome split view", async () => {
    const createdTabs = [];
    globalThis.chrome = {
      tabs: {
        create(payload) {
          createdTabs.push(payload);
        }
      }
    };

    await handleContextMenuClick(
      { menuItemId: OPEN_NOTEPAD_MENU_ID },
      { id: 7, windowId: 3, splitViewId: -1 }
    );

    assert.deepStrictEqual(createdTabs, [{
      url: ONLINE_NOTEPAD_URL,
      splitWithTabId: 7,
      windowId: 3
    }]);
  });

  it("uses the configured Notepad page for the context-menu action", async () => {
    const createdTabs = [];
    globalThis.chrome = {
      tabs: {
        create(payload) {
          createdTabs.push(payload);
        }
      }
    };

    await handleContextMenuClick(
      { menuItemId: OPEN_NOTEPAD_MENU_ID },
      { id: 7, windowId: 3, splitViewId: -1 },
      { getSettingsFn: async () => ({ notepadAutoOpenPageUrl: "https://notepad.is/" }) }
    );

    assert.deepStrictEqual(createdTabs, [{
      url: "https://notepad.is/",
      splitWithTabId: 7,
      windowId: 3
    }]);
  });

  it("falls back to Online Notepad when the configured page cannot load", async () => {
    const originalWarn = console.warn;
    console.warn = () => {};
    try {
      assert.strictEqual(
        await getConfiguredNotepadPageUrl(async () => { throw new Error("settings unavailable"); }),
        ONLINE_NOTEPAD_URL
      );
    } finally {
      console.warn = originalWarn;
    }
  });

  it("opens Online Notepad in a regular tab when the clicked tab is already split", async () => {
    const createdTabs = [];
    globalThis.chrome = {
      tabs: {
        create(payload) {
          createdTabs.push(payload);
        }
      }
    };

    await handleContextMenuClick(
      { menuItemId: OPEN_NOTEPAD_MENU_ID },
      { id: 7, windowId: 3, splitViewId: 91 }
    );

    assert.deepStrictEqual(createdTabs, [{ url: ONLINE_NOTEPAD_URL }]);
  });

  it("falls back to a regular Online Notepad tab when Chrome rejects split view", async () => {
    const createdTabs = [];
    const originalWarn = console.warn;
    console.warn = () => {};
    globalThis.chrome = {
      tabs: {
        create(payload) {
          createdTabs.push(payload);
          if (payload.splitWithTabId) {
            throw new Error("Split View is unavailable");
          }
        }
      }
    };
    try {
      await handleContextMenuClick(
        { menuItemId: OPEN_NOTEPAD_MENU_ID },
        { id: 7, windowId: 3, splitViewId: -1 }
      );
    } finally {
      console.warn = originalWarn;
    }

    assert.deepStrictEqual(createdTabs, [
      { url: ONLINE_NOTEPAD_URL, splitWithTabId: 7, windowId: 3 },
      { url: ONLINE_NOTEPAD_URL }
    ]);
  });

  it("opens the overlay from the context menu when injection succeeds", async () => {
    const createdTabs = [];
    const scripts = [];
    globalThis.chrome = {
      runtime: {
        getURL: (path) => `https://extension/${path}`
      },
      scripting: {
        async executeScript(payload) {
          scripts.push(payload);
          return scripts.length === 2 ? [{ result: true }] : [];
        }
      },
      tabs: {
        create(payload) {
          createdTabs.push(payload);
        }
      }
    };

    await handleContextMenuClick(
      { menuItemId: CREATE_TASK_MENU_ID, selectionText: "Read", pageUrl: "https://example.com" },
      { id: 7, title: "Example" }
    );

    assert.strictEqual(scripts.length, 2);
    assert.deepStrictEqual(scripts[0].target, { tabId: 7 });
    assert.strictEqual(createdTabs.length, 0);
  });

  it("injects a page lookup so link context-menu tasks use the clicked anchor text", async () => {
    const createdTabs = [];
    const openedUrls = [];
    globalThis.chrome = {
      runtime: {
        getURL: (path) => `https://extension/${path}`
      },
      scripting: {
        async executeScript(payload) {
          if (payload.func?.name === "findLinkTextInPage") {
            globalThis.document = {
              baseURI: "https://example.com/merge_requests",
              querySelectorAll(selector) {
                return selector === "a[href]"
                  ? [
                    {
                      href: "https://example.com/team/project/-/merge_requests/18290",
                      innerText: "ITSI-39376: Implement Cause iQ Usage Dashboard",
                      textContent: "",
                      getAttribute: () => ""
                    }
                  ]
                  : [];
              }
            };
            return [{ result: payload.func(...payload.args) }];
          }
          if (payload.func?.name === "openSkedpalCreateTaskOverlayInPage") {
            openedUrls.push(payload.args[0]);
            return [{ result: true }];
          }
          return [];
        }
      },
      tabs: {
        create(payload) {
          createdTabs.push(payload);
        }
      }
    };

    await handleContextMenuClick(
      {
        menuItemId: CREATE_TASK_MENU_ID,
        linkUrl: "https://example.com/team/project/-/merge_requests/18290",
        pageUrl: "https://example.com"
      },
      { id: 7, title: "Example Page" }
    );

    assert.strictEqual(createdTabs.length, 0);
    assert.strictEqual(openedUrls.length, 1);
    const url = new URL(openedUrls[0]);
    assert.strictEqual(
      url.searchParams.get("title"),
      "ITSI-39376: Implement Cause iQ Usage Dashboard"
    );
    assert.strictEqual(
      url.searchParams.get("url"),
      "https://example.com/team/project/-/merge_requests/18290"
    );
  });

  it("runs the injected overlay opener defensively", () => {
    globalThis.window = {};
    assert.strictEqual(openSkedpalCreateTaskOverlayInPage("https://extension/page"), false);

    let openedUrl = "";
    globalThis.window = {
      skedpalCreateTaskOverlayOpen(url) {
        openedUrl = url;
        return true;
      }
    };

    assert.strictEqual(openSkedpalCreateTaskOverlayInPage("https://extension/page"), true);
    assert.strictEqual(openedUrl, "https://extension/page");
  });

  it("quick creates a task without opening the overlay", async () => {
    const scripts = [];
    const notifications = [];
    const quickPayloads = [];
    globalThis.chrome = {
      runtime: {
        getURL: (path) => `https://extension/${path}`
      },
      notifications: {
        create(payload) {
          notifications.push(payload);
        }
      },
      scripting: {
        async executeScript(payload) {
          scripts.push(payload);
          return [];
        }
      },
      tabs: {
        create() {
          throw new Error("quick create should not open a tab");
        }
      }
    };

    await handleContextMenuClick(
      {
        menuItemId: CREATE_TASK_QUICK_MENU_ID,
        selectionText: "Read the docs",
        pageUrl: "https://example.com/docs"
      },
      { id: 7, title: "Example Page" },
      {
        quickCreateTaskFn: async (payload) => {
          quickPayloads.push(payload);
          return { title: payload.title };
        }
      }
    );

    assert.deepStrictEqual(quickPayloads, [
      { title: "Read the docs", link: "https://example.com/docs" }
    ]);
    assert.strictEqual(scripts.length, 0);
    assert.strictEqual(notifications.length, 1);
    assert.strictEqual(notifications[0].title, "Task created");
    assert.strictEqual(notifications[0].message, "Read the docs");
  });

  it("quick create resolves clicked link text before saving", async () => {
    const quickPayloads = [];
    globalThis.chrome = {
      runtime: {
        getURL: (path) => `https://extension/${path}`
      },
      scripting: {
        async executeScript(payload) {
          if (payload.func?.name === "findLinkTextInPage") {
            return [{ result: "MR title" }];
          }
          return [];
        }
      }
    };

    await handleContextMenuClick(
      {
        menuItemId: CREATE_TASK_QUICK_MENU_ID,
        linkUrl: "https://example.com/team/project/-/merge_requests/18290",
        pageUrl: "https://example.com"
      },
      { id: 7, title: "Example Page" },
      {
        quickCreateTaskFn: async (payload) => {
          quickPayloads.push(payload);
          return { title: payload.title };
        }
      }
    );

    assert.deepStrictEqual(quickPayloads, [
      {
        title: "MR title",
        link: "https://example.com/team/project/-/merge_requests/18290"
      }
    ]);
  });

  it("logs quick create failures without opening the modal", async () => {
    let warned = false;
    const originalWarn = console.warn;
    console.warn = () => {
      warned = true;
    };
    globalThis.chrome = {
      runtime: {
        getURL: (path) => `https://extension/${path}`
      }
    };
    try {
      await handleContextMenuClick(
        { menuItemId: CREATE_TASK_QUICK_MENU_ID, pageUrl: "https://example.com/page" },
        { id: 7, title: "Example Page" },
        {
          quickCreateTaskFn: async () => {
            throw new Error("save failed");
          }
        }
      );
    } finally {
      console.warn = originalWarn;
    }

    assert.strictEqual(warned, true);
  });

  it("falls back to a new tab when overlay injection is unavailable", async () => {
    const createdTabs = [];
    globalThis.chrome = {
      runtime: {
        getURL: (path) => `https://extension/${path}`
      },
      tabs: {
        create(payload) {
          createdTabs.push(payload);
        }
      }
    };

    await handleContextMenuClick(
      { menuItemId: CREATE_TASK_MENU_ID, linkUrl: "https://example.com/docs" },
      {}
    );

    assert.strictEqual(createdTabs.length, 1);
    const url = new URL(createdTabs[0].url);
    assert.strictEqual(url.searchParams.get("url"), "https://example.com/docs");
  });

  it("falls back to a new tab when overlay injection returns false", async () => {
    const createdTabs = [];
    globalThis.chrome = {
      runtime: {
        getURL: (path) => `https://extension/${path}`
      },
      scripting: {
        async executeScript() {
          return [{ result: false }];
        }
      },
      tabs: {
        get(_tabId, callback) {
          callback({ title: "Fetched title" });
        },
        create(payload) {
          createdTabs.push(payload);
        }
      }
    };

    await handleContextMenuClick(
      { menuItemId: CREATE_TASK_MENU_ID, tabId: 9, pageUrl: "https://example.com/page" },
      {}
    );

    assert.strictEqual(createdTabs.length, 1);
    const url = new URL(createdTabs[0].url);
    assert.strictEqual(url.searchParams.get("title"), "Fetched title");
  });

  it("falls back to a new tab when overlay injection throws", async () => {
    const createdTabs = [];
    const originalConsoleWarn = console.warn;
    const warnings = [];
    globalThis.chrome = {
      runtime: {
        getURL: (path) => `https://extension/${path}`
      },
      scripting: {
        async executeScript() {
          throw new Error("inject failed");
        }
      },
      tabs: {
        create(payload) {
          createdTabs.push(payload);
        }
      }
    };

    console.warn = (...args) => {
      warnings.push(args);
    };
    try {
      await handleContextMenuClick(
        { menuItemId: CREATE_TASK_MENU_ID, tabId: 9, pageUrl: "https://example.com/page" },
        {}
      );
    } finally {
      console.warn = originalConsoleWarn;
    }

    assert.strictEqual(createdTabs.length, 1);
    assert.strictEqual(warnings.length, 1);
    assert.strictEqual(warnings[0][0], "Failed to open create task overlay.");
  });

  it("uses the page URL title when tab title lookup is unavailable", async () => {
    const createdTabs = [];
    globalThis.chrome = {
      runtime: {
        getURL: (path) => `https://extension/${path}`
      },
      tabs: {
        create(payload) {
          createdTabs.push(payload);
        }
      }
    };

    await handleContextMenuClick(
      { menuItemId: CREATE_TASK_MENU_ID, tabId: 9, pageUrl: "https://example.com/page" },
      {}
    );

    const url = new URL(createdTabs[0].url);
    assert.strictEqual(url.searchParams.get("title"), "page");
  });

  it("ignores unrelated context menu items", async () => {
    let opened = false;
    globalThis.chrome = {
      tabs: {
        create() {
          opened = true;
        }
      }
    };

    await handleContextMenuClick({ menuItemId: "other" }, {});

    assert.strictEqual(opened, false);
  });
});
