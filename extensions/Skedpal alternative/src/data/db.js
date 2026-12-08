import {
  AUTO_SORT_NEW_TASKS_DEFAULT,
  DB_VERSION,
  DEFAULT_SCHEDULE_GROUP_WINDOW_DAYS,
  DEFAULT_SCHEDULING_HORIZON_DAYS,
  DEFAULT_WORK_TIMEMAP,
  ONLINE_NOTEPAD_URL,
  SCHEDULE_ISSUE_NOTIFICATION_SETTINGS_KEYS, SIDEBAR_ALWAYS_OPEN_DEFAULT,
  STALE_ONE_OFF_NOTIFICATION_SNOOZES_KEY,
  STALE_ONE_OFF_TASK_DAYS_DEFAULT,
  TASK_COMPLETION_SOUND_ENABLED_DEFAULT
} from "../constants.js";
import {
  AUTO_RESCHEDULE_DEFAULT,
  AUTO_RESCHEDULE_INTERVAL_HOURS_DEFAULT,
  AUTO_RESCHEDULE_LAST_RUN_DEFAULT, NOTEPAD_AUTO_OPEN_PAGE_URL_SETTINGS_KEY,
  GOOGLE_CALENDAR_EVENT_REMINDER_DEFAULT_MINUTES, CALENDAR_VIEW_SETTINGS_DEFAULTS,
  BACKUP_AUTO_INTERVAL_DAYS
} from "../core/constants.js";
import { getDatabaseName } from "./fixture-scope.js";
const DEFAULT_SECTIONS = [{ id: "section-work-default", name: "Work" }, { id: "section-personal-default", name: "Personal" }];
const DEFAULT_SETTINGS = {
  schedulingHorizonDays: DEFAULT_SCHEDULING_HORIZON_DAYS,
  scheduleGroupWindowDays: DEFAULT_SCHEDULE_GROUP_WINDOW_DAYS,
  [SCHEDULE_ISSUE_NOTIFICATION_SETTINGS_KEYS.enabled]: false, [SCHEDULE_ISSUE_NOTIFICATION_SETTINGS_KEYS.signature]: "",
  [SCHEDULE_ISSUE_NOTIFICATION_SETTINGS_KEYS.count]: 0, [SCHEDULE_ISSUE_NOTIFICATION_SETTINGS_KEYS.runAt]: "",
  staleOneOffTaskDays: STALE_ONE_OFF_TASK_DAYS_DEFAULT,
  [STALE_ONE_OFF_NOTIFICATION_SNOOZES_KEY]: {},
  defaultTimeMapId: null,
  zones: [],
  taskBatches: [],
  autoSortNewTasks: AUTO_SORT_NEW_TASKS_DEFAULT, sidebarAlwaysOpen: SIDEBAR_ALWAYS_OPEN_DEFAULT,
  taskCompletionSoundEnabled: TASK_COMPLETION_SOUND_ENABLED_DEFAULT,
  animationsEnabled: true,
  themeId: "dark-graphite",
  autoReschedule: AUTO_RESCHEDULE_DEFAULT,
  autoRescheduleIntervalHours: AUTO_RESCHEDULE_INTERVAL_HOURS_DEFAULT,
  autoRescheduleLastRunAt: AUTO_RESCHEDULE_LAST_RUN_DEFAULT,
  backupIntervalDays: BACKUP_AUTO_INTERVAL_DAYS,
  holidayDates: [], calendarViewSettings: CALENDAR_VIEW_SETTINGS_DEFAULTS,
  googleCalendarEventReminderMinutes: GOOGLE_CALENDAR_EVENT_REMINDER_DEFAULT_MINUTES,
  googleCalendarIds: [],
  defaultGoogleCalendarId: "",
  googleCalendarTaskSettings: {},
  hiddenGoogleCalendarIds: [],
  completedGoogleCalendarTasks: {},
  deletedGoogleCalendarTasks: {},
  googleCalendarEventOverrides: {},
  lastCalendarGuestEmails: [],
  codexChatEnabled: false, fixGrammarEnabled: false, fixGrammarPrompt: "", globalSearchSavedFilters: [],
  favoriteGroupExpanded: {},
  collapsedSections: [],
  collapsedSubsections: [],
  collapsedTasks: [],
  collapsedFutureTaskZones: [],
  lastPrunedAt: null,
  groqApiKey: "",
  notepadAutoOpenUrlPatterns: [],
  [NOTEPAD_AUTO_OPEN_PAGE_URL_SETTINGS_KEY]: ONLINE_NOTEPAD_URL,
  taskBackgroundMode: "priority",
  sections: DEFAULT_SECTIONS,
  subsections: {
    [DEFAULT_SECTIONS[0].id]: [],
    [DEFAULT_SECTIONS[1].id]: []
  }
};
const FRESH_DEFAULT_SETTINGS = {
  ...DEFAULT_SETTINGS,
  defaultTimeMapId: DEFAULT_WORK_TIMEMAP.id
};
let dbPromise = null, cachedIndexedDbFactory = null, cachedDatabaseName = "";
function resetCachedDb() { cachedIndexedDbFactory = indexedDB; cachedDatabaseName = ""; dbPromise = null; }

function cloneDefaultValue(value) {
  return JSON.parse(JSON.stringify(value));
}

function seedFreshDatabaseDefaults(tx) {
  tx.objectStore("timemaps").put(cloneDefaultValue(DEFAULT_WORK_TIMEMAP));
  tx.objectStore("settings").put({
    id: "settings",
    value: cloneDefaultValue(FRESH_DEFAULT_SETTINGS)
  });
}

function openDb() {
  const databaseName = getDatabaseName();
  if (cachedIndexedDbFactory !== indexedDB || cachedDatabaseName !== databaseName) {
    resetCachedDb();
  }
  if (dbPromise) {return dbPromise;}
  const nextPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, DB_VERSION);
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
      if (!db.objectStoreNames.contains("chat-skills")) {
        db.createObjectStore("chat-skills", { keyPath: "id" });
      }
      if (event.oldVersion === 0) {
        seedFreshDatabaseDefaults(event.target.transaction);
      }
    };
    request.onblocked = () => {
      if (dbPromise === nextPromise) {
        dbPromise = null;
      }
      reject(new Error("IndexedDB upgrade blocked. Close other SkedPal extension pages and retry."));
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        if (dbPromise === nextPromise) {
          dbPromise = null;
        }
      };
      resolve(db);
    };
    request.onerror = () => {
      if (dbPromise === nextPromise) {
        dbPromise = null;
      }
      reject(request.error);
    };
  });
  cachedDatabaseName = databaseName;
  dbPromise = nextPromise;
  return nextPromise;
}

export async function openTransaction(storeNames, mode, retry = true) {
  const db = await openDb();
  try {
    return db.transaction(storeNames, mode);
  } catch (error) {
    if (!retry || error?.name !== "InvalidStateError") {
      throw error;
    }
    resetCachedDb();
    return openTransaction(storeNames, mode, false);
  }
}

async function getAll(storeName) {
  const tx = await openTransaction(storeName, "readonly");
  return new Promise((resolve, reject) => {
    const store = tx.objectStore(storeName);
    let result = [];
    const req = store.getAll();
    req.onsuccess = () => {
      result = req.result || [];
    };
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => {
      resolve(result);
    };
    tx.onerror = () => {
      reject(tx.error || req.error);
    };
    tx.onabort = () => {
      reject(tx.error || req.error || new Error("IndexedDB transaction aborted"));
    };
  });
}

async function getItem(storeName, key) {
  const tx = await openTransaction(storeName, "readonly");
  return new Promise((resolve, reject) => {
    const store = tx.objectStore(storeName);
    let result = null;
    const req = store.get(key);
    req.onsuccess = () => {
      result = req.result || null;
    };
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => {
      resolve(result);
    };
    tx.onerror = () => {
      reject(tx.error || req.error);
    };
    tx.onabort = () => {
      reject(tx.error || req.error || new Error("IndexedDB transaction aborted"));
    };
  });
}

async function putItem(storeName, value) {
  const tx = await openTransaction(storeName, "readwrite");
  return new Promise((resolve, reject) => {
    const store = tx.objectStore(storeName);
    let requestError = null;
    const req = store.put(value);
    req.onerror = () => {
      requestError = req.error;
    };
    tx.oncomplete = () => {
      resolve(value);
    };
    tx.onerror = () => {
      reject(tx.error || requestError);
    };
    tx.onabort = () => {
      reject(tx.error || requestError || new Error("IndexedDB transaction aborted"));
    };
  });
}

async function putItems(storeName, values = []) {
  const entries = Array.isArray(values) ? values.filter(Boolean) : [];
  if (!entries.length) {return [];}
  const tx = await openTransaction(storeName, "readwrite");
  return new Promise((resolve, reject) => {
    const store = tx.objectStore(storeName);
    let requestError = null;
    entries.forEach((value) => {
      const req = store.put(value);
      req.onerror = () => {
        requestError = req.error;
      };
    });
    tx.oncomplete = () => {
      resolve(entries);
    };
    tx.onerror = () => {
      reject(tx.error || requestError);
    };
    tx.onabort = () => {
      reject(tx.error || requestError || new Error("IndexedDB transaction aborted"));
    };
  });
}

async function getAllByIndex(storeName, indexName, value) {
  const tx = await openTransaction(storeName, "readonly");
  return new Promise((resolve, reject) => {
    const store = tx.objectStore(storeName);
    const index = store.index(indexName);
    let result = [];
    const req = index.getAll(value);
    req.onsuccess = () => {
      result = req.result || [];
    };
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => {
      resolve(result);
    };
    tx.onerror = () => {
      reject(tx.error || req.error);
    };
    tx.onabort = () => {
      reject(tx.error || req.error || new Error("IndexedDB transaction aborted"));
    };
  });
}

async function deleteItem(storeName, key) {
  const tx = await openTransaction(storeName, "readwrite");
  return new Promise((resolve, reject) => {
    const store = tx.objectStore(storeName);
    let requestError = null;
    const req = store.delete(key);
    req.onerror = () => {
      requestError = req.error;
    };
    tx.oncomplete = () => {
      resolve();
    };
    tx.onerror = () => {
      reject(tx.error || requestError);
    };
    tx.onabort = () => {
      reject(tx.error || requestError || new Error("IndexedDB transaction aborted"));
    };
  });
}

async function deleteTaskImagesForTaskIds(taskIds = []) {
  const ids = [...new Set((Array.isArray(taskIds) ? taskIds : []).filter(Boolean))];
  if (!ids.length) {return null;}
  const tx = await openTransaction("task-images", "readwrite");
  return new Promise((resolve, reject) => {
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

export async function saveTasks(tasks) {
  return putItems("tasks", tasks);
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

export const saveTaskImage = (taskImage) => putItem("task-images", taskImage);
export const saveTaskNotesAttachments = (attachments) => putItems("task-images", attachments);
export const getTaskNotesAttachment = (id) => getItem("task-images", id);

export async function deleteTaskImage(id) {
  return deleteItem("task-images", id);
}

export async function trimTaskCollection() {
  const tx = await openTransaction(["tasks", "settings", "task-images"], "readwrite");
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
  const template = await getItem("task-templates", id);
  await deleteItem("task-templates", id);
  const templateItemIds = [
    id,
    ...(Array.isArray(template?.subtasks) ? template.subtasks.map((subtask) => subtask?.id) : [])
  ].filter(Boolean);
  await deleteTaskImagesForTaskIds(templateItemIds);
}

export async function getAllChatSkills() {
  return getAll("chat-skills");
}

export async function saveChatSkill(skill) {
  return putItem("chat-skills", skill);
}

export async function deleteChatSkill(id) {
  return deleteItem("chat-skills", id);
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
  const tx = await openTransaction("settings", "readonly");
  return new Promise((resolve, reject) => {
    const store = tx.objectStore("settings");
    let result = { ...DEFAULT_SETTINGS };
    const req = store.get("settings");
    req.onsuccess = () => {
      result = { ...DEFAULT_SETTINGS, ...(req.result?.value || {}) };
    };
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => {
      resolve(result);
    };
    tx.onerror = () => {
      reject(tx.error || req.error);
    };
    tx.onabort = () => {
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
  const tx = await openTransaction("backups", "readonly");
  return new Promise((resolve, reject) => {
    const store = tx.objectStore("backups");
    let result = null;
    const req = store.get("latest");
    req.onsuccess = () => {
      result = req.result || null;
    };
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => {
      resolve(result);
    };
    tx.onerror = () => {
      reject(tx.error || req.error);
    };
    tx.onabort = () => {
      reject(tx.error || req.error || new Error("IndexedDB transaction aborted"));
    };
  });
}

export async function getCalendarCacheEntry(key) {
  const tx = await openTransaction("calendar-cache", "readonly");
  return new Promise((resolve, reject) => {
    const store = tx.objectStore("calendar-cache");
    let result = null;
    const req = store.get(key);
    req.onsuccess = () => {
      result = req.result || null;
    };
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => {
      resolve(result);
    };
    tx.onerror = () => {
      reject(tx.error || req.error);
    };
    tx.onabort = () => {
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
  const tx = await openTransaction(
    ["tasks", "timemaps", "settings", "task-templates", "task-images", "chat-skills"],
    "readwrite"
  );
  const tasksStore = tx.objectStore("tasks");
  const timeMapsStore = tx.objectStore("timemaps");
  const settingsStore = tx.objectStore("settings");
  const templatesStore = tx.objectStore("task-templates");
  const taskImagesStore = tx.objectStore("task-images");
  const chatSkillsStore = tx.objectStore("chat-skills");
  tasksStore.clear();
  timeMapsStore.clear();
  settingsStore.clear();
  templatesStore.clear();
  taskImagesStore.clear();
  chatSkillsStore.clear();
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
  (snapshot.chatSkills || []).forEach((skill) => {
    chatSkillsStore.put(skill);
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
}

export { DEFAULT_SETTINGS, DEFAULT_SCHEDULE_GROUP_WINDOW_DAYS, DEFAULT_SCHEDULING_HORIZON_DAYS };
