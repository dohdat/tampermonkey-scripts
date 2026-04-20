import assert from "assert";
import { afterEach, describe, it } from "mocha";

import {
  clearActiveCalendarEventModalState,
  getActiveCalendarEventModalState,
  setActiveExternalCalendarEventModalState,
  setActiveTaskCalendarEventModalState
} from "../src/ui/calendar-event-modal-state.js";

describe("calendar event modal state", () => {
  afterEach(() => {
    clearActiveCalendarEventModalState();
  });

  it("stores and clears active task context", () => {
    const task = { id: "task-1" };
    const eventMeta = { taskId: "task-1" };

    setActiveTaskCalendarEventModalState(task, eventMeta);

    assert.deepStrictEqual(getActiveCalendarEventModalState(), {
      activeTask: task,
      activeEventMeta: eventMeta,
      activeExternalEvent: null,
      activeExternalAnchor: null
    });

    clearActiveCalendarEventModalState();

    assert.deepStrictEqual(getActiveCalendarEventModalState(), {
      activeTask: null,
      activeEventMeta: null,
      activeExternalEvent: null,
      activeExternalAnchor: null
    });
  });

  it("stores active external event context", () => {
    const event = { id: "ext-1" };
    const anchor = { dataset: { eventId: "ext-1" } };

    setActiveExternalCalendarEventModalState(event, anchor);

    assert.deepStrictEqual(getActiveCalendarEventModalState(), {
      activeTask: null,
      activeEventMeta: null,
      activeExternalEvent: event,
      activeExternalAnchor: anchor
    });
  });

  it("normalizes missing task and external arguments to null", () => {
    setActiveTaskCalendarEventModalState(undefined, undefined);

    assert.deepStrictEqual(getActiveCalendarEventModalState(), {
      activeTask: null,
      activeEventMeta: null,
      activeExternalEvent: null,
      activeExternalAnchor: null
    });

    setActiveExternalCalendarEventModalState(undefined);

    assert.deepStrictEqual(getActiveCalendarEventModalState(), {
      activeTask: null,
      activeEventMeta: null,
      activeExternalEvent: null,
      activeExternalAnchor: null
    });
  });
});
