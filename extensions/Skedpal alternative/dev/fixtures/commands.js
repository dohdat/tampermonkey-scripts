import { DEFAULT_WORK_TIMEMAP } from "../../src/constants.js";
import { getAllTasks, openTransaction } from "../../src/data/db.js";
import { hasFixtureStorage } from "../../src/data/fixture-scope.js";
import {
  buildFixtureTask, collectTaskTree, requireObject, requireRecordId, validateTaskParents
} from "./records.js";

function editFixtureDatabase(stores, edit) {
  return openTransaction(stores, "readwrite").then((transaction) =>
    new Promise((resolve, reject) => {
      let failure;
      let result;
      const taskStore = transaction.objectStore("tasks");
      const query = taskStore.getAll();
      query.onsuccess = () => {
        try {
          result = edit(taskStore, query.result, transaction);
        } catch (error) {
          failure = error;
          transaction.abort();
        }
      };
      transaction.oncomplete = () => resolve(result);
      transaction.onabort = () => reject(failure || transaction.error || new Error("Fixture write aborted."));
    })
  );
}

function nextOrder(tasks) {
  return tasks.reduce((last, task) => Math.max(last, Number(task.order) || 0), 0) + 1;
}

function buildNewTasks(specifications, tasks) {
  const order = nextOrder(tasks);
  const newTasks = specifications.map((task, index) => buildFixtureTask(task, order + index));
  const merged = [...tasks, ...newTasks];
  if (new Set(merged.map(({ id }) => id)).size !== merged.length) {
    throw new Error("A fixture task ID already exists. Use update or choose another ID.");
  }
  validateTaskParents(merged, newTasks);
  return newTasks;
}

function addFixtureTask(command) {
  return editFixtureDatabase(["tasks"], (store, tasks) => {
    const [record] = buildNewTasks([command.task], tasks);
    store.add(record);
    return { task: record };
  });
}

function updateFixtureTask(command) {
  const id = requireRecordId(command.id);
  const changes = requireObject(command.task, "Task changes");
  return editFixtureDatabase(["tasks"], (store, tasks) => {
    const current = tasks.find((task) => task.id === id);
    if (!current) {throw new Error(`Task "${id}" was not found in this fixture run.`);}
    const record = buildFixtureTask({ ...current, ...changes, id }, current.order);
    validateTaskParents(tasks.map((task) => task.id === id ? record : task), [record]);
    store.put(record);
    return { task: record };
  });
}

function deleteTaskImages(transaction, taskId) {
  const store = transaction.objectStore("task-images");
  const query = store.index("taskId").getAllKeys(taskId);
  query.onsuccess = () => {
    query.result.forEach((key) => store.delete(key));
  };
}

function deleteFixtureTask(command) {
  const id = requireRecordId(command.id);
  return editFixtureDatabase(["tasks", "task-images"], (store, tasks, transaction) => {
    if (!tasks.some((task) => task.id === id)) {return { deletedIds: [] };}
    const deletedIds = collectTaskTree(id, tasks);
    deletedIds.forEach((taskId) => {
      store.delete(taskId);
      deleteTaskImages(transaction, taskId);
    });
    return { deletedIds };
  });
}

function getFixtureArray(value, label) {
  if (value === undefined) {return [];}
  if (!Array.isArray(value)) {throw new Error(`${label} must be an array.`);}
  return value;
}

function seedFixture(command) {
  const fixture = requireObject(command.fixture, "Fixture");
  const newTasks = getFixtureArray(fixture.tasks, "tasks");
  const timeMaps = getFixtureArray(fixture.timeMaps, "timeMaps");
  const settings = requireObject(fixture.settings ?? {}, "settings");
  timeMaps.forEach((map) => requireRecordId(requireObject(map, "TimeMap").id));
  return editFixtureDatabase(["tasks", "settings", "timemaps"], (store, tasks, transaction) => {
    const records = buildNewTasks(newTasks, tasks);
    records.forEach((record) => store.add(record));
    const timeMapStore = transaction.objectStore("timemaps");
    timeMaps.forEach((timeMap) => timeMapStore.put(timeMap));
    const settingsStore = transaction.objectStore("settings");
    const read = settingsStore.get("settings");
    read.onsuccess = () => {
      settingsStore.put({ id: "settings", value: { ...read.result?.value, ...settings } });
    };
    return { taskIds: records.map(({ id }) => id), timeMapIds: timeMaps.map(({ id }) => id) };
  });
}

const FIXTURE_STORES = [
  "tasks", "task-images", "timemaps", "settings", "backups", "task-templates", "calendar-cache", "chat-skills"
];

function clearFixture() {
  return editFixtureDatabase(FIXTURE_STORES, (_store, tasks, transaction) => {
    FIXTURE_STORES.forEach((name) => transaction.objectStore(name).clear());
    transaction.objectStore("timemaps").put(DEFAULT_WORK_TIMEMAP);
    transaction.objectStore("settings").put({
      id: "settings",
      value: { defaultTimeMapId: DEFAULT_WORK_TIMEMAP.id }
    });
    return { deletedIds: tasks.map(({ id }) => id) };
  });
}

const handlers = new Map([
  ["create", addFixtureTask],
  ["update", updateFixtureTask],
  ["delete", deleteFixtureTask],
  ["seed", seedFixture],
  ["clear", clearFixture],
  ["list", async () => ({ tasks: await getAllTasks() })]
]);

export async function runFixtureCommand(command) {
  if (!hasFixtureStorage()) {throw new Error("Fixture commands require the developer bundle.");}
  const handler = handlers.get(command.operation);
  if (!handler) {throw new Error("Unknown fixture command.");}
  return handler(command);
}
