import { DAYS_PER_YEAR } from "../constants.js";
import { STREAK_FLAME_MILESTONES } from "../core/constants.js";
import { addDays, getLocalDateKey, startOfDay } from "../core/scheduler/date-utils.js";
import { getUpcomingOccurrences } from "../core/scheduler/occurrences.js";
import { getRepeatStreak } from "../core/scheduler/repeat-streaks.js";
import { streakBadgeFlameSvg } from "./constants.js";
import { applyFavoriteButtonDataset } from "./favorites.js";
import { isPinnedStreakTask } from "./repeat-summary.js";
import { setTooltipIcon } from "./tooltip.js";

function formatRepeatDay(date, now) {
  const dateKey = getLocalDateKey(date);
  if (dateKey === getLocalDateKey(now)) {return "today";}
  if (dateKey === getLocalDateKey(addDays(now, 1))) {return "tomorrow";}
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function describePinnedStreak(task, streak, now, tasks) {
  if (streak.isLastChance) {return "Last chance";}
  if (streak.isAtRisk) {return "At risk";}
  if (streak.hasOpenCycle && streak.dueAt) {
    return `Due ${formatRepeatDay(streak.dueAt, now)}`;
  }
  const [next] = getUpcomingOccurrences(task, startOfDay(now), 1, DAYS_PER_YEAR, tasks);
  return next ? `Next repeat ${formatRepeatDay(next.date, now)}` : `Best ${streak.best}`;
}

function buildStreakFlameIcon(milestone, testId) {
  const icon = document.createElement("span");
  icon.className = "sidebar-pinned-streak-icon";
  icon.setAttribute("data-test-skedpal", testId);
  icon.dataset.streakMilestone = String(milestone);
  icon.innerHTML = streakBadgeFlameSvg;
  return icon;
}

function buildPinnedStreakRow(item, now, tasks) {
  const { task, label } = item;
  const streak = getRepeatStreak(task, { now });
  const status = describePinnedStreak(task, streak, now, tasks);
  const milestone = STREAK_FLAME_MILESTONES.findLast((level) => streak.current >= level) ?? 0;
  const nextMilestone = STREAK_FLAME_MILESTONES.find((level) => streak.current < level);
  const progress = nextMilestone ? `Next flame at ${nextMilestone}` : "Highest flame level";

  const row = document.createElement("li");
  row.setAttribute("data-test-skedpal", "sidebar-pinned-streak-row");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "sidebar-fav-item sidebar-pinned-streak";
  button.setAttribute("data-test-skedpal", "sidebar-pinned-streak-button");
  button.setAttribute("data-fav-button", "true");
  button.dataset.sidebarStreakTask = task.id;
  button.setAttribute("aria-label", label);
  button.setAttribute("aria-description", `Current streak ${streak.current}. ${status}. ${progress}.`);
  button.setAttribute("data-skedpal-tooltip", `${status} · ${progress}`);
  if (nextMilestone !== undefined) {
    const preview = buildStreakFlameIcon(nextMilestone, "sidebar-pinned-streak-next-icon");
    preview.className += " sidebar-pinned-streak-icon--preview shrink-0";
    setTooltipIcon(button, preview);
  }
  applyFavoriteButtonDataset(button, {
    type: "task", taskId: task.id, sectionId: task.section, subsectionId: task.subsection
  });

  const title = document.createElement("span");
  title.className = "sidebar-fav-label";
  title.textContent = label;
  title.setAttribute("data-test-skedpal", "sidebar-pinned-streak-title");

  const badge = document.createElement("span");
  badge.className = "sidebar-pinned-streak-badge";
  badge.setAttribute("data-test-skedpal", "sidebar-pinned-streak-badge");
  badge.setAttribute("aria-hidden", "true");
  const count = document.createElement("span");
  count.textContent = String(streak.current);
  count.setAttribute("data-test-skedpal", "sidebar-pinned-streak-count");
  badge.appendChild(count);
  badge.appendChild(buildStreakFlameIcon(milestone, "sidebar-pinned-streak-icon"));
  button.appendChild(title);
  button.appendChild(badge);
  row.appendChild(button);
  return row;
}

export function buildPinnedStreaks(tasks, now = new Date()) {
  const items = tasks.filter(isPinnedStreakTask)
    .map((task) => ({ task, label: task.title || "Untitled task" }))
    .sort((a, b) => a.label.localeCompare(b.label));
  if (!items.length) {return null;}

  const group = document.createElement("li");
  group.setAttribute("data-test-skedpal", "sidebar-pinned-streaks");
  const list = document.createElement("ul");
  list.setAttribute("aria-label", "Pinned streaks");
  list.setAttribute("data-test-skedpal", "sidebar-pinned-streaks-list");
  items.forEach((item) => list.appendChild(buildPinnedStreakRow(item, now, tasks)));
  group.appendChild(list);
  return group;
}
