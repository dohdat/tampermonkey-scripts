import {
  SUBTASK_SCHEDULE_PARALLEL,
  SUBTASK_SCHEDULE_SEQUENTIAL,
  SUBTASK_SCHEDULE_SEQUENTIAL_SINGLE,
  SUBSECTION_HOLD_UNTIL_RELEASE
} from "../../constants.js";
import { getLocalDateKey } from "./date-utils.js";

const SUBSECTION_SEQUENCE_PARENT_PREFIX = "subsection-sequence:";
const DATE_ONLY_VALUE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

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

function buildSubsectionChildrenByParent(subsections = []) {
  const childrenByParent = new Map();
  (Array.isArray(subsections) ? subsections : []).forEach((subsection) => {
    if (!subsection?.id) {return;}
    const parentId = subsection.parentId || "";
    if (!childrenByParent.has(parentId)) {
      childrenByParent.set(parentId, []);
    }
    childrenByParent.get(parentId).push(subsection);
  });
  return childrenByParent;
}

function buildTaskChildrenByParent(tasks = []) {
  const childrenByParent = new Map();
  (Array.isArray(tasks) ? tasks : []).forEach((task) => {
    if (!task?.id) {return;}
    const parentId = task.subtaskParentId || "";
    if (!childrenByParent.has(parentId)) {
      childrenByParent.set(parentId, []);
    }
    childrenByParent.get(parentId).push(task);
  });
  return childrenByParent;
}

export function getSchedulingHoldUntil(item) {
  const holdUntil = item?.schedulingHoldUntil || item?.schedulingPausedUntil;
  return typeof holdUntil === "string" ? holdUntil : "";
}

export function getSubsectionSchedulingHoldUntil(subsection) {
  return getSchedulingHoldUntil(subsection);
}

export function isSchedulingOnHold(item, now = new Date()) {
  const holdUntil = getSchedulingHoldUntil(item);
  if (!holdUntil) {
    return false;
  }
  if (holdUntil === SUBSECTION_HOLD_UNTIL_RELEASE) {
    return true;
  }
  if (DATE_ONLY_VALUE_PATTERN.test(holdUntil)) {
    const todayKey = getLocalDateKey(now);
    return Boolean(todayKey && holdUntil >= todayKey);
  }
  const holdUntilDate = new Date(holdUntil);
  return !Number.isNaN(holdUntilDate.getTime()) && holdUntilDate.getTime() > now.getTime();
}

export function isSubsectionSchedulingOnHold(subsection, now = new Date()) {
  return isSchedulingOnHold(subsection, now);
}

function collectDisabledSubsectionIds(subsections = [], now = new Date()) {
  const disabled = new Set();
  const childrenByParent = buildSubsectionChildrenByParent(subsections);
  function addWithDescendants(subsectionId) {
    if (!subsectionId || disabled.has(subsectionId)) {return;}
    disabled.add(subsectionId);
    (childrenByParent.get(subsectionId) || []).forEach((child) => addWithDescendants(child.id));
  }
  (Array.isArray(subsections) ? subsections : []).forEach((subsection) => {
    if (subsection?.schedulingDisabled) {
      addWithDescendants(subsection.id);
    }
  });
  collectOnHoldSubsectionIds(subsections, now).forEach((_holdInfo, subsectionId) => {
    disabled.add(subsectionId);
  });
  return disabled;
}

function collectOnHoldSubsectionIds(subsections = [], now = new Date()) {
  const onHold = new Map();
  const childrenByParent = buildSubsectionChildrenByParent(subsections);
  const visited = new Set();
  function visitSubsection(subsection, inheritedHoldInfo = null) {
    if (!subsection?.id || visited.has(subsection.id)) {return;}
    visited.add(subsection.id);
    const ownHoldUntil = isSubsectionSchedulingOnHold(subsection, now)
      ? getSubsectionSchedulingHoldUntil(subsection)
      : "";
    let holdInfo = ownHoldUntil
      ? { holdUntil: ownHoldUntil, sourceSubsectionId: subsection.id }
      : inheritedHoldInfo;
    if (!ownHoldUntil && subsection.schedulingHoldInheritanceReleased) {
      holdInfo = null;
    }
    if (holdInfo?.holdUntil) {
      onHold.set(subsection.id, holdInfo);
    }
    (childrenByParent.get(subsection.id) || []).forEach((child) => visitSubsection(child, holdInfo));
  }
  (childrenByParent.get("") || []).forEach((subsection) => visitSubsection(subsection));
  (Array.isArray(subsections) ? subsections : []).forEach((subsection) => {
    visitSubsection(subsection);
  });
  return onHold;
}

export function buildSchedulingOnHoldSubsectionInfoMap(subsections = [], now = new Date()) {
  return collectOnHoldSubsectionIds(subsections, now);
}

function collectOnHoldTaskIds(tasks = [], now = new Date()) {
  const onHold = new Map();
  const childrenByParent = buildTaskChildrenByParent(tasks);
  const visited = new Set();
  function visitTask(task, inheritedHoldInfo = null) {
    if (!task?.id || visited.has(task.id)) {return;}
    visited.add(task.id);
    const ownHoldUntil = isSchedulingOnHold(task, now) ? getSchedulingHoldUntil(task) : "";
    const holdInfo = ownHoldUntil
      ? { holdUntil: ownHoldUntil, sourceTaskId: task.id }
      : inheritedHoldInfo;
    if (holdInfo?.holdUntil) {
      onHold.set(task.id, holdInfo);
    }
    (childrenByParent.get(task.id) || []).forEach((child) => visitTask(child, holdInfo));
  }
  (childrenByParent.get("") || []).forEach((task) => visitTask(task));
  (Array.isArray(tasks) ? tasks : []).forEach((task) => {
    visitTask(task);
  });
  return onHold;
}

export function buildSchedulingDisabledTaskIdSet(tasks = [], settings = {}, now = new Date()) {
  const disabledSubsectionsBySection = new Map();
  const { sectionNameById, sectionIdByName } = buildSectionKeyMaps(settings);
  Object.entries(settings?.subsections || {}).forEach(([sectionKey, subsectionList]) => {
    const disabledIds = collectDisabledSubsectionIds(subsectionList, now);
    if (!disabledIds.size) {return;}
    disabledSubsectionsBySection.set(sectionKey, disabledIds);
    const sectionId = sectionIdByName.get(sectionKey);
    if (sectionId) {
      disabledSubsectionsBySection.set(sectionId, disabledIds);
    }
  });
  const taskIds = new Set(collectOnHoldTaskIds(tasks, now).keys());
  (Array.isArray(tasks) ? tasks : []).forEach((task) => {
    if (!task?.id) {return;}
    if (!task.section || !task.subsection) {return;}
    const disabledIds =
      disabledSubsectionsBySection.get(task.section) ||
      disabledSubsectionsBySection.get(sectionNameById.get(task.section));
    if (disabledIds?.has(task.subsection)) {
      taskIds.add(task.id);
    }
  });
  return taskIds;
}

export function buildSchedulingOnHoldTaskInfoMap(tasks = [], settings = {}, now = new Date()) {
  const onHoldSubsectionsBySection = new Map();
  const { sectionNameById, sectionIdByName } = buildSectionKeyMaps(settings);
  Object.entries(settings?.subsections || {}).forEach(([sectionKey, subsectionList]) => {
    const onHoldIds = collectOnHoldSubsectionIds(subsectionList, now);
    if (!onHoldIds.size) {return;}
    const onHoldIdsWithSection = new Map(
      Array.from(onHoldIds.entries()).map(([subsectionId, holdInfo]) => [
        subsectionId,
        { ...holdInfo, sourceSectionId: sectionKey }
      ])
    );
    onHoldSubsectionsBySection.set(sectionKey, onHoldIdsWithSection);
    const sectionId = sectionIdByName.get(sectionKey);
    if (sectionId) {
      onHoldSubsectionsBySection.set(sectionId, onHoldIdsWithSection);
    }
  });
  const taskInfoById = collectOnHoldTaskIds(tasks, now);
  (Array.isArray(tasks) ? tasks : []).forEach((task) => {
    if (!task?.id) {return;}
    if (taskInfoById.has(task.id)) {
      return;
    }
    if (!task.section || !task.subsection) {return;}
    const onHoldIds =
      onHoldSubsectionsBySection.get(task.section) ||
      onHoldSubsectionsBySection.get(sectionNameById.get(task.section));
    const holdInfo = onHoldIds?.get(task.subsection);
    if (holdInfo?.holdUntil) {
      taskInfoById.set(task.id, {
        holdUntil: holdInfo.holdUntil,
        sourceSubsectionId: holdInfo.sourceSubsectionId,
        sourceSectionId: holdInfo.sourceSectionId
      });
    }
  });
  return taskInfoById;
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
