import {
  DEFAULT_SCHEDULING_HORIZON_DAYS,
  END_OF_DAY_HOUR,
  END_OF_DAY_MINUTE,
  END_OF_DAY_MS,
  END_OF_DAY_SECOND,
  TASK_STATUS_IGNORED,
  TASK_STATUS_SCHEDULED,
  TASK_STATUS_UNSCHEDULED
} from "../../constants.js";
import { isTaskInactive } from "../../core/task-state.js";

function getLatestRun(tasks = []) {
  return tasks.reduce((latest, task) => {
    if (!task?.lastScheduledRun) {return latest;}
    const next = new Date(task.lastScheduledRun);
    if (Number.isNaN(next.getTime())) {return latest;}
    return latest ? new Date(Math.max(latest.getTime(), next.getTime())) : next;
  }, null);
}

function escapeScheduleSummaryHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function getTaskTitle(task) {
  const title = String(task?.title || "").trim();
  return title || "Untitled task";
}

function parseTaskDate(value) {
  if (!value) {return null;}
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function resolveHorizonEnd(now = new Date(), horizonDays = DEFAULT_SCHEDULING_HORIZON_DAYS) {
  const base = parseTaskDate(now) || new Date();
  const days = Number(horizonDays);
  const safeDays = Number.isFinite(days) && days > 0
    ? days
    : DEFAULT_SCHEDULING_HORIZON_DAYS;
  const horizonEnd = new Date(base.getTime());
  horizonEnd.setDate(horizonEnd.getDate() + safeDays);
  horizonEnd.setHours(END_OF_DAY_HOUR, END_OF_DAY_MINUTE, END_OF_DAY_SECOND, END_OF_DAY_MS);
  return horizonEnd;
}

function hasFutureStartOutsideHorizon(task, horizonEnd) {
  const startFrom = parseTaskDate(task?.startFrom);
  return Boolean(startFrom && horizonEnd && startFrom > horizonEnd);
}

function buildActiveParentIds(tasks = []) {
  return new Set(
    tasks
      .filter((task) => task?.subtaskParentId && !isTaskInactive(task))
      .map((task) => task.subtaskParentId)
  );
}

function buildTaskById(tasks = []) {
  return new Map(tasks.filter((task) => task?.id).map((task) => [task.id, task]));
}

function buildChildrenByParent(tasks = []) {
  return tasks.reduce((map, task) => {
    if (!task?.subtaskParentId || isTaskInactive(task)) {return map;}
    if (!map.has(task.subtaskParentId)) {
      map.set(task.subtaskParentId, []);
    }
    map.get(task.subtaskParentId).push(task);
    return map;
  }, new Map());
}

function isRepeatingTask(task) {
  return Boolean(task?.repeat && task.repeat.type !== "none");
}

function hasNoExpectedOccurrences(task) {
  if (!isRepeatingTask(task)) {return false;}
  const expected = Number(task.expectedCount);
  return Number.isFinite(expected) && expected <= 0;
}

function isDeferredBySequentialSingleParent(task, taskById, childrenByParent) {
  const parent = taskById.get(task?.subtaskParentId);
  if (parent?.subtaskScheduleMode !== "sequential-single") {return false;}
  const siblings = childrenByParent.get(parent.id) || [];
  return siblings.some((sibling) =>
    sibling.id !== task.id &&
    sibling.scheduleStatus === TASK_STATUS_SCHEDULED
  );
}

function parseOrderValue(value) {
  if (value === null || value === undefined) {return Number.NaN;}
  if (typeof value === "string" && value.trim() === "") {return Number.NaN;}
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : Number.NaN;
}

function compareTaskOrder(a, b) {
  const aOrder = parseOrderValue(a?.order);
  const bOrder = parseOrderValue(b?.order);
  const safeAOrder = Number.isFinite(aOrder) ? aOrder : Number.MAX_SAFE_INTEGER;
  const safeBOrder = Number.isFinite(bOrder) ? bOrder : Number.MAX_SAFE_INTEGER;
  if (safeAOrder !== safeBOrder) {return safeAOrder - safeBOrder;}
  return getTaskTitle(a).localeCompare(getTaskTitle(b));
}

function hasScheduledTaskInSubtree(task, context) {
  if (task?.scheduleStatus === TASK_STATUS_SCHEDULED) {return true;}
  return (context.childrenByParent.get(task?.id) || []).some((child) =>
    hasScheduledTaskInSubtree(child, context)
  );
}

function isDeferredBySequentialSingleAncestor(task, context) {
  let current = task;
  let parentId = current?.subtaskParentId || "";
  while (parentId) {
    const parent = context.taskById.get(parentId);
    if (!parent) {break;}
    if (parent.subtaskScheduleMode === "sequential-single") {
      const siblings = [...(context.childrenByParent.get(parent.id) || [])]
        .sort(compareTaskOrder);
      const currentId = current.id;
      const currentIndex = siblings.findIndex((sibling) => sibling.id === currentId);
      if (currentIndex > 0 && siblings.slice(0, currentIndex).some((sibling) =>
        hasScheduledTaskInSubtree(sibling, context)
      )) {
        return true;
      }
    }
    current = parent;
    parentId = current.subtaskParentId || "";
  }
  return false;
}

function isWaitingUnscheduledTask(task, context) {
  return hasNoExpectedOccurrences(task) ||
    isDeferredBySequentialSingleParent(task, context.taskById, context.childrenByParent) ||
    isDeferredBySequentialSingleAncestor(task, context);
}

function resolveCollapsedTaskIssueRow(task, context) {
  let current = task;
  let parentId = current?.subtaskParentId || "";
  while (parentId) {
    const parent = context.taskById.get(parentId);
    if (!parent) {break;}
    if (context.collapsedTasks.has(parent.id)) {
      current = parent;
    }
    parentId = parent.subtaskParentId || "";
  }
  return current || task;
}

function foldCollapsedTaskIssueRows(tasks = [], context) {
  const rowsById = new Map();
  tasks.forEach((task) => {
    const row = resolveCollapsedTaskIssueRow(task, context);
    const rowId = row?.id || task?.id || "";
    if (!rowId || rowsById.has(rowId)) {return;}
    rowsById.set(rowId, row);
  });
  return [...rowsById.values()];
}

function buildNeedsSchedulingCardMarkup(unscheduled, hasTasks) {
  const content = `
    <span class="block text-[11px] font-semibold uppercase tracking-wide text-amber-300" data-test-skedpal="schedule-summary-unscheduled-label">Needs scheduling</span>
    <span class="mt-1 block text-xl font-bold leading-none text-amber-300" data-test-skedpal="schedule-summary-unscheduled-value">${unscheduled}</span>
    <span class="mt-1 block text-[11px] text-slate-400" data-test-skedpal="schedule-summary-unscheduled-help">Eligible now, but no valid slot was found.</span>
  `;
  if (!hasTasks) {
    return `
      <span class="rounded-xl border border-amber-400/20 bg-amber-400/10 px-3 py-2 text-left" data-test-skedpal="schedule-summary-unscheduled">
        ${content}
      </span>
    `;
  }
  return `
    <button
      type="button"
      class="rounded-xl border border-amber-400/20 bg-amber-400/10 px-3 py-2 text-left hover:border-amber-300 focus:border-amber-300 focus:outline-none"
      data-schedule-summary-unscheduled-toggle="true"
      data-test-skedpal="schedule-summary-unscheduled"
      aria-controls="schedule-summary-unscheduled-list"
      aria-expanded="false"
    >
      ${content}
    </button>
  `;
}

function buildNeedsSchedulingTasksMarkup(tasks = []) {
  if (!tasks.length) {
    return "";
  }

  const taskItems = tasks.map((task) => `
    <button
      type="button"
      class="rounded-lg border border-amber-400/20 bg-amber-400/10 px-2 py-1 text-left text-[11px] font-semibold text-amber-200 hover:border-amber-300 focus:border-amber-300 focus:outline-none"
      data-schedule-summary-unscheduled-task="${escapeScheduleSummaryHtml(task?.id || "")}"
      data-test-skedpal="schedule-summary-unscheduled-task"
      aria-label="Focus task ${escapeScheduleSummaryHtml(getTaskTitle(task))}"
    >
      ${escapeScheduleSummaryHtml(getTaskTitle(task))}
    </button>
  `).join("");

  return `
    <div
      id="schedule-summary-unscheduled-list"
      class="hidden mt-3 rounded-xl border border-amber-400/20 bg-amber-400/5 px-3 py-2"
      data-test-skedpal="schedule-summary-unscheduled-list"
    >
      <div class="flex flex-wrap items-baseline justify-between gap-2" data-test-skedpal="schedule-summary-unscheduled-list-header">
        <p class="text-[11px] font-semibold uppercase tracking-wide text-amber-300" data-test-skedpal="schedule-summary-unscheduled-list-label">Needs scheduling tasks</p>
        <p class="text-[11px] text-slate-500" data-test-skedpal="schedule-summary-unscheduled-list-count">${tasks.length} task${tasks.length === 1 ? "" : "s"}</p>
      </div>
      <div class="mt-2 flex max-h-28 flex-wrap gap-1.5 overflow-y-auto pr-1" data-test-skedpal="schedule-summary-unscheduled-task-list">
        ${taskItems}
      </div>
    </div>
  `;
}

export function getScheduleSummaryCounts(tasks = [], options = {}) {
  const activeTasks = Array.isArray(tasks)
    ? tasks.filter((task) => task && !isTaskInactive(task))
    : [];
  const parentIds = buildActiveParentIds(activeTasks);
  const taskById = buildTaskById(activeTasks);
  const childrenByParent = buildChildrenByParent(activeTasks);
  const context = {
    taskById,
    childrenByParent,
    collapsedTasks: options.collapsedTasks instanceof Set ? options.collapsedTasks : new Set()
  };
  const horizonEnd = resolveHorizonEnd(options.now, options.schedulingHorizonDays);
  const leafTasks = activeTasks.filter((task) => !parentIds.has(task.id));
  const scheduledTasks = leafTasks.filter((task) => task.scheduleStatus === TASK_STATUS_SCHEDULED);
  const futureUnscheduledTasks = leafTasks.filter((task) =>
    task.scheduleStatus === TASK_STATUS_UNSCHEDULED &&
    hasFutureStartOutsideHorizon(task, horizonEnd)
  );
  const waitingUnscheduledTasks = leafTasks.filter((task) =>
    task.scheduleStatus === TASK_STATUS_UNSCHEDULED &&
    !hasFutureStartOutsideHorizon(task, horizonEnd) &&
    isWaitingUnscheduledTask(task, context)
  );
  const unscheduledTasks = leafTasks.filter((task) =>
    task.scheduleStatus === TASK_STATUS_UNSCHEDULED &&
    !hasFutureStartOutsideHorizon(task, horizonEnd) &&
    !isWaitingUnscheduledTask(task, context)
  );
  const unscheduledIssueRows = foldCollapsedTaskIssueRows(unscheduledTasks, context);
  const ignoredTasks = [
    ...leafTasks.filter((task) => task.scheduleStatus === TASK_STATUS_IGNORED),
    ...futureUnscheduledTasks,
    ...waitingUnscheduledTasks
  ];

  return {
    scheduled: scheduledTasks.length,
    unscheduled: unscheduledIssueRows.length,
    ignored: ignoredTasks.length,
    scheduledTasks,
    unscheduledTasks: unscheduledIssueRows,
    ignoredTasks,
    lastRun: getLatestRun(activeTasks)
  };
}

export function buildScheduleSummaryMarkup({
  scheduled = 0,
  unscheduled = 0,
  ignored = 0,
  lastRun = null,
  unscheduledTasks = []
} = {}) {
  return `
    <div class="flex flex-wrap items-center justify-between gap-2" data-test-skedpal="schedule-summary-header">
      <div data-test-skedpal="schedule-summary-title-block">
        <p class="text-xs uppercase tracking-wide text-slate-500" data-test-skedpal="schedule-summary-eyebrow">Latest run</p>
        <p class="text-xs text-slate-300" data-test-skedpal="schedule-summary-last-run">${lastRun ? new Date(lastRun).toLocaleString() : "Never scheduled"}</p>
      </div>
      <p class="text-[11px] text-slate-500" data-test-skedpal="schedule-summary-note">Counts reflect active task rows.</p>
    </div>
    <div class="mt-3 grid gap-2 md:grid-cols-3" data-test-skedpal="schedule-summary-counts">
      <span class="rounded-xl border border-lime-400/20 bg-lime-400/10 px-3 py-2" data-test-skedpal="schedule-summary-scheduled">
        <span class="block text-[11px] font-semibold uppercase tracking-wide text-lime-300" data-test-skedpal="schedule-summary-scheduled-label">Scheduled</span>
        <span class="mt-1 block text-xl font-bold leading-none text-lime-200" data-test-skedpal="schedule-summary-scheduled-value">${scheduled}</span>
        <span class="mt-1 block text-[11px] text-slate-400" data-test-skedpal="schedule-summary-scheduled-help">Placed on the calendar.</span>
      </span>
      ${buildNeedsSchedulingCardMarkup(unscheduled, unscheduledTasks.length > 0)}
      <span class="rounded-xl border border-slate-600/30 bg-slate-500/10 px-3 py-2" data-test-skedpal="schedule-summary-ignored">
        <span class="block text-[11px] font-semibold uppercase tracking-wide text-slate-300" data-test-skedpal="schedule-summary-ignored-label">Outside horizon</span>
        <span class="mt-1 block text-xl font-bold leading-none text-slate-200" data-test-skedpal="schedule-summary-ignored-value">${ignored}</span>
        <span class="mt-1 block text-[11px] text-slate-400" data-test-skedpal="schedule-summary-ignored-help">Waiting beyond the planning window.</span>
      </span>
    </div>
    ${buildNeedsSchedulingTasksMarkup(unscheduledTasks)}
  `;
}
