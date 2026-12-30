import "fake-indexeddb/auto";
import assert from "assert";
import { describe, it, beforeEach, afterEach } from "mocha";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.className = "";
    this.textContent = "";
    this._innerHTML = "";
    this.value = "";
    this.disabled = false;
    this.style = {};
    this.parentElement = null;
    this._handlers = new Map();
    this._classSet = new Set();
    this.classList = {
      add: (...names) => names.forEach((name) => this._classSet.add(name)),
      remove: (...names) => names.forEach((name) => this._classSet.delete(name)),
      contains: (name) => this._classSet.has(name)
    };
  }

  get innerHTML() {
    return this._innerHTML;
  }

  set innerHTML(value) {
    this._innerHTML = String(value);
    if (this._innerHTML === "") {
      this.children = [];
    }
  }

  appendChild(child) {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  replaceChildren(...nodes) {
    this.children = [];
    nodes.forEach((node) => this.appendChild(node));
  }

  setAttribute(name, value) {
    const stringValue = String(value);
    this.attributes[name] = stringValue;
    if (name.startsWith("data-")) {
      const key = name
        .slice(5)
        .split("-")
        .map((part, index) => (index === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1)))
        .join("");
      this.dataset[key] = stringValue;
    }
  }

  addEventListener(type, handler) {
    if (!this._handlers.has(type)) {
      this._handlers.set(type, new Set());
    }
    this._handlers.get(type).add(handler);
  }

  removeEventListener(type, handler) {
    this._handlers.get(type)?.delete(handler);
  }

  trigger(type, event = {}) {
    const handlers = this._handlers.get(type);
    if (!handlers) {return;}
    handlers.forEach((handler) => handler(event));
  }

  closest(selector) {
    if (selector?.startsWith("[data-") && selector.endsWith("]")) {
      const attr = selector.slice(6, -1);
      const key = attr
        .split("-")
        .map((part, index) => (index === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1)))
        .join("");
      if (Object.prototype.hasOwnProperty.call(this.dataset, key)) {
        return this;
      }
    }
    return this.parentElement?.closest?.(selector) || null;
  }
}

const elements = new Map();
const getOrCreateElement = (id, tag = "div") => {
  if (!elements.has(id)) {
    const element = new FakeElement(tag);
    element.setAttribute("data-test-skedpal", id);
    elements.set(id, element);
  }
  return elements.get(id);
};

const originalDocument = global.document;
const originalWindow = global.window;
const originalFetch = global.fetch;
const originalHTMLElement = global.HTMLElement;
const originalConsoleError = console.error;

function installDomStubs() {
  getOrCreateElement("task-ai-generate", "button");
  getOrCreateElement("task-ai-status", "div");
  getOrCreateElement("task-ai-output", "div");
  getOrCreateElement("task-title", "input");

  elements.forEach((element, key) => {
    element.children = [];
    element.dataset = {};
    element.attributes = {};
    element.className = "";
    element.textContent = "";
    element.innerHTML = "";
    element.value = "";
    element.disabled = false;
    element.style = {};
    element._handlers = new Map();
    element._classSet = new Set();
    element.setAttribute("data-test-skedpal", key);
  });

  global.HTMLElement = FakeElement;
  global.document = {
    querySelectorAll: () => [],
    querySelector: () => null,
    getElementById: (id) => elements.get(id) || null,
    createElement: (tagName) => new FakeElement(tagName)
  };
  global.window = {
    prompt: () => "",
    setTimeout: (fn) => {
      fn();
      return 1;
    }
  };
}

installDomStubs();

const taskAiModule = await import("../src/ui/tasks/task-ai.js");
const { parseTaskListResponse, fixTaskTitleGrammar, fixTaskTitlesGrammar, requestTaskNotesGrammar } = taskAiModule;
const { state } = await import("../src/ui/state/page-state.js");
const { DEFAULT_FIX_GRAMMAR_PROMPT, domRefs } = await import("../src/ui/constants.js");

describe("task ai parser", () => {
  beforeEach(() => {
    console.error = () => {};
    installDomStubs();
    domRefs.taskAiButton = elements.get("task-ai-generate");
    domRefs.taskAiStatus = elements.get("task-ai-status");
    domRefs.taskAiOutput = elements.get("task-ai-output");
    domRefs.taskTitleInput = elements.get("task-title");
    state.taskAiList = [];
    state.settingsCache = { groqApiKey: "" };
    state.pendingSettingsSave = null;
    global.fetch = originalFetch;
  });

  afterEach(() => {
    console.error = originalConsoleError;
    global.fetch = originalFetch;
  });

  it("parses fenced JSON task lists", () => {
    const input = [
      "```json",
      "{\"tasks\":[{\"title\":\"Plan\",\"subtasks\":[\"Research\",\"Outline\"]},{\"title\":\"Build\",\"subtasks\":[]}]}",
      "```"
    ].join("\n");
    const result = parseTaskListResponse(input);
    assert.deepStrictEqual(result, [
      { title: "Plan", subtasks: ["Research", "Outline"] },
      { title: "Build", subtasks: [] }
    ]);
  });

  it("returns empty list for invalid JSON", () => {
    const result = parseTaskListResponse("Not JSON");
    assert.deepStrictEqual(result, []);
  });

  it("trims empty titles and subtasks", () => {
    const input = "{\"tasks\":[{\"title\":\"  \",\"subtasks\":[\"Keep\"]},{\"title\":\"Ship\",\"subtasks\":[\"  \",\"Test\"]}]}";
    const result = parseTaskListResponse(input);
    assert.deepStrictEqual(result, [{ title: "Ship", subtasks: ["Test"] }]);
  });

  it("recovers tasks from truncated JSON", () => {
    const input = "{\"tasks\":[{\"title\":\"Collect receipts\",\"subtasks\":[\"Get bill\"]},{\"title\":\"Submit\"";
    const result = parseTaskListResponse(input);
    assert.deepStrictEqual(result, [
      { title: "Collect receipts", subtasks: ["Get bill"] },
      { title: "Submit", subtasks: [] }
    ]);
  });

  it("fixes grammar for task titles from JSON responses", async () => {
    const result = await fixTaskTitleGrammar("write report monday", {
      apiKey: "test-key",
      requestFn: async () => "{\"title\":\"Write report Monday\"}"
    });
    assert.strictEqual(result, "Write report Monday");
  });

  it("keeps multiline grammar responses intact instead of truncating to the first line", async () => {
    const result = await fixTaskTitleGrammar("write report monday now", {
      apiKey: "test-key",
      requestFn: async () => "Write report Monday\nnow with key points."
    });
    assert.strictEqual(result, "Write report Monday now with key points.");
  });

  it("drops wrapper lines before returning corrected grammar text", async () => {
    const result = await fixTaskTitleGrammar("fix this grammar", {
      apiKey: "test-key",
      requestFn: async () => "Sure, here's a corrected title:\nFix this grammar."
    });
    assert.strictEqual(result, "Fix this grammar.");
  });

  it("drops conversational first lines for grammar responses", async () => {
    const result = await fixTaskTitleGrammar("write better title", {
      apiKey: "test-key",
      requestFn: async () => "Sure this works\nWrite a better title."
    });
    assert.strictEqual(result, "Write a better title.");
  });

  it("strips list markers from grammar responses", async () => {
    const result = await fixTaskTitleGrammar("fix this grammar", {
      apiKey: "test-key",
      requestFn: async () => "- Fix this grammar."
    });
    assert.strictEqual(result, "Fix this grammar.");
  });

  it("falls back when grammar response starts with malformed JSON", async () => {
    const result = await fixTaskTitleGrammar("Original Title", {
      apiKey: "test-key",
      requestFn: async () => "{ title: \"Missing quotes\" "
    });
    assert.strictEqual(result, "Original Title");
  });

  it("retries grammar fixes when the model reports a truncated response", async () => {
    let callCount = 0;
    const result = await fixTaskTitleGrammar("write report monday", {
      apiKey: "test-key",
      requestFn: async () => {
        callCount += 1;
        if (callCount === 1) {
          return {
            content: "Write report Mon",
            finishReason: "length"
          };
        }
        return {
          content: "Write report Monday.",
          finishReason: "stop"
        };
      }
    });
    assert.strictEqual(callCount, 2);
    assert.strictEqual(result, "Write report Monday.");
  });

  it("returns the original title when every grammar retry is truncated", async () => {
    let callCount = 0;
    const result = await fixTaskTitleGrammar("write report monday", {
      apiKey: "test-key",
      requestFn: async () => {
        callCount += 1;
        return {
          content: "Write report Mon",
          finishReason: "length"
        };
      }
    });
    assert.strictEqual(callCount, 2);
    assert.strictEqual(result, "write report monday");
  });

  it("falls back to the original title when no key is provided", async () => {
    state.settingsCache = { groqApiKey: "" };
    global.window.prompt = () => "";
    const result = await fixTaskTitleGrammar("fix grammar pls");
    assert.strictEqual(result, "fix grammar pls");
  });

  it("uses the current grammar prompt for titles and notes while keeping their response formats", async () => {
    const requests = [];
    global.fetch = async (_url, options) => {
      const { messages } = JSON.parse(options.body);
      requests.push(messages);
      const content = messages[0].content.includes("corrected JSON array") ? '[["The note"]]' : "The title";
      return { ok: true, json: async () => ({ choices: [{ message: { content } }] }) };
    };
    state.settingsCache = { groqApiKey: "test-key" };
    assert.strictEqual(await fixTaskTitleGrammar("Teh title"), "The title");
    assert.ok(requests[0][0].content.startsWith(DEFAULT_FIX_GRAMMAR_PROMPT));

    const customPrompt = "Use sentence case.\nKeep technical abbreviations.";
    state.settingsCache.fixGrammarPrompt = ` ${customPrompt} `;
    assert.strictEqual(await fixTaskTitleGrammar("Teh title"), "The title");
    assert.deepStrictEqual(await requestTaskNotesGrammar([["Teh note"]]), [["The note"]]);
    assert.ok(requests[1][0].content.startsWith(`${customPrompt}\n\n`));
    assert.match(requests[1][0].content, /single concise title as plain text/);
    assert.deepStrictEqual(requests[1][1], { role: "user", content: "Teh title" });
    assert.ok(requests[2][0].content.startsWith(`${customPrompt}\n\n`));
    assert.match(requests[2][0].content, /line breaks, order, count, and grouping/);
    assert.deepStrictEqual(JSON.parse(requests[2][1].content), [["Teh note"]]);

    state.settingsCache.fixGrammarPrompt = " \n ";
    await requestTaskNotesGrammar([["Teh note"]]);
    assert.ok(requests[3][0].content.startsWith(DEFAULT_FIX_GRAMMAR_PROMPT));
  });

  it("groups bulk title corrections into bounded requests using the saved prompt", async () => {
    state.settingsCache = { groqApiKey: "test-key", fixGrammarPrompt: "Use sentence case." };
    const titles = Array.from({ length: 17 }, (_, index) => `Teh report ${index}`);
    const batchSizes = [];
    global.fetch = async (_url, options) => {
      const { messages } = JSON.parse(options.body);
      assert.match(messages[0].content, /^Use sentence case\./);
      const entries = Object.entries(JSON.parse(messages[1].content));
      batchSizes.push(entries.length);
      const corrections = Object.fromEntries(entries.map(([key, title]) => [key, title.replace("Teh", "The")]));
      return { ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(corrections) } }] }) };
    };
    assert.deepStrictEqual(await fixTaskTitlesGrammar(titles), titles.map((title) => title.replace("Teh", "The")));
    assert.deepStrictEqual(batchSizes, [16, 1]);
  });

  it("rejects bulk grammar results that cannot be matched to all titles", async () => {
    state.settingsCache = { groqApiKey: "test-key" };
    let content;
    global.fetch = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content } }] }) });
    const titles = ["First", "Second"];
    content = '{"0":"First"}';
    await assert.rejects(fixTaskTitlesGrammar(titles), /did not match the titles/);
    content = '{"0":"First","extra":"Second"}';
    await assert.rejects(fixTaskTitlesGrammar(titles), /missing a title/);
  });

  it("sends Notes with individual titles and keeps bulk Notes matched to their own titles", async () => {
    state.settingsCache = { groqApiKey: "test-key" };
    const titles = ["Costco Shopping List: Baby Formula, Wipes, Household Supplies, and Food Items", "Prepare Meeting"];
    const notesByTitle = ["Baby formula\nBaby wipes\nDish soap\nYogurt", "Write the quarterly budget agenda"];
    const rewrites = ["Shop at Costco", "Prepare the Quarterly Budget Agenda"];
    const requests = [];
    global.fetch = async (_url, options) => {
      const { messages } = JSON.parse(options.body);
      assert.match(messages[0].content, /Use notes to understand the task and clarify its subject/);
      assert.match(messages[0].content, /Do not list or summarize them in the title/);
      requests.push(JSON.parse(messages[1].content));
      const content = requests.length === 1 ? rewrites[0] : JSON.stringify({ 0: rewrites[0], 1: rewrites[1] });
      return { ok: true, json: async () => ({ choices: [{ message: { content } }] }) };
    };
    assert.equal(await fixTaskTitleGrammar(titles[0], { notes: notesByTitle[0] }), rewrites[0]);
    assert.deepEqual(await fixTaskTitlesGrammar(titles, { notesByTitle }), rewrites);
    const entries = titles.map((title, index) => ({ title, notes: notesByTitle[index] }));
    assert.deepEqual(requests, [entries[0], { ...entries }]);
  });

  it("preserves an ambiguous acquisition while allowing a rewrite of an explicit purchase", async () => {
    state.settingsCache = { groqApiKey: "test-key" };
    const original = "Get items for Costco trip";
    const purchase = "Buy groceries at Costco";
    const notes = "Shampoo\nDish soap";
    let content = "Buy items for Costco trip";
    global.fetch = async (_url, options) => {
      const { messages } = JSON.parse(options.body);
      assert.match(messages[0].content, /Preserve ambiguous wording/);
      return { ok: true, json: async () => ({ choices: [{ message: { content } }] }) };
    };
    assert.equal(await fixTaskTitleGrammar(original, { notes }), original);
    content = "Get items for the Costco trip";
    assert.equal(await fixTaskTitleGrammar(original, { notes }), content);
    content = JSON.stringify({ 0: "Buy items for Costco trip", 1: "Shop for groceries at Costco" });
    assert.deepEqual(await fixTaskTitlesGrammar([original, purchase], { notesByTitle: [notes, "Yogurt"] }), [original, "Shop for groceries at Costco"]);
  });

  it("keeps checklist rows out of title requests and rejects rewrites that add their details", async () => {
    state.settingsCache = { groqApiKey: "test-key" };
    const title = "Baby tasks";
    const notes = "- [ ] Refill diapers upstairs\n- [x] Refill diapers downstairs\n- [-] Clean baby station";
    const prose = "For the nursery";
    const expanded = "Refill diapers upstairs & downstairs, clean baby station";
    const requests = [];
    let content = expanded;
    global.fetch = async (_url, options) => {
      requests.push(JSON.parse(options.body).messages.at(-1).content);
      return { ok: true, json: async () => ({ choices: [{ message: { content } }] }) };
    };
    assert.equal(await fixTaskTitleGrammar(title, { notes }), title);
    content = "Nursery tasks";
    assert.equal(await fixTaskTitleGrammar(title, { notes: `${notes}\n\n${prose}` }), content);
    content = JSON.stringify({ 0: expanded, 1: "Clean baby station" });
    assert.deepEqual(await fixTaskTitlesGrammar([title, "Clean the baby station"], { notesByTitle: [notes, notes] }), [title, "Clean baby station"]);
    assert.deepEqual(requests, [title, JSON.stringify({ title, notes: prose }), JSON.stringify({ 0: title, 1: "Clean the baby station" })]);
  });

  it("keeps a compact action while applying a meaningful title rewrite", async () => {
    state.settingsCache = { groqApiKey: "test-key" };
    const title = "Prep items for Costco trip";
    const notes = "Baby wipes\nPaper towels";
    let content = "Prepare items for the Costco trip";
    global.fetch = async (_url, options) => {
      const { messages } = JSON.parse(options.body);
      assert.match(messages[0].content, /Use the fewest words that preserve the action, subject, and purpose/);
      return { ok: true, json: async () => ({ choices: [{ message: { content } }] }) };
    };
    assert.equal(await fixTaskTitleGrammar(title, { notes }), title);
    content = "Prepare Costco trip items";
    assert.equal(await fixTaskTitleGrammar(title, { notes }), "Prep Costco trip items");
  });

  it("builds lists, removes items, and cleans up listeners", async () => {
    state.settingsCache = { groqApiKey: "test-key" };
    const taskTitleInput = elements.get("task-title");
    taskTitleInput.value = "Plan project";
    global.fetch = async () => ({
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content:
                "{\"tasks\":[{\"title\":\"Plan\",\"subtasks\":[\"Research\",\"Outline\"]},{\"title\":\"Build\",\"subtasks\":[]}] }"
            }
          }
        ]
      })
    });

    const { initTaskListAssistant } = await import(`../src/ui/tasks/task-ai.js?ui=1`);
    const cleanup = initTaskListAssistant();
    const taskAiButton = elements.get("task-ai-generate");
    const clickHandlers = [...(taskAiButton._handlers.get("click") || [])];
    assert.strictEqual(clickHandlers.length, 1);
    await clickHandlers[0]();

    assert.strictEqual(state.taskAiList.length, 2);
    const taskAiOutput = elements.get("task-ai-output");
    const taskList = taskAiOutput.children[0];
    const firstTaskItem = taskList.children[0];
    const firstTitleRow = firstTaskItem.children[0];
    const firstRemoveBtn = firstTitleRow.children[1];
    assert.strictEqual(firstRemoveBtn.attributes["data-skedpal-tooltip"], "Remove suggestion");
    assert.ok(firstRemoveBtn.children[0].innerHTML.includes("<svg"));

    const firstSublist = firstTaskItem.children[1];
    const firstSubitem = firstSublist.children[0];
    const firstSubremoveBtn = firstSubitem.children[1];
    assert.strictEqual(
      firstSubremoveBtn.attributes["data-skedpal-tooltip"],
      "Remove subtask suggestion"
    );
    assert.ok(firstSubremoveBtn.children[0].innerHTML.includes("<svg"));

    const outputHandlers = [...(taskAiOutput._handlers.get("click") || [])];
    assert.strictEqual(outputHandlers.length, 1);
    const outputClick = outputHandlers[0];

    const removeButton = new FakeElement("button");
    removeButton.dataset.taskAiRemove = "1";
    outputClick({ target: removeButton });
    assert.strictEqual(state.taskAiList.length, 1);

    const subremoveButton = new FakeElement("button");
    subremoveButton.dataset.taskAiSubremove = "0:0";
    outputClick({ target: subremoveButton });
    assert.strictEqual(state.taskAiList[0].subtasks.length, 1);

    const subremoveButtonSecond = new FakeElement("button");
    subremoveButtonSecond.dataset.taskAiSubremove = "0:0";
    outputClick({ target: subremoveButtonSecond });
    assert.strictEqual(state.taskAiList[0].subtasks.length, 0);

    cleanup();
  });

  it("prompts for API key, handles empty lists, and resets", async () => {
    const taskTitleInput = elements.get("task-title");
    taskTitleInput.value = "Draft";
    global.window.prompt = () => "  new-key  ";
    global.fetch = async () => ({
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content: "Not JSON"
            }
          }
        ]
      })
    });

    const { initTaskListAssistant, resetTaskListAssistant } =
      await import(`../src/ui/tasks/task-ai.js?ui=2`);
    const cleanup = initTaskListAssistant();
    const taskAiButton = elements.get("task-ai-generate");
    const clickHandlers = [...(taskAiButton._handlers.get("click") || [])];
    await clickHandlers[0]();

    assert.strictEqual(state.settingsCache.groqApiKey, "new-key");
    const output = elements.get("task-ai-output");
    assert.strictEqual(output.classList.contains("hidden"), false);

    resetTaskListAssistant();
    assert.strictEqual(state.taskAiList.length, 0);

    cleanup();
  });

  it("handles empty titles and missing API keys", async () => {
    const { initTaskListAssistant } = await import(`../src/ui/tasks/task-ai.js?ui=3`);
    const cleanup = initTaskListAssistant();
    const taskAiButton = elements.get("task-ai-generate");
    const clickHandlers = [...(taskAiButton._handlers.get("click") || [])];
    const click = clickHandlers[0];

    const taskTitleInput = elements.get("task-title");
    taskTitleInput.value = "   ";
    await click();
    assert.ok(elements.get("task-ai-status").textContent.includes("Add a task title"));

    taskTitleInput.value = "Plan";
    global.window.prompt = () => "   ";
    await click();
    assert.ok(elements.get("task-ai-status").textContent.includes("Groq API key required"));

    cleanup();
  });

  it("renders raw output when Groq returns no JSON", async () => {
    state.settingsCache = { groqApiKey: "raw-key" };
    const taskTitleInput = elements.get("task-title");
    taskTitleInput.value = "Draft";
    global.fetch = async () => ({
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content: ""
            }
          }
        ]
      })
    });

    const { initTaskListAssistant } = await import(`../src/ui/tasks/task-ai.js?ui=4`);
    const cleanup = initTaskListAssistant();
    const taskAiButton = elements.get("task-ai-generate");
    const clickHandlers = [...(taskAiButton._handlers.get("click") || [])];
    await clickHandlers[0]();

    const output = elements.get("task-ai-output");
    const raw = output.children.find(
      (child) => child.attributes?.["data-test-skedpal"] === "task-ai-raw"
    );
    assert.ok(raw);
    assert.strictEqual(raw.textContent, "No response");

    cleanup();
  });

  it("handles Groq error responses and invalid removals", async () => {
    state.settingsCache = { groqApiKey: "bad-key" };
    const taskTitleInput = elements.get("task-title");
    taskTitleInput.value = "Fix";
    global.fetch = async () => ({
      ok: false,
      status: 401,
      statusText: "Unauthorized",
      json: async () => {
        throw new Error("no-json");
      }
    });

    const { initTaskListAssistant } = await import(`../src/ui/tasks/task-ai.js?ui=5`);
    const cleanup = initTaskListAssistant();
    const taskAiButton = elements.get("task-ai-generate");
    const clickHandlers = [...(taskAiButton._handlers.get("click") || [])];
    await clickHandlers[0]();
    assert.ok(elements.get("task-ai-status").textContent.includes("Groq request failed"));

    state.taskAiList = [{ title: "One", subtasks: [] }];
    const output = elements.get("task-ai-output");
    const outputHandlers = [...(output._handlers.get("click") || [])];
    const outputClick = outputHandlers[0];
    outputClick({ target: {} });
    assert.strictEqual(state.taskAiList.length, 1);

    const badRemove = new FakeElement("button");
    badRemove.dataset.taskAiRemove = "nope";
    outputClick({ target: badRemove });
    assert.strictEqual(state.taskAiList.length, 1);

    const removeButton = new FakeElement("button");
    removeButton.dataset.taskAiRemove = "0";
    outputClick({ target: removeButton });
    assert.strictEqual(state.taskAiList.length, 0);
    assert.ok(elements.get("task-ai-status").textContent.includes("No suggestions left"));

    cleanup();
  });

  it("handles empty prompt entries and Groq error details", async () => {
    state.settingsCache = { groqApiKey: "" };
    const taskTitleInput = elements.get("task-title");
    taskTitleInput.value = "Draft";
    global.window.prompt = () => "";

    const { initTaskListAssistant } = await import(`../src/ui/tasks/task-ai.js?ui=6`);
    const cleanup = initTaskListAssistant();
    const taskAiButton = elements.get("task-ai-generate");
    const clickHandlers = [...(taskAiButton._handlers.get("click") || [])];
    await clickHandlers[0]();
    assert.ok(elements.get("task-ai-status").textContent.includes("Groq API key required"));

    global.window.prompt = () => "key";
    global.fetch = async () => ({
      ok: false,
      status: 400,
      statusText: "Bad Request",
      json: async () => ({ error: { message: "Invalid" } })
    });
    await clickHandlers[0]();
    assert.ok(elements.get("task-ai-status").textContent.includes("Groq request failed"));

    cleanup();
  });

  it("surfaces Groq error details when JSON is returned", async () => {
    state.settingsCache = { groqApiKey: "detail-key" };
    const taskTitleInput = elements.get("task-title");
    taskTitleInput.value = "Detail";
    global.fetch = async () => ({
      ok: false,
      status: 500,
      statusText: "Server",
      json: async () => ({ detail: "Unavailable" })
    });

    const { initTaskListAssistant } = await import(`../src/ui/tasks/task-ai.js?ui=10`);
    const cleanup = initTaskListAssistant();
    const taskAiButton = elements.get("task-ai-generate");
    const clickHandlers = [...(taskAiButton._handlers.get("click") || [])];
    await clickHandlers[0]();
    assert.ok(elements.get("task-ai-status").textContent.includes("Groq request failed"));
    cleanup();
  });

  it("surfaces Groq rate limits in the task ai status", async () => {
    state.settingsCache = { groqApiKey: "rate-key" };
    const taskTitleInput = elements.get("task-title");
    taskTitleInput.value = "Detail";
    global.fetch = async () => ({
      ok: false,
      status: 429,
      statusText: "Too Many Requests",
      json: async () => ({ error: { message: "Rate limit exceeded" } })
    });

    const { initTaskListAssistant } = await import(`../src/ui/tasks/task-ai.js?ui=14`);
    const cleanup = initTaskListAssistant();
    const taskAiButton = elements.get("task-ai-generate");
    const clickHandlers = [...(taskAiButton._handlers.get("click") || [])];
    await clickHandlers[0]();
    const status = elements.get("task-ai-status").textContent;
    assert.ok(status.includes("Groq request failed"));
    assert.ok(status.includes("rate limit hit"));
    cleanup();
  });

  it("falls back to smaller Groq models after rate limits", async () => {
    state.settingsCache = { groqApiKey: "fallback-key" };
    const taskTitleInput = elements.get("task-title");
    taskTitleInput.value = "Plan project";
    const requestedModels = [];
    global.fetch = async (_url, options = {}) => {
      const body = JSON.parse(options.body || "{}");
      requestedModels.push(body.model);
      if (requestedModels.length < 3) {
        return {
          ok: false,
          status: 429,
          statusText: "Too Many Requests",
          json: async () => ({ error: { message: "Rate limit exceeded" } })
        };
      }
      return {
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                content: "{\"tasks\":[{\"title\":\"Plan\",\"subtasks\":[\"Research\"]}]}"
              }
            }
          ]
        })
      };
    };

    const { initTaskListAssistant } = await import(`../src/ui/tasks/task-ai.js?ui=15`);
    const cleanup = initTaskListAssistant();
    const taskAiButton = elements.get("task-ai-generate");
    const clickHandlers = [...(taskAiButton._handlers.get("click") || [])];
    await clickHandlers[0]();

    assert.deepStrictEqual(requestedModels, [
      "openai/gpt-oss-120b",
      "openai/gpt-oss-20b",
      "qwen/qwen3-32b"
    ]);
    assert.ok(elements.get("task-ai-status").textContent.includes("Suggested task list ready."));
    assert.deepStrictEqual(state.taskAiList, [{ title: "Plan", subtasks: ["Research"] }]);

    cleanup();
  });

  it("normalizes mixed task list payloads", () => {
    const input = "{\"tasks\":[{\"title\":123,\"subtasks\":[\" Keep \",42]},{\"title\":\"Ship\",\"subtasks\":\"nope\"}]}";
    const result = parseTaskListResponse(input);
    assert.deepStrictEqual(result, [{ title: "Ship", subtasks: [] }]);
  });

  it("returns empty lists when tasks payload is not an array", () => {
    const input = "{\"tasks\":\"nope\"}";
    const result = parseTaskListResponse(input);
    assert.deepStrictEqual(result, []);
  });

  it("recovers loose task lists from truncated text", () => {
    const input = "\"title\":\"One\",\"subtasks\":[\"A\",\"B\" \"title\":\"Two\"";
    const result = parseTaskListResponse(input);
    assert.deepStrictEqual(result, [
      { title: "One", subtasks: ["A", "B"] },
      { title: "Two", subtasks: [] }
    ]);
  });

  it("returns empty lists when loose parsing has no closing title quote", () => {
    const input = "\"title\":\"Broken";
    const result = parseTaskListResponse(input);
    assert.deepStrictEqual(result, []);
  });

  it("parses loose tasks with open subtasks blocks", () => {
    const input = "\"title\":\"One\",\"subtasks\":[A,B";
    const result = parseTaskListResponse(input);
    assert.deepStrictEqual(result, [{ title: "One", subtasks: [] }]);
  });

  it("uses loose parsing status when JSON is truncated", async () => {
    state.settingsCache = { groqApiKey: "loose-key" };
    const taskTitleInput = elements.get("task-title");
    taskTitleInput.value = "Draft";
    global.fetch = async () => ({
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content: "\"title\":\"Loose\",\"subtasks\":[\"A\"]"
            }
          }
        ]
      })
    });

    const { initTaskListAssistant } = await import(`../src/ui/tasks/task-ai.js?ui=7`);
    const cleanup = initTaskListAssistant();
    const taskAiButton = elements.get("task-ai-generate");
    const clickHandlers = [...(taskAiButton._handlers.get("click") || [])];
    await clickHandlers[0]();
    assert.ok(elements.get("task-ai-status").textContent.includes("truncated"));
    cleanup();
  });

  it("ignores invalid subtask removals", async () => {
    state.taskAiList = [{ title: "One", subtasks: ["Sub"] }];
    const { initTaskListAssistant } = await import(`../src/ui/tasks/task-ai.js?ui=8`);
    const cleanup = initTaskListAssistant();
    const output = elements.get("task-ai-output");
    const outputHandlers = [...(output._handlers.get("click") || [])];
    const outputClick = outputHandlers[0];

    const invalid = new FakeElement("button");
    invalid.dataset.taskAiSubremove = "bad";
    outputClick({ target: invalid });
    assert.strictEqual(state.taskAiList[0].subtasks.length, 1);

    const invalidParts = new FakeElement("button");
    invalidParts.dataset.taskAiSubremove = "1:two";
    outputClick({ target: invalidParts });
    assert.strictEqual(state.taskAiList[0].subtasks.length, 1);

    cleanup();
  });

  it("ignores subtask removals for missing task entries", async () => {
    state.taskAiList = [];
    const { initTaskListAssistant } = await import(`../src/ui/tasks/task-ai.js?ui=11`);
    const cleanup = initTaskListAssistant();
    const output = elements.get("task-ai-output");
    const outputHandlers = [...(output._handlers.get("click") || [])];
    const outputClick = outputHandlers[0];

    const missingTaskRemove = new FakeElement("button");
    missingTaskRemove.dataset.taskAiSubremove = "1:0";
    outputClick({ target: missingTaskRemove });
    assert.strictEqual(state.taskAiList.length, 0);

    cleanup();
  });

  it("short-circuits button clicks when outputs are missing", async () => {
    domRefs.taskAiButton = elements.get("task-ai-generate");
    domRefs.taskAiStatus = elements.get("task-ai-status");
    domRefs.taskAiOutput = null;
    domRefs.taskTitleInput = elements.get("task-title");
    const taskTitleInput = elements.get("task-title");
    taskTitleInput.value = "No output";

    const { initTaskListAssistant } = await import(`../src/ui/tasks/task-ai.js?ui=12`);
    const cleanup = initTaskListAssistant();
    const taskAiButton = elements.get("task-ai-generate");
    const clickHandlers = [...(taskAiButton._handlers.get("click") || [])];
    await clickHandlers[0]();
    assert.strictEqual(elements.get("task-ai-status").textContent, "");
    cleanup();
  });

  it("no-ops status and loading updates when elements are missing", async () => {
    domRefs.taskAiButton = null;
    domRefs.taskAiStatus = null;
    domRefs.taskAiOutput = null;
    domRefs.taskTitleInput = null;
    const { resetTaskListAssistant, initTaskListAssistant } =
      await import(`../src/ui/tasks/task-ai.js?ui=13`);
    assert.doesNotThrow(() => resetTaskListAssistant());
    const cleanup = initTaskListAssistant();
    cleanup();
  });

  it("no-ops when task ai elements are missing", async () => {
    const originalDocument = global.document;
    global.document = {
      querySelectorAll: () => [],
      querySelector: () => null,
      getElementById: (id) => (id === "task-ai-generate" ? null : null),
      createElement: (tagName) => new FakeElement(tagName)
    };
    const { initTaskListAssistant, resetTaskListAssistant } =
      await import(`../src/ui/tasks/task-ai.js?ui=9`);
    assert.doesNotThrow(() => resetTaskListAssistant());
    const cleanup = initTaskListAssistant();
    cleanup();
    global.document = originalDocument;
  });

  afterEach(() => {
    global.document = originalDocument;
    global.window = originalWindow;
    global.fetch = originalFetch;
    global.HTMLElement = originalHTMLElement;
  });
});
