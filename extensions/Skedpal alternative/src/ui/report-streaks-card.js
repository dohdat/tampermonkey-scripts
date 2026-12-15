import { getRepeatStreak } from "../core/scheduler/repeat-streaks.js";
import { pinActiveIconSvg, pinIconSvg } from "./constants.js";
import { buildIconButton } from "./icon-button.js";
import { formatRepeatStreak, isTrackedRepeatTask } from "./repeat-summary.js";
import { buildReportAssignmentPanel, buildReportAssignmentTask } from "./report-assignment-list.js";

export function getFocusedStreakPin(reportList) {
  const button = document.activeElement;
  if (!button?.dataset?.pinStreakTask) {return "";}
  return reportList.contains(button) ? button.dataset.pinStreakTask : "";
}

export function restoreStreakPinFocus(sectionCard, taskId) {
  if (!taskId) {return;}
  const pins = sectionCard.querySelectorAll("[data-pin-streak-task]");
  const pin = Array.from(pins).find((button) => button.dataset.pinStreakTask === taskId);
  pin?.focus({ preventScroll: true });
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

function buildStreakTaskRow(row) {
  const container = document.createElement("div");
  container.className = "report-streak-row";
  container.setAttribute("data-test-skedpal", "report-streak-task-row");
  const pin = buildIconButton({
    label: `Pin streak for ${row.title}`,
    iconSvg: row.pinned ? pinActiveIconSvg : pinIconSvg,
    className: "title-icon-btn report-streak-pin",
    dataset: { pinStreakTask: row.id },
    testId: "report-streak-task-pin",
    iconTestId: "report-streak-task-pin-icon",
    labelTestId: "report-streak-task-pin-label"
  });
  pin.setAttribute("aria-pressed", String(row.pinned));
  pin.setAttribute("data-skedpal-tooltip", row.pinned ? "Unpin streak" : "Pin streak");
  container.appendChild(buildStreakTaskButton(row));
  container.appendChild(pin);
  return container;
}

export function buildStreaksReportCard(tasks, now = new Date()) {
  const rows = tasks
    .filter(isTrackedRepeatTask)
    .map((task) => ({
      id: task.id,
      title: task.title || "Untitled task",
      priority: task.priority,
      pinned: Boolean(task.streakPinned),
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
  rows.forEach((row) => list.appendChild(buildStreakTaskRow(row)));
  card.appendChild(list);
  return card;
}
