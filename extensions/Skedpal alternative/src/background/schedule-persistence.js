const SCHEDULE_PERSISTENCE_FIELDS = Object.freeze([
  "repeatAnchor",
  "calendarRepeatOccurrences",
  "scheduledInstances",
  "scheduledStart",
  "scheduledEnd",
  "scheduledTimeMapId",
  "scheduleStatus",
  "missedCount",
  "lastMissedAt",
  "expectedCount",
  "scheduledCount",
  "missedLastRun"
]);

export function buildTaskSchedulePersistenceSignature(task = {}) {
  const values = {};
  SCHEDULE_PERSISTENCE_FIELDS.forEach((field) => {
    values[field] = task?.[field] ?? null;
  });
  return JSON.stringify(values);
}

export function buildSchedulePersistenceSignatureMap(tasks = []) {
  return new Map(
    (tasks || [])
      .filter((task) => task?.id)
      .map((task) => [task.id, buildTaskSchedulePersistenceSignature(task)])
  );
}

export function getScheduleChangedTasks(tasks = [], previousSignatures = new Map()) {
  return (tasks || []).filter((task) => {
    if (!task?.id) {return false;}
    return previousSignatures.get(task.id) !== buildTaskSchedulePersistenceSignature(task);
  });
}
