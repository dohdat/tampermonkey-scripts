import {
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

export function getScheduleSummaryCounts(tasks = []) {
  const activeTasks = Array.isArray(tasks)
    ? tasks.filter((task) => task && !isTaskInactive(task))
    : [];

  return {
    scheduled: activeTasks.filter((task) => task.scheduleStatus === TASK_STATUS_SCHEDULED).length,
    unscheduled: activeTasks.filter((task) => task.scheduleStatus === TASK_STATUS_UNSCHEDULED).length,
    ignored: activeTasks.filter((task) => task.scheduleStatus === TASK_STATUS_IGNORED).length,
    lastRun: getLatestRun(activeTasks)
  };
}

export function buildScheduleSummaryMarkup({ scheduled = 0, unscheduled = 0, ignored = 0, lastRun = null } = {}) {
  return `
    <div class="flex flex-wrap items-center justify-between gap-2" data-test-skedpal="schedule-summary-header">
      <div data-test-skedpal="schedule-summary-title-block">
        <p class="text-xs uppercase tracking-wide text-slate-500" data-test-skedpal="schedule-summary-eyebrow">Latest run</p>
        <p class="text-xs text-slate-300" data-test-skedpal="schedule-summary-last-run">${lastRun ? new Date(lastRun).toLocaleString() : "Never scheduled"}</p>
      </div>
      <p class="text-[11px] text-slate-500" data-test-skedpal="schedule-summary-note">Counts include active tasks only.</p>
    </div>
    <div class="mt-3 grid gap-2 md:grid-cols-3" data-test-skedpal="schedule-summary-counts">
      <span class="rounded-xl border border-lime-400/20 bg-lime-400/10 px-3 py-2" data-test-skedpal="schedule-summary-scheduled">
        <span class="block text-[11px] font-semibold uppercase tracking-wide text-lime-300" data-test-skedpal="schedule-summary-scheduled-label">Scheduled</span>
        <span class="mt-1 block text-xl font-bold leading-none text-lime-200" data-test-skedpal="schedule-summary-scheduled-value">${scheduled}</span>
        <span class="mt-1 block text-[11px] text-slate-400" data-test-skedpal="schedule-summary-scheduled-help">Placed on the calendar.</span>
      </span>
      <span class="rounded-xl border border-amber-400/20 bg-amber-400/10 px-3 py-2" data-test-skedpal="schedule-summary-unscheduled">
        <span class="block text-[11px] font-semibold uppercase tracking-wide text-amber-300" data-test-skedpal="schedule-summary-unscheduled-label">Needs scheduling</span>
        <span class="mt-1 block text-xl font-bold leading-none text-amber-300" data-test-skedpal="schedule-summary-unscheduled-value">${unscheduled}</span>
        <span class="mt-1 block text-[11px] text-slate-400" data-test-skedpal="schedule-summary-unscheduled-help">Could not fit in available time.</span>
      </span>
      <span class="rounded-xl border border-slate-600/30 bg-slate-500/10 px-3 py-2" data-test-skedpal="schedule-summary-ignored">
        <span class="block text-[11px] font-semibold uppercase tracking-wide text-slate-300" data-test-skedpal="schedule-summary-ignored-label">Outside horizon</span>
        <span class="mt-1 block text-xl font-bold leading-none text-slate-200" data-test-skedpal="schedule-summary-ignored-value">${ignored}</span>
        <span class="mt-1 block text-[11px] text-slate-400" data-test-skedpal="schedule-summary-ignored-help">Waiting beyond the planning window.</span>
      </span>
    </div>
  `;
}
