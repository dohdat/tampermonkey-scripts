const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { runInNewContext } = require("node:vm");

const GitLabAutoReviewers = require("./code-review.js");

class FakeElement {
  constructor(tagName) {
    this.tagName = tagName;
    this.nodeType = 1;
    this.children = [];
    this.dataset = {};
    this.style = {};
    this.textContent = "";
    this.attributes = {};
    this.className = "";
    this.listeners = {};
    this.classList = {
      add: (...names) => {
        const classes = new Set(this.className.split(/\s+/u).filter(Boolean));
        names.forEach((name) => classes.add(name));
        this.className = [...classes].join(" ");
      },
      remove: (...names) => {
        const classes = new Set(this.className.split(/\s+/u).filter(Boolean));
        names.forEach((name) => classes.delete(name));
        this.className = [...classes].join(" ");
      },
      contains: (name) => this.className.split(/\s+/u).includes(name),
      toggle: (name) => {
        const hasClass = this.classList.contains(name);
        if (hasClass) this.classList.remove(name);
        else this.classList.add(name);
        return !hasClass;
      },
    };
  }

  get firstChild() {
    return this.children[0] || null;
  }

  get firstElementChild() {
    return this.firstChild;
  }

  get lastElementChild() {
    return this.children.at(-1) || null;
  }

  get parentNode() {
    return this.parentElement;
  }

  appendChild(child) {
    child.remove();
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  append(...children) {
    children.forEach((child) => this.appendChild(child));
  }

  replaceChildren(...children) {
    this.children.slice().forEach((child) => child.remove());
    children.forEach((child) => this.appendChild(child));
  }

  insertBefore(child, referenceChild) {
    child.remove();
    child.parentElement = this;
    const index = referenceChild ? this.children.indexOf(referenceChild) : -1;
    if (index === -1) this.children.push(child);
    else this.children.splice(index, 0, child);
    return child;
  }

  insertAdjacentElement(_position, child) {
    return this.parentElement.appendChild(child);
  }

  after(child) {
    const siblings = this.parentElement.children;
    this.parentElement.insertBefore(child, siblings[siblings.indexOf(this) + 1]);
  }

  addEventListener(name, listener) {
    this.listeners[name] = listener;
  }

  removeEventListener(name) {
    delete this.listeners[name];
  }

  remove() {
    if (!this.parentElement) return;
    this.parentElement.children = this.parentElement.children.filter((child) => child !== this);
    this.parentElement = null;
  }

  removeChild(child) {
    child.remove();
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
  }

  getAttribute(name) {
    return this.attributes[name];
  }

  hasAttribute(name) {
    return Object.hasOwn(this.attributes, name);
  }

  removeAttribute(name) {
    delete this.attributes[name];
    if (name === "id") delete this.id;
  }

  toggleAttribute(name, enabled) {
    if (enabled) this.setAttribute(name, "");
    else this.removeAttribute(name);
  }

  matches(selector) {
    return selector.split(",").some((part) => matchesSelector(this, part.trim()));
  }

  closest(selector) {
    return this.matches(selector) ? this : this.parentElement?.closest(selector) || null;
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }

  querySelectorAll(selector, matches = []) {
    this.children.forEach((child) => {
      if (child.matches(selector)) {
        matches.push(child);
      }
      child.querySelectorAll?.(selector, matches);
    });
    return matches;
  }
}

function matchesSelector(element, selector) {
  if (selector.startsWith("#")) return element.id === selector.slice(1);
  if (selector === "time[datetime]") return element.tagName === "time" && element.hasAttribute("datetime");
  const roleMatch = selector.match(/^\[data-auto-reviewers-role="([^"]+)"\]$/);
  if (roleMatch) return element.dataset.autoReviewersRole === roleMatch[1];

  const testIdMatch = selector.match(/^\[data-testid="([^"]+)"\]$/);
  if (testIdMatch) return element.dataset.testid === testIdMatch[1];

  const attributeMatch = selector.match(/^\[([\w-]+)="([^"]+)"\]$/);
  if (attributeMatch) return element.getAttribute(attributeMatch[1]) === attributeMatch[2];
  if (selector === "section.crud") return element.tagName === "section" && element.classList.contains("crud");

  if (selector.startsWith(".")) {
    return element.classList.contains(selector.slice(1));
  }

  return element.tagName === selector;
}

function runUserscript(url, document, savedState = {}) {
  const source = readFileSync(require.resolve("./code-review.js"), "utf8");
  const storage = new Map(Object.entries(savedState));
  const observers = [];
  const timers = new Map();
  let nextTimeoutId = 0;
  const window = new FakeElement("window");
  window.location = new URL(url);
  window.setTimeout = (callback) => {
    const id = ++nextTimeoutId;
    timers.set(id, callback);
    return id;
  };
  window.clearTimeout = (id) => timers.delete(id);
  window.getComputedStyle = (element) => element.style;
  window.requestIdleCallback = (callback) => callback();

  document.head = document.appendChild(new FakeElement("head"));
  document.createElement = (tag) => new FakeElement(tag);
  document.getElementById = (id) => document.querySelector("#" + id);

  class MutationObserver {
    constructor(callback) {
      this.callback = callback;
      observers.push(this);
    }
    observe() { this.active = true; }
    disconnect() { this.active = false; }
  }

  window.MutationObserver = MutationObserver;
  const context = {
    document,
    window,
    MutationObserver,
    HTMLElement: FakeElement,
    Node: { ELEMENT_NODE: 1 },
    console: { log() {}, warn() {} },
    setTimeout: window.setTimeout,
    clearTimeout: window.clearTimeout,
    queueMicrotask: (callback) => callback(),
    URL,
    URLSearchParams,
    localStorage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: (key) => storage.delete(key),
    },
  };

  function inject() {
    runInNewContext(source, context);
  }

  inject();
  return { window, storage, observers, timers, inject };
}

function appendTestElement(parent, tag, testId, text = "") {
  const element = new FakeElement(tag);
  element.dataset.testid = testId;
  element.textContent = text;
  return parent.appendChild(element);
}

test("the merged userscript filters the GitLab dashboard using the existing hidden MR data", () => {
  const document = new FakeElement("html");
  document.readyState = "loading";
  const { window, storage } = runUserscript("https://cd.splunkdev.com/dashboard/merge_requests", document, {
    hiddenMRs: '["29","30"]',
    hiddenMRsMeta: '{"30":{"updatedAt":"2026-12-01T00:00:00Z"}}',
  });
  document.body = document.appendChild(new FakeElement("body"));
  const list = appendTestElement(document.body, "div", "merge-request-dashboard-list");
  const approved = appendTestElement(list, "div", "merge-request");
  appendTestElement(approved, "span", "mr-approvals", "2/2");
  const approvedByYou = appendTestElement(list, "div", "merge-request");
  appendTestElement(approvedByYou, "span", "mr-appovals", "1/2")
    .setAttribute("aria-label", "1 of 2 given. You've approved");
  const assigned = appendTestElement(list, "div", "merge-request");
  const cells = Array.from({ length: 3 }, () => assigned.appendChild(new FakeElement("div")));
  cells.forEach((cell) => cell.setAttribute("role", "cell"));
  appendTestElement(cells[2], "span", "assigned-user").setAttribute("data-username", "DDO");
  const draft = appendTestElement(list, "div", "merge-request");
  appendTestElement(draft, "a", "issuable-title", "Draft: refactor tests");
  const hidden = appendTestElement(list, "div", "merge-request");
  hidden.setAttribute("data-iid", "29");
  const updated = appendTestElement(list, "div", "merge-request");
  updated.setAttribute("data-iid", "30");
  updated.appendChild(new FakeElement("time")).setAttribute("datetime", "2026-12-02T00:00:00Z");

  document.listeners.DOMContentLoaded();
  assert.equal(document.getElementById("mr-loading-message"), null);
  assert.equal(document.getElementById("auto-reviewers-style"), null);
  assert.ok(document.getElementById("go-my-mr-btn"));
  assert.equal(approved.style.display, "none");
  assert.equal(approvedByYou.style.display, "none");
  assert.equal(assigned.style.display, "none");
  assert.equal(draft.style.display, "none");
  assert.equal(hidden.style.display, "none");
  assert.equal(updated.style.display, "");
  assert.deepEqual(JSON.parse(storage.get("hiddenMRs")), ["29"]);

  document.getElementById("toggle-approved-btn").listeners.click();
  assert.equal(approved.style.display, "");
  assert.equal(approvedByYou.style.display, "");
  assert.equal(assigned.style.display, "");
  assert.equal(draft.style.display, "");
  assert.equal(hidden.style.display, "none");

  const hideAll = document.getElementById("hide-all-btn");
  hideAll.listeners.click();
  assert.equal(updated.style.display, "none");
  assert.equal(approved.style.display, "");
  assert.deepEqual(JSON.parse(storage.get("hiddenMRs")), ["29", "30"]);
  hideAll.listeners.click();
  assert.equal(updated.style.display, "");
  assert.equal(hidden.style.display, "");
  assert.equal(storage.has("hiddenMRs"), false);
  window.__gitlabMrHideState.teardown();
});

test("dashboard filters each list as its rows arrive and keeps pending or errored lists visible", () => {
  const document = new FakeElement("html");
  document.body = document.appendChild(new FakeElement("body"));
  const { window, observers, timers } = runUserscript("https://cd.splunkdev.com/dashboard/merge_requests", document);
  const [observer] = observers;
  window.requestIdleCallback = () => assert.fail("Dashboard filtering must not wait for an idle callback");

  const assigned = appendTestElement(document.body, "section", "merge-request-dashboard-list");
  assigned.className = "crud";
  const review = appendTestElement(document.body, "section", "merge-request-dashboard-list");
  review.className = "crud";
  const reviewCount = appendTestElement(review, "span", "merge-request-list-count", "-");
  const approved = appendTestElement(assigned, "div", "merge-request");
  appendTestElement(approved, "span", "mr-approvals", "2/2");
  const visible = appendTestElement(assigned, "div", "merge-request");
  observer.callback([
    { type: "childList", target: document.body, addedNodes: [assigned, review], removedNodes: [] },
  ]);

  assert.equal(approved.style.display, "none");
  assert.ok(visible.querySelector(".custom-hide-mr-btn"));
  assert.equal(assigned.style.display, "");
  assert.equal(review.style.display, "");
  assert.equal(document.getElementById("mr-loading-message"), null);
  assert.equal(timers.size, 0);

  visible.querySelector(".custom-hide-mr-btn").listeners.click({ preventDefault() {}, stopPropagation() {} });
  assert.equal(assigned.style.display, "none");
  assert.equal(timers.size, 0);

  reviewCount.textContent = "1";
  const error = appendTestElement(review, "div", "load-error");
  error.setAttribute("role", "alert");
  observer.callback([{ type: "childList", target: review, addedNodes: [error], removedNodes: [] }]);
  assert.equal(review.style.display, "");
  assert.equal(timers.size, 0);

  error.remove();
  const reviewed = appendTestElement(review, "div", "merge-request");
  appendTestElement(reviewed, "span", "mr-approvals", "1/1");
  observer.callback([{ type: "childList", target: review, addedNodes: [reviewed], removedNodes: [error] }]);
  assert.equal(reviewed.style.display, "none");
  assert.equal(timers.size, 0);
  const emptyMessage = document.getElementById("mr-empty-message");
  assert.equal(emptyMessage.style.display, "");

  review.setAttribute("aria-busy", "true");
  observer.callback([{ type: "attributes", target: review }]);
  assert.equal(emptyMessage.style.display, "none");
  assert.equal(review.style.display, "");
  window.__gitlabMrHideState.teardown();
});

test("dashboard ignores unrelated document mutations", () => {
  const document = new FakeElement("html");
  document.body = document.appendChild(new FakeElement("body"));
  const { window, observers } = runUserscript("https://cd.splunkdev.com/dashboard/merge_requests", document);
  const [observer] = observers;
  const list = appendTestElement(document.body, "div", "merge-request-dashboard-list");
  const approved = appendTestElement(list, "div", "merge-request");
  const badge = appendTestElement(approved, "span", "mr-approvals", "1/2");
  badge.setAttribute("aria-label", "1 of 2 given. You've approved");
  const sidebar = appendTestElement(document.body, "aside", "sidebar");
  const link = appendTestElement(sidebar, "a", "home-link");

  observer.callback([{ type: "childList", target: sidebar, addedNodes: [link], removedNodes: [] }]);
  assert.equal(approved.querySelector(".custom-hide-mr-btn"), null);
  observer.callback([{ type: "attributes", target: badge }]);
  assert.equal(approved.style.display, "none");
  badge.setAttribute("aria-label", "1 of 2 given");
  observer.callback([{ type: "attributes", target: badge }]);
  assert.equal(approved.style.display, "");
  window.__gitlabMrHideState.teardown();
});

test("the review workspace follows internal MR navigation and remains single on reinjection", () => {
  const document = new FakeElement("html");
  document.body = document.appendChild(new FakeElement("body"));
  const main = document.body.appendChild(new FakeElement("main"));
  const unrelatedRow = appendTestElement(document.body, "div", "merge-request");
  const { window, observers, inject } = runUserscript("https://cd.splunkdev.com/dashboard/issues", document);
  assert.equal(unrelatedRow.querySelector(".custom-hide-mr-btn"), null);
  assert.ok(document.getElementById("go-my-mr-btn"));
  assert.equal(document.getElementById("auto-reviewers-style"), null);

  const description = appendTestElement(main, "div", "description-content");
  description.scrollHeight = 800;
  window.location = new URL("https://cd.splunkdev.com/team/project/-/merge_requests/12");
  window.listeners.popstate();
  assert.ok(document.getElementById("auto-reviewers-style"));
  assert.ok(document.getElementById("go-my-mr-btn"));
  const oldToggle = document.querySelector('[data-auto-reviewers-role="description-toggle"]');
  assert.ok(oldToggle.listeners.click);

  inject();
  assert.equal(oldToggle.listeners.click, undefined);
  assert.equal(document.querySelectorAll("#gitlab-mr-actions").length, 1);
  assert.equal(document.querySelectorAll("#auto-reviewers-style").length, 1);
  assert.equal(observers.filter((observer) => observer.active).length, 2);

  window.location = new URL("https://cd.splunkdev.com/dashboard/merge_requests/search?assignee_username=ddo");
  window.listeners.popstate();
  assert.equal(document.getElementById("auto-reviewers-style"), null);
  assert.equal(observers.filter((observer) => observer.active).length, 1);
  assert.ok(document.getElementById("go-review-mr-btn"));
  window.__gitlabMrHideState.teardown();
});

test("the MR shortcut stays inline as a merge request header loads and re-renders", () => {
  const document = new FakeElement("html");
  document.body = document.appendChild(new FakeElement("body"));
  const main = document.body.appendChild(new FakeElement("main"));
  const { window, observers } = runUserscript("https://cd.splunkdev.com/team/project/-/merge_requests/12", document);
  const shortcut = document.getElementById("gitlab-mr-actions");
  assert.equal(shortcut.parentElement, main);
  assert.equal(shortcut.dataset.placement, "inline");
  assert.equal(document.getElementById("go-my-mr-btn").href,
    "https://cd.splunkdev.com/dashboard/merge_requests/search?assignee_username=ddo");

  const header = main.appendChild(new FakeElement("div"));
  header.className = "detail-page-header";
  const headerActions = header.appendChild(new FakeElement("div"));
  headerActions.className = "js-issuable-actions";
  const dashboardObserver = observers.at(-1);
  dashboardObserver.callback([{ type: "childList", target: main, addedNodes: [header], removedNodes: [] }]);
  assert.equal(shortcut.parentElement, headerActions);
  assert.equal(headerActions.dataset.testSkedpal, "gitlab-mr-detail-header-actions");

  const replacement = new FakeElement("div");
  replacement.className = headerActions.className;
  header.replaceChildren(replacement);
  dashboardObserver.callback([{ type: "childList", target: header, addedNodes: [replacement], removedNodes: [headerActions] }]);
  assert.equal(shortcut.parentElement, replacement);
  assert.deepEqual(document.querySelectorAll("#gitlab-mr-actions"), [shortcut]);
  window.__gitlabMrHideState.teardown();
});

test("public GitLab gets MR filters without internal Codex controls or navigation links", () => {
  const document = new FakeElement("html");
  document.body = document.appendChild(new FakeElement("body"));
  const row = appendTestElement(document.body, "div", "merge-request");
  appendTestElement(row, "a", "issuable-title", "Draft: refactor tests");
  const { window } = runUserscript("https://gitlab.com/team/project/-/merge_requests", document, {
    hiddenMRs: "invalid old data",
  });
  assert.equal(row.style.display, "none");
  assert.ok(document.getElementById("toggle-approved-btn"));
  assert.equal(document.getElementById("go-my-mr-btn"), null);

  window.location = new URL("https://gitlab.com/team/project/-/merge_requests/12");
  window.listeners.popstate();
  assert.equal(document.getElementById("auto-reviewers-style"), null);
  assert.equal(document.getElementById("gitlab-mr-actions"), null);
  window.__gitlabMrHideState.teardown();
});

test("buildCodexLaunchUrl includes cwd, title, and prompt for the launcher protocol", () => {
  const prompt = GitLabAutoReviewers.buildReviewPrompt("feature/ITSI-44173", "author");
  const launchUrl = GitLabAutoReviewers.buildCodexLaunchUrl(
    "feature/ITSI-44173",
    "Fix reviewer flow",
    prompt,
  );
  const parsedUrl = new URL(launchUrl);

  assert.equal(parsedUrl.protocol, "codex-review:");
  assert.equal(parsedUrl.searchParams.get("cwd"), "C:\\Users\\datd\\Repos\\app-itsi");
  assert.equal(
    parsedUrl.searchParams.get("title"),
    "codex-review | Fix reviewer flow",
  );
  assert.equal(parsedUrl.searchParams.get("prompt"), prompt);
  assert.equal(parsedUrl.searchParams.get("remote"), null);
});

test("buildCodexLaunchUrl requests the remote launcher when remote is set", () => {
  const prompt = GitLabAutoReviewers.buildReviewPrompt("feature/ITSI-44173", "ddo");
  const launchUrl = GitLabAutoReviewers.buildCodexLaunchUrl(
    "feature/ITSI-44173",
    "Fix reviewer flow",
    prompt,
    { remote: true },
  );
  const parsedUrl = new URL(launchUrl);

  assert.equal(parsedUrl.searchParams.get("remote"), "1");
});

test("buildCodexLaunchUrl includes the GitLab repository URL and matching local checkout", () => {
  const originalWindow = global.window;
  global.window = {
    location: {
      origin: "https://cd.splunkdev.com",
    },
  };

  try {
    const launchUrl = GitLabAutoReviewers.buildCodexLaunchUrl(
      "feature/OLLY-123",
      "Review Olly",
      "Review this branch",
      { gitLabProjectPath: "observability/shared/olly" },
    );
    const parsedUrl = new URL(launchUrl);

    assert.equal(
      parsedUrl.searchParams.get("repository"),
      "https://cd.splunkdev.com/observability/shared/olly.git",
    );
    assert.equal(parsedUrl.searchParams.get("cwd"), "C:\\Users\\datd\\Repos\\olly");
  } finally {
    global.window = originalWindow;
  }
});

test("buildCodexLaunchUrl omits a copied remote prompt from the protocol URL", () => {
  const launchUrl = GitLabAutoReviewers.buildCodexLaunchUrl(
    "feature/ITSI-44173",
    "Fix reviewer flow",
    "A review prompt that is already on the clipboard",
    { remote: true, omitPrompt: true },
  );
  const parsedUrl = new URL(launchUrl);

  assert.equal(parsedUrl.searchParams.get("remote"), "1");
  assert.equal(parsedUrl.searchParams.get("prompt"), null);
});

test("buildReviewPrompt uses the merge request target branch for the diff base", () => {
  const prompt = GitLabAutoReviewers.buildReviewPrompt(
    "ITSI-45375",
    "author",
    "release/5.0.x",
  );

  assert.match(
    prompt,
    /git diff --minimal origin\/release\/5\.0\.x\.\.\.origin\/ITSI-45375/u,
  );
  assert.doesNotMatch(prompt, /origin\/develop\.\.\.origin\/ITSI-45375/u);
});

test("buildReviewPrompt falls back to develop when the target branch is unavailable", () => {
  const prompt = GitLabAutoReviewers.buildReviewPrompt("feature/ITSI-44173", "author");

  assert.match(
    prompt,
    /git diff --minimal origin\/develop\.\.\.origin\/feature\/ITSI-44173/u,
  );
});

test("buildReviewPrompt uses the original prefixes before casual first-person comments", () => {
  const prompt = GitLabAutoReviewers.buildReviewPrompt("feature/ITSI-44173", "author");

  assert.match(prompt, /start with exactly one of: 🛑bug:, 💡suggestion:, 🔍nit:, ❓question:/u);
  assert.match(prompt, /After the prefix, open in first person\./u);
  assert.match(prompt, /"I think", "I feel like", "I believe"/u);
  assert.match(prompt, /"I'd probably", "I was expecting", "I'm curious if", "I ran into", or "I got"/u);
  assert.match(prompt, /Use your own phrasing when it sounds more natural\./u);
  assert.match(prompt, /Example MR Comment:\n> 🛑bug: I noticed the spinner stays on/u);
  assert.match(prompt, /💡suggestion: I think we can build `slots_by_band` from the final bounds\./u);
  assert.match(prompt, /🔍nit: I'd probably use `variables\.borderColorWeak`/u);
  assert.match(prompt, /❓question: I'm curious if `threshold_to_cron_schedule`/u);
  assert.doesNotMatch(prompt, /Skip emojis and category labels/iu);
});

test("buildReviewPrompt opens MR comments with the finding title before implementation details", () => {
  const prompt = GitLabAutoReviewers.buildReviewPrompt("feature/ITSI-44173", "author");

  assert.match(prompt, /Use the finding title in the first sentence after the prefix\./u);
  assert.match(prompt, /Keep its wording as close as natural grammar allows, without the item number or severity\./u);
  assert.match(prompt, /Finding title: Hide bulk selection when the user has no bulk actions\nComment: 💡suggestion: I think we should hide bulk selection when the user has no bulk actions\. I'd tie `enableRowSelection`/u);
  assert.match(prompt, /1\. \[P1\] Spinner stays on when `loadIncidents` fails\n/u);
  assert.match(prompt, /Example MR Comment:\n> 🛑bug: I noticed the spinner stays on when `loadIncidents` fails\./u);
  assert.match(prompt, /check that each comment opens with the finding title in natural language, uses the exact identifier when available/u);
});

test("buildReviewPrompt encourages varied phrasing and requires exact identifiers", () => {
  const prompt = GitLabAutoReviewers.buildReviewPrompt("feature/ITSI-44173", "author");

  assert.match(prompt, /Avoid repeating the same opener in adjacent comments\./u);
  assert.match(prompt, /avoid ending every comment with "Can we \.\.\.\?"/u);
  assert.match(prompt, /If the finding points to a function, variable, setting, or test, use its exact identifier in backticks in the opening sentence when it fits the title naturally\. Otherwise, name it in the next sentence\./u);
  assert.match(prompt, /Keep the name even if it is long\./u);
  assert.match(prompt, /I'd add an integration test alongside `test_preview_acquires_and_fits_real_adesca_without_persistence`/u);
  assert.match(prompt, /I feel like the web pod can get stuck on startup even with `ORG_CLEANUP_ENABLED` off\./u);
});

test("buildReviewPrompt asks for plain English and more detail for complex issues", () => {
  const prompt = GitLabAutoReviewers.buildReviewPrompt("feature/ITSI-44173", "author");

  assert.match(prompt, /Use simple grammar and everyday words\./u);
  assert.match(prompt, /A small suggestion can be one sentence\./u);
  assert.match(prompt, /There is no sentence limit for Example MR Comments\./u);
  assert.match(prompt, /For a complex issue, explain what triggers it, why the code behaves that way, and what breaks or who is affected\./u);
  assert.match(prompt, /Include enough context for the comment to make sense on its own when pasted into GitLab\./u);
  assert.match(prompt, /Use another paragraph if it makes the issue easier to follow\./u);
  assert.match(prompt, /falls below the lower bound\.\n\n  The scheduled refresh uses the same code/u);
  assert.match(prompt, /even though the request is done\.\n>\n> I'd turn the spinner off/u);
  assert.match(prompt, /If a test is missing, describe the specific case it should cover\./u);
});

test("every comment style example starts with a label, a varied opener, and an exact code name", () => {
  const prompt = GitLabAutoReviewers.buildReviewPrompt("feature/ITSI-44173", "author");
  const examples = prompt.match(/Examples of good comments:\n([\s\S]+?)\n<\/MR Comment Style>/u)?.[1];
  assert.ok(examples, "the comment style section should include examples");

  const labels = new Set();
  let previousOpener;
  for (const example of examples.split(/^- /mu).slice(1)) {
    const labeledComment = example.match(/^"([^:\n]+): (.+)/u);
    assert.ok(labeledComment, `missing label in ${example}`);
    const [, label, openingLine] = labeledComment;
    labels.add(label);

    const opener = openingLine.match(/^I(?:'[a-z]+)? [a-z]+/iu)?.[0];
    assert.ok(opener, `missing first-person opener in ${openingLine}`);
    assert.notEqual(opener, previousOpener, `repeated opener in ${openingLine}`);
    previousOpener = opener;

    const [firstSentence] = openingLine.split(/[.!?]\s/u, 1);
    assert.match(firstSentence, /`[^`]+`/u, "put the exact code name in the first sentence");
  }

  assert.deepEqual(labels, new Set(["🛑bug", "💡suggestion", "🔍nit", "❓question"]));
});

test("the review template models a multi-paragraph comment with one label", () => {
  const prompt = GitLabAutoReviewers.buildReviewPrompt("feature/ITSI-44173", "author");
  const comment = prompt.match(/^Example MR Comment:\n((?:>[^\n]*\n)+)\nRules:/mu)?.[1];
  assert.ok(comment, "all comment paragraphs should be inside the Markdown quote");

  const paragraphs = comment.trimEnd().split("\n>\n");
  assert.ok(paragraphs.length > 1, "the example should show how to write a longer comment");
  assert.match(paragraphs[0], /^> 🛑bug: I /u);
  assert.doesNotMatch(paragraphs.slice(1).join("\n"), /^> (?:🛑bug|💡suggestion|🔍nit|❓question):/mu);
  assert.match(prompt, /Keep all comment paragraphs in the same Markdown quote\./u);
  assert.match(prompt, /## Short Overall Summary\nWrite 2 or 3 sentences[^\n]*\n\n## Findings/u);
});

test("the comment style keeps formal wording and unsupported first-person claims out of paste-ready comments", () => {
  const prompt = GitLabAutoReviewers.buildReviewPrompt("feature/ITSI-44173", "author");
  const style = prompt.match(/<MR Comment Style>\n([\s\S]+?)\n<\/MR Comment Style>/u)?.[1];
  assert.ok(style);

  assert.match(style, /Use phrases like "I ran into" and "I got" for things you actually checked\./u);
  assert.match(style, /Avoid formal phrases like "Please ensure", "Consider implementing"/u);
  assert.match(style, /Do not mention P1\/P2 severity inside comments\./u);
  assert.match(style, /Keep the Issue section technical and detailed\. Only Example MR Comment should be casual\./u);
});

test("getReviewContext reads source and target branches from the merge request header", () => {
  const originalDocument = global.document;
  const sourceBranch = new FakeElement("a");
  const targetBranch = new FakeElement("a");
  const authorLink = new FakeElement("a");

  sourceBranch.textContent = " ITSI-45375 ";
  targetBranch.textContent = " release/5.0.x ";
  authorLink.setAttribute("data-username", "jessechung");

  global.document = {
    title: "ITSI-45375: Preserve mappings - Merge requests - GitLab",
    querySelector: (selector) => {
      if (selector === "a.ref-container") return sourceBranch;
      if (selector === ".author-link[data-username]") return authorLink;
      return null;
    },
    querySelectorAll: (selector) => (
      selector === "a.ref-container" ? [sourceBranch, targetBranch] : []
    ),
  };

  try {
    const context = GitLabAutoReviewers.getReviewContext();

    assert.equal(context.author, "jessechung");
    assert.equal(context.branchName, "ITSI-45375");
    assert.equal(context.targetBranchName, "release/5.0.x");
    assert.equal(context.mergeRequestTitle, "ITSI-45375: Preserve mappings");
  } finally {
    global.document = originalDocument;
  }
});

test("buildFreshPreviewUrl bypasses cached preview responses without changing the app route", () => {
  const originalDateNow = Date.now;
  Date.now = () => 1731736800000;

  try {
    const freshUrl = new URL(GitLabAutoReviewers.buildFreshPreviewUrl(
      "https://preview-server.lab0.observability.splunkcloud.com/olly/preview/refs/changes/abc123/app/?preview_refresh=old",
    ));

    assert.equal(freshUrl.pathname, "/olly/preview/refs/changes/abc123/app/");
    assert.equal(freshUrl.searchParams.get("preview_refresh"), "1731736800000");
  } finally {
    Date.now = originalDateNow;
  }
});

test("Open preview uses fresh deployment data while the GitLab environments panel stays collapsed", async (t) => {
  const originalDocument = global.document;
  const originalWindow = global.window;
  const reviewerBlock = new FakeElement("div");
  const card = new FakeElement("div");
  const origin = "https://preview-server.lab0.observability.splunkcloud.com";
  const preview = `${origin}/olly/preview/refs/changes`;
  const mr = "/observability/shared/olly/-/merge_requests/318";
  const requests = [];
  const opened = [];
  let expanded = false;
  card.textContent = "15 environments impacted. View all environments.";
  card.querySelector = (selector) => selector === 'button[aria-label="Expand"]'
    ? { click() { expanded = true; } }
    : null;

  global.document = {
    createElement(tag) {
      const element = new FakeElement(tag);
      element.isConnected = true;
      return element;
    },
    querySelector: (selector) => selector === ".block.reviewer" ? reviewerBlock : null,
    querySelectorAll: (selector) => selector === ".mr-widget-extension" ? [card] : [],
  };
  const tab = { opener: {}, closed: false, location: { replace(url) { opened.push(new URL(url)); } } };
  global.window = {
    location: { pathname: mr + "/diffs" },
    open(url, target) {
      assert.equal(url, "about:blank");
      assert.equal(target, "_blank");
      return tab;
    },
  };
  t.mock.method(globalThis, "fetch", async (url, options) => {
    requests.push(url);
    assert.equal(options.cache, "no-store");
    const commit = requests.length === 1 ? "first" : "latest";
    return { ok: true, json: async () => [
      { external_url: `${preview}/${commit}/reports/` },
      { external_url: `${origin}/olly/coverage/${commit}/app/` },
      { external_url: `${preview}/${commit}` },
    ] };
  });

  try {
    GitLabAutoReviewers.addCustomButtons();
    GitLabAutoReviewers.addCustomButtons();
    await new Promise(setImmediate);
    const button = reviewerBlock.querySelector('[data-auto-reviewers-role="open-preview"]');
    assert.equal(button.textContent, "Open preview");
    assert.equal(button.dataset.previewUrl, `${preview}/first/app/`);
    assert.deepEqual(requests, [`${mr}/ci_environments_status`]);

    await button.onclick({ stopPropagation() {}, preventDefault() {} });
    assert.equal(tab.opener, null);
    assert.equal(opened[0].pathname, "/olly/preview/refs/changes/latest/app/");
    assert.ok(opened[0].searchParams.has("preview_refresh"));
    assert.deepEqual(requests, Array(2).fill(`${mr}/ci_environments_status`));
    assert.equal(expanded, false);
  } finally {
    global.document = originalDocument;
    global.window = originalWindow;
  }
});

test("Open preview closes its temporary tab when the deployment is unavailable", async (t) => {
  const originalDocument = global.document;
  const originalWindow = global.window;
  const tab = {
    closed: false,
    close() { this.closed = true; },
    location: { replace() { assert.fail("An unavailable preview should leave no open tab"); } },
  };
  global.document = { querySelector: () => null, querySelectorAll: () => [] };
  global.window = {
    location: { pathname: "/observability/shared/olly/-/merge_requests/319" },
    open: () => tab,
  };
  t.mock.method(globalThis, "fetch", async () => ({ ok: true, json: async () => [] }));

  try {
    assert.equal(await GitLabAutoReviewers.openPreviewDeployment(), false);
    assert.equal(tab.closed, true);
  } finally {
    global.document = originalDocument;
    global.window = originalWindow;
  }
});

test("the MR author determines the primary launch action and More holds the rest", async () => {
  const originalDocument = global.document;
  const originalWindow = global.window;
  const originalClipboard = Object.getOwnPropertyDescriptor(global.navigator, "clipboard");
  const reviewerBlock = new FakeElement("div");
  const author = new FakeElement("a");
  const branch = new FakeElement("a");
  const launches = [];
  const prompts = [];
  const event = { stopPropagation() {}, preventDefault() {} };
  author.setAttribute("data-username", "ddo");
  branch.textContent = "test-review-branch";

  Object.defineProperty(global.navigator, "clipboard", {
    configurable: true,
    value: { async writeText(prompt) { prompts.push(prompt); } },
  });
  global.window = { location: {
    origin: "https://cd.splunkdev.com",
    pathname: "/observability/shared/olly/-/merge_requests/123",
  } };
  global.document = {
    body: new FakeElement("body"),
    title: "Review launcher",
    createElement(tagName) {
      const element = new FakeElement(tagName);
      if (tagName === "a") element.click = () => launches.push(new URL(element.href));
      return element;
    },
    querySelector(selector) {
      if (selector === ".block.reviewer") return reviewerBlock;
      if (selector === ".author-link[data-username]") return author;
      return null;
    },
    querySelectorAll: (selector) => selector === "a.ref-container" ? [branch] : [],
  };

  try {
    GitLabAutoReviewers.addCustomButtons();
    const toolbar = reviewerBlock.querySelector('[data-auto-reviewers-role="toolbar"]');
    const local = toolbar.querySelector('[data-auto-reviewers-role="launch"]');
    const zed = toolbar.querySelector('[data-auto-reviewers-role="zed-launch"]');
    const remote = toolbar.querySelector('[data-auto-reviewers-role="remote-launch"]');
    const [makeChanges, reviewOnly] = toolbar.querySelectorAll('[data-auto-reviewers-role="review-mode-option"]');
    const select = (radio) => toolbar.onchange({ target: radio, currentTarget: toolbar });

    assert.equal(toolbar.querySelector('[data-auto-reviewers-role="launcher-option"]'), null);
    const actions = toolbar.querySelector('[data-auto-reviewers-role="codex-group-actions"]');
    const more = actions.querySelector('[data-auto-reviewers-role="review-more"]');
    const popover = actions.children.find((child) => child.id === more.getAttribute("popovertarget"));
    assert.deepEqual(actions.children, [zed, more, popover]);
    assert.equal(zed.dataset.variant, "launch");
    assert.equal(remote.dataset.variant, "menu");
    assert.equal(more.getAttribute("aria-label"), "More review actions");
    assert.equal(popover.getAttribute("popover"), "auto");
    assert.deepEqual(popover.children.slice(0, 2), [remote, local]);
    assert.deepEqual(popover.children.map((button) => button.textContent), ["Remote CLI", "Open in CLI", "Copy prompt"]);
    let dismissals = 0;
    popover.hidePopover = () => { dismissals += 1; };
    assert.equal(makeChanges.checked, true);
    await zed.onclick(event);

    select(reviewOnly);
    await remote.onclick(event);
    await local.onclick(event);

    assert.deepEqual(launches.map((url) => url.searchParams.get("launcher")), ["zed", "cli", "cli"]);
    assert.deepEqual(launches.map((url) => url.searchParams.get("remote")), [null, "1", null]);
    assert.ok(launches.every((url) => !url.searchParams.has("prompt")));
    assert.deepEqual(["branch", "base", "author", "mode"].map((field) => launches[0].searchParams.get(field)),
      ["test-review-branch", "develop", "ddo", "make-changes"]);
    assert.equal(launches[1].searchParams.get("branch"), "test-review-branch");
    assert.equal(launches[1].searchParams.get("mode"), "review-only");
    assert.ok(launches.slice(2).every((url) => url.searchParams.get("branch") === "test-review-branch"));
    assert.ok(launches.slice(2).every((url) => url.searchParams.get("mode") === "review-only"));
    assert.deepEqual(prompts, []);
    await toolbar.querySelector('[data-auto-reviewers-role="copy"]').onclick(event);
    assert.equal(prompts.length, 1);
    assert.match(prompts[0], /Review only\. Do not modify files/u);
    assert.equal(prompts[0], GitLabAutoReviewers.buildReviewPrompt(
      "test-review-branch", "ddo", "develop", { reviewMode: "review-only" },
    ));
    assert.equal(dismissals, 3);

    select(makeChanges);
    GitLabAutoReviewers.addCustomButtons();
    assert.equal(actions.firstChild, zed);
    author.setAttribute("data-username", "another-author");
    GitLabAutoReviewers.addCustomButtons();
    const [newPrimary, newMore, newPopover] = actions.children;
    assert.equal(actions.children.length, 3);
    assert.equal(newPrimary.textContent, "Remote CLI");
    assert.equal(newPrimary.dataset.variant, "launch");
    assert.equal(newMore.getAttribute("popovertarget"), newPopover.id);
    assert.deepEqual(newPopover.children.map((button) => button.textContent), ["Open in Zed", "Open in CLI", "Copy prompt"]);
    assert.equal(toolbar.querySelector('[data-auto-reviewers-role="review-mode"]'), null);
    await newPrimary.onclick(event);
    assert.equal(launches.at(-1).searchParams.get("remote"), "1");

    author.setAttribute("data-username", "ddo");
    toolbar.isConnected = false;
    toolbar.remove();
    GitLabAutoReviewers.addCustomButtons();
    assert.equal(toolbar.onchange, null);
  } finally {
    global.document = originalDocument;
    global.window = originalWindow;
    if (originalClipboard) Object.defineProperty(global.navigator, "clipboard", originalClipboard);
    else delete global.navigator.clipboard;
  }
});

test("Add reviewers appears only when the MR belongs to the user", () => {
  const originalDocument = global.document;
  const reviewerBlock = new FakeElement("div");
  const author = new FakeElement("a");
  const addReviewersSelector = '[data-auto-reviewers-role="add-reviewers"]';

  global.document = {
    createElement: (tagName) => new FakeElement(tagName),
    querySelector(selector) {
      if (selector === ".block.reviewer") return reviewerBlock;
      if (selector === ".author-link[data-username]" && author.hasAttribute("data-username")) return author;
      return null;
    },
    querySelectorAll: () => [],
  };

  try {
    GitLabAutoReviewers.addCustomButtons();
    const actions = reviewerBlock.querySelector('[data-auto-reviewers-role="reviewer-group-actions"]');
    const toggle = actions.querySelector('[data-auto-reviewers-role="toggle"]');
    assert.deepEqual(actions.children, [toggle]);
    assert.ok(toggle);

    author.setAttribute("data-username", "another-author");
    GitLabAutoReviewers.addCustomButtons();
    assert.equal(actions.querySelector(addReviewersSelector), null);

    author.setAttribute("data-username", "@DDO");
    GitLabAutoReviewers.addCustomButtons();
    const reviewerButton = actions.querySelector(addReviewersSelector);
    assert.equal(reviewerButton.textContent, "Add reviewers");
    assert.equal(reviewerButton.dataset.variant, "frontend");
    assert.equal(reviewerButton.dataset.testSkedpal, "gitlab-add-reviewers");

    GitLabAutoReviewers.addCustomButtons();
    assert.deepEqual(actions.children, [reviewerButton, toggle]);

    author.setAttribute("data-username", "another-author");
    GitLabAutoReviewers.addCustomButtons();
    assert.deepEqual(actions.children, [toggle]);
    assert.equal(reviewerButton.onclick, null);
    assert.ok(reviewerBlock.querySelector('[data-auto-reviewers-role="environment-group"]'));
    assert.ok(reviewerBlock.querySelector('[data-auto-reviewers-role="approval-group"]'));
  } finally {
    global.document = originalDocument;
  }
});

test("the review panel updates its dock as the scroll track resizes", () => {
  const originalDocument = global.document;
  const originalWindow = global.window;
  const reviewerBlock = new FakeElement("div");
  const sidebar = new FakeElement("aside");
  const overview = new FakeElement("div");
  const scrollPanel = new FakeElement("div");
  const body = new FakeElement("body");
  const viewport = { clientWidth: 740 };
  const observed = [];
  let activeReviewerBlock = reviewerBlock;
  let resize;
  let disconnected = false;

  body.appendChild(scrollPanel);
  scrollPanel.appendChild(overview);
  overview.appendChild(sidebar);
  sidebar.appendChild(reviewerBlock);
  scrollPanel.clientLeft = 1;
  scrollPanel.clientWidth = 690;
  scrollPanel.getBoundingClientRect = () => ({ left: 7.5, right: 714 });
  sidebar.getBoundingClientRect = () => ({ width: 290, right: 392 });
  reviewerBlock.isConnected = true;
  reviewerBlock.closest = (selector) => selector === ".right-sidebar-merge-requests" ? sidebar : null;
  sidebar.closest = (selector) => selector === ".js-static-panel-inner" ? scrollPanel : null;
  global.window = {
    ResizeObserver: class {
      constructor(callback) { resize = callback; }
      observe(element) { observed.push(element); }
      disconnect() { disconnected = true; }
    },
  };
  global.document = {
    body,
    documentElement: viewport,
    createElement: (tagName) => new FakeElement(tagName),
    querySelector: (selector) => selector === ".block.reviewer" ? activeReviewerBlock : body.querySelector(selector),
    querySelectorAll: () => [],
  };

  try {
    GitLabAutoReviewers.addCustomButtons();
    const panel = body.querySelector('[data-auto-reviewers-role="toolbar"]');
    assert.equal(panel.parentElement, body);
    assert.equal(panel.dataset.placement, "right");
    assert.equal(panel.style.right, "54px");
    assert.ok(observed.includes(scrollPanel));

    scrollPanel.clientWidth = 710;
    resize();
    assert.equal(panel.style.right, "34px");

    scrollPanel.clientWidth = 675;
    resize();
    assert.equal(panel.parentElement, reviewerBlock);
    assert.equal(panel.dataset.placement, "inline");
    assert.equal(panel.style.right, "");

    scrollPanel.clientWidth = 690;
    resize();
    GitLabAutoReviewers.addCustomButtons();
    assert.equal(panel.parentElement, body);
    assert.deepEqual(body.querySelectorAll('[data-auto-reviewers-role="toolbar"]'), [panel]);

    activeReviewerBlock = null;
    GitLabAutoReviewers.addCustomButtons();
    resize();
    assert.equal(panel.parentElement, null);
    assert.equal(panel.onchange, null);
    assert.equal(disconnected, true);
  } finally {
    global.document = originalDocument;
    global.window = originalWindow;
  }
});

test("syncApproveButton adds a styled proxy for GitLab's native action", () => {
  const approvalGroup = new FakeElement("div");
  const approvalActions = new FakeElement("div");
  const approveButton = new FakeElement("button");
  approveButton.dataset.testid = "approve-button";
  approvalGroup.appendChild(approvalActions);

  const originalDocument = global.document;
  global.document = {
    createElement: (tagName) => new FakeElement(tagName),
    querySelector: (selector) => (
      selector === '[data-testid="approve-button"]' ? approveButton : null
    ),
  };

  try {
    GitLabAutoReviewers.syncApproveButton(approvalActions);
  } finally {
    global.document = originalDocument;
  }

  const approvalProxy = approvalActions.querySelector(
    '[data-auto-reviewers-role="approve"]',
  );

  assert.equal(approveButton.parentElement, undefined);
  assert.equal(approveButton.dataset.autoReviewersRole, "native-approve");
  assert.equal(approveButton.dataset.testSkedpal, "gitlab-approve-merge-request");
  assert.ok(approveButton.classList.contains("auto-reviewers-native-approve"));
  assert.equal(approvalProxy.dataset.variant, "backend");
  assert.equal(approvalProxy.dataset.testSkedpal, "gitlab-approve-merge-request-proxy");
});

test("the sidebar delegates approve and unapprove to GitLab as its native button changes", (t) => {
  const originalDocument = global.document;
  t.after(() => { global.document = originalDocument; });

  const approvalActions = new FakeElement("div");
  const approvalsSection = new FakeElement("div");
  const nativeButton = new FakeElement("button");
  const clicks = [];
  nativeButton.textContent = "Approve additionally";
  nativeButton.click = () => clicks.push(nativeButton.textContent);
  global.document = {
    createElement: (tagName) => new FakeElement(tagName),
    querySelector: (selector) => {
      if (selector === '[data-testid="approve-button"]') return nativeButton;
      if (selector === ".js-mr-approvals") return approvalsSection;
      return null;
    },
  };

  GitLabAutoReviewers.syncApproveButton(approvalActions);
  const [proxy] = approvalActions.children;
  const clickProxy = () => proxy.onclick({ currentTarget: proxy, stopPropagation() {} });
  assert.equal(proxy.textContent, "Approve");
  clickProxy();
  assert.deepEqual(clicks, ["Approve additionally"]);

  nativeButton.textContent = "  Revoke  approval  ";
  approvalsSection.textContent = "Approved by you";
  // A click before the sidebar refreshes must never trigger the opposite action.
  clickProxy();
  assert.deepEqual(clicks, ["Approve additionally"]);
  assert.deepEqual(approvalActions.children, [proxy]);
  assert.equal(proxy.textContent, "Unapprove");
  assert.equal(proxy.getAttribute("aria-label"), "Unapprove this merge request");
  assert.equal(proxy.dataset.testSkedpal, "gitlab-unapprove-merge-request-proxy");
  assert.equal(nativeButton.dataset.testSkedpal, "gitlab-unapprove-merge-request");

  nativeButton.setAttribute("aria-disabled", "true");
  GitLabAutoReviewers.syncApproveButton(approvalActions);
  assert.equal(proxy.disabled, true);
  clickProxy();
  assert.deepEqual(clicks, ["Approve additionally"]);

  nativeButton.setAttribute("aria-disabled", "false");
  GitLabAutoReviewers.syncApproveButton(approvalActions);
  assert.equal(proxy.disabled, false);
  clickProxy();
  assert.deepEqual(clicks.map((label) => label.trim()), ["Approve additionally", "Revoke  approval"]);

  nativeButton.textContent = "Approve";
  GitLabAutoReviewers.syncApproveButton(approvalActions);
  assert.equal(proxy.textContent, "Approve");
  assert.equal(proxy.disabled, false);
});

test("syncApproveButton keeps a disabled Approved proxy after GitLab removes its action", () => {
  const approvalGroup = new FakeElement("div");
  const approvalActions = new FakeElement("div");
  const approvalsSection = new FakeElement("div");
  approvalsSection.textContent = "Approved by you";
  approvalGroup.appendChild(approvalActions);

  const originalDocument = global.document;
  global.document = {
    createElement: (tagName) => new FakeElement(tagName),
    querySelector: (selector) => {
      if (selector === ".js-mr-approvals") return approvalsSection;
      return null;
    },
  };

  try {
    GitLabAutoReviewers.syncApproveButton(approvalActions);
    const [approvalProxy] = approvalActions.children;
    assert.equal(approvalProxy.textContent, "Approved");
    assert.equal(approvalProxy.disabled, true);
    assert.equal(approvalProxy.dataset.state, "approved");
    assert.equal(approvalProxy.getAttribute("aria-label"), "You approved this merge request");

    approvalsSection.textContent = "";
    GitLabAutoReviewers.syncApproveButton(approvalActions);
    assert.equal(approvalProxy.onclick, null);
    assert.equal(approvalActions.children.length, 0);
    assert.ok(approvalGroup.classList.contains("auto-reviewers-hidden"));
  } finally {
    global.document = originalDocument;
  }
});

test("syncDescriptionCollapse collapses only descriptions over the height threshold", () => {
  const originalDocument = global.document;
  const container = new FakeElement("div");
  const description = new FakeElement("div");
  description.dataset.testid = "description-content";
  description.scrollHeight = 600;
  container.appendChild(description);

  global.document = {
    createElement: (tagName) => new FakeElement(tagName),
    querySelector: (selector) => {
      if (selector === '[data-testid="description-content"]') return description;
      return container.querySelector(selector);
    },
  };

  try {
    GitLabAutoReviewers.syncDescriptionCollapse();
  } finally {
    global.document = originalDocument;
  }

  const toggle = container.querySelector('[data-auto-reviewers-role="description-toggle"]');
  assert.ok(description.classList.contains("auto-reviewers-description-collapsed"));
  assert.equal(toggle.textContent, "Show full description");
  assert.equal(toggle.dataset.state, "collapsed");
  assert.equal(toggle.getAttribute("aria-expanded"), "false");

  description.scrollHeight = 0;
  global.document = {
    querySelector: (selector) => {
      if (selector === '[data-testid="description-content"]') return description;
      return container.querySelector(selector);
    },
  };
  try {
    GitLabAutoReviewers.syncDescriptionCollapse();
  } finally {
    global.document = originalDocument;
  }

  assert.ok(description.classList.contains("auto-reviewers-description-collapsed"));
  assert.equal(toggle.textContent, "Show full description");
});

test("syncDescriptionCollapse leaves a short description unchanged", () => {
  const originalDocument = global.document;
  const container = new FakeElement("div");
  const description = new FakeElement("div");
  description.dataset.testid = "description-content";
  description.scrollHeight = 320;
  container.appendChild(description);

  global.document = {
    querySelector: (selector) => (
      selector === '[data-testid="description-content"]' ? description : null
    ),
  };

  try {
    GitLabAutoReviewers.syncDescriptionCollapse();
  } finally {
    global.document = originalDocument;
  }

  assert.equal(description.classList.contains("auto-reviewers-description-collapsed"), false);
  assert.equal(container.children.length, 1);
});
