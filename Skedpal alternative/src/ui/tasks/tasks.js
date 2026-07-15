import { DEFAULT_SETTINGS, saveTask } from "../../data/db.js";
import {
  DEFAULT_TASK_MIN_BLOCK_MIN,
  DEFAULT_TASK_PRIORITY,
  DEFAULT_TASK_REPEAT,
  DEFAULT_TASK_STREAK_ENABLED,
  TASK_STATUS_UNSCHEDULED
} from "../constants.js";
import {
  getContainerKey,
  getLocalDateKey,
  getSubsectionDescendantIds,
  uuid
} from "../utils.js";
export {
  computeTaskReorderUpdates,
  computeTaskReorderUpdatesForMultiple
} from "./task-reorder.js";

function getPriorityValue(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : DEFAULT_TASK_PRIORITY;
}

function getOrderValue(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : Number.MAX_SAFE_INTEGER;
}

function getStartFromBucket(task, todayKey) {
  const startKey = getLocalDateKey(task?.startFrom);
  if (!startKey) {return 0;}
  return startKey > todayKey ? 1 : 0;
}

export function computeSubsectionPrioritySortUpdates(
  tasks,
  sectionId,
  subsectionId,
  options = {}
) {
  const deprioritizeFutureStartFrom = options.deprioritizeFutureStartFrom ?? true;
  const key = getContainerKey(sectionId, subsectionId);
  const inContainer = (tasks || []).filter(
    (task) => getContainerKey(task.section, task.subsection) === key
  );
  if (inContainer.length <= 1) {return { updates: [], changed: false };}
  const idsInContainer = new Set(inContainer.map((task) => task.id));
  const roots = inContainer.filter(
    (task) => !task.subtaskParentId || !idsInContainer.has(task.subtaskParentId)
  );
  if (roots.length <= 1) {return { updates: [], changed: false };}
  const todayKey = getLocalDateKey(new Date());
  const sortedRoots = [...roots].sort((a, b) => {
    if (deprioritizeFutureStartFrom) {
      const startFromDiff = getStartFromBucket(a, todayKey) - getStartFromBucket(b, todayKey);
      if (startFromDiff) {return startFromDiff;}
    }
    const priorityDiff = getPriorityValue(b.priority) - getPriorityValue(a.priority);
    if (priorityDiff) {return priorityDiff;}
    const orderDiff = getOrderValue(a.order) - getOrderValue(b.order);
    if (orderDiff) {return orderDiff;}
    return (a.title || "").localeCompare(b.title || "");
  });
  const originalById = new Map((tasks || []).map((task) => [task.id, task]));
  const updates = [];
  sortedRoots.forEach((task, index) => {
    const desiredOrder = index + 1;
    const original = originalById.get(task.id);
    if (!original || original.order !== desiredOrder) {
      updates.push({ ...task, order: desiredOrder });
    }
  });
  return { updates, changed: updates.length > 0 };
}

export function computeSubsectionTreePrioritySortUpdates(
  tasks,
  sectionId,
  subsectionId,
  subsections = [],
  options = {}
) {
  const subsectionIds = [...getSubsectionDescendantIds(subsections, subsectionId)];
  const updates = subsectionIds.flatMap((id) =>
    computeSubsectionPrioritySortUpdates(tasks, sectionId, id, options).updates
  );
  return { updates, changed: updates.length > 0 };
}

export async function ensureTaskIds(tasks) {
  const updates = [];
  const orderTracker = new Map();
  const withIds = tasks.map((task) => {
    let nextTask = task;
    let changed = false;
    const defaultsResult = applyTaskDefaults(nextTask);
    nextTask = defaultsResult.task;
    changed = defaultsResult.changed;
    const orderResult = ensureTaskOrder(nextTask, orderTracker);
    nextTask = orderResult.task;
    changed = changed || orderResult.changed;
    if (changed) {
      updates.push(saveTask(nextTask));
    }
    return nextTask;
  });
  if (updates.length) {
    await Promise.all(updates);
  }
  return withIds;
}

function applyTaskDefaults(task) {
  let nextTask = task;
  let changed = false;
  const defaultFields = [
    { key: "id", value: uuid(), condition: (t) => !t.id },
    {
      key: "minBlockMin",
      value: DEFAULT_TASK_MIN_BLOCK_MIN,
      condition: (t) => t.minBlockMin === undefined
    },
    { key: "subtaskParentId", value: null, condition: (t) => t.subtaskParentId === undefined },
    { key: "startFrom", value: null, condition: (t) => t.startFrom === undefined },
    {
      key: "streakEnabled",
      value: DEFAULT_TASK_STREAK_ENABLED,
      condition: (t) => t.streakEnabled === undefined
    },
    { key: "completed", value: false, condition: (t) => t.completed === undefined },
    { key: "completedAt", value: null, condition: (t) => t.completedAt === undefined }
  ];
  defaultFields.forEach((field) => {
    if (field.condition(nextTask)) {
      nextTask = { ...nextTask, [field.key]: field.value };
      changed = true;
    }
  });
  if (!Array.isArray(nextTask.completedOccurrences)) {
    nextTask = { ...nextTask, completedOccurrences: [] };
    changed = true;
  }
  if (!Array.isArray(nextTask.reminders)) {
    nextTask = { ...nextTask, reminders: [] };
    changed = true;
  }
  if (!nextTask.repeat) {
    nextTask = { ...nextTask, repeat: { ...DEFAULT_TASK_REPEAT } };
    changed = true;
  }
  if (!nextTask.scheduleStatus) {
    nextTask = { ...nextTask, scheduleStatus: TASK_STATUS_UNSCHEDULED };
    changed = true;
  }
  return { task: nextTask, changed };
}

function ensureTaskOrder(task, orderTracker) {
  const parentKey = task.subtaskParentId || "";
  const key = `${getContainerKey(task.section, task.subsection)}__${parentKey}`;
  const numericOrder = Number(task.order);
  const hasOrder = Number.isFinite(numericOrder);
  const currentMax = orderTracker.get(key) || 0;
  if (!hasOrder) {
    const assignedOrder = currentMax + 1;
    orderTracker.set(key, assignedOrder);
    return { task: { ...task, order: assignedOrder }, changed: true };
  }
  orderTracker.set(key, Math.max(currentMax, numericOrder));
  if (task.order !== numericOrder) {
    return { task: { ...task, order: numericOrder }, changed: true };
  }
  return { task, changed: false };
}

function buildSectionMaps(mergedSettings) {
  const sectionsInput = Array.isArray(mergedSettings.sections) ? mergedSettings.sections : [];
  const sectionIdMap = new Map();
  const sectionNameMap = new Map();
  const sections = [];
  const addSection = (name, id, favorite = false, favoriteOrder = null) => {
    const finalId = id || uuid();
    if (sectionIdMap.has(finalId)) {return sectionIdMap.get(finalId);}
    const section = {
      id: finalId,
      name: name || "Untitled section",
      favorite: Boolean(favorite),
      favoriteOrder: Number.isFinite(Number(favoriteOrder)) ? Number(favoriteOrder) : null
    };
    sectionIdMap.set(finalId, section);
    if (section.name) {sectionNameMap.set(section.name.toLowerCase(), finalId);}
    sections.push(section);
    return section;
  };
  sectionsInput.forEach((entry) => {
    if (entry && typeof entry === "object" && entry.id) {
      addSection(entry.name, entry.id, entry.favorite, entry.favoriteOrder);
    } else if (typeof entry === "string") {
      addSection(entry, undefined, false);
    }
  });
  if (sections.length === 0) {
    DEFAULT_SETTINGS.sections.forEach((s) => addSection(s.name, s.id, s.favorite));
  }
  return { sections, sectionIdMap, sectionNameMap, addSection };
}

function buildSubsectionMaps(mergedSettings, sectionIdMap, sectionNameMap) {
  const subsectionsRaw = mergedSettings.subsections || {};
  const subsections = {};
  const subsectionIdMaps = {};
  const subsectionNameMaps = {};
  const ensureSubsectionMaps = (sectionId) => {
    if (!subsections[sectionId]) {
      subsections[sectionId] = [];
    }
    if (!subsectionIdMaps[sectionId]) {
      const idMap = new Map();
      const nameMap = new Map();
      (subsections[sectionId] || []).forEach((sub) => {
        if (sub?.id) {
          idMap.set(sub.id, sub);
          if (sub.name) {nameMap.set(sub.name.toLowerCase(), sub.id);}
        }
      });
      subsectionIdMaps[sectionId] = idMap;
      subsectionNameMaps[sectionId] = nameMap;
    }
  };
  Object.entries(subsectionsRaw).forEach(([key, list]) => {
    const targetSectionId = resolveSubsectionSectionId(key, sectionIdMap, sectionNameMap);
    if (!targetSectionId) {return;}
    ensureSubsectionMaps(targetSectionId);
    (list || []).forEach((item) =>
      addSubsectionEntry(item, targetSectionId, subsections, subsectionIdMaps, subsectionNameMaps)
    );
  });
  return { subsections, subsectionIdMaps, subsectionNameMaps, ensureSubsectionMaps };
}

function resolveSubsectionSectionId(key, sectionIdMap, sectionNameMap) {
  if (sectionIdMap.has(key)) {return key;}
  return sectionNameMap.get((key || "").toLowerCase()) || "";
}

function getSubsectionName(item) {
  if (typeof item === "string") {return item;}
  if (item && typeof item === "object" && item.name) {return item.name;}
  return "Untitled subsection";
}

function getSubsectionId(item) {
  if (item && typeof item === "object" && item.id) {return item.id;}
  return uuid();
}

function getSubsectionFavorite(item) {
  return Boolean(item && typeof item === "object" && item.favorite);
}

function getSubsectionFavoriteOrder(item) {
  if (!item || typeof item !== "object") {return null;}
  const value = Number(item.favoriteOrder);
  return Number.isFinite(value) ? value : null;
}

function getSubsectionShowWhenEmptyInFavorites(item) {
  return Boolean(item && typeof item === "object" && item.showWhenEmptyInFavorites);
}

function getSubsectionParentId(item) {
  return item && typeof item === "object" && item.parentId ? item.parentId : "";
}

function getSubsectionSchedulingDisabled(item) {
  return Boolean(item && typeof item === "object" && item.schedulingDisabled);
}

function getSubsectionSchedulingHoldUntil(item) {
  if (!item || typeof item !== "object") {return "";}
  const holdUntil = item.schedulingHoldUntil || item.schedulingPausedUntil;
  return typeof holdUntil === "string" ? holdUntil : "";
}

function getSubsectionSchedulingHoldInheritanceReleased(item) {
  return Boolean(item && typeof item === "object" && item.schedulingHoldInheritanceReleased);
}

function getSubsectionTemplate(item) {
  if (item && typeof item === "object" && item.template) {
    return { ...item.template };
  }
  return undefined;
}

function normalizeSubsectionItem(item) {
  return {
    name: getSubsectionName(item),
    id: getSubsectionId(item),
    favorite: getSubsectionFavorite(item),
    favoriteOrder: getSubsectionFavoriteOrder(item),
    showWhenEmptyInFavorites: getSubsectionShowWhenEmptyInFavorites(item),
    parentId: getSubsectionParentId(item),
    schedulingDisabled: getSubsectionSchedulingDisabled(item),
    schedulingHoldInheritanceReleased: getSubsectionSchedulingHoldInheritanceReleased(item),
    schedulingHoldUntil: getSubsectionSchedulingHoldUntil(item),
    template: getSubsectionTemplate(item)
  };
}

function addSubsectionEntry(item, targetSectionId, subsections, subsectionIdMaps, subsectionNameMaps) {
  const {
    name,
    id,
    favorite,
    favoriteOrder,
    showWhenEmptyInFavorites,
    parentId,
    schedulingDisabled,
    schedulingHoldInheritanceReleased,
    schedulingHoldUntil,
    template
  } = normalizeSubsectionItem(item);
  if (subsectionIdMaps[targetSectionId].has(id)) {return;}
  const sub = {
    id,
    name,
    favorite,
    favoriteOrder: Number.isFinite(favoriteOrder) ? favoriteOrder : null,
    showWhenEmptyInFavorites,
    parentId,
    schedulingDisabled,
    schedulingHoldInheritanceReleased,
    schedulingHoldUntil,
    ...(template ? { template } : {})
  };
  subsections[targetSectionId].push(sub);
  subsectionIdMaps[targetSectionId].set(id, sub);
  if (name) {subsectionNameMaps[targetSectionId].set(name.toLowerCase(), id);}
}

function normalizeTaskSections(tasks, sectionMaps, subsectionMaps) {
  const { sectionIdMap, sectionNameMap, addSection } = sectionMaps;
  const { subsections, subsectionIdMaps, subsectionNameMaps, ensureSubsectionMaps } =
    subsectionMaps;
  const tasksById = new Map(tasks.map((t) => [t.id, t]));
  const updatedTasks = [];
  const taskUpdates = [];
  tasks.forEach((task) => {
    const newSectionId = resolveTaskSectionId(task, sectionIdMap, sectionNameMap, addSection);
    ensureSubsectionMaps(newSectionId);
    const newSubsectionId = resolveTaskSubsectionId(
      task,
      newSectionId,
      subsectionIdMaps,
      subsectionNameMaps,
      subsections
    );
    const updated = { ...task, section: newSectionId, subsection: newSubsectionId };
    updatedTasks.push(updated);
    const original = tasksById.get(task.id);
    if (
      !original ||
      original.section !== newSectionId ||
      (original.subsection || "") !== newSubsectionId
    ) {
      taskUpdates.push(saveTask(updated));
    }
  });
  return { updatedTasks, taskUpdates };
}

function resolveTaskSectionId(task, sectionIdMap, sectionNameMap, addSection) {
  if (!task.section) {return "";}
  if (sectionIdMap.has(task.section)) {return task.section;}
  const fromName = sectionNameMap.get(task.section.toLowerCase?.() || task.section);
  return fromName || addSection(task.section).id;
}

function resolveTaskSubsectionId(
  task,
  sectionId,
  subsectionIdMaps,
  subsectionNameMaps,
  subsections
) {
  if (!task.subsection || !sectionId) {return "";}
  const idMap = subsectionIdMaps[sectionId];
  const nameMap = subsectionNameMaps[sectionId];
  if (idMap.has(task.subsection)) {return task.subsection;}
  const fromName = nameMap.get(task.subsection.toLowerCase?.() || task.subsection);
  if (fromName) {return fromName;}
  const subId = uuid();
  const sub = { id: subId, name: task.subsection, favorite: false };
  subsections[sectionId].push(sub);
  idMap.set(subId, sub);
  if (sub.name) {nameMap.set(sub.name.toLowerCase(), subId);}
  return subId;
}

export async function migrateSectionsAndTasks(tasks, settings) {
  const mergedSettings = { ...DEFAULT_SETTINGS, ...(settings || {}) };
  const sectionMaps = buildSectionMaps(mergedSettings);
  const subsectionMaps = buildSubsectionMaps(
    mergedSettings,
    sectionMaps.sectionIdMap,
    sectionMaps.sectionNameMap
  );
  sectionMaps.sections.forEach((section) => subsectionMaps.ensureSubsectionMaps(section.id));
  const { updatedTasks, taskUpdates } = normalizeTaskSections(tasks, sectionMaps, subsectionMaps);
  const normalizedSettings = {
    ...mergedSettings,
    sections: sectionMaps.sections,
    subsections: subsectionMaps.subsections
  };
  const settingsChanged = JSON.stringify(mergedSettings) !== JSON.stringify(normalizedSettings);
  if (settingsChanged) {
    await saveTaskSettings(normalizedSettings);
  }
  if (taskUpdates.length) {
    await Promise.all(taskUpdates);
  }
  return { tasks: updatedTasks, settings: normalizedSettings };
}

async function saveTaskSettings(settings) {
  const { saveSettings } = await import("../../data/db.js");
  await saveSettings(settings);
}
