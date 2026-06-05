import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";

class FakeClassList {
  constructor(initial = "") {
    this.values = new Set(String(initial).split(/\s+/).filter(Boolean));
  }

  add(...names) {
    names.forEach((name) => this.values.add(name));
  }

  remove(...names) {
    names.forEach((name) => this.values.delete(name));
  }

  toggle(name, force) {
    if (force === undefined) {
      if (this.values.has(name)) {
        this.values.delete(name);
        return false;
      }
      this.values.add(name);
      return true;
    }
    if (force) {
      this.values.add(name);
      return true;
    }
    this.values.delete(name);
    return false;
  }

  contains(name) {
    return this.values.has(name);
  }

  toString() {
    return [...this.values].join(" ");
  }
}

function dataKeyFromAttr(name) {
  return name
    .slice(5)
    .split("-")
    .map((part, index) => (index === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1)))
    .join("");
}

function findByTestId(root, testId) {
  if (!root) {return null;}
  if (root.attributes?.["data-test-skedpal"] === testId) {return root;}
  for (const child of root.children || []) {
    const found = findByTestId(child, testId);
    if (found) {return found;}
  }
  return null;
}

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.parentElement = null;
    this.attributes = {};
    this.dataset = {};
    this.listeners = {};
    this.style = {};
    this._className = "";
    this.classList = new FakeClassList();
    this.textContent = "";
    this.innerHTML = "";
    this.value = "";
    this.disabled = false;
    this.hidden = false;
    this.scrollTop = 0;
    this.scrollHeight = 0;
    this.rows = 0;
  }

  get className() {
    return this._className;
  }

  set className(value) {
    this._className = String(value || "");
    this.classList = new FakeClassList(this._className);
  }

  appendChild(child) {
    child.parentElement = this;
    this.children.push(child);
    this.scrollHeight = this.children.length;
    return child;
  }

  setAttribute(name, value) {
    const stringValue = String(value);
    this.attributes[name] = stringValue;
    if (name.startsWith("data-")) {
      this.dataset[dataKeyFromAttr(name)] = stringValue;
    }
  }

  getAttribute(name) {
    return this.attributes[name];
  }

  addEventListener(type, handler) {
    this.listeners[type] = handler;
  }

  removeEventListener(type, handler) {
    if (this.listeners[type] === handler) {
      delete this.listeners[type];
    }
  }

  closest(selector) {
    let node = this;
    while (node) {
      if (
        selector === "[data-test-skedpal='codex-chatbot-close']" &&
        node.attributes?.["data-test-skedpal"] === "codex-chatbot-close"
      ) {
        return node;
      }
      node = node.parentElement;
    }
    return null;
  }

  focus() {
    global.document.activeElement = this;
  }

  remove() {
    const siblings = this.parentElement?.children || [];
    const index = siblings.indexOf(this);
    if (index >= 0) {
      siblings.splice(index, 1);
    }
    this.parentElement = null;
  }
}

class FakeDocument {
  constructor() {
    this.body = new FakeElement("body");
    this.activeElement = null;
    this.listeners = {};
  }

  createElement(tagName) {
    return new FakeElement(tagName);
  }

  getElementById(id) {
    return this.body.children.find((child) => child.id === id) || null;
  }

  querySelectorAll() {
    return [];
  }

  querySelector() {
    return null;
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

const originalDocument = global.document;
const originalWindow = global.window;
const originalFetch = global.fetch;
const originalHTMLElement = global.HTMLElement;
const originalChrome = global.chrome;
const originalConsoleError = console.error;

function installDom() {
  const fakeDocument = new FakeDocument();
  global.document = fakeDocument;
  global.window = {
    clearTimeout: global.clearTimeout,
    prompt: () => "",
    setTimeout: global.setTimeout
  };
  global.HTMLElement = FakeElement;
  return fakeDocument;
}

async function flushAsync() {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

async function waitForCondition(predicate) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    await flushAsync();
    if (predicate()) {return;}
  }
}

describe("codex chatbot", () => {
  beforeEach(() => {
    installDom();
    console.error = () => {};
  });

  afterEach(() => {
    global.document = originalDocument;
    global.window = originalWindow;
    global.fetch = originalFetch;
    global.HTMLElement = originalHTMLElement;
    global.chrome = originalChrome;
    console.error = originalConsoleError;
  });

  it("builds a Codex CLI prompt with recent history and SkedPal context", async () => {
    const { buildCodexChatMessages, buildCodexChatPrompt } = await import("../src/ui/codex-chatbot.js?messages=1");
    const messages = buildCodexChatMessages({
      prompt: "What should I do next?",
      history: [
        { role: "user", content: "older" },
        { role: "assistant", content: "older reply" },
        { role: "user", content: "recent" }
      ],
      tasks: [
        {
          id: "task-plan",
          title: "Plan project",
          section: "section-work",
          subsection: "sub-admin",
          completed: false,
          deadline: "2026-06-05T07:00:00.000Z",
          startFrom: "2026-06-04T07:00:00.000Z",
          scheduleStatus: "scheduled",
          subtaskParentId: "task-parent"
        },
        {
          id: "task-repeat",
          title: "Medication",
          section: "section-work",
          completed: false,
          repeat: {
            type: "custom",
            unit: "week",
            interval: 2,
            weeklyDays: [1, 3],
            end: { type: "after", count: 4 }
          }
        },
        {
          id: "task-monthly",
          title: "Budget",
          section: "section-work",
          completed: false,
          repeat: {
            type: "custom",
            unit: "month",
            interval: 1,
            end: { type: "never" }
          }
        },
        { title: "Done task", completed: true }
      ],
      settings: {
        defaultTimeMapId: "tm-default",
        sections: [{ id: "section-work", name: "Work" }],
        subsections: {
          "section-work": [
            {
              id: "sub-admin",
              name: "Admin",
              parentId: "",
              template: {
                durationMin: 15,
                minBlockMin: 5,
                priority: 4,
                timeMapIds: ["tm-admin"]
              }
            }
          ]
        }
      },
      timeMaps: [
        { id: "tm-admin", name: "Admin Map" },
        { id: "tm-default", name: "Default Map" }
      ]
    });

    assert.strictEqual(messages[0].role, "system");
    assert.ok(messages[0].content.includes("<skedpal-actions>"));
    assert.ok(messages[1].content.includes("id=task-plan"));
    assert.ok(messages[1].content.includes("subsection=Admin(sub-admin)"));
    assert.ok(messages[1].content.includes("Default TimeMap: Default Map(tm-default)"));
    assert.ok(messages[1].content.includes("templateTimeMapIds=Admin Map(tm-admin)"));
    assert.ok(messages[1].content.includes("templateDurationMin=15"));
    assert.ok(messages[1].content.includes("repeat=none"));
    assert.ok(messages[1].content.includes('"unit":"week"'));
    assert.ok(messages[1].content.includes('"weeklyDays":[1,3]'));
    assert.ok(messages[1].content.includes('"unit":"month"'));
    assert.ok(messages[1].content.includes("deadline=2026-06-05T07:00:00.000Z"));
    assert.ok(messages[1].content.includes("parentTask=task-parent"));
    assert.ok(messages[0].content.includes("repeatText"));
    assert.ok(messages[0].content.includes("timeMapId/timeMapIds"));
    assert.ok(messages.some((message) => message.content === "recent"));
    assert.deepStrictEqual(messages.at(-1), {
      role: "user",
      content: "What should I do next?"
    });

    const codexPrompt = buildCodexChatPrompt({
      prompt: "What should I do next?",
      tasks: [{ id: "task-plan", title: "Plan project", section: "section-work", completed: false }],
      settings: { sections: [{ id: "section-work", name: "Work" }], subsections: {} }
    });
    assert.ok(codexPrompt.includes("SYSTEM:"));
    assert.ok(codexPrompt.includes("Active tasks:"));
    assert.ok(codexPrompt.includes("title=Plan project"));
  });

  it("builds fallback context for sparse inputs", async () => {
    const { buildCodexChatMessages } = await import("../src/ui/codex-chatbot.js?sparse=1");
    const messages = buildCodexChatMessages({
      prompt: null,
      history: "not-history",
      tasks: "not-tasks",
      settings: {}
    });

    assert.ok(messages[1].content.includes("Sections and subsections:\n- none"));
    assert.ok(messages[1].content.includes("Active tasks:\n- none"));
    assert.deepStrictEqual(messages.at(-1), { role: "user", content: "" });
  });

  it("formats unnamed sections and subsections without dropping valid ids", async () => {
    const { buildCodexChatMessages } = await import("../src/ui/codex-chatbot.js?unnamed=1");
    const messages = buildCodexChatMessages({
      prompt: "Where is this?",
      history: [{ role: "", content: "ignored" }, { role: "user", content: 42 }],
      tasks: [
        {
          id: "",
          title: "Unfiled thing",
          section: "section-unnamed",
          subsection: "sub-unnamed",
          priority: 0,
          durationMin: 0
        }
      ],
      settings: {
        sections: [{ name: "Missing id" }, { id: "section-unnamed" }],
        subsections: {
          "section-unnamed": [{ id: "sub-unnamed" }, null]
        }
      }
    });

    assert.ok(messages[1].content.includes("section id=section-unnamed; name=section-unnamed"));
    assert.ok(messages[1].content.includes("subsection id=sub-unnamed; name=sub-unnamed; parent=none"));
    assert.ok(messages[1].content.includes("id=missing"));
    assert.ok(messages[1].content.includes("priority=unset"));
    assert.strictEqual(messages.some((message) => message.content === 42), false);
  });


  it("applies structured Codex action responses and appends the summary", async () => {
    global.chrome = {
      runtime: {
        sendMessage(_message, callback) {
          callback({
            ok: true,
            text:
              'I put it in Maintenance.\n<skedpal-actions>[{"type":"create_task","title":"Restart phone","sectionId":"section-personal-default"}]</skedpal-actions>'
          });
        }
      }
    };
    const { requestCodexChatReply } = await import("../src/ui/codex-chatbot.js?actionreply=1");
    const savedTasks = [];
    const reply = await requestCodexChatReply("add restart phone", {
      history: [],
      tasks: [],
      settings: {
        sections: [{ id: "section-personal-default", name: "Personal" }],
        subsections: { "section-personal-default": [] }
      },
      saveTaskFn: async (task) => savedTasks.push(task),
      saveSettingsFn: async () => {},
      loadTasksFn: async () => {}
    });

    assert.strictEqual(savedTasks.length, 1);
    assert.ok(reply.includes("I put it in Maintenance."));
    assert.ok(reply.includes("Applied: Created task"));
    assert.strictEqual(reply.includes("<skedpal-actions>"), false);
  });

  it("opens, sends a prompt, renders the reply, and cleans up", async () => {
    const fakeDocument = installDom();
    const sentMessages = [];
    global.chrome = {
      runtime: {
        sendMessage(message, callback) {
          sentMessages.push(message);
          callback({ ok: true, text: "Start with the highest-priority task." });
        }
      }
    };

    const { initCodexChatbot } = await import("../src/ui/codex-chatbot.js?widget=1");
    const { state } = await import("../src/ui/state/page-state.js");
    state.settingsCache = { ...(state.settingsCache || {}) };
    const cleanup = initCodexChatbot();
    const root = findByTestId(fakeDocument.body, "codex-chatbot-root");
    const toggle = findByTestId(root, "codex-chatbot-toggle");
    const panel = findByTestId(root, "codex-chatbot-panel");
    const input = findByTestId(root, "codex-chatbot-input");
    const form = findByTestId(root, "codex-chatbot-form");
    const messages = findByTestId(root, "codex-chatbot-messages");

    assert.ok(panel.classList.contains("hidden"));
    assert.strictEqual(panel.hidden, true);
    toggle.listeners.click();
    assert.strictEqual(panel.classList.contains("hidden"), false);
    assert.strictEqual(panel.hidden, false);
    assert.strictEqual(fakeDocument.activeElement, input);

    input.value = "What next?";
    form.listeners.submit({ preventDefault: () => {} });
    await waitForCondition(() => messages.children.length === 2);

    assert.strictEqual(sentMessages.length, 1);
    assert.strictEqual(sentMessages[0].type, "codex-chat");
    assert.ok(sentMessages[0].prompt.includes("USER:\nWhat next?"));
    assert.strictEqual(messages.children.length, 2);
    assert.strictEqual(messages.children[1].children[1].textContent, "Start with the highest-priority task.");

    cleanup();
    assert.strictEqual(fakeDocument.body.children.length, 0);
    assert.strictEqual(toggle.listeners.click, undefined);
  });

  it("shows validation and API-key errors", async () => {
    const fakeDocument = installDom();
    const { initCodexChatbot } = await import("../src/ui/codex-chatbot.js?errors=1");
    const cleanup = initCodexChatbot();
    const root = findByTestId(fakeDocument.body, "codex-chatbot-root");
    const form = findByTestId(root, "codex-chatbot-form");
    const input = findByTestId(root, "codex-chatbot-input");
    const status = findByTestId(root, "codex-chatbot-status");

    input.value = "   ";
    form.listeners.submit({ preventDefault: () => {} });
    assert.strictEqual(status.textContent, "Ask a question first.");

    input.value = "Can you help?";
    form.listeners.submit({ preventDefault: () => {} });
    await waitForCondition(() => status.textContent !== "Thinking...");
    assert.strictEqual(status.textContent, "Chrome runtime is not available.");

    cleanup();
  });

  it("closes from the header button and sends from Enter without sending on Shift Enter", async () => {
    const fakeDocument = installDom();
    const sentMessages = [];
    global.chrome = {
      runtime: {
        sendMessage(message, callback) {
          sentMessages.push(message);
          callback({ ok: true, text: "" });
        }
      }
    };
    const { initCodexChatbot } = await import("../src/ui/codex-chatbot.js?keyboard=1");
    const cleanup = initCodexChatbot();
    const root = findByTestId(fakeDocument.body, "codex-chatbot-root");
    const toggle = findByTestId(root, "codex-chatbot-toggle");
    const close = findByTestId(root, "codex-chatbot-close");
    const panel = findByTestId(root, "codex-chatbot-panel");
    const input = findByTestId(root, "codex-chatbot-input");
    const messages = findByTestId(root, "codex-chatbot-messages");

    toggle.listeners.click();
    root.listeners.pointerdown({
      target: root,
      preventDefault: () => {
        throw new Error("Non-close pointerdown should not prevent default");
      },
      stopPropagation: () => {
        throw new Error("Non-close pointerdown should not stop propagation");
      }
    });
    assert.strictEqual(panel.hidden, false);

    root.listeners.click({
      target: root,
      preventDefault: () => {
        throw new Error("Non-close click should not prevent default");
      },
      stopPropagation: () => {
        throw new Error("Non-close click should not stop propagation");
      }
    });
    assert.strictEqual(panel.hidden, false);

    fakeDocument.listeners.keydown({
      key: "Enter",
      preventDefault: () => {
        throw new Error("Non-Escape key should not prevent default");
      }
    });
    assert.strictEqual(panel.hidden, false);

    close.listeners.click();
    assert.strictEqual(panel.classList.contains("hidden"), true);
    assert.strictEqual(panel.hidden, true);

    fakeDocument.listeners.keydown({
      key: "Escape",
      preventDefault: () => {
        throw new Error("Escape on closed panel should not prevent default");
      }
    });
    assert.strictEqual(panel.hidden, true);

    toggle.listeners.click();
    root.listeners.pointerdown({
      target: close,
      preventDefault: () => {},
      stopPropagation: () => {}
    });
    assert.strictEqual(panel.classList.contains("hidden"), true);
    assert.strictEqual(panel.hidden, true);

    toggle.listeners.click();
    root.listeners.click({
      target: close,
      preventDefault: () => {}
    });
    assert.strictEqual(panel.classList.contains("hidden"), true);
    assert.strictEqual(panel.hidden, true);

    toggle.listeners.click();
    input.listeners.keydown({
      key: "Escape",
      shiftKey: false,
      preventDefault: () => {}
    });
    assert.strictEqual(panel.classList.contains("hidden"), true);
    assert.strictEqual(panel.hidden, true);

    toggle.listeners.click();
    fakeDocument.listeners.keydown({
      key: "Escape",
      preventDefault: () => {}
    });
    assert.strictEqual(panel.hidden, true);

    input.value = "First line";
    input.listeners.keydown({
      key: "Enter",
      shiftKey: true,
      preventDefault: () => {
        throw new Error("Shift Enter should not submit");
      }
    });
    assert.strictEqual(sentMessages.length, 0);

    input.listeners.keydown({
      key: "Enter",
      shiftKey: false,
      preventDefault: () => {}
    });
    await waitForCondition(() => messages.children.length === 2);
    assert.strictEqual(sentMessages.length, 1);
    assert.strictEqual(messages.children[1].children[1].textContent, "No response.");

    cleanup();
  });

  it("shows Codex CLI failures in the chat status", async () => {
    const fakeDocument = installDom();
    global.chrome = {
      runtime: {
        sendMessage(_message, callback) {
          callback({ ok: false, error: "Could not connect to Codex chat helper." });
        }
      }
    };
    const { initCodexChatbot } = await import("../src/ui/codex-chatbot.js?apierror=1");
    const cleanup = initCodexChatbot();
    const root = findByTestId(fakeDocument.body, "codex-chatbot-root");
    const form = findByTestId(root, "codex-chatbot-form");
    const input = findByTestId(root, "codex-chatbot-input");
    const status = findByTestId(root, "codex-chatbot-status");

    input.value = "Will this fail?";
    form.listeners.submit({ preventDefault: () => {} });
    await waitForCondition(() => status.textContent.includes("Codex chat helper"));

    assert.ok(status.textContent.includes("Could not connect to Codex chat helper."));
    cleanup();
  });

  it("returns a clear error when the Codex CLI background response is missing", async () => {
    global.chrome = {
      runtime: {
        lastError: { message: "The message port closed." },
        sendMessage(_message, callback) {
          callback();
        }
      }
    };
    const { requestCodexCliChat } = await import("../src/ui/codex-cli-client.js?missing=1");
    assert.deepStrictEqual(
      await requestCodexCliChat("hello"),
      { ok: false, error: "The message port closed." }
    );
  });

  it("uses a fallback Codex chat error when background omits one", async () => {
    global.chrome = {
      runtime: {
        sendMessage(_message, callback) {
          callback({ ok: false });
        }
      }
    };
    const { requestCodexChatReply } = await import("../src/ui/codex-chatbot.js?fallbackerror=1");

    await assert.rejects(
      () => requestCodexChatReply("hello", { history: [], tasks: [], settings: {} }),
      /Codex chat failed\./
    );
  });

  it("replaces an existing widget and no-ops when the document has no body", async () => {
    const fakeDocument = installDom();
    const { initCodexChatbot } = await import("../src/ui/codex-chatbot.js?init=1");
    const cleanupFirst = initCodexChatbot();
    assert.strictEqual(fakeDocument.body.children.length, 1);
    const cleanupSecond = initCodexChatbot();
    assert.strictEqual(fakeDocument.body.children.length, 1);

    cleanupFirst();
    assert.strictEqual(fakeDocument.body.children.length, 1);
    cleanupSecond();
    assert.strictEqual(fakeDocument.body.children.length, 0);

    global.document = {};
    const cleanupNoBody = initCodexChatbot();
    assert.doesNotThrow(() => cleanupNoBody());
  });
});
