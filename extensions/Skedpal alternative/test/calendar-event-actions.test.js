import assert from "assert";
import { beforeEach, describe, it } from "mocha";

class FakeButton {
  constructor(action) {
    this.dataset = { calendarEventAction: action };
    this.hidden = false;
    this.tabIndex = 0;
    this._classSet = new Set();
    this.classList = {
      toggle: (name, value) => {
        if (value) {
          this._classSet.add(name);
        } else {
          this._classSet.delete(name);
        }
      }
    };
    this.style = {};
    this._attrs = new Map();
  }

  setAttribute(name, value) {
    this._attrs.set(name, value);
  }

  removeAttribute(name) {
    this._attrs.delete(name);
  }

  getAttribute(name) {
    return this._attrs.get(name);
  }
}

describe("calendar event actions", () => {
  let applyCalendarEventActionIcons = null;
  let resolveCalendarEventAction = null;
  let setCalendarEventCompleteButtonState = null;
  let setActionButtonVisibility = null;

  beforeEach(async () => {
    global.document = {
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => []
    };

    ({
      applyCalendarEventActionIcons,
      resolveCalendarEventAction,
      setCalendarEventCompleteButtonState,
      setActionButtonVisibility
    } = await import("../src/ui/calendar-event-actions.js"));
  });

  it("applies icons only to buttons with known actions", () => {
    const complete = new FakeButton("complete");
    const empty = new FakeButton("");
    const unknown = new FakeButton("archive");
    let tooltipCalls = 0;

    applyCalendarEventActionIcons(
      [complete, empty, unknown, null],
      (button, tooltip) => {
        tooltipCalls += 1;
        button.setAttribute("data-tooltip", tooltip);
      }
    );

    assert.notStrictEqual(complete.innerHTML, "");
    assert.strictEqual(complete.getAttribute("data-tooltip"), "Complete");
    assert.ok(!empty.innerHTML);
    assert.ok(!unknown.innerHTML);
    assert.strictEqual(tooltipCalls, 1);
  });

  it("toggles action buttons based on visibility map", () => {
    const complete = new FakeButton("complete");
    const edit = new FakeButton("edit");

    setActionButtonVisibility([complete, edit], { complete: false, edit: true });

    assert.strictEqual(complete.hidden, true);
    assert.strictEqual(complete.getAttribute("aria-hidden"), "true");
    assert.strictEqual(complete.getAttribute("disabled"), "true");
    assert.strictEqual(edit.hidden, false);
    assert.strictEqual(edit.getAttribute("aria-hidden"), "false");
    assert.strictEqual(edit.getAttribute("disabled"), undefined);
  });

  it("ignores empty button collections and buttons without actions", () => {
    const button = new FakeButton("edit");
    button.dataset = {};

    assert.doesNotThrow(() => setActionButtonVisibility([], { edit: true }));
    setActionButtonVisibility([button], { edit: false });

    assert.strictEqual(button.hidden, false);
    assert.strictEqual(button.getAttribute("aria-hidden"), undefined);
  });

  it("disables Complete while a task still has checklist items outstanding", () => {
    const complete = new FakeButton("complete");
    setCalendarEventCompleteButtonState([complete], false, (button, tooltip) => {
      button.setAttribute("data-tooltip", tooltip);
    }, { disabled: true });

    assert.strictEqual(complete.disabled, true);
    assert.strictEqual(complete.getAttribute("aria-disabled"), "true");
    assert.strictEqual(complete.getAttribute("data-tooltip"), "Complete every checklist item first");
  });

  it("resolves task handlers and ignores unknown actions", () => {
    const onEdit = () => "edit";
    const resolved = resolveCalendarEventAction("edit", {
      activeTask: { id: "t1" },
      activeExternalEvent: null,
      onEdit
    });

    assert.strictEqual(resolved, onEdit);
    assert.strictEqual(resolveCalendarEventAction("pin", { activeTask: {} }), null);
    assert.strictEqual(resolveCalendarEventAction("", { activeTask: {} }), null);
    assert.strictEqual(resolveCalendarEventAction("unknown", { activeTask: {} }), null);
  });

  it("prefers external handlers when viewing external events", () => {
    const onExternalEdit = () => "external-edit";
    const onExternalDuplicate = () => "external-duplicate";
    const onExternalDelete = () => "external-delete";

    assert.strictEqual(
      resolveCalendarEventAction("edit", {
        activeTask: null,
        activeExternalEvent: { id: "ext-1" },
        onExternalEdit,
        onExternalDuplicate,
        onExternalDelete
      }),
      onExternalEdit
    );

    assert.strictEqual(
      resolveCalendarEventAction("duplicate", {
        activeTask: null,
        activeExternalEvent: { id: "ext-1" },
        onExternalDuplicate
      }),
      onExternalDuplicate
    );

    assert.strictEqual(
      resolveCalendarEventAction("delete", {
        activeTask: null,
        activeExternalEvent: { id: "ext-1" },
        onExternalEdit,
        onExternalDelete
      }),
      onExternalDelete
    );

    assert.strictEqual(
      resolveCalendarEventAction("zoom", {
        activeTask: null,
        activeExternalEvent: { id: "ext-1" }
      }),
      null
    );
  });
});
