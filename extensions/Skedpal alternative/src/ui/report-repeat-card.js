import { registerReportOverflow } from "./report-overflow.js";
import {
  REPORT_PRIORITY_RGB_VAR_BY_VALUE,
  REPORT_REPEAT_TASK_PREVIEW_COUNT
} from "./constants.js";
import { PRIORITY_MAX, PRIORITY_MIN } from "../constants.js";
import { getPriorityLabel } from "./tasks/task-priority-dropdown.js";
import { buildReportSchedulePriority, buildReportScheduleTime } from "./report-schedule-row.js";

function buildRepeatTaskButton(task) {
  const rawPriority = Number(task.priority) || 0;
  const boundedPriority = Math.min(PRIORITY_MAX, Math.max(PRIORITY_MIN, rawPriority));
  const repeatSummary = task.repeatSummary || "Repeat schedule";
  const priorityRgbVar = REPORT_PRIORITY_RGB_VAR_BY_VALUE[boundedPriority];
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "report-schedule-task";
  btn.setAttribute("data-test-skedpal", "report-repeat-task");
  btn.setAttribute("data-report-repeat-task", task.id || "");
  btn.setAttribute("data-report-repeat-drop-task", task.id || "");
  btn.setAttribute("data-skedpal-tooltip", repeatSummary);
  btn.dataset.repeatTaskId = task.id || "";
  btn.dataset.priority = String(rawPriority);
  btn.dataset.reportRepeatDropTask = task.id || "";
  btn.draggable = Boolean(task.id);
  const time = buildReportScheduleTime("report-repeat-task-next", task.nextScheduledStart, "Unscheduled");
  btn.setAttribute("aria-label", `${task.title} - ${repeatSummary} - ${time.textContent} - Priority: ${getPriorityLabel(boundedPriority)}`);
  btn.appendChild(buildReportSchedulePriority("report-repeat-task-priority", priorityRgbVar));
  const label = document.createElement("span");
  label.className = "truncate";
  label.setAttribute("data-test-skedpal", "report-repeat-task-label");
  label.textContent = task.title;
  btn.appendChild(label);
  btn.appendChild(time);
  return btn;
}

function buildRepeatSummaryGroups(tasks = []) {
  const groups = [];
  const groupsBySummary = new Map();
  tasks.forEach((task) => {
    const repeatSummary = task.repeatSummary || "Repeat schedule";
    if (!groupsBySummary.has(repeatSummary)) {
      const group = { repeatSummary, tasks: [] };
      groupsBySummary.set(repeatSummary, group);
      groups.push(group);
    }
    groupsBySummary.get(repeatSummary).tasks.push(task);
  });
  return groups;
}

function populateRepeatMoreList(moreList, tasksToGroup) {
  buildRepeatSummaryGroups(tasksToGroup).forEach((group) => {
    const groupWrap = document.createElement("div");
    groupWrap.className = "grid gap-1";
    groupWrap.setAttribute("data-test-skedpal", "report-repeat-more-group");
    const label = document.createElement("div");
    label.className = "text-[11px] font-medium text-slate-400";
    label.setAttribute("data-test-skedpal", "report-repeat-more-group-label");
    label.textContent = group.repeatSummary;
    const tasks = document.createElement("div");
    tasks.className =
      "grid gap-0.5 rounded-lg border border-transparent transition-colors";
    tasks.setAttribute("data-test-skedpal", "report-repeat-more-group-list");
    tasks.setAttribute("data-report-repeat-drop-task", group.tasks[0]?.id || "");
    tasks.dataset.reportRepeatDropTask = group.tasks[0]?.id || "";
    group.tasks.forEach((task) => {
      tasks.appendChild(buildRepeatTaskButton(task));
    });
    groupWrap.appendChild(label);
    groupWrap.appendChild(tasks);
    moreList.appendChild(groupWrap);
  });
}

function buildRepeatScheduleRow(row) {
  const isExpanded = Boolean(row.isExpanded);
  const item = document.createElement("div");
  item.className = "report-schedule-group";
  item.setAttribute("data-test-skedpal", "report-repeat-row");

  const header = document.createElement("div");
  header.className = "flex flex-wrap items-center justify-between gap-2";
  header.setAttribute("data-test-skedpal", "report-repeat-row-header");

  const scheduler = document.createElement("div");
  scheduler.className = "text-sm font-semibold text-slate-100";
  scheduler.setAttribute("data-test-skedpal", "report-repeat-scheduler");
  scheduler.textContent = row.scheduleLabel;

  const count = document.createElement("div");
  count.className = "text-xs text-slate-400";
  count.setAttribute("data-test-skedpal", "report-repeat-count");
  count.textContent = `${row.taskCount} task${row.taskCount === 1 ? "" : "s"}`;

  const tasks = document.createElement("div");
  tasks.className = "mt-2 grid gap-2 text-xs text-slate-300";
  tasks.setAttribute("data-test-skedpal", "report-repeat-tasks");
  const previewTasks = row.tasks.slice(0, REPORT_REPEAT_TASK_PREVIEW_COUNT);
  const hiddenTasks = row.tasks.slice(REPORT_REPEAT_TASK_PREVIEW_COUNT);
  const previewList = document.createElement("div");
  previewList.className = "grid gap-0.5";
  previewList.setAttribute("data-test-skedpal", "report-repeat-preview");
  previewTasks.forEach((task) => {
    previewList.appendChild(buildRepeatTaskButton(task));
  });
  tasks.appendChild(previewList);
  if (hiddenTasks.length) {
    const moreWrap = document.createElement("div");
    moreWrap.className = "grid gap-2";
    moreWrap.setAttribute("data-test-skedpal", "report-repeat-more");
    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className =
      "justify-self-start rounded border-slate-700 bg-slate-900/50 px-1.5 py-0.5 text-xs text-slate-300 hover:border-lime-400/70";
    toggleBtn.setAttribute("data-test-skedpal", "report-repeat-more-toggle");
    toggleBtn.setAttribute("data-report-repeat-more-toggle", "true");
    toggleBtn.setAttribute("data-report-repeat-schedule", row.scheduleLabel || "");
    toggleBtn.dataset.reportRepeatSchedule = row.scheduleLabel || "";
    toggleBtn.setAttribute("aria-expanded", isExpanded ? "true" : "false");
    toggleBtn.dataset.hiddenCount = String(hiddenTasks.length);
    toggleBtn.textContent = isExpanded ? "Show less" : `+${hiddenTasks.length} more`;
    const moreList = document.createElement("div");
    moreList.className = "mt-2 hidden grid gap-2";
    moreList.setAttribute("data-test-skedpal", "report-repeat-more-list");
    registerReportOverflow(moreList, (list) => populateRepeatMoreList(list, row.tasks), isExpanded);
    previewList.classList.toggle("hidden", isExpanded);
    moreWrap.appendChild(moreList);
    moreWrap.appendChild(toggleBtn);
    tasks.appendChild(moreWrap);
  }

  header.appendChild(scheduler);
  header.appendChild(count);
  item.appendChild(header);
  item.appendChild(tasks);
  return item;
}

export function buildRepeatScheduleCard(rows, options = {}) {
  const expandedSchedules = options.expandedSchedules instanceof Set
    ? options.expandedSchedules
    : new Set();
  const card = document.createElement("div");
  card.className = "rounded-2xl border-slate-800 bg-slate-900/70 p-4 shadow";
  card.setAttribute("data-test-skedpal", "report-repeat-card");

  const header = document.createElement("div");
  header.className = "text-base font-semibold text-slate-100";
  header.setAttribute("data-test-skedpal", "report-repeat-title");
  header.textContent = "Repeat schedules";

  const subtitle = document.createElement("div");
  subtitle.className = "mt-1 text-xs text-slate-400";
  subtitle.setAttribute("data-test-skedpal", "report-repeat-subtitle");
  subtitle.textContent = "Grouped by repeat type so similar schedulers stay together.";

  card.appendChild(header);
  card.appendChild(subtitle);

  if (!(rows || []).length) {
    const empty = document.createElement("div");
    empty.className = "mt-3 text-sm text-slate-400";
    empty.setAttribute("data-test-skedpal", "report-repeat-empty");
    empty.textContent = "No repeating tasks.";
    card.appendChild(empty);
    return card;
  }

  const list = document.createElement("div");
  list.className = "mt-3 grid gap-2";
  list.setAttribute("data-test-skedpal", "report-repeat-list");
  rows.forEach((row) => {
    list.appendChild(buildRepeatScheduleRow({
      ...row,
      isExpanded: expandedSchedules.has(row.scheduleLabel)
    }));
  });
  card.appendChild(list);
  return card;
}
