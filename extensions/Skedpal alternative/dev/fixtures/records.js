import {
  DEFAULT_TASK_DURATION_MIN,
  DEFAULT_TASK_PRIORITY,
  DEFAULT_TASK_REPEAT,
  TASK_STATUS_UNSCHEDULED,
  TASK_TITLE_MAX_LENGTH
} from "../../src/constants.js";

export function requireObject(value, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${label} must be a JSON object.`);
  }
  return value;
}

export function requireRecordId(id) {
  if (typeof id !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/u.test(id)) {
    throw new Error("An ID must contain letters, numbers, hyphens, or underscores.");
  }
  return id;
}

function normalizeTaskTitle(value) {
  const title = typeof value === "string" ? value.trim() : "";
  if (!title || title.length > TASK_TITLE_MAX_LENGTH) {
    throw new Error(`Task titles must be 1–${TASK_TITLE_MAX_LENGTH} characters long.`);
  }
  return title;
}

function validateTaskFields(task) {
  if (!Number.isFinite(task.durationMin) || task.durationMin <= 0 || !Number.isFinite(task.priority)) {
    throw new Error("A task needs a positive durationMin and a numeric priority.");
  }
  for (const field of ["timeMapIds", "reminders", "scheduledInstances", "completedOccurrences"]) {
    if (!Array.isArray(task[field])) {throw new Error(`${field} must be an array.`);}
  }
  for (const field of ["createdAt", "startFrom", "deadline"]) {
    if (task[field] && !Number.isFinite(Date.parse(task[field]))) {
      throw new Error(`${field} must be a date or an empty value.`);
    }
  }
  requireObject(task.repeat, "repeat");
}

export function buildFixtureTask(specification, order, now = new Date()) {
  const task = requireObject(specification, "Task");
  const record = {
    createdAt: now.toISOString(),
    startFrom: "",
    deadline: "",
    durationMin: DEFAULT_TASK_DURATION_MIN,
    minBlockMin: 0,
    priority: DEFAULT_TASK_PRIORITY,
    section: "",
    subsection: "",
    subtaskParentId: null,
    order,
    timeMapIds: [],
    repeat: { ...DEFAULT_TASK_REPEAT },
    reminders: [],
    completed: false,
    completedOccurrences: [],
    scheduleStatus: TASK_STATUS_UNSCHEDULED,
    scheduledInstances: [],
    ...task,
    id: requireRecordId(task.id ?? crypto.randomUUID()),
    title: normalizeTaskTitle(task.title)
  };
  validateTaskFields(record);
  return record;
}

export function validateTaskParents(records, changed) {
  const recordsById = new Map(records.map((record) => [record.id, record]));
  for (const task of changed) {
    const ancestors = new Set([task.id]);
    let parentId = task.subtaskParentId;
    while (parentId) {
      if (!recordsById.has(parentId) || ancestors.has(parentId)) {
        throw new Error(`Task "${task.id}" has a missing or cyclic parent.`);
      }
      ancestors.add(parentId);
      parentId = recordsById.get(parentId).subtaskParentId;
    }
  }
}

export function collectTaskTree(taskId, tasks) {
  const children = new Map();
  for (const task of tasks) {
    const childIds = children.get(task.subtaskParentId) || [];
    childIds.push(task.id);
    children.set(task.subtaskParentId, childIds);
  }
  const pending = [taskId];
  const found = new Set();
  while (pending.length) {
    const id = pending.pop();
    if (found.has(id)) {continue;}
    found.add(id);
    pending.push(...(children.get(id) || []));
  }
  return [...found];
}
