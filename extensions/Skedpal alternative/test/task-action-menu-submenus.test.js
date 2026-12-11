import assert from "assert";
import { beforeEach, describe, it } from "mocha";
import { UI_PRIORITY_COLOR_VAR_BY_VALUE } from "../src/ui/constants.js";
import { themeColors } from "../src/ui/theme.js";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.className = "";
    this.textContent = "";
    this.innerHTML = "";
    this.style = {};
    this.disabled = false;
    this.title = "";
  }

  appendChild(child) {
    this.children.push(child);
    return child;
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (!name.startsWith("data-")) {return;}
    const key = name
      .slice(5)
      .replace(/-([a-z])/g, (_match, letter) => letter.toUpperCase());
    this.dataset[key] = String(value);
  }
}

function findByTestAttr(root, value) {
  if (!root) {return null;}
  if (root.attributes?.["data-test-skedpal"] === value) {return root;}
  for (const child of root.children || []) {
    const found = findByTestAttr(child, value);
    if (found) {return found;}
  }
  return null;
}

function installDomStubs() {
  global.document = {
    createElement: (tag) => new FakeElement(tag)
  };
}

installDomStubs();

const {
  buildDurationTaskMenuItem,
  buildDueTaskMenuItem,
  buildMinBlockTaskMenuItem,
  buildMoveTaskMenuItem,
  buildPriorityTaskMenuItem,
  buildStartFromTaskMenuItem
} = await import("../src/ui/tasks/task-action-menu-submenus.js");

describe("task action menu submenus", () => {
  beforeEach(() => {
    installDomStubs();
  });

  it("keeps the priority menu row neutral while coloring priority submenu options", () => {
    const [wrap] = buildPriorityTaskMenuItem({
      id: "task-1",
      priority: 0
    });
    const toggle = findByTestAttr(wrap, "task-menu-priority");
    const urgentOption = findByTestAttr(wrap, "task-menu-priority-option-5");
    const normalOption = findByTestAttr(wrap, "task-menu-priority-option-3");
    const urgentLabel = findByTestAttr(wrap, "task-menu-priority-option-5-label");
    const normalLabel = findByTestAttr(wrap, "task-menu-priority-option-3-label");
    const normalIcon = findByTestAttr(wrap, "task-menu-priority-option-3-icon");
    const normalCheck = findByTestAttr(wrap, "task-menu-priority-option-3-check");

    assert.ok(toggle);
    assert.strictEqual(toggle.title, "");
    assert.strictEqual(toggle.style.color, undefined);
    assert.ok(toggle.innerHTML.includes("P3"));
    assert.ok(urgentOption);
    assert.ok(normalOption);
    assert.strictEqual(urgentLabel?.textContent, "P1");
    assert.strictEqual(normalLabel?.textContent, "P3");
    assert.strictEqual(urgentOption.attributes["aria-keyshortcuts"], "1");
    const urgentShortcut = findByTestAttr(wrap, "task-menu-priority-option-5-shortcut");
    assert.strictEqual(urgentShortcut?.textContent, "1");
    assert.strictEqual(urgentShortcut?.attributes["aria-hidden"], "true");
    assert.strictEqual(urgentOption.style.color, UI_PRIORITY_COLOR_VAR_BY_VALUE[5]);
    assert.strictEqual(normalOption.style.color, UI_PRIORITY_COLOR_VAR_BY_VALUE[3]);
    assert.ok(normalIcon?.innerHTML.includes('width="16"'));
    assert.ok(normalIcon?.innerHTML.includes('fill="currentColor"'));
    assert.ok(normalCheck);
    assert.strictEqual(normalCheck?.style.color, themeColors.slate100);
    assert.strictEqual(findByTestAttr(wrap, "task-menu-priority-option-5-check"), null);
  });

  it("limits duration submenu presets and opens full edit for custom values", () => {
    const [wrap] = buildDurationTaskMenuItem({
      id: "task-2",
      durationMin: 25
    });
    const customDurationOption = findByTestAttr(wrap, "task-menu-duration-option-custom");
    const sevenHourDurationOption = findByTestAttr(wrap, "task-menu-duration-option-420");
    const durationPanel = findByTestAttr(wrap, "task-menu-duration-panel");

    assert.ok(customDurationOption);
    assert.strictEqual(customDurationOption.textContent, "Custom...");
    assert.strictEqual(customDurationOption.dataset.openTaskDurationEditor, "task-2");
    assert.ok(findByTestAttr(wrap, "task-menu-duration-option-120"));
    assert.strictEqual(findByTestAttr(wrap, "task-menu-duration-option-150"), null);
    assert.strictEqual(sevenHourDurationOption, null);
    assert.strictEqual(durationPanel.children.length, 7);
    assert.strictEqual(durationPanel.children[6], customDurationOption);
    assert.strictEqual(durationPanel.style.maxHeight, undefined);
    assert.strictEqual(durationPanel.style.overflowY, undefined);
  });

  it("limits min block submenu presets and opens full edit for custom values", () => {
    const [wrap] = buildMinBlockTaskMenuItem({
      id: "task-2b",
      durationMin: 45,
      minBlockMin: 30
    });
    const minBlockToggle = findByTestAttr(wrap, "task-menu-min-block");
    const activeMinBlock = findByTestAttr(wrap, "task-menu-min-block-option-30");
    const customMinBlockOption = findByTestAttr(wrap, "task-menu-min-block-option-custom");
    const sevenHourDurationOption = findByTestAttr(wrap, "task-menu-min-block-option-420");
    const minBlockPanel = findByTestAttr(wrap, "task-menu-min-block-panel");

    assert.match(minBlockToggle?.innerHTML ?? "", />Min block</);
    assert.ok(minBlockToggle.innerHTML.includes("30m"));
    assert.ok(customMinBlockOption);
    assert.strictEqual(customMinBlockOption.textContent, "Custom...");
    assert.strictEqual(customMinBlockOption.dataset.openTaskMinBlockEditor, "task-2b");
    assert.ok(activeMinBlock);
    assert.strictEqual(activeMinBlock.attributes["aria-pressed"], "true");
    assert.strictEqual(activeMinBlock.dataset.setTaskMinBlock, "task-2b");
    assert.strictEqual(activeMinBlock.dataset.minBlockValue, "30");
    assert.ok(findByTestAttr(wrap, "task-menu-min-block-option-120"));
    assert.strictEqual(findByTestAttr(wrap, "task-menu-min-block-option-150"), null);
    assert.strictEqual(sevenHourDurationOption, null);
    assert.strictEqual(minBlockPanel.children.length, 7);
    assert.strictEqual(minBlockPanel.children[6], customMinBlockOption);
    assert.strictEqual(minBlockPanel.style.maxHeight, undefined);
    assert.strictEqual(minBlockPanel.style.overflowY, undefined);
  });

  it("builds start-from and due date submenus without clear when dates are empty", () => {
    const [startWrap] = buildStartFromTaskMenuItem({
      id: "task-date",
      startFrom: null
    });
    const [dueWrap] = buildDueTaskMenuItem({
      id: "task-date",
      deadline: null
    });
    const startToggle = findByTestAttr(startWrap, "task-menu-start-from");
    const startClear = findByTestAttr(startWrap, "task-menu-start-from-option-clear");
    const startClearDivider = findByTestAttr(startWrap, "task-menu-start-from-clear-divider");
    const startTomorrow = findByTestAttr(startWrap, "task-menu-start-from-option-1-days");
    const startInThreeDays = findByTestAttr(startWrap, "task-menu-start-from-option-3-days");
    const startThisWeekend = findByTestAttr(startWrap, "task-menu-start-from-option-this-weekend");
    const startNextMonday = findByTestAttr(startWrap, "task-menu-start-from-option-next-monday");
    const startPicker = findByTestAttr(startWrap, "task-menu-start-from-option-picker");
    const startPanel = findByTestAttr(startWrap, "task-menu-start-from-panel");
    const dueToggle = findByTestAttr(dueWrap, "task-menu-due");
    const dueClear = findByTestAttr(dueWrap, "task-menu-due-option-clear");
    const dueClearDivider = findByTestAttr(dueWrap, "task-menu-due-clear-divider");
    const dueTwoWeeks = findByTestAttr(dueWrap, "task-menu-due-option-14-days");
    const duePicker = findByTestAttr(dueWrap, "task-menu-due-option-picker");
    const duePanel = findByTestAttr(dueWrap, "task-menu-due-panel");

    assert.ok(startToggle);
    assert.ok(startToggle.innerHTML.includes("Start from"));
    assert.ok(startToggle.innerHTML.includes("None"));
    assert.deepStrictEqual(
      startPanel.children.map((option) => option.textContent),
      ["Tomorrow", "In 3 days", "This weekend", "Next Monday", "Next week", "Custom..."]
    );
    assert.strictEqual(startClear, null);
    assert.strictEqual(startClearDivider, null);
    assert.strictEqual(startTomorrow.dataset.setTaskStartFrom, "task-date");
    assert.ok(startTomorrow.dataset.startFromValue);
    assert.strictEqual(startInThreeDays.dataset.setTaskStartFrom, "task-date");
    assert.ok(startInThreeDays.dataset.startFromValue);
    assert.strictEqual(startThisWeekend.dataset.setTaskStartFrom, "task-date");
    assert.ok(startThisWeekend.dataset.startFromValue);
    assert.strictEqual(startNextMonday.dataset.setTaskStartFrom, "task-date");
    assert.ok(startNextMonday.dataset.startFromValue);
    assert.strictEqual(startPicker.dataset.openTaskStartFromPicker, "task-date");
    assert.strictEqual(startPicker.textContent, "Custom...");
    assert.ok(dueToggle);
    assert.match(dueToggle.innerHTML, />Deadline</);
    assert.deepStrictEqual(
      duePanel.children.map((option) => option.textContent),
      ["Today", "Tomorrow", "In 2 days", "Next week", "In 2 weeks", "Custom..."]
    );
    assert.strictEqual(dueClear, null);
    assert.strictEqual(dueClearDivider, null);
    assert.strictEqual(dueTwoWeeks.dataset.setTaskDeadline, "task-date");
    assert.ok(dueTwoWeeks.dataset.deadlineValue);
    assert.strictEqual(duePicker.dataset.openTaskDeadlinePicker, "task-date");
    assert.strictEqual(duePicker.textContent, "Custom...");
  });

  it("labels the last action Delete when a start date or deadline exists", () => {
    const existingDate = new Date();
    existingDate.setDate(existingDate.getDate() + 30);
    const [startWrap] = buildStartFromTaskMenuItem({
      id: "task-date",
      startFrom: existingDate.toISOString()
    });
    const [dueWrap] = buildDueTaskMenuItem({
      id: "task-date",
      deadline: existingDate.toISOString()
    });
    const startPanel = findByTestAttr(startWrap, "task-menu-start-from-panel");
    const startClear = findByTestAttr(startWrap, "task-menu-start-from-option-clear");
    const startClearDivider = findByTestAttr(startWrap, "task-menu-start-from-clear-divider");
    const duePanel = findByTestAttr(dueWrap, "task-menu-due-panel");
    const dueClear = findByTestAttr(dueWrap, "task-menu-due-option-clear");
    const dueClearDivider = findByTestAttr(dueWrap, "task-menu-due-clear-divider");

    assert.deepStrictEqual(
      startPanel.children.map((option) => option.textContent),
      ["Tomorrow", "In 3 days", "This weekend", "Next Monday", "Next week", "Custom...", "", "Delete"]
    );
    assert.strictEqual(startClearDivider.className, "task-action-menu-divider");
    assert.strictEqual(startClear.dataset.setTaskStartFrom, "task-date");
    assert.strictEqual(startClear.dataset.startFromValue, "");
    assert.strictEqual(startClear.attributes["aria-pressed"], undefined);
    assert.strictEqual(startClear.style.color, themeColors.red400);
    assert.deepStrictEqual(
      duePanel.children.map((option) => option.textContent),
      ["Today", "Tomorrow", "In 2 days", "Next week", "In 2 weeks", "Custom...", "", "Delete"]
    );
    assert.strictEqual(dueClearDivider.className, "task-action-menu-divider");
    assert.strictEqual(dueClear.dataset.setTaskDeadline, "task-date");
    assert.strictEqual(dueClear.dataset.deadlineValue, "");
    assert.strictEqual(dueClear.attributes["aria-pressed"], undefined);
    assert.strictEqual(dueClear.style.color, themeColors.red400);
  });

  it("keeps the move row clean and marks the current destination inside the submenu", () => {
    const [wrap] = buildMoveTaskMenuItem(
      {
        id: "task-3",
        section: "section-a",
        subsection: "sub-leaf"
      },
      {
        sections: [{ id: "section-a", name: "Work" }],
        subsections: {
          "section-a": [
            { id: "sub-parent", name: "Projects", parentId: "" },
            { id: "sub-leaf", name: "Planning", parentId: "sub-parent" }
          ]
        }
      }
    );
    const toggle = findByTestAttr(wrap, "task-menu-move");
    const currentDestination = findByTestAttr(wrap, "task-bulk-edit-move-to-option-subsection-check");

    assert.ok(toggle);
    assert.ok(!toggle.innerHTML.includes("Work / Projects / Planning"));
    assert.ok(currentDestination);
    assert.strictEqual(currentDestination.style.color, themeColors.slate100);
    assert.ok(currentDestination.innerHTML.includes("path"));
  });
});
