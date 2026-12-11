import { TASK_REPEAT_NONE } from "../constants.js";
import { getRepeatStreak } from "../core/scheduler/repeat-streaks.js";
import { formatRepeatStreak } from "./repeat-summary.js";
import { buildReportAssignmentPanel, buildReportAssignmentTask } from "./report-assignment-list.js";

function shouldIncludeTask(task) {
  return Boolean(
    task?.id && task.streakEnabled && !task.deleted && !task.completed &&
    task.repeat?.type && task.repeat.type !== TASK_REPEAT_NONE
  );
}

function compareStreakRows(a, b) {
  return Number(b.streak.isLastChance) - Number(a.streak.isLastChance) ||
    Number(b.streak.isAtRisk) - Number(a.streak.isAtRisk) ||
    b.streak.current - a.streak.current ||
    b.streak.best - a.streak.best ||
    a.title.localeCompare(b.title);
}

function buildStreakTaskButton(row) {
  const button = buildReportAssignmentTask(row, "report-streak-task");
  button.className = "report-schedule-task";
  button.dataset.reportStreakTask = row.id;
  const stats = document.createElement("span");
  stats.className = "report-schedule-time";
  stats.setAttribute("data-test-skedpal", "report-streak-task-stats");
  stats.textContent = formatRepeatStreak(row.streak);
  button.setAttribute("aria-description", stats.textContent);
  button.appendChild(stats);
  return button;
}

export function buildStreaksReportCard(tasks, now = new Date()) {
  const rows = tasks
    .filter(shouldIncludeTask)
    .map((task) => ({
      id: task.id,
      title: task.title || "Untitled task",
      priority: task.priority,
      streak: getRepeatStreak(task, { now })
    }))
    .sort(compareStreakRows);
  const card = buildReportAssignmentPanel("report-streaks", "Streaks", "Repeating tasks with streak tracking enabled.");
  if (!rows.length) {
    const empty = document.createElement("p");
    empty.className = "mt-3 text-sm text-slate-400";
    empty.setAttribute("data-test-skedpal", "report-streaks-empty");
    empty.textContent = "Turn on Streak in a repeating task to see it here.";
    card.appendChild(empty);
    return card;
  }
  const list = document.createElement("div");
  list.className = "mt-3 grid gap-1";
  list.setAttribute("data-test-skedpal", "report-streaks-list");
  rows.forEach((row) => list.appendChild(buildStreakTaskButton(row)));
  card.appendChild(list);
  return card;
}
