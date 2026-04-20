function createTimeMapFormError(error) {
  return {
    ok: false,
    error
  };
}

function resolveValidatedTimeMapColor(color, timeMaps, pickColor, colorSeed) {
  const resolvedColor = String(color || "").trim();
  if (!resolvedColor || resolvedColor.toLowerCase() === "#000000") {
    return pickColor?.(timeMaps, colorSeed) || resolvedColor;
  }
  return resolvedColor;
}

export function buildValidatedTimeMapFormData(options = {}) {
  const {
    id = "",
    name = "",
    color = "",
    rules = [],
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
  return {
    id,
    name,
    color,
    rules,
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

function hasSameTimeMapIds(currentIds = [], nextIds = []) {
  return (
    nextIds.length === currentIds.length &&
    nextIds.every((id) => currentIds.includes(id))
  );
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
      if (!Array.isArray(subsection?.template?.timeMapIds)) {return subsection;}
      const filtered = subsection.template.timeMapIds.filter((id) => remainingIds.has(id));
      if (filtered.length === subsection.template.timeMapIds.length) {return subsection;}
      settingsChanged = true;
      return {
        ...subsection,
        template: {
          ...subsection.template,
          timeMapIds: filtered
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
