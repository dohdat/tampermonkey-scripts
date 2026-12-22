import assert from "assert";
import { describe, it } from "mocha";

import {
  buildExternalFallbackEvent,
  getEventMetaFromBlock,
  getExternalDeleteKey,
  getExternalDeletePayload,
  resolveCalendarActionDecision,
  resolveCalendarEventOpenDecision,
  resolveCalendarGridInteraction
} from "../src/ui/calendar-interaction-routing.js";

function buildNode(matchers = {}) {
  return {
    dataset: matchers.dataset || {},
    closest(selector) {
      if (selector in matchers) {
        return matchers[selector];
      }
      return null;
    }
  };
}

describe("calendar interaction routing", () => {
  it("builds event metadata from internal and external calendar blocks", () => {
    const internalBlock = { dataset: { eventTaskId: "task-1" } };
    const externalBlock = { dataset: { eventSource: "external", eventId: "evt-1" } };

    assert.deepStrictEqual(
      getEventMetaFromBlock(internalBlock, {
        buildExternalEventMetaFn: () => ({ source: "external" }),
        buildEventMetaFromDatasetFn: (dataset) => ({ taskId: dataset.eventTaskId })
      }),
      { taskId: "task-1" }
    );

    assert.deepStrictEqual(
      getEventMetaFromBlock(externalBlock, {
        buildExternalEventMetaFn: (dataset) => ({ source: dataset.eventSource, eventId: dataset.eventId }),
        buildEventMetaFromDatasetFn: () => ({})
      }),
      { source: "external", eventId: "evt-1" }
    );

    assert.strictEqual(
      getEventMetaFromBlock(null, {
        buildExternalEventMetaFn: () => ({}),
        buildEventMetaFromDatasetFn: () => ({})
      }),
      null
    );
  });

  it("builds delete payloads keys and fallback external events", () => {
    const button = {
      dataset: {
        eventId: "evt-1",
        calendarId: "cal-1",
        eventTitle: "Focus block"
      }
    };

    assert.deepStrictEqual(getExternalDeletePayload(button), {
      eventId: "evt-1",
      calendarId: "cal-1",
      title: "Focus block"
    });
    assert.strictEqual(getExternalDeleteKey({ eventId: "evt-1", calendarId: "cal-1" }), "cal-1:evt-1");
    assert.strictEqual(getExternalDeleteKey({ eventId: "", calendarId: "cal-1" }), "");
    assert.deepStrictEqual(
      buildExternalFallbackEvent(
        {
          eventId: "evt-2",
          calendarId: "cal-2",
          start: "start",
          end: "end"
        },
        {
          eventTitle: "Fallback title",
          eventLink: "https://example.com",
          eventAllDay: "true"
        }
      ),
      {
        id: "evt-2",
        calendarId: "cal-2",
        title: "Fallback title",
        link: "https://example.com",
        allDay: true,
        start: "start",
        end: "end"
      }
    );
  });

  it("resolves calendar action button decisions", () => {
    const taskBlock = { dataset: { eventTaskId: "task-1" } };
    const deleteBtn = buildNode();
    const pinBtn = buildNode({ ".calendar-event": taskBlock });
    const completeBtn = buildNode({ ".calendar-event": taskBlock });

    const deleteTarget = buildNode({ "[data-calendar-event-delete]": deleteBtn });
    const pinTarget = buildNode({ "[data-calendar-event-pin]": pinBtn });
    const completeTarget = buildNode({ "[data-calendar-event-complete]": completeBtn });

    assert.deepStrictEqual(
      resolveCalendarActionDecision({ target: deleteTarget }, {
        getEventMetaFromBlockFn: () => null
      }),
      { handled: true, type: "delete-external", deleteBtn }
    );

    assert.deepStrictEqual(
      resolveCalendarActionDecision({ target: pinTarget }, {
        getEventMetaFromBlockFn: () => ({ taskId: "task-1" })
      }),
      {
        handled: true,
        type: "toggle-pin",
        block: taskBlock,
        eventMeta: { taskId: "task-1" }
      }
    );

    assert.deepStrictEqual(
      resolveCalendarActionDecision({ target: completeTarget }, {
        getEventMetaFromBlockFn: () => ({ taskId: "task-1" })
      }),
      {
        handled: true,
        type: "complete-task",
        block: taskBlock,
        eventMeta: { taskId: "task-1" },
        completeBtn
      }
    );

    assert.deepStrictEqual(
      resolveCalendarActionDecision({ target: pinTarget }, {
        getEventMetaFromBlockFn: () => ({ source: "external" })
      }),
      { handled: true, type: "noop" }
    );

    const orphanPinBtn = buildNode({ ".calendar-event": null });
    const orphanPinTarget = buildNode({ "[data-calendar-event-pin]": orphanPinBtn });
    const orphanCompleteBtn = buildNode({ ".calendar-event": null });
    const orphanCompleteTarget = buildNode({ "[data-calendar-event-complete]": orphanCompleteBtn });
    const missingMetaCompleteBtn = buildNode({ ".calendar-event": taskBlock });
    const missingMetaCompleteTarget = buildNode({
      "[data-calendar-event-complete]": missingMetaCompleteBtn
    });

    assert.deepStrictEqual(
      resolveCalendarActionDecision({}, {
        getEventMetaFromBlockFn: () => null
      }),
      { handled: false, type: "none" }
    );
    assert.deepStrictEqual(
      resolveCalendarActionDecision({ target: orphanPinTarget }, {
        getEventMetaFromBlockFn: () => ({ taskId: "task-1" })
      }),
      { handled: true, type: "noop" }
    );
    assert.deepStrictEqual(
      resolveCalendarActionDecision({ target: orphanCompleteTarget }, {
        getEventMetaFromBlockFn: () => ({ taskId: "task-1" })
      }),
      { handled: true, type: "noop" }
    );
    assert.deepStrictEqual(
      resolveCalendarActionDecision({ target: missingMetaCompleteTarget }, {
        getEventMetaFromBlockFn: () => null
      }),
      { handled: true, type: "noop" }
    );
  });

  it("routes a blocked completion click to the modal for that scheduled occurrence", () => {
    const block = { dataset: { eventTaskId: "task-1" } };
    const completeBtn = buildNode({
      ".calendar-event": block,
      dataset: { calendarEventCompletionBlocked: "true" }
    });
    const target = buildNode({
      ".calendar-event": block,
      "[data-calendar-event-complete]": completeBtn
    });
    const eventMeta = { taskId: "task-1", occurrenceId: "occ-1" };

    assert.deepStrictEqual(
      resolveCalendarGridInteraction({ target }, { getEventMetaFromBlockFn: () => eventMeta }),
      { handled: true, type: "event", decision: { handled: true, type: "open-task", block, eventMeta } }
    );
  });

  it("resolves event open decisions for links tasks and external events", () => {
    const taskBlock = { dataset: { eventTaskId: "task-1" } };
    const externalBlock = {
      dataset: {
        eventSource: "external",
        eventId: "evt-1",
        eventTitle: "External meeting",
        eventLink: "https://example.com"
      }
    };
    const linkTarget = buildNode({ "a": {} });
    const taskTarget = buildNode({ ".calendar-event": taskBlock });
    const externalTarget = buildNode({ ".calendar-event": externalBlock });

    assert.deepStrictEqual(
      resolveCalendarEventOpenDecision({ target: linkTarget }, {
        getEventMetaFromBlockFn: () => null
      }),
      { handled: false, type: "ignore" }
    );

    assert.deepStrictEqual(
      resolveCalendarEventOpenDecision({ target: taskTarget }, {
        getEventMetaFromBlockFn: () => ({ taskId: "task-1" })
      }),
      {
        handled: true,
        type: "open-task",
        block: taskBlock,
        eventMeta: { taskId: "task-1" }
      }
    );

    const externalDecision = resolveCalendarEventOpenDecision({ target: externalTarget }, {
      getEventMetaFromBlockFn: () => ({
        source: "external",
        eventId: "evt-1",
        calendarId: "cal-1",
        start: "start",
        end: "end"
      }),
      findExternalEventFn: () => ({ id: "evt-1", calendarId: "cal-1", title: "Stored event" })
    });
    assert.strictEqual(externalDecision.type, "open-external");
    assert.deepStrictEqual(externalDecision.externalEvent, {
      id: "evt-1",
      calendarId: "cal-1",
      title: "Stored event"
    });
    assert.deepStrictEqual(externalDecision.fallbackEvent, {
      id: "evt-1",
      calendarId: "cal-1",
      title: "External meeting",
      link: "https://example.com",
      allDay: false,
      start: "start",
      end: "end"
    });
  });

  it("routes grid interactions between event handling and create flow", () => {
    const block = { dataset: { eventTaskId: "task-1" } };
    const eventTarget = buildNode({ ".calendar-event": block });
    const emptyTarget = buildNode();

    const eventInteraction = resolveCalendarGridInteraction({ target: eventTarget }, {
      getEventMetaFromBlockFn: () => ({ taskId: "task-1" })
    });
    assert.strictEqual(eventInteraction.type, "event");
    assert.strictEqual(eventInteraction.decision.type, "open-task");

    assert.deepStrictEqual(
      resolveCalendarGridInteraction({ target: emptyTarget }, {
        getEventMetaFromBlockFn: () => ({ taskId: "task-1" })
      }),
      { handled: false, type: "create" }
    );
  });

  it("returns ignore decisions when an interaction has no actionable event metadata", () => {
    const noBlockTarget = buildNode();
    const emptyBlock = { dataset: { eventTaskId: "task-2" } };
    const emptyBlockTarget = buildNode({ ".calendar-event": emptyBlock });
    const deleteBtn = buildNode();
    const deleteTarget = buildNode({ "[data-calendar-event-delete]": deleteBtn });

    assert.deepStrictEqual(
      resolveCalendarEventOpenDecision({ target: deleteTarget }, {
        getEventMetaFromBlockFn: () => ({})
      }),
      { handled: true, type: "delete-external", deleteBtn }
    );

    assert.deepStrictEqual(
      resolveCalendarEventOpenDecision({ target: noBlockTarget }, {
        getEventMetaFromBlockFn: () => null
      }),
      { handled: false, type: "ignore" }
    );

    assert.deepStrictEqual(
      resolveCalendarEventOpenDecision({ target: emptyBlockTarget }, {
        getEventMetaFromBlockFn: () => null
      }),
      { handled: false, type: "ignore" }
    );
  });
});
