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
      const dataAttr = selector.match(/^\[data-([a-z0-9-]+)\]$/)?.[1];
      if (dataAttr && node.attributes?.[`data-${dataAttr}`] !== undefined) {
        return node;
      }
      const testId = selector.match(/\[data-test-skedpal='([^']+)'\]/)?.[1];
      if (testId && node.attributes?.["data-test-skedpal"] === testId) {
        return node;
      }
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

  replaceChildren(...children) {
    this.children = [];
    children.forEach((child) => this.appendChild(child));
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
const originalFileReader = global.FileReader;
const originalNavigator = global.navigator;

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

function restoreWindowForLaterTests() {
  global.window = originalWindow;
  if (global.window && typeof global.window.setTimeout !== "function") {
    global.window.setTimeout = global.setTimeout;
  }
  if (global.window && typeof global.window.clearTimeout !== "function") {
    global.window.clearTimeout = global.clearTimeout;
  }
}

describe("codex chatbot", () => {
  beforeEach(() => {
    installDom();
    console.error = () => {};
  });

  afterEach(() => {
    global.document = originalDocument;
    restoreWindowForLaterTests();
    global.fetch = originalFetch;
    global.HTMLElement = originalHTMLElement;
    global.chrome = originalChrome;
    global.FileReader = originalFileReader;
    Object.defineProperty(global, "navigator", { value: originalNavigator, configurable: true });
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
          priority: 4,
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
    assert.ok(messages[0].content.includes("<skedpal-searches>"));
    assert.ok(messages[0].content.includes("<skedpal-queries>"));
    assert.ok(messages[0].content.includes("completedAt"));
    assert.ok(messages[0].content.includes("internal 5=P1 highest"));
    assert.ok(messages[0].content.includes("Set action priority with the internal number"));
    assert.ok(messages[1].content.includes("Priority scale: internal 5=P1 highest"));
    assert.ok(messages[1].content.includes("Initial task context: showing 3 prioritized active tasks"));
    assert.ok(messages[1].content.includes("id=task-plan"));
    assert.ok(messages[1].content.includes("subsection=Admin(sub-admin)"));
    assert.ok(messages[1].content.includes("priority=P2(internal=4)"));
    assert.ok(messages[1].content.includes("Default TimeMap: Default Map(tm-default)"));
    assert.ok(messages[1].content.includes("subsectionCount=1"));
    assert.ok(messages[1].content.includes("Exact subsection ids/templates are available through in-app search."));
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

  it("limits initial task context and prioritizes prompt-referenced subsections", async () => {
    const { buildCodexChatMessages } = await import("../src/ui/codex-chatbot.js?referenced-subsection=1");
    const fillerTasks = Array.from({ length: 55 }, (_unused, index) => ({
      id: `filler-${index}`,
      title: `Filler task ${index}`,
      section: "section-personal",
      subsection: "sub-other",
      completed: false
    }));
    const messages = buildCodexChatMessages({
      prompt: "Move the tasks under Home tasks into child subsections",
      tasks: [
        ...fillerTasks,
        {
          id: "home-direct-1",
          title: "Clean table",
          section: "section-personal",
          subsection: "sub-home",
          completed: false
        },
        {
          id: "home-direct-2",
          title: "Refill supplies",
          section: "section-personal",
          subsection: "sub-home",
          completed: false
        }
      ],
      settings: {
        sections: [{ id: "section-personal", name: "Personal" }],
        subsections: {
          "section-personal": [
            { id: "sub-other", name: "Other" },
            { id: "sub-home", name: "Home tasks" }
          ]
        }
      }
    });

    assert.ok(messages[1].content.includes("Active task count: 57"));
    assert.ok(messages[1].content.includes("Initial task context: showing 50 prioritized active tasks"));
    assert.ok(messages[1].content.includes("id=home-direct-1"));
    assert.ok(messages[1].content.includes("id=home-direct-2"));
    assert.strictEqual(messages[1].content.includes("id=filler-54"), false);
    assert.ok(messages[1].content.indexOf("id=home-direct-1") < messages[1].content.indexOf("id=filler-0"));
    assert.ok(messages[1].content.includes("Preloaded in-app search results for likely matches:"));
    assert.ok(messages[1].content.includes('Search 1: "Home tasks"'));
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

  it("builds prompt context from cached state when options omit caches", async () => {
    const { buildCodexChatMessages, buildCodexChatPrompt } = await import("../src/ui/codex-chatbot.js?state-defaults=1");
    const { state } = await import("../src/ui/state/page-state.js");
    state.tasksCache = [{ id: "cached-task", title: "Cached task", completed: false }];
    state.settingsCache = { sections: [], subsections: {} };
    state.tasksTimeMapsCache = [];

    const messages = buildCodexChatMessages({ prompt: "cached" });
    const prompt = buildCodexChatPrompt({ prompt: "cached" });

    assert.ok(messages[1].content.includes("id=cached-task"));
    assert.ok(prompt.includes("title=Cached task"));
  });

  it("adds action-first guidance only for obvious edit prompts", async () => {
    const { buildCodexChatMessages } = await import("../src/ui/codex-chatbot.js?action-first=1");
    const editMessages = buildCodexChatMessages({ prompt: "Add task to restart phone every 7 days", history: [], tasks: [], settings: {} });
    const questionMessages = buildCodexChatMessages({ prompt: "What should I do next?", history: [], tasks: [], settings: {} });

    assert.ok(editMessages[0].content.includes("This looks like an edit request"));
    assert.strictEqual(questionMessages[0].content.includes("This looks like an edit request"), false);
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
    assert.ok(messages[1].content.includes("subsectionCount=1"));
    assert.ok(messages[1].content.includes("id=missing"));
    assert.ok(messages[1].content.includes("priority=unset"));
    assert.strictEqual(messages.some((message) => message.content === 42), false);
  });


  it("queues structured Codex action responses until confirmation", async () => {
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
    const {
      confirmPendingCodexChatActions,
      hasPendingCodexActionConfirmation,
      requestCodexChatReply
    } = await import("../src/ui/codex-chatbot.js?actionreply=1");
    const savedTasks = [];
    const deletedTaskIds = [];
    const banner = new FakeElement("div");
    const message = new FakeElement("div");
    const undoButton = new FakeElement("button");
    const closeButton = new FakeElement("button");
    banner.id = "notification-banner";
    message.id = "notification-message";
    undoButton.id = "notification-undo";
    closeButton.id = "notification-close";
    banner.className = "hidden";
    [banner, message, undoButton, closeButton].forEach((node) => global.document.body.appendChild(node));
    const reply = await requestCodexChatReply("add restart phone", {
      history: [],
      tasks: [],
      settings: {
        sections: [{ id: "section-personal-default", name: "Personal" }],
        subsections: { "section-personal-default": [] }
      },
      saveTaskFn: async (task) => savedTasks.push(task),
      saveSettingsFn: async () => {},
      deleteTaskFn: async (taskId) => deletedTaskIds.push(taskId),
      loadTasksFn: async () => {}
    });

    assert.strictEqual(savedTasks.length, 0);
    assert.strictEqual(hasPendingCodexActionConfirmation(), true);
    assert.ok(reply.includes("I put it in Maintenance."));
    assert.ok(reply.includes("**Nothing has changed yet.**"));
    assert.ok(reply.includes('Create task "Restart phone"'));
    assert.ok(reply.includes("repeat: not specified"));
    assert.strictEqual(reply.includes("<skedpal-actions>"), false);
    assert.strictEqual(banner.classList.contains("hidden"), true);

    const confirmReply = await confirmPendingCodexChatActions();
    assert.strictEqual(savedTasks.length, 1);
    assert.ok(confirmReply.includes("Confirmed Codex changes."));
    assert.ok(confirmReply.includes("Applied: Created task"));
    assert.strictEqual(banner.classList.contains("hidden"), false);
    assert.strictEqual(message.textContent, "Codex changes applied.");
    assert.strictEqual(undoButton.classList.contains("hidden"), false);

    const undoReply = await requestCodexChatReply("/undo", {
      history: [],
      tasks: [],
      settings: {
        sections: [{ id: "section-personal-default", name: "Personal" }],
        subsections: { "section-personal-default": [] }
      },
      saveTaskFn: async (task) => savedTasks.push(task),
      saveSettingsFn: async () => {},
      deleteTaskFn: async (taskId) => deletedTaskIds.push(taskId),
      loadTasksFn: async () => {}
    });
    assert.ok(undoReply.includes("Undone last Codex changes."));
    assert.deepStrictEqual(deletedTaskIds, [savedTasks[0].id]);
  });

  it("expands a saved chat skill before sending to Codex", async () => {
    const sentMessages = [];
    global.chrome = {
      runtime: {
        sendMessage(message, callback) {
          sentMessages.push(message);
          callback({ ok: true, text: "standup notes" });
        }
      }
    };
    const { requestCodexChatReply } = await import("../src/ui/codex-chatbot.js?skill-reply=1");
    const reply = await requestCodexChatReply("$ daily-standup include blockers", {
      chatSkills: [{
        id: "skill-1",
        name: "Daily standup",
        trigger: "daily-standup",
        instructions: "Create Yesterday, Today, and Blockers."
      }],
      history: [],
      tasks: [],
      settings: {},
      timeMaps: []
    });

    assert.strictEqual(reply, "standup notes");
    assert.strictEqual(sentMessages.length, 1);
    assert.ok(sentMessages[0].prompt.includes('Run the saved SkedPal chat skill "Daily standup".'));
    assert.ok(sentMessages[0].prompt.includes("Additional user input:\ninclude blockers"));
  });

  it("does not call Codex when a chat skill trigger is missing", async () => {
    const sentMessages = [];
    global.chrome = {
      runtime: {
        sendMessage(message, callback) {
          sentMessages.push(message);
          callback({ ok: true, text: "should not happen" });
        }
      }
    };
    const { requestCodexChatReply } = await import("../src/ui/codex-chatbot.js?missing-skill=1");
    const reply = await requestCodexChatReply("$missing", {
      chatSkills: [],
      history: [],
      tasks: [],
      settings: {},
      timeMaps: []
    });

    assert.strictEqual(reply, "No saved skill found for $missing. Add it in Settings > Skills.");
    assert.deepStrictEqual(sentMessages, []);
  });

  it("undoes Codex action changes from the notification banner", async () => {
    global.chrome = {
      runtime: {
        sendMessage(_message, callback) {
          callback({
            ok: true,
            text: '<skedpal-actions>[{"type":"create_task","title":"Restart phone","sectionId":"section-personal-default"}]</skedpal-actions>'
          });
        }
      }
    };
    const {
      confirmPendingCodexChatActions,
      requestCodexChatReply
    } = await import("../src/ui/codex-chatbot.js?bannerundo=1");
    const savedTasks = [];
    const deletedTaskIds = [];
    const banner = new FakeElement("div");
    const message = new FakeElement("div");
    const undoButton = new FakeElement("button");
    banner.id = "notification-banner";
    message.id = "notification-message";
    undoButton.id = "notification-undo";
    banner.className = "hidden";
    [banner, message, undoButton].forEach((node) => global.document.body.appendChild(node));
    await requestCodexChatReply("add restart phone", {
      history: [],
      tasks: [],
      settings: {
        sections: [{ id: "section-personal-default", name: "Personal" }],
        subsections: { "section-personal-default": [] }
      },
      saveTaskFn: async (task) => savedTasks.push(task),
      saveSettingsFn: async () => {},
      deleteTaskFn: async (taskId) => deletedTaskIds.push(taskId),
      loadTasksFn: async () => {}
    });
    assert.strictEqual(savedTasks.length, 0);
    await confirmPendingCodexChatActions();

    await undoButton.onclick();
    assert.deepStrictEqual(deletedTaskIds, [savedTasks[0].id]);
    const undoReply = await requestCodexChatReply("/undo", { loadTasksFn: async () => {} });
    assert.strictEqual(undoReply, "No Codex changes to undo.");
  });

  it("lets Codex request an in-app task search before applying actions", async () => {
    const sentMessages = [];
    global.chrome = {
      runtime: {
        sendMessage(message, callback) {
          sentMessages.push(message);
          callback(sentMessages.length === 1
            ? { ok: true, text: '<skedpal-searches>[{"query":"restart phone"}]</skedpal-searches>' }
            : {
              ok: true,
              text: 'Found it.\n<skedpal-actions>[{"type":"update_task","taskId":"task-restart","priority":2}]</skedpal-actions>'
            });
        }
      }
    };
    const {
      confirmPendingCodexChatActions,
      requestCodexChatReply
    } = await import("../src/ui/codex-chatbot.js?searchflow=1");
    const savedTasks = [];
    const reply = await requestCodexChatReply("find restart phone and lower it", {
      history: [],
      tasks: [{
        id: "task-restart",
        title: "Restart phone",
        section: "section-personal-default",
        priority: 3
      }],
      settings: {
        sections: [{ id: "section-personal-default", name: "Personal" }],
        subsections: { "section-personal-default": [] }
      },
      saveTaskFn: async (task) => savedTasks.push(task),
      saveSettingsFn: async () => {},
      loadTasksFn: async () => {}
    });

    assert.strictEqual(sentMessages.length, 2);
    assert.ok(sentMessages[1].prompt.includes('Search 1: "restart phone"'));
    assert.ok(sentMessages[1].prompt.includes("id=task-restart"));
    assert.strictEqual(savedTasks.length, 0);
    assert.ok(reply.includes("Found it."));
    assert.ok(reply.includes("**Nothing has changed yet.**"));
    assert.ok(reply.includes('CHANGE: Task "Restart phone"'));
    assert.ok(reply.includes("**Priority:** P3 -> **P4** **CHANGE**"));
    const confirmReply = await confirmPendingCodexChatActions();
    assert.strictEqual(savedTasks[0].priority, 2);
    assert.ok(confirmReply.includes("Applied: Updated task"));
  });

  it("lets Codex request read-only task queries with completion timestamps", async () => {
    const sentMessages = [];
    global.chrome = {
      runtime: {
        sendMessage(message, callback) {
          sentMessages.push(message);
          callback(sentMessages.length === 1
            ? {
              ok: true,
              text: '<skedpal-queries>[{"status":"completed","section":"Work","completedFrom":"2026-06-04","completedTo":"2026-06-04"}]</skedpal-queries>'
            }
            : { ok: true, text: "You completed the battery keypad task." });
        }
      }
    };
    const { requestCodexChatReply } = await import("../src/ui/codex-chatbot.js?queryflow=1");
    const reply = await requestCodexChatReply("what did I do yesterday in Work?", {
      history: [],
      tasks: [
        {
          id: "task-keypad",
          title: "Change battery for keypad",
          section: "section-work",
          completed: true,
          completedAt: "2026-06-04T18:30:00.000Z",
          scheduleStatus: "completed"
        },
        {
          id: "task-repeat",
          title: "Review incidents",
          section: "section-work",
          completed: false,
          completedOccurrences: [{
            occurrenceDate: "2026-06-04T16:00:00.000Z",
            completedAt: "2026-06-04T17:00:00.000Z"
          }]
        },
        {
          id: "task-home",
          title: "Water plants",
          section: "section-home",
          completed: true,
          completedAt: "2026-06-04T18:30:00.000Z"
        }
      ],
      settings: {
        sections: [
          { id: "section-work", name: "Work" },
          { id: "section-home", name: "Home" }
        ],
        subsections: {}
      }
    });

    assert.strictEqual(sentMessages.length, 2);
    assert.ok(sentMessages[1].prompt.includes("Read-only task query results"));
    assert.ok(sentMessages[1].prompt.includes("title=Change battery for keypad"));
    assert.ok(sentMessages[1].prompt.includes("completedAt=2026-06-04T18:30:00.000Z"));
    assert.ok(sentMessages[1].prompt.includes("title=Review incidents"));
    assert.ok(sentMessages[1].prompt.includes("matchingCompletedOccurrences=occurrence=2026-06-04T16:00:00.000Z; completedAt=2026-06-04T17:00:00.000Z"));
    assert.strictEqual(sentMessages[1].prompt.includes("Water plants"), false);
    assert.strictEqual(reply, "You completed the battery keypad task.");
  });

  it("parses and runs read-only Codex task query requests", async () => {
    const {
      formatCodexChatQueryResults,
      parseCodexChatQueryRequests,
      resolveCodexChatQueryResponse,
      runCodexChatQueries,
      stripCodexChatQueryRequests
    } = await import("../src/ui/codex-chat-query.js?query=1");
    const parsed = parseCodexChatQueryRequests(
      'Need data<skedpal-queries>{"queries":[{"q":"review","status":"done","sectionName":"Work","subsectionName":"Ops","date":"2026-06-04","limit":5}]}</skedpal-queries>'
    );
    const tasks = [
      {
        id: "task-review",
        title: "Review incidents",
        section: "section-work",
        subsection: "sub-ops",
        completed: false,
        completedOccurrences: [
          "2026-06-04",
          { occurrenceDate: "2026-06-05T16:00:00.000Z", completedAt: "bad-value" }
        ],
        scheduleStatus: "scheduled"
      },
      {
        id: "task-report",
        title: "Report status",
        section: "section-work",
        subsection: "sub-ops",
        completed: true,
        completedAt: "2026-06-03T18:30:00.000Z",
        scheduleStatus: "completed"
      },
      {
        id: "task-active",
        title: "Active ops review",
        section: "section-work",
        subsection: "sub-ops",
        completed: false,
        scheduleStatus: "scheduled"
      },
      {
        id: "task-deleted",
        title: "Deleted review",
        section: "section-work",
        completed: true,
        completedAt: "2026-06-04T18:30:00.000Z",
        deleted: true
      }
    ];
    const settings = {
      sections: [{ id: "section-work", name: "Work" }],
      subsections: { "section-work": [{ id: "sub-ops", name: "Ops" }] }
    };
    const results = runCodexChatQueries(parsed.queries, { tasks, settings });
    const activeResults = runCodexChatQueries([{ status: "active", section: "Work", subsection: "Ops" }], { tasks, settings });
    const scheduledResults = runCodexChatQueries([{ status: "scheduled", text: "active review" }], { tasks, settings });
    const invalidResults = runCodexChatQueries([{ status: "done", completedFrom: "bad-date", completedTo: "bad-date" }], { tasks, settings });
    const formatted = formatCodexChatQueryResults(results);

    assert.strictEqual(parsed.reply, "Need data");
    assert.strictEqual(results[0].tasks.length, 1);
    assert.strictEqual(results[0].tasks[0].id, "task-review");
    assert.ok(formatted.includes("completedOccurrences=2026-06-04"));
    assert.strictEqual(activeResults[0].tasks.length, 2);
    assert.ok(activeResults[0].tasks.some((task) => task.id === "task-active"));
    assert.strictEqual(scheduledResults[0].tasks[0].id, "task-active");
    assert.ok(invalidResults[0].tasks.some((task) => task.id === "task-review"));
    assert.deepStrictEqual(parseCodexChatQueryRequests("plain reply"), {
      reply: "plain reply",
      queries: []
    });
    assert.deepStrictEqual(parseCodexChatQueryRequests("<skedpal-queries>bad</skedpal-queries>").queries, []);
    assert.deepStrictEqual(runCodexChatQueries("bad", { tasks, settings }), []);
    assert.strictEqual(formatCodexChatQueryResults("bad"), "");
    assert.strictEqual(stripCodexChatQueryRequests("Keep<skedpal-queries>[]</skedpal-queries> this"), "Keep this");
    assert.strictEqual(
      await resolveCodexChatQueryResponse("No query.", { prompt: "Original" }, {}, async () => {}),
      "No query."
    );
    await assert.rejects(
      () => resolveCodexChatQueryResponse(
        '<skedpal-queries>[{"status":"done"}]</skedpal-queries>',
        { prompt: "Original" },
        { tasks, settings },
        async () => ({ ok: false, error: "Query follow-up failed" })
      ),
      /Query follow-up failed/
    );
  });

  it("parses and runs Codex chat search requests", async () => {
    const {
      buildCodexChatInitialSearchContext,
      buildCodexChatPreSearches,
      formatCodexChatSearchResults,
      parseCodexChatSearchRequests,
      resolveCodexChatSearchResponse,
      runCodexChatSearches
    } = await import("../src/ui/codex-chat-search.js?search=1");
    const parsed = parseCodexChatSearchRequests(
      'Need lookup<skedpal-searches>{"searches":[{"q":"water plants"}]}</skedpal-searches>'
    );
    const results = runCodexChatSearches(parsed.searches, {
      tasks: [{ id: "task-water", title: "Water plants", section: "section-home", priority: 4 }],
      settings: { sections: [{ id: "section-home", name: "Home" }], subsections: {} }
    });
    const formatted = formatCodexChatSearchResults(results);
    const preSearches = buildCodexChatPreSearches("check Home tasks and Water plants", {
      tasks: [{ id: "task-water", title: "Water plants", section: "section-home" }],
      settings: { sections: [{ id: "section-home", name: "Home" }], subsections: { "section-home": [{ id: "sub-home", name: "Home tasks" }] } }
    });
    const initialSearchContext = buildCodexChatInitialSearchContext("check Home tasks and Water plants", {
      tasks: [{ id: "task-water", title: "Water plants", section: "section-home", subsection: "sub-home" }],
      settings: {
        sections: [{ id: "section-home", name: "Home" }],
        subsections: {
          "section-home": [{
            id: "sub-home",
            name: "Home tasks",
            template: {
              durationMin: 15,
              minBlockMin: 5,
              priority: 4,
              timeMapIds: ["tm-home"],
              repeat: { type: "custom", unit: "week", interval: 1 },
              deadline: "2026-06-10",
              startFrom: "2026-06-05"
            }
          }]
        }
      }
    });

    assert.strictEqual(parsed.reply, "Need lookup");
    assert.strictEqual(results[0].tasks[0].id, "task-water");
    assert.ok(formatted.includes("priority=P2(internal=4)"));
    assert.deepStrictEqual(preSearches, [{ query: "Home" }, { query: "Home tasks" }, { query: "Water plants" }]);
    assert.ok(initialSearchContext.includes("Preloaded in-app search results"));
    assert.ok(initialSearchContext.includes("id=task-water"));
    assert.ok(initialSearchContext.includes("template=durationMin=15; minBlockMin=5; priority=P2(internal=4); timeMapIds=tm-home"));
    assert.deepStrictEqual(parseCodexChatSearchRequests("plain reply"), {
      reply: "plain reply",
      searches: []
    });
    assert.deepStrictEqual(
      parseCodexChatSearchRequests("<skedpal-searches>bad</skedpal-searches>").searches,
      []
    );
    assert.strictEqual(
      await resolveCodexChatSearchResponse("No search.", { prompt: "Original" }, {}, async () => {}),
      "No search."
    );
    await assert.rejects(
      () => resolveCodexChatSearchResponse(
        '<skedpal-searches>[{"query":"water"}]</skedpal-searches>',
        { prompt: "Original" },
        {},
        async () => ({ ok: false, error: "Search follow-up failed" })
      ),
      /Search follow-up failed/
    );

    const fallbackResults = runCodexChatSearches([{ query: "done chore" }], {
      tasks: [{
        id: "task-done",
        title: "Done chore",
        completed: true,
        notes: "archive",
        priority: 9
      }],
      settings: { sections: [{ id: "section-empty" }], subsections: { "section-empty": [{ id: "sub-empty" }] } }
    });
    const fallbackText = formatCodexChatSearchResults(fallbackResults);
    assert.ok(fallbackText.includes("status=completed"));
    assert.ok(fallbackText.includes("priority=internal=9"));
    assert.strictEqual(formatCodexChatSearchResults("bad"), "");
  });

  it("ranks exact active search matches before weaker or completed matches", async () => {
    const { runCodexChatSearches } = await import("../src/ui/codex-chat-search.js?rank=1");
    const results = runCodexChatSearches([{ query: "Restart phone" }], {
      tasks: [
        { id: "task-old", title: "Restart phone", completed: true, priority: 5 },
        { id: "task-active", title: "Restart phone", completed: false, priority: 2 },
        { id: "task-notes", title: "Phone maintenance", notes: "restart phone", completed: false, priority: 5 }
      ],
      settings: {
        sections: [
          { id: "section-restart-phone", name: "Restart phone" },
          { id: "section-phone", name: "Phone chores" }
        ],
        subsections: {
          "section-phone": [
            { id: "sub-restart-phone", name: "Restart phone" },
            { id: "sub-phone", name: "Phone tasks" }
          ]
        }
      }
    });

    assert.deepStrictEqual(results[0].tasks.map((task) => task.id), ["task-active", "task-old", "task-notes"]);
    assert.strictEqual(results[0].sections[0].id, "section-restart-phone");
    assert.strictEqual(results[0].subsections[0].id, "sub-restart-phone");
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
    const confirmation = findByTestId(root, "codex-chatbot-confirmation");
    const confirm = findByTestId(root, "codex-chatbot-confirm");
    const cancel = findByTestId(root, "codex-chatbot-cancel");

    assert.ok(panel.classList.contains("hidden"));
    assert.strictEqual(panel.hidden, true);
    assert.strictEqual(panel.attributes["data-skedpal-tooltip-ignore"], "true");
    assert.strictEqual(confirmation.hidden, true);
    assert.strictEqual(confirm.disabled, true);
    assert.strictEqual(cancel.disabled, true);
    toggle.listeners.click();
    assert.strictEqual(panel.classList.contains("hidden"), false);
    assert.strictEqual(panel.hidden, false);
    assert.strictEqual(fakeDocument.activeElement, input);
    assert.deepStrictEqual(sentMessages[0], { type: "codex-chat", warm: true });

    input.value = "What next?";
    form.listeners.submit({ preventDefault: () => {} });
    await waitForCondition(() => messages.children.length === 2);

    assert.strictEqual(sentMessages.length, 2);
    assert.strictEqual(sentMessages[1].type, "codex-chat");
    assert.ok(sentMessages[1].prompt.includes("USER:\nWhat next?"));
    assert.strictEqual(messages.children.length, 2);
    assert.strictEqual(messages.children[1].children[1].textContent, "Start with the highest-priority task.");

    cleanup();
    assert.strictEqual(fakeDocument.body.children.length, 0);
    assert.strictEqual(toggle.listeners.click, undefined);
  });

  it("gates the floating chatbot behind the Codex chat setting", async () => {
    const { state } = await import("../src/ui/state/page-state.js");
    const {
      cleanupCodexChatbotFeature,
      isChatSkillsEnabled,
      isCodexChatEnabled,
      syncCodexChatbotFeature
    } = await import("../src/ui/codex-chat-feature.js?feature-gate=1");

    state.settingsCache = { codexChatEnabled: false };
    assert.strictEqual(isCodexChatEnabled(), false);
    assert.strictEqual(isChatSkillsEnabled(), false);
    syncCodexChatbotFeature();
    assert.strictEqual(findByTestId(document.body, "codex-chatbot-root"), null);

    state.settingsCache = { codexChatEnabled: true };
    assert.strictEqual(isChatSkillsEnabled(), true);
    syncCodexChatbotFeature();
    assert.ok(findByTestId(document.body, "codex-chatbot-root"));
    assert.strictEqual(document.body.children.length, 1);
    syncCodexChatbotFeature();
    assert.strictEqual(document.body.children.length, 1);

    state.settingsCache = { codexChatEnabled: false, chatSkillsEnabled: true };
    syncCodexChatbotFeature();
    assert.strictEqual(findByTestId(document.body, "codex-chatbot-root"), null);
    assert.strictEqual(isChatSkillsEnabled(), false);

    cleanupCodexChatbotFeature();
    assert.strictEqual(findByTestId(document.body, "codex-chatbot-root"), null);
  });

  it("copies a chat message to the clipboard", async () => {
    const fakeDocument = installDom();
    const copied = [];
    let scheduledReset = null;
    const clipboard = { writeText: async (text) => copied.push(text) };
    global.window.setTimeout = (callback) => {
      scheduledReset = callback;
      return "copy-feedback";
    };
    Object.defineProperty(global, "navigator", {
      configurable: true,
      value: { clipboard }
    });
    global.chrome = {
      runtime: {
        sendMessage(message, callback) {
          callback(message.warm ? { ok: true } : { ok: true, text: "Y & T:\n- MR reviews.\n- Customer issues." });
        }
      }
    };

    const { initCodexChatbot } = await import("../src/ui/codex-chatbot.js?copy=1");
    const cleanup = initCodexChatbot();
    const root = findByTestId(fakeDocument.body, "codex-chatbot-root");
    const input = findByTestId(root, "codex-chatbot-input");
    const form = findByTestId(root, "codex-chatbot-form");
    const messages = findByTestId(root, "codex-chatbot-messages");
    const status = findByTestId(root, "codex-chatbot-status");

    input.value = "standup";
    form.listeners.submit({ preventDefault() {} });
    await waitForCondition(() => messages.children.length === 2);

    const assistantMessage = messages.children[1];
    const copy = assistantMessage.children[2];
    await messages.listeners.click({ target: messages });
    await messages.listeners.click({ target: copy });

    assert.deepStrictEqual(copied, ["Y & T:\n- MR reviews.\n- Customer issues."]);
    assert.ok(copy.innerHTML.includes('data-test-skedpal="codex-chatbot-message-copy-success-icon"'));
    assert.strictEqual(copy.attributes["aria-label"], "Copied");
    assert.strictEqual(copy.attributes.title, "Copied");
    assert.strictEqual(copy.classList.contains("codex-chatbot__message-copy--copied"), true);
    assert.strictEqual(copy.disabled, true);
    scheduledReset();
    assert.strictEqual(copy.attributes["aria-label"], "Copy message");
    assert.strictEqual(copy.attributes.title, "Copy message");
    assert.ok(copy.innerHTML.includes('data-test-skedpal="codex-chatbot-message-copy-icon"'));
    assert.strictEqual(copy.classList.contains("codex-chatbot__message-copy--copied"), false);
    assert.strictEqual(copy.disabled, false);

    assistantMessage.dataset.copyText = "";
    await messages.listeners.click({ target: copy, preventDefault() {} });
    assert.deepStrictEqual(copied, ["Y & T:\n- MR reviews.\n- Customer issues."]);

    assistantMessage.dataset.copyText = "fallback copy";
    clipboard.writeText = async () => { throw new Error("clipboard blocked"); };
    await messages.listeners.click({ target: copy, preventDefault() {} });
    assert.strictEqual(status.textContent, "clipboard blocked");

    cleanup();
    assert.strictEqual(messages.listeners.click, undefined);
  });

  it("shows saved chat skills after typing dollar and selects with keyboard", async () => {
    const fakeDocument = installDom();
    global.chrome = {
      runtime: {
        sendMessage(_message, callback) {
          callback({ ok: true, text: "warm" });
        }
      }
    };

    const { initCodexChatbot } = await import("../src/ui/codex-chatbot.js?skill-picker=1");
    const cleanup = initCodexChatbot({
      loadChatSkillsFn: async () => [
        { id: "skill-2", name: "Weekly review", trigger: "weekly-review", instructions: "Review week." },
        { id: "skill-1", name: "Daily standup", trigger: "daily-standup", instructions: "Stand up." }
      ]
    });
    const root = findByTestId(fakeDocument.body, "codex-chatbot-root");
    const toggle = findByTestId(root, "codex-chatbot-toggle");
    const input = findByTestId(root, "codex-chatbot-input");
    const skillList = findByTestId(root, "codex-chatbot-skill-list");

    toggle.listeners.click();
    input.value = "$";
    input.listeners.input();
    await waitForCondition(() => skillList.children.length === 2);

    assert.strictEqual(skillList.hidden, false);
    assert.strictEqual(skillList.children[0].dataset.codexChatSkillTrigger, "daily-standup");
    assert.strictEqual(skillList.children[1].dataset.codexChatSkillTrigger, "weekly-review");

    input.listeners.keydown({ key: "ArrowDown", preventDefault() {} });
    input.listeners.keydown({ key: "Enter", preventDefault() {} });

    assert.strictEqual(input.value, "$weekly-review ");
    assert.strictEqual(skillList.hidden, true);
    cleanup();
  });

  it("filters saved chat skills after the dollar trigger and selects with click", async () => {
    const fakeDocument = installDom();
    global.chrome = {
      runtime: {
        sendMessage(_message, callback) {
          callback({ ok: true, text: "warm" });
        }
      }
    };

    const { initCodexChatbot } = await import("../src/ui/codex-chatbot.js?skill-picker-click=1");
    const cleanup = initCodexChatbot({
      loadChatSkillsFn: async () => [
        { id: "skill-1", name: "Daily standup", trigger: "daily-standup", instructions: "Stand up." },
        { id: "skill-2", name: "Weekly review", trigger: "weekly-review", instructions: "Review week." }
      ]
    });
    const root = findByTestId(fakeDocument.body, "codex-chatbot-root");
    const toggle = findByTestId(root, "codex-chatbot-toggle");
    const input = findByTestId(root, "codex-chatbot-input");
    const skillList = findByTestId(root, "codex-chatbot-skill-list");

    toggle.listeners.click();
    input.value = "$we";
    input.listeners.input();
    await waitForCondition(() => skillList.children.length === 1);

    assert.strictEqual(skillList.children[0].dataset.codexChatSkillTrigger, "weekly-review");
    skillList.listeners.click({
      preventDefault() {},
      target: skillList.children[0].children[0]
    });

    assert.strictEqual(input.value, "$weekly-review ");
    cleanup();
  });

  it("renders pending action markdown as highlighted message spans", async () => {
    const fakeDocument = installDom();
    global.chrome = {
      runtime: {
        sendMessage(message, callback) {
          if (message.warm) {
            callback({ ok: true, text: "warm" });
            return;
          }
          callback({
            ok: true,
            text: [
              "Review this.",
              "<skedpal-actions>",
              '{"actions":[{"type":"update_task","taskId":"task-1","priority":2}]}',
              "</skedpal-actions>"
            ].join("\n")
          });
        }
      }
    };

    const { initCodexChatbot } = await import("../src/ui/codex-chatbot.js?markdown-widget=1");
    const { state } = await import("../src/ui/state/page-state.js");
    state.tasks = [{ id: "task-1", title: "Change battery for keypad", priority: 3 }];
    state.settingsCache = { ...(state.settingsCache || {}) };
    const cleanup = initCodexChatbot();
    const root = findByTestId(fakeDocument.body, "codex-chatbot-root");
    const input = findByTestId(root, "codex-chatbot-input");
    const form = findByTestId(root, "codex-chatbot-form");
    const messages = findByTestId(root, "codex-chatbot-messages");
    const confirmation = findByTestId(root, "codex-chatbot-confirmation");

    input.value = "make it lower priority";
    form.listeners.submit({ preventDefault: () => {} });
    await waitForCondition(() => messages.children.length === 2);

    const body = messages.children[1].children[1];
    const emphasisText = body.children
      .filter((child) => child.attributes?.["data-test-skedpal"] === "codex-chatbot-message-emphasis")
      .map((child) => child.textContent);
    assert.ok(emphasisText.includes("Priority:"));
    assert.ok(emphasisText.includes("P4"));
    assert.ok(emphasisText.includes("CHANGE"));
    assert.strictEqual(confirmation.hidden, false);

    cleanup();
  });

  it("renders standalone emphasized Codex chat text without empty text spans", async () => {
    installDom();
    const { renderCodexChatMessageBody } = await import("../src/ui/codex-chat-message-renderer.js?standalone=1");
    const body = document.createElement("div");
    const setTestId = (node, value) => {
      node.setAttribute("data-test-skedpal", value);
      return node;
    };

    renderCodexChatMessageBody(body, "**Only change**", setTestId);

    assert.strictEqual(body.children.length, 1);
    assert.strictEqual(body.children[0].attributes["data-test-skedpal"], "codex-chatbot-message-emphasis");
    assert.strictEqual(body.children[0].textContent, "Only change");
  });

  it("attaches pasted clipboard images to the next Codex chat request", async () => {
    const fakeDocument = installDom();
    const sentMessages = [];
    global.FileReader = class {
      readAsDataURL(file) {
        this.result = file.dataUrl;
        this.onload?.();
      }
    };
    global.chrome = {
      runtime: {
        sendMessage(message, callback) {
          sentMessages.push(message);
          callback({ ok: true, text: "That image shows the task list." });
        }
      }
    };

    const { initCodexChatbot } = await import("../src/ui/codex-chatbot.js?image-paste=1");
    const cleanup = initCodexChatbot();
    const root = findByTestId(fakeDocument.body, "codex-chatbot-root");
    const input = findByTestId(root, "codex-chatbot-input");
    const form = findByTestId(root, "codex-chatbot-form");
    const attachments = findByTestId(root, "codex-chatbot-attachments");
    let prevented = false;

    await input.listeners.paste({
      clipboardData: {
        items: [{
          type: "image/png",
          getAsFile: () => ({
            dataUrl: "data:image/png;base64,c2NyZWVuc2hvdA==",
            name: "screenshot.png",
            type: "image/png"
          })
        }]
      },
      preventDefault: () => {
        prevented = true;
      }
    });

    assert.strictEqual(prevented, true);
    assert.strictEqual(attachments.classList.contains("hidden"), false);
    assert.strictEqual(attachments.children.length, 1);
    input.value = "What changed?";
    form.listeners.submit({ preventDefault: () => {} });
    await waitForCondition(() => sentMessages.length === 1);

    assert.strictEqual(sentMessages[0].attachments.length, 1);
    assert.strictEqual(sentMessages[0].attachments[0].name, "screenshot.png");
    assert.strictEqual(sentMessages[0].attachments[0].dataUrl, "data:image/png;base64,c2NyZWVuc2hvdA==");
    assert.ok(sentMessages[0].prompt.includes("USER:\nWhat changed?"));
    assert.strictEqual(attachments.classList.contains("hidden"), true);
    cleanup();
  });

  it("removes pasted clipboard images before sending", async () => {
    const fakeDocument = installDom();
    const sentMessages = [];
    global.FileReader = class {
      readAsDataURL(file) {
        this.result = file.dataUrl;
        this.onload?.();
      }
    };
    global.chrome = {
      runtime: {
        sendMessage(message, callback) {
          sentMessages.push(message);
          callback({ ok: true, text: "ok" });
        }
      }
    };
    const { initCodexChatbot } = await import("../src/ui/codex-chatbot.js?image-remove=1");
    const cleanup = initCodexChatbot();
    const root = findByTestId(fakeDocument.body, "codex-chatbot-root");
    const input = findByTestId(root, "codex-chatbot-input");
    const form = findByTestId(root, "codex-chatbot-form");
    const attachments = findByTestId(root, "codex-chatbot-attachments");

    await input.listeners.paste({
      clipboardData: {
        items: [{ type: "image/png", getAsFile: () => ({ dataUrl: "data:image/png;base64,cmVtb3Zl", name: "remove.png", type: "image/png" }) }]
      },
      preventDefault: () => {}
    });
    const remove = findByTestId(attachments, "codex-chatbot-attachment-remove");
    attachments.listeners.click({ target: remove, preventDefault: () => {} });
    assert.strictEqual(attachments.classList.contains("hidden"), true);

    input.value = "No image now";
    form.listeners.submit({ preventDefault: () => {} });
    await waitForCondition(() => sentMessages.length === 1);
    assert.strictEqual(sentMessages[0].attachments, undefined);
    cleanup();
  });

  it("handles attachment helper fallbacks and read errors", async () => {
    const {
      formatCodexChatAttachmentSummary,
      getCodexChatClipboardImageFiles,
      readCodexChatImageAttachments,
      renderCodexChatAttachmentPreviews
    } = await import("../src/ui/codex-chat-attachments.js?helper-branches=1");
    const fakeDocument = installDom();
    const fileFromList = { dataUrl: "data:image/png;base64,bGlzdA==", name: "", type: "image/png" };
    global.FileReader = class {
      readAsDataURL(file) {
        this.result = file.dataUrl;
        this.onload?.();
      }
    };

    assert.deepStrictEqual(getCodexChatClipboardImageFiles({ clipboardData: { files: [fileFromList] } }), [fileFromList]);
    assert.deepStrictEqual(getCodexChatClipboardImageFiles({ clipboardData: { items: [{ type: "text/plain" }] } }), []);
    const attachments = await readCodexChatImageAttachments({ clipboardData: { files: [fileFromList] } });
    assert.strictEqual(attachments[0].name, "clipboard-image.png");
    assert.strictEqual(formatCodexChatAttachmentSummary(), "");
    assert.ok(formatCodexChatAttachmentSummary(attachments).includes("[Image: clipboard-image.png]"));

    const container = fakeDocument.createElement("div");
    renderCodexChatAttachmentPreviews(null, attachments, (node) => node);
    renderCodexChatAttachmentPreviews(container, [], (node) => node);
    assert.strictEqual(container.classList.contains("hidden"), true);

    global.FileReader = undefined;
    await assert.rejects(
      () => readCodexChatImageAttachments({ clipboardData: { files: [fileFromList] } }),
      /Clipboard image reading is not available/
    );
  });

  it("resumes the previous Codex chat from the slash command", async () => {
    const fakeDocument = installDom();
    const sentMessages = [];
    global.chrome = {
      runtime: {
        sendMessage(message, callback) {
          sentMessages.push(message);
          callback({ ok: true, text: "Resumed previous Codex chat." });
        }
      }
    };

    const { initCodexChatbot } = await import("../src/ui/codex-chatbot.js?resume-widget=1");
    const cleanup = initCodexChatbot();
    const root = findByTestId(fakeDocument.body, "codex-chatbot-root");
    const toggle = findByTestId(root, "codex-chatbot-toggle");
    const form = findByTestId(root, "codex-chatbot-form");
    const input = findByTestId(root, "codex-chatbot-input");
    const messages = findByTestId(root, "codex-chatbot-messages");
    const status = findByTestId(root, "codex-chatbot-status");

    toggle.listeners.click();
    input.value = "/resume";
    form.listeners.submit({ preventDefault: () => {} });
    assert.strictEqual(status.textContent, "Resuming...");
    await waitForCondition(() => messages.children.length === 2);

    assert.deepStrictEqual(sentMessages[0], { type: "codex-chat", warm: true });
    assert.strictEqual(sentMessages[1].type, "codex-chat");
    assert.strictEqual(sentMessages[1].prompt, "");
    assert.strictEqual(sentMessages[1].resume, true);
    assert.ok(sentMessages[1].clientRequestId);
    assert.strictEqual(messages.children[1].children[1].textContent, "Resumed previous Codex chat.");

    cleanup();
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

  it("stops the active Codex chat request from the widget", async () => {
    const fakeDocument = installDom();
    const sentMessages = [];
    const callbacks = [];
    global.chrome = {
      runtime: {
        sendMessage(message, callback) {
          sentMessages.push(message);
          callbacks.push(callback);
          if (message.cancel) {
            callback({ ok: true });
          }
        }
      }
    };
    const { initCodexChatbot } = await import("../src/ui/codex-chatbot.js?stop-widget=1");
    const cleanup = initCodexChatbot();
    const root = findByTestId(fakeDocument.body, "codex-chatbot-root");
    const form = findByTestId(root, "codex-chatbot-form");
    const input = findByTestId(root, "codex-chatbot-input");
    const stop = findByTestId(root, "codex-chatbot-stop");
    const status = findByTestId(root, "codex-chatbot-status");

    input.value = "Please think for a while";
    form.listeners.submit({ preventDefault: () => {} });
    await waitForCondition(() => sentMessages.length === 1);
    assert.strictEqual(stop.hidden, false);
    stop.listeners.click({ preventDefault: () => {} });
    await waitForCondition(() => sentMessages.length === 2);
    callbacks[0]({ ok: false, error: "Codex chat stopped." });
    await waitForCondition(() => status.textContent === "Stopped.");

    assert.strictEqual(sentMessages[1].cancel, true);
    assert.strictEqual(sentMessages[1].clientRequestId, sentMessages[0].clientRequestId);
    assert.strictEqual(stop.hidden, true);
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
    assert.strictEqual(sentMessages.filter((message) => !message.warm).length, 0);

    input.listeners.keydown({
      key: "Enter",
      shiftKey: false,
      preventDefault: () => {}
    });
    await waitForCondition(() => messages.children.length === 2);
    assert.strictEqual(sentMessages.filter((message) => !message.warm).length, 1);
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

  it("streams Codex CLI deltas for the matching request", async () => {
    const listeners = [];
    const deltas = [];
    global.chrome = {
      runtime: {
        onMessage: {
          addListener(listener) { listeners.push(listener); },
          removeListener(listener) { listeners.splice(listeners.indexOf(listener), 1); }
        },
        sendMessage(message, callback) {
          listeners.forEach((listener) => listener({ type: "codex-chat-delta", clientRequestId: "other", delta: "ignored" }));
          listeners.forEach((listener) => listener({ type: "codex-chat-delta", clientRequestId: message.clientRequestId, delta: "partial" }));
          callback({ ok: true, text: "partial final" });
        }
      }
    };
    const { requestCodexCliChat } = await import("../src/ui/codex-cli-client.js?stream=1");

    assert.deepStrictEqual(await requestCodexCliChat("hello", { onDelta: (delta) => deltas.push(delta) }), { ok: true, text: "partial final" });
    assert.deepStrictEqual(deltas, ["partial"]);
    assert.strictEqual(listeners.length, 0);
  });

  it("sends Codex CLI cancel requests", async () => {
    const sentMessages = [];
    global.chrome = {
      runtime: {
        sendMessage(message, callback) {
          sentMessages.push(message);
          callback({ ok: true });
        }
      }
    };
    const { requestCodexCliCancel } = await import("../src/ui/codex-cli-client.js?cancel=1");

    assert.deepStrictEqual(await requestCodexCliCancel("client-1"), { ok: true });
    assert.deepStrictEqual(sentMessages[0], { clientRequestId: "client-1", type: "codex-chat", cancel: true });
  });

  it("updates the assistant message while Codex streams", async () => {
    const fakeDocument = installDom();
    const listeners = [];
    global.chrome = {
      runtime: {
        onMessage: {
          addListener(listener) { listeners.push(listener); },
          removeListener(listener) { listeners.splice(listeners.indexOf(listener), 1); }
        },
        sendMessage(message, callback) {
          if (message.warm) { callback({ ok: true }); return; }
          listeners.forEach((listener) => listener({ type: "codex-chat-delta", clientRequestId: message.clientRequestId, delta: "Partial" }));
          callback({ ok: true, text: "Final answer." });
        }
      }
    };
    const { initCodexChatbot } = await import("../src/ui/codex-chatbot.js?stream-widget=1");
    const cleanup = initCodexChatbot();
    const root = findByTestId(fakeDocument.body, "codex-chatbot-root");
    const form = findByTestId(root, "codex-chatbot-form");
    const input = findByTestId(root, "codex-chatbot-input");
    const messages = findByTestId(root, "codex-chatbot-messages");

    input.value = "stream please";
    form.listeners.submit({ preventDefault: () => {} });
    await waitForCondition(() =>
      messages.children.length === 2 &&
      messages.children[1].children[1].textContent === "Final answer."
    );

    assert.strictEqual(messages.children[1].children[1].textContent, "Final answer.");
    cleanup();
  });

  it("sends image attachments through the Codex CLI client", async () => {
    const sentMessages = [];
    global.chrome = {
      runtime: {
        sendMessage(message, callback) {
          sentMessages.push(message);
          callback({ ok: true, text: "ok" });
        }
      }
    };
    const { requestCodexCliChat } = await import("../src/ui/codex-cli-client.js?attachments=1");
    await requestCodexCliChat("describe", {
      attachments: [{ dataUrl: "data:image/png;base64,aW1n", name: "clip.png", type: "image/png" }]
    });

    assert.strictEqual(sentMessages[0].type, "codex-chat");
    assert.strictEqual(sentMessages[0].prompt, "describe");
    assert.strictEqual(sentMessages[0].resume, false);
    assert.ok(sentMessages[0].clientRequestId);
    assert.deepStrictEqual(sentMessages[0].attachments, [
      { dataUrl: "data:image/png;base64,aW1n", name: "clip.png", type: "image/png" }
    ]);
  });

  it("sends Codex CLI warm-up requests", async () => {
    const sentMessages = [];
    global.chrome = {
      runtime: {
        sendMessage(message, callback) {
          sentMessages.push(message);
          callback({ ok: true });
        }
      }
    };
    const { requestCodexCliWarm } = await import("../src/ui/codex-cli-client.js?warm=1");

    assert.deepStrictEqual(await requestCodexCliWarm(), { ok: true });
    assert.deepStrictEqual(sentMessages[0], { type: "codex-chat", warm: true });
  });

  it("returns a clear error when Codex CLI warm-up cannot reach Chrome runtime", async () => {
    global.chrome = undefined;
    const { requestCodexCliWarm } = await import("../src/ui/codex-cli-client.js?warm-missing=1");
    assert.deepStrictEqual(await requestCodexCliWarm(), { ok: false, error: "Chrome runtime is not available." });
  });

  it("sends resume requests with optional follow-up context", async () => {
    const sentMessages = [];
    global.chrome = {
      runtime: {
        sendMessage(message, callback) {
          sentMessages.push(message);
          callback({ ok: true, text: "continued" });
        }
      }
    };
    const { requestCodexCliResume } = await import("../src/ui/codex-cli-client.js?resume=1");
    assert.deepStrictEqual(
      await requestCodexCliResume(),
      { ok: true, text: "continued" }
    );
    assert.strictEqual(sentMessages[0].type, "codex-chat");
    assert.strictEqual(sentMessages[0].prompt, "");
    assert.strictEqual(sentMessages[0].resume, true);
    assert.ok(sentMessages[0].clientRequestId);

    const { requestCodexChatReply } = await import("../src/ui/codex-chatbot.js?resume-reply=1");
    const reply = await requestCodexChatReply("/resume what changed?", {
      history: [],
      tasks: [],
      settings: {}
    });
    assert.strictEqual(reply, "continued");
    assert.strictEqual(sentMessages[1].resume, true);
    assert.ok(sentMessages[1].prompt.includes("USER:\nwhat changed?"));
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
