import { REPORT_SECTION_TIMEMAPS } from "./constants.js";
import { state } from "./state/page-state.js";

export function buildTimeMapUsageLoadingCard() {
  const card = document.createElement("div");
  card.className = "rounded-2xl border-slate-800 bg-slate-900/70 p-4 shadow";
  card.setAttribute("data-test-skedpal", "report-timemap-card");
  const header = document.createElement("div");
  header.className = "text-base font-semibold text-slate-100";
  header.setAttribute("data-test-skedpal", "report-timemap-title");
  header.textContent = "TimeMap usage";
  const loading = document.createElement("div");
  loading.className = "mt-3 text-sm text-slate-400";
  loading.setAttribute("data-test-skedpal", "report-timemap-loading");
  loading.textContent = "Loading TimeMap usage...";
  card.appendChild(header);
  card.appendChild(loading);
  return card;
}

export function clearReportTimeMapRenderCache() {
  state.reportTimeMapRenderCache = null;
}

function isReportExternalRangeKey(key = "") {
  return String(key || "").includes(":report:");
}

function hasTimeMapUsageCacheForInputs(tasks, timeMaps, horizonStart, horizonEnd) {
  const cached = state.reportTimeMapUsageCache;
  return Boolean(
    cached?.tasks === tasks &&
    cached?.timeMaps === timeMaps &&
    cached?.horizonStartIso === horizonStart.toISOString() &&
    cached?.horizonEndIso === horizonEnd.toISOString()
  );
}

export function shouldWaitForInitialReportExternalEvents(tasks, timeMaps, horizonStart, horizonEnd) {
  if (hasTimeMapUsageCacheForInputs(tasks, timeMaps, horizonStart, horizonEnd)) {
    return false;
  }
  const currentRangeKey = state.calendarExternalRangeKey || "";
  const pendingRangeKey = state.calendarExternalPendingKey || "";
  return (
    isReportExternalRangeKey(pendingRangeKey) ||
    (currentRangeKey && !isReportExternalRangeKey(currentRangeKey))
  );
}

function getExistingTimeMapReportLayout(reportList) {
  return reportList?.querySelector?.('[data-test-skedpal="report-section-layout"]') || null;
}

export function canReuseRenderedTimeMapReport(reportList, reportTimeMapData, usageRows) {
  const cached = state.reportTimeMapRenderCache;
  return Boolean(
    getExistingTimeMapReportLayout(reportList) &&
    cached?.sectionId === REPORT_SECTION_TIMEMAPS &&
    cached?.data === reportTimeMapData &&
    cached?.usageRows === usageRows &&
    cached?.taskSearch === (state.reportTimeMapTaskSearch || "")
  );
}

export function cacheRenderedTimeMapReport(reportTimeMapData, usageRows) {
  state.reportTimeMapRenderCache = {
    sectionId: REPORT_SECTION_TIMEMAPS,
    data: reportTimeMapData,
    usageRows,
    taskSearch: state.reportTimeMapTaskSearch || ""
  };
}
