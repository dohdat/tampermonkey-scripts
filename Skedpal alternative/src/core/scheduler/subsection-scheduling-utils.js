import {
  SUBTASK_SCHEDULE_PARALLEL,
  SUBTASK_SCHEDULE_SEQUENTIAL,
  SUBTASK_SCHEDULE_SEQUENTIAL_SINGLE
} from "../../constants.js";

const SUBSECTION_SEQUENCE_PARENT_PREFIX = "subsection-sequence:";

function normalizeSubtaskScheduleMode(value) {
  return value === SUBTASK_SCHEDULE_SEQUENTIAL || value === SUBTASK_SCHEDULE_SEQUENTIAL_SINGLE
    ? value
    : SUBTASK_SCHEDULE_PARALLEL;
}

function buildSectionKeyMaps(settings = {}) {
  const sections = Array.isArray(settings?.sections) ? settings.sections : [];
  return {
    sectionNameById: new Map(
      sections
        .filter((section) => section?.id && section?.name)
        .map((section) => [section.id, section.name])
    ),
    sectionIdByName: new Map(
      sections
        .filter((section) => section?.id && section?.name)
        .map((section) => [section.name, section.id])
    )
  };
}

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
  const { sectionNameById, sectionIdByName } = buildSectionKeyMaps(settings);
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

function collectSubsectionSequenceModes(subsections = []) {
  const modes = new Map();
  (Array.isArray(subsections) ? subsections : []).forEach((subsection) => {
    if (!subsection?.id) {return;}
    const mode = normalizeSubtaskScheduleMode(subsection.template?.subtaskScheduleMode);
    if (mode === SUBTASK_SCHEDULE_PARALLEL) {return;}
    modes.set(subsection.id, mode);
  });
  return modes;
}

function addSectionModeEntries(modeBySection, sectionKey, modes, sectionNameById, sectionIdByName) {
  if (!sectionKey || !modes.size) {return;}
  modeBySection.set(sectionKey, modes);
  const sectionId = sectionIdByName.get(sectionKey);
  if (sectionId) {
    modeBySection.set(sectionId, modes);
  }
  const sectionName = sectionNameById.get(sectionKey);
  if (sectionName) {
    modeBySection.set(sectionName, modes);
  }
}

function buildSubsectionSequenceModesBySection(settings = {}) {
  const modeBySection = new Map();
  const { sectionNameById, sectionIdByName } = buildSectionKeyMaps(settings);
  Object.entries(settings?.subsections || {}).forEach(([sectionKey, subsectionList]) => {
    const modes = collectSubsectionSequenceModes(subsectionList);
    addSectionModeEntries(modeBySection, sectionKey, modes, sectionNameById, sectionIdByName);
  });
  return { modeBySection, sectionIdByName };
}

function buildSubsectionSequenceParentId(sectionId, subsectionId) {
  return `${SUBSECTION_SEQUENCE_PARENT_PREFIX}${sectionId}:${subsectionId}`;
}

export function buildSubsectionSequenceContext(tasks = [], settings = {}) {
  const { modeBySection, sectionIdByName } = buildSubsectionSequenceModesBySection(settings);
  const parentIdByTaskId = new Map();
  const parentModeById = new Map();
  (Array.isArray(tasks) ? tasks : []).forEach((task) => {
    if (!task?.id || task.subtaskParentId || !task.section || !task.subsection) {return;}
    const modes = modeBySection.get(task.section);
    const mode = modes?.get(task.subsection);
    if (!mode) {return;}
    const sectionId = sectionIdByName.get(task.section) || task.section;
    const parentId = buildSubsectionSequenceParentId(sectionId, task.subsection);
    parentIdByTaskId.set(task.id, parentId);
    parentModeById.set(parentId, mode);
  });
  return { parentIdByTaskId, parentModeById };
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
