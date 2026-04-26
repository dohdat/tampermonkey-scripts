import { navigateToZoomFilter } from "../navigation.js";
import { state } from "../state/page-state.js";

let scheduleSummaryCleanup = null;
let scheduleSummaryControls = {};

export function cleanupScheduleSummaryInteractions() {
  if (typeof scheduleSummaryCleanup === "function") {
    scheduleSummaryCleanup();
    scheduleSummaryCleanup = null;
  }
  scheduleSummaryControls = {};
}

export function toggleNeedsSchedulingList(toggleButton, summaryRoot) {
  const list = summaryRoot?.querySelector?.('[data-test-skedpal="schedule-summary-unscheduled-list"]');
  if (!toggleButton || !list) {return true;}
  const shouldExpand = toggleButton.getAttribute("aria-expanded") !== "true";
  toggleButton.setAttribute("aria-expanded", shouldExpand ? "true" : "false");
  list.classList.toggle("hidden", !shouldExpand);
  return true;
}

export function focusScheduleSummaryTask(taskId, options = {}) {
  if (!taskId) {return true;}
  const task = state.tasksCache.find((entry) => entry.id === taskId);
  if (!task) {return true;}
  const navigateFn = options.navigateToZoomFilterFn || navigateToZoomFilter;
  navigateFn({
    type: "task",
    taskId,
    sectionId: task.section || "",
    subsectionId: task.subsection || ""
  });
  return true;
}

export function handleScheduleSummaryClick(event) {
  const target = event.target;
  const taskButton = target?.closest?.("[data-schedule-summary-unscheduled-task]");
  if (taskButton) {
    event.preventDefault?.();
    focusScheduleSummaryTask(taskButton.dataset.scheduleSummaryUnscheduledTask || "", scheduleSummaryControls);
    return;
  }
  const toggleButton = target?.closest?.("[data-schedule-summary-unscheduled-toggle]");
  if (toggleButton) {
    event.preventDefault?.();
    toggleNeedsSchedulingList(toggleButton, event.currentTarget);
  }
}

export function setupScheduleSummaryInteractions(summaryRoot, options = {}) {
  cleanupScheduleSummaryInteractions();
  if (!summaryRoot?.addEventListener) {return;}
  scheduleSummaryControls = options;
  summaryRoot.addEventListener("click", handleScheduleSummaryClick);
  scheduleSummaryCleanup = () => {
    summaryRoot.removeEventListener("click", handleScheduleSummaryClick);
  };
}
