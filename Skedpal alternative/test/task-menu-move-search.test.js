import assert from "assert";
import { beforeEach, describe, it } from "mocha";
import {
  filterTaskMenuMovePanel,
  handleTaskMenuMoveSearchInput,
  resetTaskMenuMovePanelFilter,
  scrollCurrentTaskMenuMoveOptionIntoView
} from "../src/ui/tasks/task-menu-move-search.js";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.parentElement = null;
    this.dataset = {};
    this.attributes = {};
    this.value = "";
    this.textContent = "";
    this.style = {};
    this.scrollTop = 0;
    this.clientHeight = 0;
    this.offsetHeight = 0;
    this.offsetTop = 0;
    this._classSet = new Set();
    this.classList = {
      add: (...names) => names.forEach((name) => this._classSet.add(name)),
      remove: (...names) => names.forEach((name) => this._classSet.delete(name)),
      toggle: (name, force) => {
        if (force === undefined) {
          if (this._classSet.has(name)) {this._classSet.delete(name);}
          else {this._classSet.add(name);}
          return this._classSet.has(name);
        }
        if (force) {this._classSet.add(name);}
        else {this._classSet.delete(name);}
        return force;
      },
      contains: (name) => this._classSet.has(name)
    };
  }

  appendChild(child) {
    child.parentElement = this;
    child.parentNode = this;
    this.children.push(child);
    return child;
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (name.startsWith("data-")) {
      const key = name
        .slice(5)
        .replace(/-([a-z])/g, (_match, letter) => letter.toUpperCase());
      this.dataset[key] = String(value);
    }
  }

  matches(selector) {
    if (!selector) {return false;}
    const attrExistsMatch = selector.match(/^\[([^=\]]+)\]$/);
    if (attrExistsMatch) {
      return Object.prototype.hasOwnProperty.call(this.attributes, attrExistsMatch[1]);
    }
    const attrMatch = selector.match(/^\[([^=\]]+)="([^"]+)"\]$/);
    if (attrMatch) {
      return this.attributes[attrMatch[1]] === attrMatch[2];
    }
    return false;
  }

  closest(selector) {
    let node = this;
    while (node) {
      if (node.matches?.(selector)) {return node;}
      node = node.parentElement;
    }
    return null;
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }

  querySelectorAll(selector, matches = []) {
    for (const child of this.children) {
      if (child.matches?.(selector)) {
        matches.push(child);
      }
      child.querySelectorAll?.(selector, matches);
    }
    return matches;
  }
}

function buildMovePanel() {
  const panel = new FakeElement("div");
  panel.setAttribute("data-task-menu-panel", "move");
  const input = new FakeElement("input");
  input.setAttribute("data-test-skedpal", "task-menu-move-search");
  input.setAttribute("data-task-menu-move-search", "true");
  const optionsWrap = new FakeElement("div");
  optionsWrap.setAttribute("data-test-skedpal", "task-menu-move-options");
  const matchingOption = new FakeElement("button");
  matchingOption.setAttribute("data-set-task-move", "task-1");
  matchingOption.setAttribute("data-task-menu-move-search-text", "Work Projects Planning");
  matchingOption.textContent = "Projects";
  const nonMatchingOption = new FakeElement("button");
  nonMatchingOption.setAttribute("data-set-task-move", "task-1");
  nonMatchingOption.setAttribute("data-task-menu-move-search-text", "Inbox");
  nonMatchingOption.textContent = "Inbox";
  const currentOption = new FakeElement("button");
  currentOption.setAttribute("data-set-task-move", "task-1");
  currentOption.setAttribute("data-task-menu-move-search-text", "Story Bug fixes");
  currentOption.setAttribute("aria-pressed", "true");
  currentOption.textContent = "Story/Bug fixes";
  currentOption.offsetTop = 180;
  currentOption.offsetHeight = 24;
  optionsWrap.clientHeight = 80;
  const emptyState = new FakeElement("div");
  emptyState.setAttribute("data-test-skedpal", "task-menu-move-empty");
  emptyState.classList.add("hidden");
  panel.appendChild(input);
  optionsWrap.appendChild(matchingOption);
  optionsWrap.appendChild(nonMatchingOption);
  optionsWrap.appendChild(currentOption);
  panel.appendChild(optionsWrap);
  panel.appendChild(emptyState);
  return {
    panel,
    input,
    optionsWrap,
    matchingOption,
    nonMatchingOption,
    currentOption,
    emptyState
  };
}

describe("task menu move search", () => {
  beforeEach(() => {
    global.HTMLInputElement = FakeElement;
  });

  it("filters move destinations by the typed query", () => {
    const { panel, matchingOption, nonMatchingOption, emptyState } = buildMovePanel();

    assert.strictEqual(filterTaskMenuMovePanel(panel, "proj"), true);
    assert.strictEqual(matchingOption.classList.contains("hidden"), false);
    assert.strictEqual(nonMatchingOption.classList.contains("hidden"), true);
    assert.strictEqual(emptyState.classList.contains("hidden"), true);
  });

  it("shows the empty state when no move destinations match", () => {
    const { panel, matchingOption, nonMatchingOption, emptyState } = buildMovePanel();

    assert.strictEqual(filterTaskMenuMovePanel(panel, "zzz"), true);
    assert.strictEqual(matchingOption.classList.contains("hidden"), true);
    assert.strictEqual(nonMatchingOption.classList.contains("hidden"), true);
    assert.strictEqual(emptyState.classList.contains("hidden"), false);
  });

  it("treats missing move search text as an empty haystack", () => {
    const { panel, matchingOption, nonMatchingOption, emptyState } = buildMovePanel();
    delete matchingOption.dataset.taskMenuMoveSearchText;
    delete matchingOption.attributes["data-task-menu-move-search-text"];
    delete nonMatchingOption.dataset.taskMenuMoveSearchText;
    delete nonMatchingOption.attributes["data-task-menu-move-search-text"];

    assert.strictEqual(filterTaskMenuMovePanel(panel, "work"), true);
    assert.strictEqual(matchingOption.classList.contains("hidden"), true);
    assert.strictEqual(nonMatchingOption.classList.contains("hidden"), true);
    assert.strictEqual(emptyState.classList.contains("hidden"), false);
  });

  it("resets the move destination filter and clears the search input", () => {
    const { panel, input, matchingOption, nonMatchingOption, emptyState } = buildMovePanel();
    input.value = "inbox";
    filterTaskMenuMovePanel(panel, "inbox");

    assert.strictEqual(resetTaskMenuMovePanelFilter(panel), true);
    assert.strictEqual(input.value, "");
    assert.strictEqual(matchingOption.classList.contains("hidden"), false);
    assert.strictEqual(nonMatchingOption.classList.contains("hidden"), false);
    assert.strictEqual(emptyState.classList.contains("hidden"), true);
  });

  it("centers the current destination when resetting the move panel", () => {
    const { panel, optionsWrap, currentOption } = buildMovePanel();

    assert.strictEqual(resetTaskMenuMovePanelFilter(panel), true);
    assert.strictEqual(
      optionsWrap.scrollTop,
      currentOption.offsetTop -
        (optionsWrap.clientHeight - currentOption.offsetHeight) / 2
    );
  });

  it("recenters the current move destination even when it is already visible", () => {
    const { panel, optionsWrap, currentOption } = buildMovePanel();
    optionsWrap.scrollTop = currentOption.offsetTop - currentOption.offsetHeight;

    assert.strictEqual(scrollCurrentTaskMenuMoveOptionIntoView(panel), true);
    assert.strictEqual(
      optionsWrap.scrollTop,
      currentOption.offsetTop -
        (optionsWrap.clientHeight - currentOption.offsetHeight) / 2
    );
  });

  it("falls back to scrollIntoView for the current move destination", () => {
    const { panel, optionsWrap, currentOption } = buildMovePanel();
    let scrollPayload = null;
    optionsWrap.clientHeight = 0;
    currentOption.scrollIntoView = (payload) => {
      scrollPayload = payload;
    };

    assert.strictEqual(scrollCurrentTaskMenuMoveOptionIntoView(panel), true);
    assert.deepStrictEqual(scrollPayload, { block: "center" });
  });

  it("uses option wrapper offset height when client height is unavailable", () => {
    const { panel, optionsWrap, currentOption } = buildMovePanel();
    optionsWrap.clientHeight = 0;
    optionsWrap.offsetHeight = 100;

    assert.strictEqual(scrollCurrentTaskMenuMoveOptionIntoView(panel), true);
    assert.strictEqual(
      optionsWrap.scrollTop,
      currentOption.offsetTop -
        (optionsWrap.offsetHeight - currentOption.offsetHeight) / 2
    );
  });

  it("returns false when the current destination has no scroll fallback", () => {
    const { panel, optionsWrap, currentOption } = buildMovePanel();
    panel.querySelector = () => null;
    optionsWrap.clientHeight = 0;
    currentOption.scrollIntoView = undefined;

    assert.strictEqual(scrollCurrentTaskMenuMoveOptionIntoView(panel), false);
  });

  it("ignores current-destination scrolling when no option is selected", () => {
    const { panel, currentOption } = buildMovePanel();
    delete currentOption.attributes["aria-pressed"];

    assert.strictEqual(scrollCurrentTaskMenuMoveOptionIntoView(panel), false);
  });

  it("returns false when asked to reset a missing move panel", () => {
    assert.strictEqual(resetTaskMenuMovePanelFilter(null), false);
  });

  it("handles delegated input events from the move search field", () => {
    const { input, matchingOption, nonMatchingOption } = buildMovePanel();
    input.value = "inbox";

    assert.strictEqual(handleTaskMenuMoveSearchInput({ target: input }), true);
    assert.strictEqual(matchingOption.classList.contains("hidden"), true);
    assert.strictEqual(nonMatchingOption.classList.contains("hidden"), false);
  });

  it("ignores unrelated delegated input events", () => {
    const input = new FakeElement("input");

    assert.strictEqual(handleTaskMenuMoveSearchInput({ target: input }), false);
    assert.strictEqual(handleTaskMenuMoveSearchInput({ target: new FakeElement("div") }), false);
  });

  it("returns false when a delegated move search input cannot resolve its panel", () => {
    const input = new FakeElement("input");
    input.setAttribute("data-task-menu-move-search", "true");

    assert.strictEqual(handleTaskMenuMoveSearchInput({ target: input }), false);
  });

  it("handles panels that do not expose move option queries or empty-state toggles", () => {
    const panel = {
      querySelector: () => null
    };

    assert.strictEqual(filterTaskMenuMovePanel(panel, "any"), true);
  });
});
