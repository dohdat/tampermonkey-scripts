import { MS_PER_DAY, MS_PER_HOUR, SIX, TASK_REPEAT_NONE, TWO } from "../../constants.js";
import { addDays, endOfDay, getLocalDateKey, startOfDay } from "./date-utils.js";
import {
  buildCompletedOccurrenceStore,
  getOccurrenceCompletionWindow,
  isOccurrenceCompleted
} from "./completion-utils.js";
import { getOccurrenceEntries } from "./occurrences.js";

const STREAK_AT_RISK_WINDOW_MS = SIX * MS_PER_HOUR;
const STREAK_LAST_CHANCE_WINDOW_MS = TWO * MS_PER_HOUR;

function isRepeatingTask(task) {
  return Boolean(task?.repeat && task.repeat.type !== TASK_REPEAT_NONE);
}

function isStreakEnabled(task) {
  return Boolean(task?.streakEnabled);
}

function resolveNowDate(now) {
  const date = now instanceof Date ? now : new Date(now || Date.now());
  return Number.isNaN(date.getTime()) ? new Date() : date;
}

function resolveRepeatAnchor(task, fallback) {
  const sources = [task?.repeatAnchor, task?.startFrom, task?.deadline, fallback];
  for (const value of sources) {
    if (!value) {continue;}
    const date = value instanceof Date ? value : new Date(value);
    if (!Number.isNaN(date.getTime())) {
      return startOfDay(date);
    }
  }
  return startOfDay(fallback);
}

function getHistoricalCycleEntries(task, now) {
  const anchor = resolveRepeatAnchor(task, now);
  return getOccurrenceEntries(task, anchor, endOfDay(now))
    .map((entry) => {
      const occurrenceDate = entry?.date instanceof Date ? entry.date : new Date(entry?.date);
      if (Number.isNaN(occurrenceDate.getTime())) {return null;}
      const window = getOccurrenceCompletionWindow(task.repeat, occurrenceDate);
      if (!window) {return null;}
      return {
        occurrenceDate,
        cycleStart: entry?.cycleStart instanceof Date ? entry.cycleStart : window.start,
        cycleEnd: window.end
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.cycleStart.getTime() - b.cycleStart.getTime());
}

function buildIdleStreak() {
  return {
    current: 0,
    best: 0,
    dueAt: null,
    hasOpenCycle: false,
    isAtRisk: false,
    isLastChance: false,
    status: "idle"
  };
}

function getStreakUrgency(current, dueAt, hasOpenCycle, now) {
  if (
    current <= 0 ||
    !hasOpenCycle ||
    !(dueAt instanceof Date) ||
    Number.isNaN(dueAt.getTime())
  ) {
    return {
      isAtRisk: false,
      isLastChance: false,
      status: "active"
    };
  }
  const msUntilDue = dueAt.getTime() - now.getTime();
  if (msUntilDue <= STREAK_LAST_CHANCE_WINDOW_MS) {
    return {
      isAtRisk: true,
      isLastChance: true,
      status: "last-chance"
    };
  }
  if (msUntilDue <= STREAK_AT_RISK_WINDOW_MS) {
    return {
      isAtRisk: true,
      isLastChance: false,
      status: "at-risk"
    };
  }
  return {
    isAtRisk: false,
    isLastChance: false,
    status: "active"
  };
}

function buildDailyCompletionStreak(task, now) {
  const store = buildCompletedOccurrenceStore(task?.completedOccurrences);
  const uniqueDays = Array.from(
    new Set(
      store.dates
        .map((date) => getLocalDateKey(date))
        .filter(Boolean)
    )
  ).sort();
  if (!uniqueDays.length) {
    return buildIdleStreak();
  }
  const interval = Math.max(1, Number(task?.repeat?.interval) || 1);
  let best = 0;
  let run = 0;
  let currentRun = 0;
  let previousDay = null;
  uniqueDays.forEach((dayKey) => {
    const currentDay = startOfDay(new Date(`${dayKey}T00:00:00`));
    if (Number.isNaN(currentDay.getTime())) {return;}
    const diffDays = previousDay
      ? Math.round((currentDay.getTime() - previousDay.getTime()) / MS_PER_DAY)
      : interval;
    run = !previousDay || diffDays <= interval ? run + 1 : 1;
    best = Math.max(best, run);
    currentRun = run;
    previousDay = currentDay;
  });
  const lastCompletedDay = previousDay;
  const dueAt = lastCompletedDay ? endOfDay(addDays(lastCompletedDay, interval)) : null;
  const hasOpenCycle = Boolean(dueAt && startOfDay(now) <= dueAt);
  const current = hasOpenCycle ? currentRun : 0;
  const urgency = getStreakUrgency(current, dueAt, hasOpenCycle, now);
  let status = "broken";
  if (current > 0) {
    status = urgency.status;
  }
  return {
    current,
    best,
    dueAt,
    hasOpenCycle,
    isAtRisk: urgency.isAtRisk,
    isLastChance: urgency.isLastChance,
    status
  };
}

function buildScheduledRepeatStreak(task, now) {
  const cycles = getHistoricalCycleEntries(task, now);
  const completedStore = buildCompletedOccurrenceStore(task?.completedOccurrences);
  const todayStart = startOfDay(now);
  let current = 0;
  let best = 0;
  let hasOpenCycle = false;
  let dueAt = null;

  cycles.forEach((cycle) => {
    const completed = isOccurrenceCompleted(completedStore, cycle.occurrenceDate, task.repeat);
    if (completed) {
      current += 1;
      best = Math.max(best, current);
      return;
    }
    if (cycle.cycleEnd < todayStart) {
      current = 0;
      return;
    }
    if (!hasOpenCycle) {
      hasOpenCycle = true;
      dueAt = cycle.cycleEnd;
    }
  });

  let status = "idle";
  let isAtRisk = false;
  let isLastChance = false;
  if (current > 0) {
    const urgency = getStreakUrgency(current, dueAt, hasOpenCycle, now);
    status = urgency.status;
    isAtRisk = urgency.isAtRisk;
    isLastChance = urgency.isLastChance;
  } else if (best > 0) {
    status = "broken";
  }

  return {
    current,
    best,
    dueAt,
    hasOpenCycle,
    isAtRisk,
    isLastChance,
    status
  };
}

export function getRepeatStreak(task, options = {}) {
  if (!isRepeatingTask(task) || !isStreakEnabled(task)) {
    return {
      ...buildIdleStreak(),
      shouldDisplay: false
    };
  }
  const now = resolveNowDate(options.now);
  const isCompletionMode = task?.repeat?.unit === "day" && task?.repeat?.dayMode === "completion";
  const result = isCompletionMode
    ? buildDailyCompletionStreak(task, now)
    : buildScheduledRepeatStreak(task, now);
  return {
    ...result,
    shouldDisplay: result.current > 0 || result.best > 0
  };
}
