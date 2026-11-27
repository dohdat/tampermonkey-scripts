import assert from "node:assert/strict";
import test from "node:test";
import {
  adjustActiveTimerInterval,
  buildNextTimerState,
  completeTimerSession,
  formatDuration,
  getIntervalMinutes,
  getRemainingMs,
  pauseTimerState,
  resumeTimerState
} from "../src/core/timer.js";
import { getBadgeRefreshDelayMs, getTimerBadge } from "../src/core/badge.js";
import { shouldNotifyForTimerStateChange } from "../src/core/notifications.js";
import { findExtensionWindow } from "../src/core/window.js";
import {
  createCheckInHistoryEntry,
  formatWaitDuration,
  getDailyHistorySummaries,
  getElapsedWaitMs,
  getRecentDailyHistorySummaries
} from "../src/core/history.js";
import { BADGE_COLORS, DEFAULT_TIMER_STATE, MINUTE_IN_MS } from "../src/core/constants.js";

test("uses the representative Night 1 progression and repeats its final interval", () => {
  assert.equal(getIntervalMinutes(1, 0), 3);
  assert.equal(getIntervalMinutes(1, 1), 5);
  assert.equal(getIntervalMinutes(1, 2), 10);
  assert.equal(getIntervalMinutes(1, 6), 10);
});

test("uses the selected night's graduated intervals", () => {
  assert.equal(getIntervalMinutes(4, 0), 12);
  assert.equal(getIntervalMinutes(4, 1), 15);
  assert.equal(getIntervalMinutes(4, 2), 17);
});

test("uses a family-selected interval set when supplied", () => {
  assert.equal(getIntervalMinutes(1, 0, [2, 4, 8]), 2);
  assert.equal(getIntervalMinutes(1, 4, [2, 4, 8]), 8);
});

test("moves to the next interval only after a due check-in is recorded", () => {
  const now = 1000;
  const firstTimer = buildNextTimerState({ ...DEFAULT_TIMER_STATE, selectedNight: 1 }, now);
  const nextTimer = buildNextTimerState({ ...firstTimer, isDue: true, endsAt: null }, now);

  assert.equal(firstTimer.checkIndex, 0);
  assert.equal(firstTimer.endsAt, now + 3 * MINUTE_IN_MS);
  assert.equal(nextTimer.checkIndex, 1);
  assert.equal(nextTimer.endsAt, now + 5 * MINUTE_IN_MS);
});

test("finishes a timer session without starting the next check", () => {
  const activeTimer = buildNextTimerState(
    { ...DEFAULT_TIMER_STATE, selectedNight: 2, customIntervalsByNight: { 2: [6, 11, 14] } },
    1000
  );
  const finishedTimer = completeTimerSession(activeTimer);

  assert.deepEqual(finishedTimer, {
    ...DEFAULT_TIMER_STATE,
    selectedNight: 2,
    customIntervalsByNight: { 2: [6, 11, 14] }
  });
});

test("preserves remaining time across pause and resume", () => {
  const now = 1000;
  const startedTimer = buildNextTimerState({ ...DEFAULT_TIMER_STATE, selectedNight: 2 }, now);
  const pausedTimer = pauseTimerState(startedTimer, now + MINUTE_IN_MS);
  const resumedTimer = resumeTimerState(pausedTimer, now + 4 * MINUTE_IN_MS);

  assert.equal(getRemainingMs(pausedTimer), 4 * MINUTE_IN_MS);
  assert.equal(resumedTimer.endsAt, now + 8 * MINUTE_IN_MS);
});

test("updates an active interval without losing the time already elapsed", () => {
  const now = 1000;
  const startedTimer = buildNextTimerState({ ...DEFAULT_TIMER_STATE, selectedNight: 1 }, now, [3, 5, 10]);
  const updatedTimer = adjustActiveTimerInterval(startedTimer, [3, 5, 10], [5, 5, 10], now + MINUTE_IN_MS);

  assert.equal(getRemainingMs(updatedTimer, now + MINUTE_IN_MS), 4 * MINUTE_IN_MS);
});

test("marks a timer ready when a shortened interval has already elapsed", () => {
  const now = 1000;
  const startedTimer = buildNextTimerState({ ...DEFAULT_TIMER_STATE, selectedNight: 1 }, now, [3, 5, 10]);
  const updatedTimer = adjustActiveTimerInterval(startedTimer, [3, 5, 10], [1, 5, 10], now + 2 * MINUTE_IN_MS);

  assert.equal(updatedTimer.isDue, true);
  assert.equal(updatedTimer.endsAt, null);
});

test("formats a remaining duration as a readable clock", () => {
  assert.equal(formatDuration(61000), "01:01");
  assert.equal(formatDuration(0), "00:00");
});

test("shows the active countdown in the toolbar badge", () => {
  const now = 1000;
  const timerState = buildNextTimerState({ ...DEFAULT_TIMER_STATE, selectedNight: 1 }, now, [9, 9, 9]);

  assert.deepEqual(getTimerBadge(timerState, now + 6 * MINUTE_IN_MS + 24 * 1000), {
    text: "2:36",
    color: BADGE_COLORS.active,
    title: "Next check-in: 02:36"
  });
});

test("keeps the saved countdown visible while paused and flags a due check", () => {
  const now = 1000;
  const startedTimer = buildNextTimerState({ ...DEFAULT_TIMER_STATE, selectedNight: 1 }, now);
  const pausedTimer = pauseTimerState(startedTimer, now + MINUTE_IN_MS);

  assert.deepEqual(getTimerBadge(pausedTimer, now + 2 * MINUTE_IN_MS), {
    text: "2:00",
    color: BADGE_COLORS.paused,
    title: "Paused: 02:00"
  });
  assert.deepEqual(getTimerBadge({ ...pausedTimer, isDue: true, remainingMs: 0 }), {
    text: "GO!",
    color: BADGE_COLORS.due,
    title: "Check-in time"
  });
});

test("refreshes the badge when the displayed countdown second changes", () => {
  const timerState = {
    ...DEFAULT_TIMER_STATE,
    isRunning: true,
    endsAt: 192456
  };

  assert.equal(getBadgeRefreshDelayMs(timerState, 12456), 1000);
  assert.equal(getBadgeRefreshDelayMs(timerState, 12700), 756);
  assert.equal(getBadgeRefreshDelayMs({ ...timerState, isPaused: true }, 12700), null);
});

test("notifies only when a timer becomes due", () => {
  assert.equal(
    shouldNotifyForTimerStateChange(
      { ...DEFAULT_TIMER_STATE, isRunning: true, isDue: false },
      { ...DEFAULT_TIMER_STATE, isRunning: true, isDue: true }
    ),
    true
  );
  assert.equal(
    shouldNotifyForTimerStateChange(
      { ...DEFAULT_TIMER_STATE, isRunning: true, isDue: true },
      { ...DEFAULT_TIMER_STATE, isRunning: true, isDue: true }
    ),
    false
  );
});

test("records completed check-ins and summarizes them by day", () => {
  const timerState = { ...DEFAULT_TIMER_STATE, selectedNight: 1, checkIndex: 1 };
  const firstEntry = createCheckInHistoryEntry(timerState, [3, 5, 10], new Date(2026, 10, 4, 1).getTime());
  const secondEntry = createCheckInHistoryEntry(timerState, [3, 5, 10], new Date(2026, 10, 4, 2).getTime());
  const olderEntry = createCheckInHistoryEntry(timerState, [3, 5, 10], new Date(2026, 10, 3, 2).getTime());

  assert.deepEqual(getDailyHistorySummaries([olderEntry, firstEntry, secondEntry]), [
    { dateKey: "2026-11-04", checkInCount: 2, totalWaitedMs: 10 * MINUTE_IN_MS },
    { dateKey: "2026-11-03", checkInCount: 1, totalWaitedMs: 5 * MINUTE_IN_MS }
  ]);
  assert.equal(formatWaitDuration(65 * MINUTE_IN_MS), "1 hr 5 min");
});

test("logs the elapsed portion of an active or paused check-in", () => {
  const now = 1000;
  const activeTimer = buildNextTimerState({ ...DEFAULT_TIMER_STATE, selectedNight: 1 }, now, [5, 8, 12]);
  const pausedTimer = pauseTimerState(activeTimer, now + 2 * MINUTE_IN_MS);
  const waitedMs = getElapsedWaitMs(pausedTimer, [5, 8, 12], now + 4 * MINUTE_IN_MS);

  assert.equal(getElapsedWaitMs(activeTimer, [5, 8, 12], now + 2 * MINUTE_IN_MS), 2 * MINUTE_IN_MS);
  assert.equal(waitedMs, 2 * MINUTE_IN_MS);
  assert.equal(createCheckInHistoryEntry(pausedTimer, [5, 8, 12], now + 4 * MINUTE_IN_MS, waitedMs).waitedMs, waitedMs);
});

test("fills the seven-day chart with quiet days as well as logged check-ins", () => {
  const entry = createCheckInHistoryEntry(
    { ...DEFAULT_TIMER_STATE, selectedNight: 1 },
    [3, 5, 10],
    new Date(2026, 10, 3, 2).getTime()
  );

  const chartSummaries = getRecentDailyHistorySummaries(
    [entry],
    3,
    new Date(2026, 10, 4, 12).getTime()
  );

  assert.deepEqual(chartSummaries.map((summary) => [summary.dateKey, summary.checkInCount]), [
    ["2026-11-02", 0],
    ["2026-11-03", 1],
    ["2026-11-04", 0]
  ]);
});

test("finds the existing timer window so the toolbar action focuses it", () => {
  const timerWindow = { id: 8, tabs: [{ url: "chrome-extension://example/popup.html" }] };
  const otherWindow = { id: 4, tabs: [{ url: "https://example.test" }] };

  assert.equal(
    findExtensionWindow([otherWindow, timerWindow], "chrome-extension://example/popup.html"),
    timerWindow
  );
  assert.equal(findExtensionWindow([otherWindow], "chrome-extension://example/popup.html"), null);
});
