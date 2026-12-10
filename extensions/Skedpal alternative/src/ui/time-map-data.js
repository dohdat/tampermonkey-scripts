import { saveSettings, saveTimeMap } from "../data/db.js";
import { state } from "./state/page-state.js";

function createTimeMapFormError(error) {
  return {
    ok: false,
    error
  };
}

function resolveValidatedTimeMapColor(color, timeMaps, pickColor, colorSeed) {
  const resolvedColor = String(color || "").trim();
  if (!resolvedColor) {
    return pickColor?.(timeMaps, colorSeed) || resolvedColor;
  }
  return resolvedColor;
}

function normalizeHolidayFallbackTimeMapIds(holidayFallbackTimeMapIds = [], holidayFallbackTimeMapId = "") {
  return [
    ...(Array.isArray(holidayFallbackTimeMapIds) ? holidayFallbackTimeMapIds : [holidayFallbackTimeMapIds]),
    holidayFallbackTimeMapId
  ]
    .map((fallbackId) => String(fallbackId || "").trim())
    .filter(Boolean);
}

function resolveHolidayFallbackTimeMapIds({
  skipHolidays = false,
  holidayFallbackTimeMapIds = [],
  holidayFallbackTimeMapId = "",
  id = "",
  timeMaps = []
} = {}) {
  if (!skipHolidays) {return [];}
  const ownId = String(id || "");
  const validTimeMapIds = new Set(
    (Array.isArray(timeMaps) ? timeMaps : [])
      .map((tm) => String(tm?.id || "").trim())
      .filter(Boolean)
  );
  return [...new Set(normalizeHolidayFallbackTimeMapIds(
    holidayFallbackTimeMapIds,
    holidayFallbackTimeMapId
  ))].filter((fallbackId) => fallbackId !== ownId && validTimeMapIds.has(fallbackId));
}

export function buildValidatedTimeMapFormData(options = {}) {
  const {
    id = "",
    name = "",
    color = "",
    rules = [],
    skipHolidays = false,
    holidayFallbackTimeMapIds = [],
    holidayFallbackTimeMapId = "",
    setAsDefault = false,
    timeMaps = [],
    createId,
    pickColor,
    colorSeed = ""
  } = options;
  const normalizedRules = Array.isArray(rules) ? rules.filter(Boolean) : [];
  if (normalizedRules.length === 0) {
    return createTimeMapFormError("Select at least one day and a valid time window.");
  }
  const trimmedName = String(name || "").trim();
  if (!trimmedName) {
    return createTimeMapFormError("Name is required.");
  }
  const resolvedId = String(id || createId?.() || "").trim();
  return {
    ok: true,
    value: {
      id: resolvedId,
      name: trimmedName,
      rules: normalizedRules,
      skipHolidays: Boolean(skipHolidays),
      holidayFallbackTimeMapIds: resolveHolidayFallbackTimeMapIds({
        skipHolidays,
        holidayFallbackTimeMapIds,
        holidayFallbackTimeMapId,
        id: resolvedId,
        timeMaps
      }),
      color: resolveValidatedTimeMapColor(
        color,
        timeMaps,
        pickColor,
        colorSeed || `${resolvedId}:${trimmedName}`
      ),
      setAsDefault: Boolean(setAsDefault)
    }
  };
}

export function buildTimeMapEditModel(timeMap, options = {}) {
  if (!timeMap) {return null;}
  const {
    timeMaps = [],
    defaultTimeMapId = null,
    pickColor
  } = options;
  const id = timeMap.id || "";
  const name = timeMap.name || "";
  const color = timeMap.color || pickColor?.(timeMaps, `${id}:${name}`) || "";
  const rules = Array.isArray(timeMap.rules) ? timeMap.rules : [];
  const holidayFallbackTimeMapIds = resolveHolidayFallbackTimeMapIds({
    skipHolidays: timeMap.skipHolidays,
    holidayFallbackTimeMapIds: timeMap.holidayFallbackTimeMapIds,
    holidayFallbackTimeMapId: timeMap.holidayFallbackTimeMapId,
    id,
    timeMaps
  });
  return {
    id,
    name,
    color,
    rules,
    skipHolidays: Boolean(timeMap.skipHolidays),
    holidayFallbackTimeMapIds,
    setAsDefault: defaultTimeMapId === id
  };
}

export function resolveTimeMapSubmitDefaultState(currentDefaultTimeMapId, timeMapId, setAsDefault) {
  let nextDefaultTimeMapId = currentDefaultTimeMapId || null;
  if (setAsDefault) {
    nextDefaultTimeMapId = timeMapId;
  } else if (currentDefaultTimeMapId === timeMapId) {
    nextDefaultTimeMapId = null;
  }
  return {
    nextDefaultTimeMapId,
    defaultChanged: nextDefaultTimeMapId !== (currentDefaultTimeMapId || null)
  };
}

export async function persistTimeMapForm(timeMap, options) {
  const { setAsDefault, ...timeMapPayload } = timeMap;
  const saveTimeMapFn = options.saveTimeMapFn || saveTimeMap;
  const saveSettingsFn = options.saveSettingsFn || saveSettings;
  await saveTimeMapFn(timeMapPayload);
  const { nextDefaultTimeMapId, defaultChanged } = resolveTimeMapSubmitDefaultState(
    state.settingsCache.defaultTimeMapId,
    timeMapPayload.id,
    setAsDefault
  );
  if (defaultChanged) {
    state.settingsCache = { ...state.settingsCache, defaultTimeMapId: nextDefaultTimeMapId };
    await saveSettingsFn(state.settingsCache);
  }
}

function hasSameTimeMapIds(currentIds = [], nextIds = []) {
  return (
    nextIds.length === currentIds.length &&
    nextIds.every((id) => currentIds.includes(id))
  );
}

function filterTimeMapOverrideIds(overrides = {}, remainingIds = new Set()) {
  if (!overrides || typeof overrides !== "object" || Array.isArray(overrides)) {return {};}
  return Object.entries(overrides).reduce((next, [timeMapId, value]) => {
    if (!remainingIds.has(timeMapId)) {return next;}
    next[timeMapId] = value;
    return next;
  }, {});
}

export function buildTimeMapDeletePlan(options = {}) {
  const {
    settings = {},
    remainingTimeMaps = [],
    tasks = [],
    deletedId = "",
    resolveTimeMapIds
  } = options;
  let nextSettings = { ...settings };
  let settingsChanged = false;
  if (nextSettings.defaultTimeMapId === deletedId) {
    nextSettings = {
      ...nextSettings,
      defaultTimeMapId: remainingTimeMaps[0]?.id || null
    };
    settingsChanged = true;
  }
  const remainingIds = new Set((remainingTimeMaps || []).map((timeMap) => timeMap.id));
  const subsections = { ...(nextSettings.subsections || {}) };
  Object.entries(subsections).forEach(([sectionId, list]) => {
    const updatedList = (list || []).map((subsection) => {
      if (!subsection?.template) {return subsection;}
      const currentTimeMapIds = Array.isArray(subsection.template.timeMapIds)
        ? subsection.template.timeMapIds
        : [];
      const filtered = currentTimeMapIds.filter((id) => remainingIds.has(id));
      const currentOverrides = subsection.template.timeMapOverrides || {};
      const filteredOverrides = filterTimeMapOverrideIds(currentOverrides, remainingIds);
      const timeMapIdsChanged = filtered.length !== currentTimeMapIds.length;
      const overridesChanged =
        Object.keys(filteredOverrides).length !== Object.keys(currentOverrides).length;
      if (!timeMapIdsChanged && !overridesChanged) {return subsection;}
      settingsChanged = true;
      return {
        ...subsection,
        template: {
          ...subsection.template,
          timeMapIds: filtered,
          timeMapOverrides: filteredOverrides
        }
      };
    });
    subsections[sectionId] = updatedList;
  });
  if (settingsChanged) {
    nextSettings = {
      ...nextSettings,
      subsections
    };
  }
  const taskUpdates = (tasks || [])
    .filter((task) => Array.isArray(task.timeMapIds) && task.timeMapIds.includes(deletedId))
    .map((task) => {
      const timeMapIds = resolveTimeMapIds?.(task, nextSettings, remainingTimeMaps, deletedId) || [];
      if (hasSameTimeMapIds(task.timeMapIds, timeMapIds)) {return null;}
      return {
        ...task,
        timeMapIds
      };
    })
    .filter(Boolean);
  return {
    nextSettings,
    settingsChanged,
    taskUpdates
  };
}
