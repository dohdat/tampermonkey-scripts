import {
  AUTO_SORT_NEW_TASKS_DEFAULT,
  DB_NAME,
  DB_VERSION,
  DEFAULT_SCHEDULING_HORIZON_DAYS
} from "../constants.js";
import {
  AUTO_RESCHEDULE_DEFAULT,
  AUTO_RESCHEDULE_INTERVAL_HOURS_DEFAULT
} from "../core/constants.js";
const DEFAULT_SECTIONS = [
  { id: "section-work-default", name: "Work" },
  { id: "section-personal-default", name: "Personal" }
];
const DEFAULT_SETTINGS = {
  schedulingHorizonDays: DEFAULT_SCHEDULING_HORIZON_DAYS,
  defaultTimeMapId: null,
  autoSortNewTasks: AUTO_SORT_NEW_TASKS_DEFAULT,
  autoReschedule: AUTO_RESCHEDULE_DEFAULT,
  autoRescheduleIntervalHours: AUTO_RESCHEDULE_INTERVAL_HOURS_DEFAULT,
  googleCalendarIds: [],
  defaultGoogleCalendarId: "",
  googleCalendarTaskSettings: {},
  hiddenGoogleCalendarIds: [],
  favoriteGroupExpanded: {},
  collapsedSections: [],
  collapsedSubsections: [],
  collapsedTasks: [],
  collapsedFutureTaskZones: [],
  lastPrunedAt: null,
  groqApiKey: "",
  taskBackgroundMode: "priority",
  sections: DEFAULT_SECTIONS,
  subsections: {
    [DEFAULT_SECTIONS[0].id]: [],
    [DEFAULT_SECTIONS[1].id]: []
  }
};

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains("tasks")) {
        db.createObjectStore("tasks", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("timemaps")) {
        db.createObjectStore("timemaps", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("settings")) {
        db.createObjectStore("settings", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("backups")) {
        db.createObjectStore("backups", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("task-templates")) {
        db.createObjectStore("task-templates", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("calendar-cache")) {
        db.createObjectStore("calendar-cache", { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains("task-images")) {
        const taskImages = db.createObjectStore("task-images", { keyPath: "id" });
        taskImages.createIndex("taskId", "taskId", { unique: false });
      }
    };
    request.onblocked = () =>
      reject(new Error("IndexedDB upgrade blocked. Close other SkedPal extension pages and retry."));
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  });
}

async function getAll(storeName) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const store = tx.objectStore(storeName);
    let result = [];
    const req = store.getAll();
    req.onsuccess = () => {
      result = req.result || [];
    };
    req.onerror = () => {
      db.close();
      reject(req.error);
    };
    tx.oncomplete = () => {
      db.close();
      resolve(result);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || req.error);
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error || req.error || new Error("IndexedDB transaction aborted"));
    };
  });
}

async function putItem(storeName, value) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    const store = tx.objectStore(storeName);
    let requestError = null;
    const req = store.put(value);
    req.onerror = () => {
      requestError = req.error;
    };
    tx.oncomplete = () => {
      db.close();
      resolve(value);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || requestError);
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error || requestError || new Error("IndexedDB transaction aborted"));
    };
  });
}

async function getAllByIndex(storeName, indexName, value) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const store = tx.objectStore(storeName);
    const index = store.index(indexName);
    let result = [];
    const req = index.getAll(value);
    req.onsuccess = () => {
      result = req.result || [];
    };
    req.onerror = () => {
      db.close();
      reject(req.error);
    };
    tx.oncomplete = () => {
      db.close();
      resolve(result);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || req.error);
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error || req.error || new Error("IndexedDB transaction aborted"));
    };
  });
}

async function deleteItem(storeName, key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    const store = tx.objectStore(storeName);
    let requestError = null;
    const req = store.delete(key);
    req.onerror = () => {
      requestError = req.error;
    };
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || requestError);
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error || requestError || new Error("IndexedDB transaction aborted"));
    };
  });
}

async function deleteTaskImagesForTaskIds(taskIds = []) {
  const ids = [...new Set((Array.isArray(taskIds) ? taskIds : []).filter(Boolean))];
  if (!ids.length) {return null;}
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("task-images", "readwrite");
    const store = tx.objectStore("task-images");
    const index = store.index("taskId");
    let settled = false;
    let pending = ids.length;
    let readsComplete = false;

    function maybeFinishReads() {
      pending -= 1;
      readsComplete = pending === 0;
    }

    ids.forEach((taskId) => {
      const req = index.getAll(taskId);
      req.onsuccess = () => {
        (req.result || []).forEach((entry) => {
          if (entry?.id) {
            store.delete(entry.id);
          }
        });
        maybeFinishReads();
      };
      req.onerror = () => {
        if (settled) {return;}
        settled = true;
        reject(req.error);
      };
    });

    tx.onerror = () => {
      if (settled) {return;}
      settled = true;
      reject(tx.error);
    };
    tx.onabort = () => {
      if (settled) {return;}
      settled = true;
      reject(tx.error || new Error("Task image delete aborted"));
    };
    tx.oncomplete = () => {
      db.close();
      if (!settled && readsComplete) {
        settled = true;
        resolve();
      }
    };
  });
}

function isTaskDeleted(task) {
  return Boolean(task?.deleted || task?.isDeleted || task?.deletedAt || task?.deletedOn);
}

function getProtectedTaskIds(tasks) {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const protectedIds = new Set();
  for (const task of tasks) {
    if (task?.completed || !task?.subtaskParentId) {continue;}
    let parentId = task.subtaskParentId;
    while (parentId && !protectedIds.has(parentId)) {
      protectedIds.add(parentId);
      parentId = byId.get(parentId)?.subtaskParentId || null;
    }
  }
  return protectedIds;
}

function pruneCollapsedTasks(settings, removedIds) {
  if (!settings || !Array.isArray(settings.collapsedTasks)) {return settings;}
  if (!removedIds || removedIds.size === 0) {return settings;}
  const next = settings.collapsedTasks.filter((id) => !removedIds.has(id));
  if (next.length === settings.collapsedTasks.length) {return settings;}
  return { ...settings, collapsedTasks: next };
}

export async function getAllTasks() {
  return getAll("tasks");
}

export async function saveTask(task) {
  return putItem("tasks", task);
}

export async function deleteTask(id) {
  await deleteItem("tasks", id);
  await deleteTaskImagesForTaskIds([id]);
}

export async function getAllTaskImages() {
  return getAll("task-images");
}

export async function getTaskImagesByTaskId(taskId) {
  if (!taskId) {return [];}
  return getAllByIndex("task-images", "taskId", taskId);
}

export async function saveTaskImage(taskImage) {
  return putItem("task-images", taskImage);
}

export async function deleteTaskImage(id) {
  return deleteItem("task-images", id);
}

export async function trimTaskCollection() {
  const db = await openDb();
  const tx = db.transaction(["tasks", "settings", "task-images"], "readwrite");
  const tasksStore = tx.objectStore("tasks");
  const settingsStore = tx.objectStore("settings");
  const taskImagesStore = tx.objectStore("task-images");
  const taskImagesIndex = taskImagesStore.index("taskId");
  const tasks = await new Promise((resolve, reject) => {
    const req = tasksStore.getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
  const settingsEntry = await new Promise((resolve, reject) => {
    const req = settingsStore.get("settings");
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
  const settings = { ...DEFAULT_SETTINGS, ...(settingsEntry?.value || {}) };
  const protectedIds = getProtectedTaskIds(tasks);
  const removedIds = new Set();
  for (const task of tasks) {
    if (!task?.id) {continue;}
    if (protectedIds.has(task.id)) {continue;}
    if (task.completed || isTaskDeleted(task)) {
      removedIds.add(task.id);
    }
  }
  removedIds.forEach((id) => {
    tasksStore.delete(id);
  });
  await Promise.all(
    [...removedIds].map((taskId) =>
      new Promise((resolve, reject) => {
        const req = taskImagesIndex.getAll(taskId);
        req.onsuccess = () => {
          (req.result || []).forEach((entry) => {
            if (entry?.id) {
              taskImagesStore.delete(entry.id);
            }
          });
          resolve();
        };
        req.onerror = () => reject(req.error);
      })
    )
  );
  const nextSettings = pruneCollapsedTasks(settings, removedIds);
  if (nextSettings !== settings) {
    settingsStore.put({ id: "settings", value: nextSettings });
  }
  await new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("Trim aborted"));
  });
  db.close();
  return {
    removedCount: removedIds.size,
    totalCount: tasks.length,
    settings: nextSettings
  };
}

export async function getAllTaskTemplates() {
  return getAll("task-templates");
}

export async function saveTaskTemplate(template) {
  return putItem("task-templates", template);
}

export async function deleteTaskTemplate(id) {
  return deleteItem("task-templates", id);
}

export async function getAllTimeMaps() {
  return getAll("timemaps");
}

export async function saveTimeMap(timeMap) {
  return putItem("timemaps", timeMap);
}

export async function deleteTimeMap(id) {
  return deleteItem("timemaps", id);
}

export async function getSettings() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("settings", "readonly");
    const store = tx.objectStore("settings");
    let result = { ...DEFAULT_SETTINGS };
    const req = store.get("settings");
    req.onsuccess = () => {
      result = { ...DEFAULT_SETTINGS, ...(req.result?.value || {}) };
    };
    req.onerror = () => {
      db.close();
      reject(req.error);
    };
    tx.oncomplete = () => {
      db.close();
      resolve(result);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || req.error);
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error || req.error || new Error("IndexedDB transaction aborted"));
    };
  });
}

export async function saveSettings(value) {
  return putItem("settings", { id: "settings", value });
}

export async function saveBackup(snapshot) {
  return putItem("backups", { id: "latest", ...snapshot });
}

export async function getLatestBackup() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("backups", "readonly");
    const store = tx.objectStore("backups");
    let result = null;
    const req = store.get("latest");
    req.onsuccess = () => {
      result = req.result || null;
    };
    req.onerror = () => {
      db.close();
      reject(req.error);
    };
    tx.oncomplete = () => {
      db.close();
      resolve(result);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || req.error);
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error || req.error || new Error("IndexedDB transaction aborted"));
    };
  });
}

export async function getCalendarCacheEntry(key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("calendar-cache", "readonly");
    const store = tx.objectStore("calendar-cache");
    let result = null;
    const req = store.get(key);
    req.onsuccess = () => {
      result = req.result || null;
    };
    req.onerror = () => {
      db.close();
      reject(req.error);
    };
    tx.oncomplete = () => {
      db.close();
      resolve(result);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || req.error);
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error || req.error || new Error("IndexedDB transaction aborted"));
    };
  });
}

export async function saveCalendarCacheEntry(entry) {
  return putItem("calendar-cache", entry);
}

export async function deleteCalendarCacheEntry(key) {
  return deleteItem("calendar-cache", key);
}

export async function restoreBackup(snapshot) {
  if (!snapshot) {
    throw new Error("No backup available.");
  }
  const db = await openDb();
  const tx = db.transaction(
    ["tasks", "timemaps", "settings", "task-templates", "task-images"],
    "readwrite"
  );
  const tasksStore = tx.objectStore("tasks");
  const timeMapsStore = tx.objectStore("timemaps");
  const settingsStore = tx.objectStore("settings");
  const templatesStore = tx.objectStore("task-templates");
  const taskImagesStore = tx.objectStore("task-images");
  tasksStore.clear();
  timeMapsStore.clear();
  settingsStore.clear();
  templatesStore.clear();
  taskImagesStore.clear();
  (snapshot.tasks || []).forEach((task) => {
    tasksStore.put(task);
  });
  (snapshot.timeMaps || []).forEach((timeMap) => {
    timeMapsStore.put(timeMap);
  });
  (snapshot.taskTemplates || []).forEach((template) => {
    templatesStore.put(template);
  });
  (snapshot.taskImages || []).forEach((taskImage) => {
    taskImagesStore.put(taskImage);
  });
  settingsStore.put({
    id: "settings",
    value: snapshot.settings || DEFAULT_SETTINGS
  });
  await new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("Restore aborted"));
  });
  db.close();
}

export { DEFAULT_SETTINGS, DEFAULT_SCHEDULING_HORIZON_DAYS };
