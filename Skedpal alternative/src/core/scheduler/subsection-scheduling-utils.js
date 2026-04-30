function collectDisabledSubsectionIds(subsections = []) {
  const disabled = new Set();
  const childrenByParent = new Map();
  (Array.isArray(subsections) ? subsections : []).forEach((subsection) => {
    if (!subsection?.id) {return;}
    const parentId = subsection.parentId || "";
    if (!childrenByParent.has(parentId)) {
      childrenByParent.set(parentId, []);
    }
    childrenByParent.get(parentId).push(subsection.id);
  });
  function addWithDescendants(subsectionId) {
    if (!subsectionId || disabled.has(subsectionId)) {return;}
    disabled.add(subsectionId);
    (childrenByParent.get(subsectionId) || []).forEach(addWithDescendants);
  }
  (Array.isArray(subsections) ? subsections : []).forEach((subsection) => {
    if (subsection?.schedulingDisabled) {
      addWithDescendants(subsection.id);
    }
  });
  return disabled;
}

export function buildSchedulingDisabledTaskIdSet(tasks = [], settings = {}) {
  const disabledSubsectionsBySection = new Map();
  const sections = Array.isArray(settings?.sections) ? settings.sections : [];
  const sectionNameById = new Map(
    sections
      .filter((section) => section?.id && section?.name)
      .map((section) => [section.id, section.name])
  );
  const sectionIdByName = new Map(
    sections
      .filter((section) => section?.id && section?.name)
      .map((section) => [section.name, section.id])
  );
  Object.entries(settings?.subsections || {}).forEach(([sectionKey, subsectionList]) => {
    const disabledIds = collectDisabledSubsectionIds(subsectionList);
    if (!disabledIds.size) {return;}
    disabledSubsectionsBySection.set(sectionKey, disabledIds);
    const sectionId = sectionIdByName.get(sectionKey);
    if (sectionId) {
      disabledSubsectionsBySection.set(sectionId, disabledIds);
    }
  });
  const taskIds = new Set();
  (Array.isArray(tasks) ? tasks : []).forEach((task) => {
    if (!task?.id || !task.section || !task.subsection) {return;}
    const disabledIds =
      disabledSubsectionsBySection.get(task.section) ||
      disabledSubsectionsBySection.get(sectionNameById.get(task.section));
    if (disabledIds?.has(task.subsection)) {
      taskIds.add(task.id);
    }
  });
  return taskIds;
}

function getPinnedSchedulingTaskId(value) {
  if (value?.taskId) {return value.taskId;}
  if (typeof value !== "string") {return "";}
  const localKeyMatch = value.match(/^(.*)-\d{4}-\d{2}-\d{2}$/);
  return localKeyMatch?.[1] || value;
}

export function filterPinnedSchedulingByDisabledTasks(pinnedValues, disabledTaskIds) {
  if (!disabledTaskIds.size) {return pinnedValues;}
  let list = [];
  if (pinnedValues instanceof Set) {
    list = Array.from(pinnedValues);
  } else if (Array.isArray(pinnedValues)) {
    list = pinnedValues;
  } else if (pinnedValues) {
    list = [pinnedValues];
  }
  return list.filter((value) => !disabledTaskIds.has(getPinnedSchedulingTaskId(value)));
}
