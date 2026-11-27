import assert from "assert";
import { describe, it } from "mocha";

import {
  buildCalendarRenderRequest,
  isCalendarRenderRequestCurrent,
  shouldApplyExternalFetchResult,
  shouldApplyHydratedFrame,
  shouldFetchExternalEvents
} from "../src/ui/calendar-external-hydration.js";

describe("calendar external hydration", () => {
  it("builds render requests from the active view state", () => {
    const anchorDate = new Date("2026-01-08T00:00:00.000Z");
    const request = buildCalendarRenderRequest({
      anchorDate,
      splitVisible: true,
      getActiveCalendarViewModeFn: (splitVisible) => (splitVisible ? "day" : "week"),
      getCalendarRangeFn: (date, viewMode) => ({
        start: date,
        end: new Date(date.getTime() + 24 * 60 * 60 * 1000),
        days: viewMode === "day" ? 1 : 7
      }),
      buildCalendarRenderSignatureFn: (viewMode, range, splitVisible) =>
        `${viewMode}:${range.days}:${splitVisible ? "split" : "full"}`
    });

    assert.deepStrictEqual(request, {
      viewMode: "day",
      range: {
        start: anchorDate,
        end: new Date("2026-01-09T00:00:00.000Z"),
        days: 1
      },
      splitVisible: true,
      requestedSignature: "day:1:split"
    });
  });

  it("checks current render requests and hydration rerender decisions", () => {
    assert.strictEqual(
      isCalendarRenderRequestCurrent({
        renderVersion: 2,
        currentRenderVersion: 2,
        requestedSignature: "sig-1",
        currentSignature: "sig-1"
      }),
      true
    );
    assert.strictEqual(
      isCalendarRenderRequestCurrent({
        renderVersion: 2,
        currentRenderVersion: 3,
        requestedSignature: "sig-1",
        currentSignature: "sig-1"
      }),
      false
    );

    assert.strictEqual(
      shouldApplyHydratedFrame({
        hydrated: true,
        isCurrentRequest: true,
        lastFrameSignature: "frame-1",
        nextFrameSignature: "frame-2"
      }),
      true
    );
    assert.strictEqual(
      shouldApplyHydratedFrame({
        hydrated: false,
        isCurrentRequest: true,
        lastFrameSignature: "frame-1",
        nextFrameSignature: "frame-2"
      }),
      false
    );
    assert.strictEqual(
      shouldApplyHydratedFrame({
        hydrated: true,
        isCurrentRequest: true,
        calendarVisible: false,
        lastFrameSignature: "frame-1",
        nextFrameSignature: "frame-2"
      }),
      false
    );
    assert.strictEqual(
      shouldApplyHydratedFrame({
        hydrated: true,
        isCurrentRequest: true,
        lastFrameSignature: "frame-1",
        nextFrameSignature: "frame-1"
      }),
      false
    );
  });

  it("decides whether external fetches should run and rerender", () => {
    assert.strictEqual(shouldFetchExternalEvents(true, true), true);
    assert.strictEqual(shouldFetchExternalEvents(false, true), false);
    assert.strictEqual(shouldFetchExternalEvents(true, false), false);

    assert.strictEqual(
      shouldApplyExternalFetchResult({
        updated: true,
        calendarViewInitialized: true,
        isCurrentRequest: true,
        lastFrameSignature: "frame-1",
        nextFrameSignature: "frame-2"
      }),
      true
    );
    assert.strictEqual(
      shouldApplyExternalFetchResult({
        updated: true,
        calendarViewInitialized: false,
        isCurrentRequest: true,
        lastFrameSignature: "frame-1",
        nextFrameSignature: "frame-2"
      }),
      false
    );
    assert.strictEqual(
      shouldApplyExternalFetchResult({
        updated: true,
        calendarViewInitialized: true,
        isCurrentRequest: true,
        calendarVisible: false,
        lastFrameSignature: "frame-1",
        nextFrameSignature: "frame-2"
      }),
      false
    );
    assert.strictEqual(
      shouldApplyExternalFetchResult({
        updated: true,
        calendarViewInitialized: true,
        isCurrentRequest: true,
        lastFrameSignature: "frame-1",
        nextFrameSignature: "frame-1"
      }),
      false
    );
  });
});
