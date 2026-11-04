import assert from "node:assert/strict";
import test from "node:test";
import {
  adjustActiveTimerInterval,
  buildNextTimerState,
  formatDuration,
  getIntervalMinutes,
  getRemainingMs,
  pauseTimerState,
  resumeTimerState
} from "../src/core/timer.js";
import { DEFAULT_TIMER_STATE, MINUTE_IN_MS } from "../src/core/constants.js";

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
