import { PRIORITY_MAX, PRIORITY_MIN } from "../constants.js";
import { REPORT_PRIORITY_RGB_VAR_BY_VALUE } from "./constants.js";
import { formatDurationLong } from "./duration-utils.js";
import { getPriorityLabel } from "./tasks/task-priority-dropdown.js";

function getScheduleGroupId(task) {
  return String(task?.scheduleGroupId || "").trim();
}

function getScheduleGroupName(task, groupId) {
  return String(task?.scheduleGroupName || "").trim() || groupId || "Untitled batch";
}

function getTaskTitle(task) {
  return String(task?.title || "").trim() || "Untitled task";
}

function compareTaskBatchRows(a, b) {
  const nameDiff = a.groupName.localeCompare(b.groupName);
  if (nameDiff) {return nameDiff;}
  return a.groupId.localeCompare(b.groupId);
}

function compareTaskBatchTasks(a, b) {
  const priorityDiff = (Number(b?.priority) || 0) - (Number(a?.priority) || 0);
  if (priorityDiff) {return priorityDiff;}
  return a.title.localeCompare(b.title);
}

function getTaskDurationMin(task) {
  const duration = Number(task?.durationMin);
  return Number.isFinite(duration) && duration > 0 ? duration : 0;
}

export function getTaskBatchRows(tasks = []) {
  const rowsByGroupId = new Map();
  (tasks || []).forEach((task) => {
    if (!task || task.completed) {return;}
    const groupId = getScheduleGroupId(task);
    if (!groupId) {return;}
    if (!rowsByGroupId.has(groupId)) {
      rowsByGroupId.set(groupId, {
        groupId,
        groupName: getScheduleGroupName(task, groupId),
        taskCount: 0,
        totalDurationMin: 0,
        tasks: []
      });
    }
    const row = rowsByGroupId.get(groupId);
    row.tasks.push({
      id: task.id || "",
      title: getTaskTitle(task),
      priority: Number(task.priority) || 0
    });
    row.taskCount += 1;
    row.totalDurationMin += getTaskDurationMin(task);
  });
  return Array.from(rowsByGroupId.values())
    .map((row) => ({ ...row, tasks: row.tasks.sort(compareTaskBatchTasks) }))
    .sort(compareTaskBatchRows);
}

function buildTaskBatchTaskChip(task) {
  const rawPriority = Number(task.priority) || 0;
  const boundedPriority = Math.min(PRIORITY_MAX, Math.max(PRIORITY_MIN, rawPriority));
  const priorityRgbVar =
    REPORT_PRIORITY_RGB_VAR_BY_VALUE[boundedPriority] || "--color-slate-400-rgb";
  const chip = document.createElement("button");
  chip.type = "button";
  chip.draggable = true;
  chip.className =
    "inline-flex max-w-full cursor-grab items-center rounded px-2 py-1 text-xs text-slate-100 transition-colors hover:brightness-110 active:cursor-grabbing";
  chip.setAttribute("data-test-skedpal", "report-task-batch-task");
  chip.setAttribute("data-report-task-batch-task", task.id || "");
  chip.dataset.taskBatchTaskId = task.id || "";
  chip.dataset.priority = String(rawPriority);
  chip.setAttribute(
    "aria-label",
    `${task.title} - Priority: ${getPriorityLabel(boundedPriority)} - Open task in Tasks view`
  );
  chip.style.backgroundColor = `rgba(var(${priorityRgbVar}), .30)`;
  chip.style.border = `1px solid rgba(var(${priorityRgbVar}), .78)`;

  const label = document.createElement("span");
  label.className = "truncate";
  label.setAttribute("data-test-skedpal", "report-task-batch-task-label");
  label.textContent = task.title;
  chip.appendChild(label);
  return chip;
}

function buildTaskBatchRow(row) {
  const item = document.createElement("div");
  item.className = "rounded-xl border border-slate-800 bg-slate-950/50 px-3 py-3";
  item.setAttribute("data-test-skedpal", "report-task-batch-row");
  item.setAttribute("data-report-task-batch-group", row.groupId);
  item.dataset.scheduleGroupId = row.groupId;
  item.dataset.scheduleGroupName = row.groupName;

  const header = document.createElement("div");
  header.className = "flex flex-wrap items-center justify-between gap-2";
  header.setAttribute("data-test-skedpal", "report-task-batch-header");

  const name = document.createElement("input");
  name.type = "text";
  name.value = row.groupName;
  name.className =
    "min-w-0 flex-1 rounded border border-transparent bg-transparent px-1 py-0.5 text-sm font-semibold text-lime-200 outline-none transition-colors hover:border-slate-700 focus:border-lime-400/70 focus:bg-slate-900/70";
  name.setAttribute("data-test-skedpal", "report-task-batch-name");
  name.setAttribute("data-report-task-batch-name-input", row.groupId);
  name.dataset.scheduleGroupId = row.groupId;
  name.dataset.scheduleGroupName = row.groupName;
  name.setAttribute("aria-label", `Edit task batch name: ${row.groupName}`);

  const count = document.createElement("div");
  count.className = "text-xs text-slate-400";
  count.setAttribute("data-test-skedpal", "report-task-batch-count");
  count.textContent = `${row.taskCount} ${row.taskCount === 1 ? "task" : "tasks"}`;

  const duration = document.createElement("div");
  duration.className = "text-xs font-semibold text-slate-300";
  duration.setAttribute("data-test-skedpal", "report-task-batch-duration");
  duration.textContent = formatDurationLong(row.totalDurationMin || 0);

  const separator = document.createElement("span");
  separator.className = "text-xs text-slate-600";
  separator.setAttribute("aria-hidden", "true");
  separator.setAttribute("data-test-skedpal", "report-task-batch-meta-separator");
  separator.textContent = "·";

  const meta = document.createElement("div");
  meta.className = "flex shrink-0 items-center gap-1.5";
  meta.setAttribute("data-test-skedpal", "report-task-batch-meta");
  meta.appendChild(count);
  meta.appendChild(separator);
  meta.appendChild(duration);

  header.appendChild(name);
  header.appendChild(meta);
  item.appendChild(header);

  const tasks = document.createElement("div");
  tasks.className = "mt-2 flex flex-wrap gap-1.5";
  tasks.setAttribute("data-test-skedpal", "report-task-batch-tasks");
  row.tasks.forEach((task) => {
    tasks.appendChild(buildTaskBatchTaskChip(task));
  });
  item.appendChild(tasks);
  return item;
}

export function buildTaskBatchesCard(rows = []) {
  const card = document.createElement("div");
  card.className = "rounded-2xl border-slate-800 bg-slate-900/70 p-4 shadow";
  card.setAttribute("data-test-skedpal", "report-task-batches-card");

  const header = document.createElement("div");
  header.className = "text-base font-semibold text-slate-100";
  header.setAttribute("data-test-skedpal", "report-task-batches-title");
  header.textContent = "Task Batches";

  const subtitle = document.createElement("div");
  subtitle.className = "mt-1 text-xs text-slate-400";
  subtitle.setAttribute("data-test-skedpal", "report-task-batches-subtitle");
  subtitle.textContent = "Tasks that share a schedule group and may be scheduled together when they land in the group window.";

  card.appendChild(header);
  card.appendChild(subtitle);

  if (!rows.length) {
    const empty = document.createElement("div");
    empty.className = "mt-3 text-sm text-slate-400";
    empty.setAttribute("data-test-skedpal", "report-task-batches-empty");
    empty.textContent = "No task batches.";
    card.appendChild(empty);
    return card;
  }

  const list = document.createElement("div");
  list.className = "mt-3 grid gap-2";
  list.setAttribute("data-test-skedpal", "report-task-batches-list");
  rows.forEach((row) => {
    list.appendChild(buildTaskBatchRow(row));
  });
  card.appendChild(list);
  return card;
}
