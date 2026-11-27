import { INDEX_NOT_FOUND, ONE_HUNDRED } from "./constants.js";
import { state } from "./state/page-state.js";
import {
  buildAssignedTasksByTimeMap,
  buildExternalIntervalsByTimeMap,
  buildScheduledIntervalsByTimeMap,
  doesReportTimeMapTaskMatchSearch,
  getTimeMapCapacityMinutes,
  getUniqueAvailabilityMinutes,
  sumIntervalsMinutes
} from "./report-timemap-helpers.js";

function compareUsageRows(a, b) {
  if (a.isOverSubscribed !== b.isOverSubscribed) {
    return a.isOverSubscribed ? INDEX_NOT_FOUND : 1;
  }
  if (b.percent !== a.percent) {return b.percent - a.percent;}
  return a.name.localeCompare(b.name);
}

function buildBaseTimeMapUsageRows(tasks = [], timeMaps = [], horizonStart, horizonEnd) {
  const scheduledIntervalsByTimeMap =
    buildScheduledIntervalsByTimeMap(tasks, horizonStart, horizonEnd);
  const externalIntervalsByTimeMap =
    buildExternalIntervalsByTimeMap(timeMaps, horizonStart, horizonEnd);
  const assignedTasksByTimeMap = buildAssignedTasksByTimeMap(tasks);
  return (timeMaps || []).map((timeMap) => {
    const capacityMinutes = getTimeMapCapacityMinutes(timeMap, horizonStart, horizonEnd);
    const scheduledIntervals = scheduledIntervalsByTimeMap.get(timeMap.id) || [];
    const externalIntervals = externalIntervalsByTimeMap.get(timeMap.id) || [];
    const scheduledMinutes =
      sumIntervalsMinutes([...scheduledIntervals, ...externalIntervals]);
    const assignedTasks = assignedTasksByTimeMap.get(timeMap.id) || [];
    const percent = capacityMinutes > 0
      ? Math.round((scheduledMinutes / capacityMinutes) * ONE_HUNDRED)
      : 0;
    return {
      id: timeMap.id,
      name: timeMap.name || "Untitled TimeMap",
      color: timeMap.color || "",
      scheduledMinutes,
      capacityMinutes,
      percent,
      assignedTasks,
      assignedTaskCount: assignedTasks.length,
      isOverSubscribed: capacityMinutes > 0 && scheduledMinutes > capacityMinutes
    };
  }).sort(compareUsageRows);
}

function buildTimeMapSearchSuggestionsFromRows(rows = []) {
  const suggestions = [];
  (rows || []).forEach((row) => {
    (row?.assignedTasks || []).forEach((task) => {
      suggestions.push(task?.title || "");
    });
  });
  return suggestions;
}

function matchesHorizon(cached, horizonStart, horizonEnd) {
  const horizonStartIso = horizonStart.toISOString();
  const horizonEndIso = horizonEnd.toISOString();
  return (
    cached?.horizonStartIso === horizonStartIso &&
    cached?.horizonEndIso === horizonEndIso
  );
}

function normalizeExternalEventTime(value) {
  if (!value) {return "";}
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? String(time) : String(value);
}

function getExternalEventsSignature(events = []) {
  return (events || []).map((event) => [
    event?.calendarId || "",
    event?.id || "",
    normalizeExternalEventTime(event?.start),
    normalizeExternalEventTime(event?.end)
  ].join("|")).sort().join("\n");
}

function isReportExternalRangeKey(key = "") {
  return String(key || "").includes(":report:");
}

function matchesExternalState(cached) {
  const currentRangeKey = state.calendarExternalRangeKey || "";
  const currentCacheBustedAt = state.calendarExternalCacheBustedAt || "";
  if (!isReportExternalRangeKey(currentRangeKey)) {
    return cached?.externalCacheBustedAt === currentCacheBustedAt;
  }
  if (state.calendarExternalPendingKey === currentRangeKey) {
    return cached?.externalCacheBustedAt === currentCacheBustedAt;
  }
  return (
    cached?.externalCacheBustedAt === currentCacheBustedAt &&
    cached?.externalEventsSignature === getExternalEventsSignature(state.calendarExternalEvents)
  );
}

export function getCachedTimeMapUsageData(
  tasks = state.tasksCache,
  timeMaps = state.tasksTimeMapsCache,
  horizonStart,
  horizonEnd
) {
  const horizonStartIso = horizonStart.toISOString();
  const horizonEndIso = horizonEnd.toISOString();
  const cached = state.reportTimeMapUsageCache;
  if (
    cached?.tasks === tasks &&
    cached?.timeMaps === timeMaps &&
    matchesHorizon(cached, horizonStart, horizonEnd) &&
    matchesExternalState(cached)
  ) {
    return cached.data;
  }
  const usageRows = buildBaseTimeMapUsageRows(tasks, timeMaps, horizonStart, horizonEnd);
  const data = {
    usageRows,
    taskSearchSuggestions: buildTimeMapSearchSuggestionsFromRows(usageRows),
    uniqueAvailabilityMinutes: getUniqueAvailabilityMinutes(
      timeMaps,
      horizonStart,
      horizonEnd
    ),
    horizonStart,
    horizonEnd
  };
  state.reportTimeMapUsageCache = {
    tasks,
    timeMaps,
    horizonStartIso,
    horizonEndIso,
    externalEventsSignature: getExternalEventsSignature(state.calendarExternalEvents),
    externalRangeKey: state.calendarExternalRangeKey || "",
    externalLastSyncedAt: state.calendarExternalLastSyncedAt || "",
    externalCacheBustedAt: state.calendarExternalCacheBustedAt || "",
    data
  };
  return data;
}

export function filterTimeMapUsageRowsByTaskSearch(rows = [], taskSearch = "") {
  if (!String(taskSearch || "").trim()) {
    return rows;
  }
  return rows.map((row) => {
    const assignedTasks = (row?.assignedTasks || []).filter((task) =>
      doesReportTimeMapTaskMatchSearch(task.title, taskSearch)
    );
    return {
      ...row,
      assignedTasks,
      assignedTaskCount: assignedTasks.length
    };
  });
}
