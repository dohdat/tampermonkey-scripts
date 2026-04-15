import { navigateToZoomFilter } from "./navigation.js";
import { state } from "./state/page-state.js";

function focusTaskFromReport(taskId) {
  if (!taskId) {return true;}
  const task = state.tasksCache.find((entry) => entry.id === taskId);
  if (!task) {return true;}
  navigateToZoomFilter({
    type: "task",
    taskId,
    sectionId: task.section || "",
    subsectionId: task.subsection || ""
  });
  return true;
}

export function handleReportTimeMapTaskClick(event) {
  const btn = event.target.closest?.("[data-report-timemap-task]");
  if (!btn) {return false;}
  return focusTaskFromReport(btn.dataset.reportTimemapTask || "");
}

export function handleReportTimeMapMoreToggleClick(event) {
  const btn = event.target.closest?.("[data-report-timemap-more-toggle]");
  if (!btn) {return false;}
  const wrap = btn.closest?.('[data-test-skedpal="report-timemap-assigned-more"]');
  const moreList = wrap?.querySelector?.('[data-test-skedpal="report-timemap-assigned-more-list"]');
  if (!moreList) {return true;}
  const hiddenCount = Number(btn.dataset.hiddenCount) || 0;
  const isExpanded = btn.getAttribute("aria-expanded") === "true";
  const nextExpanded = !isExpanded;
  btn.setAttribute("aria-expanded", nextExpanded ? "true" : "false");
  btn.textContent = nextExpanded ? "Show less" : `+${hiddenCount} more`;
  moreList.classList.toggle("hidden", !nextExpanded);
  return true;
}

export function handleReportRepeatTaskClick(event) {
  const btn = event.target.closest?.("[data-report-repeat-task]");
  if (!btn) {return false;}
  return focusTaskFromReport(
    btn.dataset.repeatTaskId || btn.getAttribute("data-report-repeat-task") || ""
  );
}

export function handleReportRepeatMoreToggleClick(event) {
  const btn = event.target.closest?.("[data-report-repeat-more-toggle]");
  if (!btn) {return false;}
  const wrap = btn.closest?.('[data-test-skedpal="report-repeat-more"]');
  const tasksWrap = wrap?.closest?.('[data-test-skedpal="report-repeat-tasks"]');
  const previewList = tasksWrap?.querySelector?.('[data-test-skedpal="report-repeat-preview"]');
  const moreList = wrap?.querySelector?.('[data-test-skedpal="report-repeat-more-list"]');
  if (!moreList) {return true;}
  const hiddenCount = Number(btn.dataset.hiddenCount) || 0;
  const isExpanded = btn.getAttribute("aria-expanded") === "true";
  const nextExpanded = !isExpanded;
  btn.setAttribute("aria-expanded", nextExpanded ? "true" : "false");
  btn.textContent = nextExpanded ? "Show less" : `+${hiddenCount} more`;
  previewList?.classList.toggle("hidden", nextExpanded);
  moreList.classList.toggle("hidden", !nextExpanded);
  return true;
}
