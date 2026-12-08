import assert from "node:assert/strict";
import { describe, it } from "mocha";
import { setupCalendarEventNotesToolbar } from "../src/ui/calendar-event-notes-toolbar.js";
import {
  CALENDAR_EVENT_NOTES_TOOLBAR_OFFSET,
  TASK_NOTES_BLOCK_TOOLBAR_SELECTOR,
  TASK_NOTES_EDITOR_BLOCK_SELECTOR,
  TASK_NOTES_TEXT_INPUT_SELECTOR
} from "../src/ui/tasks/task-notes-constants.js";

function mountToolbar() {
  let onToolbarStyle;
  let observed;
  const styles = new Map();
  const view = {
    innerWidth: 620,
    getComputedStyle: () => ({ lineHeight: "20px", paddingTop: "2px", borderTopWidth: "1px" }),
    MutationObserver: class {
      constructor(callback) {onToolbarStyle = callback;}
      observe(target, options) {observed = { target, options };}
      disconnect() {observed = null;}
    }
  };
  const input = { getBoundingClientRect: () => ({ top: 160 }) };
  const toolbar = { style: { top: "100px" }, parentElement: { getBoundingClientRect: () => ({ top: 100 }) } };
  const attachment = { offsetTop: 0, offsetHeight: 50, querySelector: () => null, getBoundingClientRect: () => ({ top: 100 }) };
  const paragraph = { offsetTop: 60, offsetHeight: 40, querySelector: (selector) => selector === TASK_NOTES_TEXT_INPUT_SELECTOR ? input : null };
  const holder = {
    ownerDocument: { defaultView: view },
    querySelector: (selector) => selector === TASK_NOTES_BLOCK_TOOLBAR_SELECTOR ? toolbar : null,
    querySelectorAll: (selector) => selector === TASK_NOTES_EDITOR_BLOCK_SELECTOR ? [attachment, paragraph] : [],
    style: { setProperty: (name, value) => styles.set(name, value), removeProperty: (name) => styles.delete(name) }
  };
  return { holder, toolbar, view, styles, notify: () => onToolbarStyle(), observed: () => observed };
}

describe("Calendar Notes block toolbar", () => {
  it("aligns the narrow toolbar with the first line of the block whose bottom the editor supplied", async () => {
    const { holder, toolbar, view, styles, notify, observed } = mountToolbar();
    const ready = Promise.resolve();
    const cleanup = setupCalendarEventNotesToolbar(holder, () => ready);
    await ready;
    assert.deepEqual(observed(), { target: toolbar, options: { attributeFilter: ["style"] } });
    assert.equal(styles.get(CALENDAR_EVENT_NOTES_TOOLBAR_OFFSET), "calc(-27px - var(--size-24px) / 2)");

    toolbar.style.top = "50px";
    notify();
    assert.equal(styles.get(CALENDAR_EVENT_NOTES_TOOLBAR_OFFSET), "-50px");

    toolbar.style.top = "unset";
    notify();
    assert.equal(styles.has(CALENDAR_EVENT_NOTES_TOOLBAR_OFFSET), false);

    toolbar.style.top = "100px";
    view.innerWidth = 800;
    notify();
    assert.equal(styles.has(CALENDAR_EVENT_NOTES_TOOLBAR_OFFSET), false);
    cleanup();
    assert.equal(observed(), null);
  });

  it("skips setup when Notes close before the editor is ready", async () => {
    const { holder, styles, observed } = mountToolbar();
    const ready = Promise.resolve();
    const cleanup = setupCalendarEventNotesToolbar(holder, () => ready);
    cleanup();
    await ready;
    assert.equal(observed(), undefined);
    assert.equal(styles.has(CALENDAR_EVENT_NOTES_TOOLBAR_OFFSET), false);
  });
});
