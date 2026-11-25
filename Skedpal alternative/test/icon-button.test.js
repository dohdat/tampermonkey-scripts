import assert from "assert";
import { describe, it } from "mocha";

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
  }

  appendChild(child) {
    this.children.push(child);
    return child;
  }

  get firstElementChild() {
    return this.children[0];
  }

  set textContent(value) {
    this.text = value;
    this.children = [];
  }

  get textContent() {
    return this.text;
  }

  getAttribute(name) {
    return this.attributes[name] ?? null;
  }

  setAttribute(name, value) {
    const stringValue = String(value);
    this.attributes[name] = stringValue;
    if (name.startsWith("data-")) {
      const key = name
        .slice(5)
        .replace(/-([a-z])/g, (_match, letter) => letter.toUpperCase());
      this.dataset[key] = stringValue;
    }
  }
}

describe("icon button helper", () => {
  it("adds distinct help to the three calendar settings columns", async () => {
    global.document = { createElement: (tagName) => new FakeElement(tagName) };
    const { buildCalendarListHeader } = await import("../src/ui/settings-google-calendar-layout.js");
    const [calendar, defaultColumn, ...helpColumns] = buildCalendarListHeader().children;
    assert.strictEqual(calendar.textContent, "Calendar");
    assert.strictEqual(defaultColumn.textContent, "Default");
    assert.deepEqual(helpColumns.map((column) => column.children[0].textContent), ["Sync", "Tasks", "TimeMaps"]);
    const helpButtons = helpColumns.map((column) => column.children[1]);
    const expected = [/scheduled SkedPal tasks.*as events/, /Imports events.*as SkedPal tasks/, /Allowed TimeMaps.*overlap events/];
    helpButtons.forEach((button, index) => {
      assert.strictEqual(button.type, "button");
      assert.strictEqual(button.className, "title-icon-btn field-help-btn");
      assert.strictEqual(button.dataset.skedpalTooltipOnClick, "true");
      assert.match(button.getAttribute("aria-description"), expected[index]);
      assert.strictEqual(button.getAttribute("data-skedpal-tooltip"), button.getAttribute("aria-description"));
    });
  });

  it("initializes field help buttons with their own accessible name and tooltip text", async () => {
    global.document = { createElement: (tagName) => new FakeElement(tagName) };
    const { initFieldHelpButtons } = await import("../src/ui/icon-button.js");
    const button = new FakeElement("button");
    button.setAttribute("data-test-skedpal", "default-zone-help");
    button.setAttribute("aria-label", "About default zone");
    button.setAttribute("aria-description", "Sets the zone for new tasks.");

    const root = { querySelectorAll: () => [button] };
    initFieldHelpButtons(root);
    initFieldHelpButtons(root);
    assert.strictEqual(button.type, "button");
    assert.strictEqual(button.className, "title-icon-btn field-help-btn");
    assert.strictEqual(button.getAttribute("aria-label"), "About default zone");
    assert.strictEqual(button.getAttribute("data-skedpal-tooltip"), "Sets the zone for new tasks.");
    assert.strictEqual(button.dataset.skedpalTooltipOnClick, "true");
    assert.strictEqual(button.children.length, 2);
    assert.match(button.firstElementChild.innerHTML, /field-help-icon-svg/);
  });

  it("builds accessible icon buttons with dataset and test ids", async () => {
    global.document = {
      createElement: (tagName) => new FakeElement(tagName)
    };

    const { buildIconButton } = await import("../src/ui/icon-button.js");
    const button = buildIconButton({
      label: "Delete task",
      iconSvg: "<svg></svg>",
      className: "title-icon-btn task-delete-btn",
      dataset: { removeTask: "task-1" },
      testId: "task-delete-btn",
      iconTestId: "task-delete-btn-icon",
      labelTestId: "task-delete-btn-label"
    });

    assert.strictEqual(button.type, "button");
    assert.strictEqual(button.className, "title-icon-btn task-delete-btn");
    assert.strictEqual(button.title, undefined);
    assert.strictEqual(button.attributes["data-skedpal-tooltip"], "Delete task");
    assert.strictEqual(button.attributes["aria-label"], "Delete task");
    assert.strictEqual(button.dataset.removeTask, "task-1");
    assert.strictEqual(button.attributes["data-test-skedpal"], "task-delete-btn");
    assert.strictEqual(button.children.length, 2);
    assert.strictEqual(button.children[0].innerHTML, "<svg></svg>");
    assert.strictEqual(button.children[0].attributes["data-test-skedpal"], "task-delete-btn-icon");
    assert.strictEqual(button.children[1].textContent, "Delete task");
    assert.strictEqual(button.children[1].attributes["data-test-skedpal"], "task-delete-btn-label");
  });

  it("omits optional attributes when label and test ids are absent", async () => {
    global.document = {
      createElement: (tagName) => new FakeElement(tagName)
    };

    const { buildIconButton } = await import("../src/ui/icon-button.js");
    const button = buildIconButton({
      iconSvg: "",
      dataset: { ignored: undefined, kept: 42 },
      type: "submit"
    });

    assert.strictEqual(button.type, "submit");
    assert.strictEqual(button.attributes["data-skedpal-tooltip"], undefined);
    assert.strictEqual(button.attributes["aria-label"], "");
    assert.strictEqual(button.attributes["data-test-skedpal"], undefined);
    assert.strictEqual(button.dataset.ignored, undefined);
    assert.strictEqual(button.dataset.kept, "42");
    assert.strictEqual(button.children[0].attributes["data-test-skedpal"], undefined);
    assert.strictEqual(button.children[1].attributes["data-test-skedpal"], undefined);
    assert.strictEqual(button.children[1].textContent, "");
  });

  it("applies optional color styling to the button", async () => {
    global.document = {
      createElement: (tagName) => new FakeElement(tagName)
    };

    const { buildIconButton } = await import("../src/ui/icon-button.js");
    const button = buildIconButton({
      label: "Edit task",
      iconSvg: "<svg></svg>",
      color: "#22c55f"
    });

    assert.strictEqual(button.style.borderColor, "#22c55f");
    assert.strictEqual(button.style.color, "#22c55f");
  });

  it("resolves shared action presets to a consistent icon and variant class", async () => {
    global.document = {
      createElement: (tagName) => new FakeElement(tagName)
    };

    const { buildIconButton } = await import("../src/ui/icon-button.js");
    const button = buildIconButton({
      label: "Delete TimeMap",
      preset: "delete",
      testId: "timemap-delete"
    });

    assert.strictEqual(button.className, "title-icon-btn title-icon-btn--delete");
    assert.ok(button.children[0].innerHTML.includes("<svg"));
    assert.strictEqual(button.attributes["data-test-skedpal"], "timemap-delete");
  });

  it("does not duplicate variant classes already present on custom classes", async () => {
    global.document = {
      createElement: (tagName) => new FakeElement(tagName)
    };

    const { buildIconButton } = await import("../src/ui/icon-button.js");
    const button = buildIconButton({
      className: "title-icon-btn title-icon-btn--delete",
      preset: "delete"
    });

    assert.strictEqual(button.className, "title-icon-btn title-icon-btn--delete");
  });

  it("ignores color styling when the created button has no style object", async () => {
    global.document = {
      createElement: (tagName) => {
        const element = new FakeElement(tagName);
        delete element.style;
        return element;
      }
    };

    const { buildIconButton } = await import("../src/ui/icon-button.js");
    const button = buildIconButton({
      label: "No style",
      color: "#22c55f"
    });

    assert.strictEqual(button.style, undefined);
    assert.strictEqual(button.attributes["aria-label"], "No style");
  });

  it("upgrades a dialog close button in place using the shared icon", async () => {
    global.document = { createElement: (tagName) => new FakeElement(tagName) };
    const { buildIconButton, initDialogCloseButtons } = await import("../src/ui/icon-button.js");
    const button = new FakeElement("button");
    button.className = "dialog-close-btn date-picker-close";
    button.setAttribute("aria-label", "Close date picker");
    button.setAttribute("data-date-picker-close", "");
    button.setAttribute("data-test-skedpal", "date-picker-close");
    const icon = new FakeElement("span");
    icon.setAttribute("data-test-skedpal", "date-picker-legacy-icon");
    button.appendChild(icon);
    const root = {
      querySelectorAll(selector) {
        assert.strictEqual(selector, "button.dialog-close-btn");
        return [button];
      }
    };

    initDialogCloseButtons(root);
    initDialogCloseButtons(root);
    assert.strictEqual(button.className, "dialog-close-btn date-picker-close");
    assert.strictEqual(button.attributes["data-date-picker-close"], "");
    assert.strictEqual(button.attributes["aria-label"], "Close date picker");
    assert.strictEqual(button.attributes["data-skedpal-tooltip"], "Close date picker");
    assert.strictEqual(button.children.length, 2);
    assert.strictEqual(button.children[0].dataset.testSkedpal, "date-picker-legacy-icon");
    assert.ok(button.children[0].innerHTML.includes("modal-close-icon"));

    const created = buildIconButton({ label: "Close", preset: "dialogClose" });
    assert.strictEqual(created.className, "dialog-close-btn");
    assert.strictEqual(created.children[0].innerHTML, button.children[0].innerHTML);
  });
});
