import "fake-indexeddb/auto";
import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";
import { deleteChatSkill, getAllChatSkills } from "../src/data/db.js";

let initChatSkillsSettings;
let saveChatSkillFromSettings;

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

  contains(name) {
    return this.values.has(name);
  }
}

function dataKeyFromAttr(name) {
  return name
    .slice(5)
    .split("-")
    .map((part, index) => (index === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1)))
    .join("");
}

class FakeElement {
  constructor(tagName = "div", id = "") {
    this.tagName = tagName.toUpperCase();
    this.id = id;
    this.children = [];
    this.parentElement = null;
    this.attributes = {};
    this.dataset = {};
    this.listeners = {};
    this.value = "";
    this.textContent = "";
    this.hidden = false;
    this._className = "";
    this.classList = new FakeClassList();
    this.focused = false;
  }

  get className() {
    return this._className;
  }

  set className(value) {
    this._className = String(value || "");
    this.classList = new FakeClassList(this._className);
  }

  set innerHTML(_value) {
    this.children = [];
  }

  get innerHTML() {
    return "";
  }

  appendChild(child) {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  setAttribute(name, value) {
    const stringValue = String(value);
    this.attributes[name] = stringValue;
    if (name.startsWith("data-")) {
      this.dataset[dataKeyFromAttr(name)] = stringValue;
    }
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
    if (selector === "[data-chat-skill-edit]" && this.dataset.chatSkillEdit !== undefined) {
      return this;
    }
    if (selector === "[data-chat-skill-delete]" && this.dataset.chatSkillDelete !== undefined) {
      return this;
    }
    return this.parentElement?.closest?.(selector) || null;
  }

  focus() {
    this.focused = true;
  }
}

class FakeDocument {
  constructor() {
    this.elements = new Map();
    this.body = new FakeElement("body");
    this.listeners = {};
  }

  createElement(tagName) {
    return new FakeElement(tagName);
  }

  create(id, tagName = "div") {
    const element = new FakeElement(tagName, id);
    this.elements.set(id, element);
    return element;
  }

  getElementById(id) {
    return this.elements.get(id) || null;
  }

  querySelector() {
    return null;
  }

  querySelectorAll() {
    return [];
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
const originalCrypto = global.crypto;

function buildRefs() {
  const root = new FakeDocument();
  root.create("chat-skill-add", "button");
  const modal = root.create("chat-skill-modal");
  modal.hidden = true;
  modal.classList.add("hidden");
  root.create("chat-skill-form", "form");
  root.create("chat-skill-list");
  root.create("chat-skill-modal-title");
  root.create("chat-skill-name", "input");
  root.create("chat-skill-trigger", "input");
  root.create("chat-skill-instructions", "textarea");
  root.create("chat-skill-save", "button");
  root.create("chat-skill-cancel", "button");
  root.create("chat-skill-status", "span");
  return root;
}

async function clearSkills() {
  const skills = await getAllChatSkills();
  await Promise.all(skills.map((skill) => deleteChatSkill(skill.id)));
}

async function flushAsync() {
  await Promise.resolve();
  await Promise.resolve();
}

function findByTestAttr(root, value) {
  if (root?.attributes?.["data-test-skedpal"] === value) {
    return root;
  }
  for (const child of root?.children || []) {
    const match = findByTestAttr(child, value);
    if (match) {return match;}
  }
  return null;
}

describe("settings chat skills", () => {
  beforeEach(async () => {
    Object.defineProperty(globalThis, "crypto", {
      configurable: true,
      value: { randomUUID: () => "skill-generated" }
    });
    global.document = new FakeDocument();
    ({ initChatSkillsSettings, saveChatSkillFromSettings } = await import("../src/ui/settings-chat-skills.js"));
    await clearSkills();
  });

  afterEach(() => {
    global.document = originalDocument;
    Object.defineProperty(globalThis, "crypto", {
      configurable: true,
      value: originalCrypto
    });
  });

  it("creates, edits, and deletes chat skills from settings", async () => {
    const root = buildRefs();
    global.document = root;
    const cleanup = initChatSkillsSettings(root);
    await flushAsync();

    root.getElementById("chat-skill-add").listeners.click({ preventDefault() {} });
    assert.strictEqual(root.getElementById("chat-skill-modal").hidden, false);
    assert.strictEqual(root.getElementById("chat-skill-modal-title").textContent, "Add skill");
    assert.strictEqual(root.getElementById("chat-skill-name").focused, true);

    root.getElementById("chat-skill-name").value = "Daily standup";
    root.getElementById("chat-skill-trigger").value = "$ Daily Standup";
    root.getElementById("chat-skill-instructions").value = "Create standup notes.";
    await root.getElementById("chat-skill-form").listeners.submit({ preventDefault() {} });

    let skills = await getAllChatSkills();
    assert.strictEqual(skills.length, 1);
    assert.strictEqual(skills[0].trigger, "daily-standup");
    assert.strictEqual(root.getElementById("chat-skill-list").children.length, 1);
    assert.strictEqual(root.getElementById("chat-skill-modal").hidden, true);
    assert.strictEqual(root.getElementById("chat-skill-name").value, "Daily standup");

    const row = root.getElementById("chat-skill-list").children[0];
    const editButton = row.children[1].children[0];
    const deleteButton = row.children[1].children[1];
    assert.ok(editButton.className.includes("title-icon-btn--edit"));
    assert.ok(deleteButton.className.includes("title-icon-btn--delete"));
    assert.strictEqual(editButton.attributes["aria-label"], "Edit skill");
    assert.strictEqual(deleteButton.attributes["aria-label"], "Delete skill");
    assert.ok(findByTestAttr(editButton, "chat-skill-edit-icon"));
    assert.ok(findByTestAttr(deleteButton, "chat-skill-delete-icon"));

    await root.getElementById("chat-skill-list").listeners.click({
      preventDefault() {},
      target: editButton
    });
    assert.strictEqual(root.getElementById("chat-skill-name").value, "Daily standup");
    assert.strictEqual(root.getElementById("chat-skill-modal").hidden, false);
    assert.strictEqual(root.getElementById("chat-skill-modal-title").textContent, "Edit skill");

    root.getElementById("chat-skill-trigger").value = "$ Standup Notes";
    root.getElementById("chat-skill-trigger").listeners.blur({
      currentTarget: root.getElementById("chat-skill-trigger")
    });
    assert.strictEqual(root.getElementById("chat-skill-trigger").value, "standup-notes");

    root.getElementById("chat-skill-cancel").listeners.click({ preventDefault() {} });
    assert.strictEqual(root.getElementById("chat-skill-name").value, "Daily standup");
    assert.strictEqual(root.getElementById("chat-skill-modal-title").textContent, "Edit skill");
    assert.strictEqual(root.getElementById("chat-skill-modal").hidden, true);

    root.getElementById("chat-skill-add").listeners.click({ preventDefault() {} });
    assert.strictEqual(root.getElementById("chat-skill-name").value, "");
    assert.strictEqual(root.getElementById("chat-skill-modal-title").textContent, "Add skill");
    assert.strictEqual(root.getElementById("chat-skill-modal").hidden, false);
    root.listeners.keydown({ key: "Enter", preventDefault() {} });
    assert.strictEqual(root.getElementById("chat-skill-modal").hidden, false);
    root.listeners.keydown({ key: "Escape", preventDefault() {} });
    assert.strictEqual(root.getElementById("chat-skill-modal").hidden, true);
    root.listeners.keydown({ key: "Escape", preventDefault() {} });
    assert.strictEqual(root.getElementById("chat-skill-modal").hidden, true);

    root.getElementById("chat-skill-add").listeners.click({ preventDefault() {} });
    assert.strictEqual(root.getElementById("chat-skill-modal").listeners.click, undefined);
    assert.strictEqual(root.getElementById("chat-skill-modal").hidden, false);
    root.getElementById("chat-skill-cancel").listeners.click({ preventDefault() {} });
    assert.strictEqual(root.getElementById("chat-skill-modal").hidden, true);

    await root.getElementById("chat-skill-list").listeners.click({
      preventDefault() {},
      target: root.getElementById("chat-skill-list")
    });

    await root.getElementById("chat-skill-list").listeners.click({
      preventDefault() {},
      target: { closest: () => ({ dataset: { chatSkillEdit: "missing" } }) }
    });

    await root.getElementById("chat-skill-list").listeners.click({
      preventDefault() {},
      target: { closest: (selector) => selector === "[data-chat-skill-delete]" ? { dataset: { chatSkillDelete: "missing" } } : null }
    });

    await editButton.closest("[data-chat-skill-edit]");
    await root.getElementById("chat-skill-list").listeners.click({
      preventDefault() {},
      target: editButton
    });
    root.getElementById("chat-skill-name").value = "Standup";
    await root.getElementById("chat-skill-form").listeners.submit({ preventDefault() {} });
    skills = await getAllChatSkills();
    assert.strictEqual(skills[0].name, "Standup");

    const refreshedDeleteButton = root.getElementById("chat-skill-list").children[0].children[1].children[1];
    await root.getElementById("chat-skill-list").listeners.click({
      preventDefault() {},
      target: refreshedDeleteButton
    });
    assert.deepStrictEqual(await getAllChatSkills(), []);

    cleanup();
    assert.strictEqual(root.getElementById("chat-skill-form").listeners.submit, undefined);
    assert.strictEqual(root.listeners.keydown, undefined);
  });

  it("closes the modal when deleting the skill currently being edited", async () => {
    const root = buildRefs();
    global.document = root;
    const cleanup = initChatSkillsSettings(root);
    await flushAsync();

    root.getElementById("chat-skill-add").listeners.click({ preventDefault() {} });
    root.getElementById("chat-skill-name").value = "Daily standup";
    root.getElementById("chat-skill-trigger").value = "daily-standup";
    root.getElementById("chat-skill-instructions").value = "Create standup notes.";
    await root.getElementById("chat-skill-form").listeners.submit({ preventDefault() {} });

    const row = root.getElementById("chat-skill-list").children[0];
    const editButton = row.children[1].children[0];
    await root.getElementById("chat-skill-list").listeners.click({
      preventDefault() {},
      target: editButton
    });
    assert.strictEqual(root.getElementById("chat-skill-modal").hidden, false);

    const deleteButton = row.children[1].children[1];
    await root.getElementById("chat-skill-list").listeners.click({
      preventDefault() {},
      target: deleteButton
    });

    assert.deepStrictEqual(await getAllChatSkills(), []);
    assert.strictEqual(root.getElementById("chat-skill-modal").hidden, true);
    cleanup();
  });

  it("validates required fields and duplicate triggers before saving", async () => {
    const root = buildRefs();
    global.document = root;
    const refs = {
      add: root.getElementById("chat-skill-add"),
      name: root.getElementById("chat-skill-name"),
      trigger: root.getElementById("chat-skill-trigger"),
      instructions: root.getElementById("chat-skill-instructions"),
      list: root.getElementById("chat-skill-list"),
      modal: root.getElementById("chat-skill-modal"),
      modalTitle: root.getElementById("chat-skill-modal-title"),
      status: root.getElementById("chat-skill-status"),
      submit: root.getElementById("chat-skill-save"),
      cancel: root.getElementById("chat-skill-cancel")
    };

    await assert.rejects(
      () => saveChatSkillFromSettings(refs),
      /Name is required/
    );

    refs.name.value = "!!!";
    refs.instructions.value = "Do work.";
    await assert.rejects(
      () => saveChatSkillFromSettings(refs),
      /Trigger is required/
    );

    refs.name.value = "Daily standup";
    refs.trigger.value = "daily-standup";
    refs.instructions.value = "";
    await assert.rejects(
      () => saveChatSkillFromSettings(refs),
      /Instructions are required/
    );

    refs.instructions.value = "Create standup notes.";
    await saveChatSkillFromSettings(refs);
    refs.name.value = "Duplicate";
    refs.trigger.value = "daily-standup";
    refs.instructions.value = "Duplicate notes.";
    await assert.rejects(
      () => saveChatSkillFromSettings(refs),
      /\$daily-standup already exists/
    );
  });

  it("handles missing settings markup without listeners", () => {
    const cleanup = initChatSkillsSettings({ getElementById: () => null });

    assert.doesNotThrow(() => cleanup());
  });
});
