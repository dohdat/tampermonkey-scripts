import "fake-indexeddb/auto.js";
import assert from "assert";
import { beforeEach, describe, it } from "mocha";
import {
  DEFAULT_SETTINGS,
  deleteCalendarCacheEntry,
  deleteTask,
  deleteTaskImage,
  deleteTimeMap,
  getCalendarCacheEntry,
  getAllChatSkills,
  getAllTasks,
  getAllTaskImages,
  getAllTaskTemplates,
  getAllTimeMaps,
  getLatestBackup,
  getSettings,
  restoreBackup,
  saveBackup,
  saveCalendarCacheEntry,
  saveChatSkill,
  saveSettings,
  saveTask,
  saveTasks,
  saveTaskImage,
  saveTaskTemplate,
  saveTimeMap,
  deleteTaskTemplate,
  deleteChatSkill,
  trimTaskCollection
} from "../src/data/db.js";
import { saveTaskOrders } from "../src/data/task-orders.js";
import { updateTaskReminders, updateTasksReminders } from "../src/data/task-reminder-list.js";
import {
  DB_VERSION,
  DEFAULT_WORK_TIMEMAP,
  STALE_ONE_OFF_NOTIFICATION_SNOOZES_KEY
} from "../src/constants.js";
import FDBFactoryModule from "fake-indexeddb/build/FDBFactory.js";
import { deleteSectionAndReassignTasks } from "../src/data/sections.js";

const FDBFactory = FDBFactoryModule.default;

const DB_NAME = "personal-skedpal";
const STORES = [
  "tasks",
  "timemaps",
  "settings",
  "backups",
  "task-templates",
  "calendar-cache",
  "task-images",
  "chat-skills"
];

function openRawDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function resetStores() {
  await getAllTasks();
  const db = await openRawDb();
  const tx = db.transaction(STORES, "readwrite");
  for (const storeName of STORES) {
    tx.objectStore(storeName).clear();
  }
  await new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

describe("db", () => {
  beforeEach(async () => {
    await resetStores();
  });

  it("getAllTasks returns empty array for new database", async () => {
    const tasks = await getAllTasks();
    assert.deepStrictEqual(tasks, []);
  });

  it("saveTask and deleteTask round trip", async () => {
    const task = { id: "task-1", title: "Write tests" };
    const saved = await saveTask(task);
    assert.deepStrictEqual(saved, task);
    assert.deepStrictEqual(await getAllTasks(), [task]);
    await deleteTask(task.id);
    assert.deepStrictEqual(await getAllTasks(), []);
  });

  it("saveTasks writes multiple tasks in a single call", async () => {
    const tasks = [
      { id: "task-1", title: "Write tests" },
      { id: "task-2", title: "Review tests" }
    ];
    const saved = await saveTasks(tasks);
    assert.deepStrictEqual(saved, tasks);
    assert.deepStrictEqual(await getAllTasks(), tasks);
  });

  it("applies concurrent reminder additions to the latest task record", async () => {
    const task = { id: "reminder-task", title: "Task", reminders: [{ id: "existing" }] };
    await saveTask(task);
    const add = (id) => updateTaskReminders(task.id, (current) => [...current.reminders, { id }]);
    assert.deepStrictEqual(await Promise.all([add("first"), add("second")]), [true, true]);
    assert.strictEqual(await updateTaskReminders(task.id, () => null), false);
    assert.strictEqual(await updateTaskReminders("missing", () => assert.fail("Missing task was updated")), false);
    await assert.rejects(updateTaskReminders(task.id, () => {throw new Error("invalid update");}), /invalid update/);
    assert.deepStrictEqual(await getAllTasks(), [{ ...task, reminders: [{ id: "existing" }, { id: "first" }, { id: "second" }] }]);
  });

  it("commits bulk reminder edits together and skips missing or duplicate tasks", async () => {
    const tasks = [{ id: "one", reminders: [] }, { id: "two", reminders: [] }];
    await saveTasks(tasks);
    const update = (task) => [...task.reminders, { id: "new" }];
    await assert.rejects(updateTasksReminders(["one", "two"], (task) => {
      if (task.id === "two") {throw new Error("cannot build second reminder");}
      return update(task);
    }), /cannot build second reminder/);
    assert.deepStrictEqual(await getAllTasks(), tasks);
    assert.strictEqual(await updateTasksReminders(["one", "two", "one", "missing"], update), 2);
    assert.deepStrictEqual(await getAllTasks(), tasks.map((task) => ({
      ...task, reminders: [{ id: "new" }]
    })));
  });

  it("changes only task orders and preserves fields edited since the reorder was planned", async () => {
    await saveTasks([
      { id: "one", title: "Latest title", section: "s1", order: 1 },
      { id: "two", title: "Other task", section: "s1", order: 2 }
    ]);
    await saveTaskOrders([
      { id: "one", title: "Old title", section: "s1", order: 2 },
      { id: "two", section: "s1", order: 1 }
    ]);
    assert.deepStrictEqual(await getAllTasks(), [
      { id: "one", title: "Latest title", section: "s1", order: 2 },
      { id: "two", title: "Other task", section: "s1", order: 1 }
    ]);
  });

  it("moves a branch to a subsection without overwriting its saved schedule or child order", async () => {
    const parent = { id: "one", section: "s1", subsection: "todo", order: 1, scheduledStart: "2026-12-02T18:00:00Z" };
    const child = { id: "two", section: "s1", subsection: "todo", subtaskParentId: parent.id, order: 4 };
    await saveTasks([parent, child]);
    await saveTaskOrders([
      { id: parent.id, section: "s1", previousSubsection: "todo", subsection: "review", order: 2 },
      { id: child.id, section: "s1", previousSubsection: "todo", subsection: "review", subtaskParentId: parent.id }
    ]);
    assert.deepStrictEqual(await getAllTasks(), [
      { ...parent, order: 2, subsection: "review" }, { ...child, subsection: "review" }
    ]);
  });

  it("rolls back the order batch if a task has moved or been deleted", async () => {
    const task = { id: "one", section: "s1", order: 1 };
    const moved = { id: "two", section: "s2", order: 2 };
    await saveTasks([task, moved]);
    for (const id of ["two", "deleted"]) {
      await assert.rejects(saveTaskOrders([
        { ...task, order: 2 }, { id, section: "s1", order: 1 }
      ]), /moved or was removed/);
      assert.deepStrictEqual(await getAllTasks(), [task, moved]);
    }
  });

  it("saveTaskImage and deleteTaskImage round trip", async () => {
    const taskImage = {
      id: "img-1",
      taskId: "task-1",
      name: "clipboard.png",
      type: "image/png",
      dataUrl: "data:image/png;base64,abc",
      createdAt: "2026-04-13T21:00:00.000Z"
    };
    const saved = await saveTaskImage(taskImage);
    assert.deepStrictEqual(saved, taskImage);
    assert.deepStrictEqual(await getAllTaskImages(), [taskImage]);
    await deleteTaskImage(taskImage.id);
    assert.deepStrictEqual(await getAllTaskImages(), []);
  });

  it("deleteTask also removes stored task images", async () => {
    await saveTask({ id: "task-image-parent", title: "With image" });
    await saveTaskImage({
      id: "img-delete-parent",
      taskId: "task-image-parent",
      name: "clipboard.png",
      type: "image/png",
      dataUrl: "data:image/png;base64,abc",
      createdAt: "2026-04-13T21:00:00.000Z"
    });

    await deleteTask("task-image-parent");

    assert.deepStrictEqual(await getAllTaskImages(), []);
  });

  it("saveTask waits for the transaction to complete before resolving", async () => {
    const originalIndexedDB = global.indexedDB;
    let txCompleted = false;
    try {
      global.indexedDB = {
        open: () => {
          const request = {};
          setTimeout(() => {
            request.result = {
              transaction: () => {
                const tx = {
                  objectStore: () => ({
                    put: () => {
                      const putRequest = {};
                      setTimeout(() => {
                        putRequest.onsuccess?.();
                      }, 0);
                      return putRequest;
                    }
                  }),
                  oncomplete: null,
                  onerror: null,
                  onabort: null
                };
                setTimeout(() => {
                  txCompleted = true;
                  tx.oncomplete?.();
                }, 10);
                return tx;
              },
              close: () => {}
            };
            request.onsuccess?.();
          }, 0);
          return request;
        }
      };

      let resolvedBeforeComplete = false;
      const pending = saveTask({ id: "task-pending", title: "Pending commit" }).then(() => {
        resolvedBeforeComplete = !txCompleted;
      });

      await pending;
      assert.strictEqual(resolvedBeforeComplete, false);
      assert.strictEqual(txCompleted, true);
    } finally {
      global.indexedDB = originalIndexedDB;
    }
  });

  it("saveTimeMap and deleteTimeMap round trip", async () => {
    const timeMap = { id: "tm-1", name: "Focus" };
    const saved = await saveTimeMap(timeMap);
    assert.deepStrictEqual(saved, timeMap);
    assert.deepStrictEqual(await getAllTimeMaps(), [timeMap]);
    await deleteTimeMap(timeMap.id);
    assert.deepStrictEqual(await getAllTimeMaps(), []);
  });

  it("seeds a Work time map for a fresh database", async () => {
    const originalIndexedDB = global.indexedDB;
    try {
      global.indexedDB = new FDBFactory();

      assert.deepStrictEqual(await getAllTimeMaps(), [DEFAULT_WORK_TIMEMAP]);
      const settings = await getSettings();
      assert.strictEqual(settings.defaultTimeMapId, DEFAULT_WORK_TIMEMAP.id);
    } finally {
      global.indexedDB = originalIndexedDB;
    }
  });

  it("saveTaskTemplate and deleteTaskTemplate round trip", async () => {
    const template = { id: "tpl-1", title: "Template task" };
    const saved = await saveTaskTemplate(template);
    assert.deepStrictEqual(saved, template);
    assert.deepStrictEqual(await getAllTaskTemplates(), [template]);
    await deleteTaskTemplate(template.id);
    assert.deepStrictEqual(await getAllTaskTemplates(), []);
  });

  it("getSettings returns defaults when empty", async () => {
    const settings = await getSettings();
    assert.strictEqual(settings.schedulingHorizonDays, DEFAULT_SETTINGS.schedulingHorizonDays);
    assert.strictEqual(settings.scheduleGroupWindowDays, DEFAULT_SETTINGS.scheduleGroupWindowDays);
    assert.strictEqual(settings.staleOneOffTaskDays, DEFAULT_SETTINGS.staleOneOffTaskDays);
    assert.deepStrictEqual(
      settings[STALE_ONE_OFF_NOTIFICATION_SNOOZES_KEY],
      DEFAULT_SETTINGS[STALE_ONE_OFF_NOTIFICATION_SNOOZES_KEY]
    );
    assert.strictEqual(settings.defaultTimeMapId, DEFAULT_SETTINGS.defaultTimeMapId);
    assert.deepStrictEqual(settings.googleCalendarIds, DEFAULT_SETTINGS.googleCalendarIds);
    assert.deepStrictEqual(settings.googleCalendarTaskSettings, DEFAULT_SETTINGS.googleCalendarTaskSettings);
    assert.deepStrictEqual(settings.lastCalendarGuestEmails, DEFAULT_SETTINGS.lastCalendarGuestEmails);
    assert.strictEqual(settings.codexChatEnabled, false);
    assert.deepStrictEqual(settings.globalSearchSavedFilters, DEFAULT_SETTINGS.globalSearchSavedFilters);
    assert.deepStrictEqual(settings.collapsedSections, DEFAULT_SETTINGS.collapsedSections);
    assert.deepStrictEqual(settings.collapsedSubsections, DEFAULT_SETTINGS.collapsedSubsections);
    assert.deepStrictEqual(settings.collapsedTasks, DEFAULT_SETTINGS.collapsedTasks);
    assert.deepStrictEqual(
      settings.collapsedFutureTaskZones,
      DEFAULT_SETTINGS.collapsedFutureTaskZones
    );
    assert.strictEqual(settings.autoSortNewTasks, DEFAULT_SETTINGS.autoSortNewTasks);
    assert.strictEqual(settings.sidebarAlwaysOpen, DEFAULT_SETTINGS.sidebarAlwaysOpen);
    assert.strictEqual(
      settings.taskCompletionSoundEnabled,
      DEFAULT_SETTINGS.taskCompletionSoundEnabled
    );
    assert.strictEqual(settings.animationsEnabled, DEFAULT_SETTINGS.animationsEnabled);
    assert.strictEqual(settings.themeId, DEFAULT_SETTINGS.themeId);
    assert.strictEqual(settings.autoReschedule, DEFAULT_SETTINGS.autoReschedule);
    assert.strictEqual(
      settings.autoRescheduleIntervalHours,
      DEFAULT_SETTINGS.autoRescheduleIntervalHours
    );
    assert.strictEqual(settings.taskBackgroundMode, DEFAULT_SETTINGS.taskBackgroundMode);
    assert.deepStrictEqual(settings.sections, DEFAULT_SETTINGS.sections);
    assert.deepStrictEqual(settings.subsections, DEFAULT_SETTINGS.subsections);
  });

  it("saveSettings merges stored values with defaults", async () => {
    await saveSettings({ schedulingHorizonDays: 7, defaultTimeMapId: "tm-1" });
    const settings = await getSettings();
    assert.strictEqual(settings.schedulingHorizonDays, 7);
    assert.strictEqual(settings.scheduleGroupWindowDays, DEFAULT_SETTINGS.scheduleGroupWindowDays);
    assert.strictEqual(settings.staleOneOffTaskDays, DEFAULT_SETTINGS.staleOneOffTaskDays);
    assert.deepStrictEqual(
      settings[STALE_ONE_OFF_NOTIFICATION_SNOOZES_KEY],
      DEFAULT_SETTINGS[STALE_ONE_OFF_NOTIFICATION_SNOOZES_KEY]
    );
    assert.strictEqual(settings.defaultTimeMapId, "tm-1");
    assert.deepStrictEqual(settings.googleCalendarIds, DEFAULT_SETTINGS.googleCalendarIds);
    assert.deepStrictEqual(settings.googleCalendarTaskSettings, DEFAULT_SETTINGS.googleCalendarTaskSettings);
    assert.deepStrictEqual(settings.lastCalendarGuestEmails, DEFAULT_SETTINGS.lastCalendarGuestEmails);
    assert.strictEqual(settings.codexChatEnabled, false);
    assert.deepStrictEqual(settings.globalSearchSavedFilters, DEFAULT_SETTINGS.globalSearchSavedFilters);
    assert.strictEqual(settings.autoSortNewTasks, DEFAULT_SETTINGS.autoSortNewTasks);
    assert.strictEqual(settings.sidebarAlwaysOpen, DEFAULT_SETTINGS.sidebarAlwaysOpen);
    assert.strictEqual(
      settings.taskCompletionSoundEnabled,
      DEFAULT_SETTINGS.taskCompletionSoundEnabled
    );
    assert.strictEqual(settings.animationsEnabled, DEFAULT_SETTINGS.animationsEnabled);
    assert.strictEqual(settings.themeId, DEFAULT_SETTINGS.themeId);
    assert.strictEqual(settings.autoReschedule, DEFAULT_SETTINGS.autoReschedule);
    assert.strictEqual(
      settings.autoRescheduleIntervalHours,
      DEFAULT_SETTINGS.autoRescheduleIntervalHours
    );
    assert.strictEqual(settings.taskBackgroundMode, DEFAULT_SETTINGS.taskBackgroundMode);
    assert.deepStrictEqual(settings.sections, DEFAULT_SETTINGS.sections);
    assert.deepStrictEqual(settings.subsections, DEFAULT_SETTINGS.subsections);
  });

  it("keeps one section when two deletions race and moves tasks to the surviving section", async () => {
    const work = { id: "work", name: "Work" };
    const personal = { id: "personal", name: "Personal" };
    await saveSettings({ sections: [work, personal], subsections: { work: [], personal: [] } });
    await saveTasks([
      { id: "task-work", section: "work", subsection: "work-sub" },
      { id: "task-personal", section: "personal", subsection: "personal-sub" }
    ]);

    const results = await Promise.all([
      deleteSectionAndReassignTasks(work.id),
      deleteSectionAndReassignTasks(personal.id)
    ]);

    assert.strictEqual(results.filter(({ deleted }) => deleted).length, 1);
    const { sections } = await getSettings();
    assert.strictEqual(sections.length, 1);
    const survivingId = sections[0].id;
    const tasks = await getAllTasks();
    assert.deepStrictEqual(tasks.find(({ id }) => id === `task-${survivingId}`), {
      id: `task-${survivingId}`, section: survivingId, subsection: `${survivingId}-sub`
    });
    assert.strictEqual(tasks.find(({ id }) => id !== `task-${survivingId}`).section, survivingId);
    assert.strictEqual(tasks.find(({ id }) => id !== `task-${survivingId}`).subsection, "");
  });

  it("persists google calendar timemap visibility settings", async () => {
    await saveSettings({
      hiddenGoogleCalendarIds: ["cal-hidden"],
      googleCalendarTaskSettings: {
        "cal-1": {
          treatAsTasks: true,
          showInAllowedTimeMaps: false,
          syncScheduledEvents: true,
          syncDays: 7
        }
      }
    });
    const settings = await getSettings();
    assert.strictEqual(
      settings.googleCalendarTaskSettings["cal-1"]?.showInAllowedTimeMaps,
      false
    );
    assert.deepStrictEqual(settings.hiddenGoogleCalendarIds, ["cal-hidden"]);
  });

  it("persists the animations setting override", async () => {
    await saveSettings({ animationsEnabled: false });

    const settings = await getSettings();

    assert.strictEqual(settings.animationsEnabled, false);
  });

  it("saveChatSkill and deleteChatSkill round trip", async () => {
    const skill = {
      id: "skill-1",
      name: "Daily standup",
      trigger: "daily-standup",
      instructions: "Create standup notes."
    };
    const saved = await saveChatSkill(skill);
    assert.deepStrictEqual(saved, skill);
    assert.deepStrictEqual(await getAllChatSkills(), [skill]);
    await deleteChatSkill(skill.id);
    assert.deepStrictEqual(await getAllChatSkills(), []);
  });

  it("persists the task completion sound setting override", async () => {
    await saveSettings({ taskCompletionSoundEnabled: false });

    const settings = await getSettings();

    assert.strictEqual(settings.taskCompletionSoundEnabled, false);
  });

  it("saveBackup stores and returns the latest snapshot", async () => {
    const snapshot = {
      createdAt: "2026-01-08T12:00:00.000Z",
      tasks: [{ id: "task-1", title: "Backup task" }],
      taskImages: [{
        id: "img-backup",
        taskId: "task-1",
        name: "backup.png",
        type: "image/png",
        dataUrl: "data:image/png;base64,backup",
        createdAt: "2026-01-08T12:00:00.000Z"
      }],
      timeMaps: [{ id: "tm-1", name: "Backup map" }],
      settings: { ...DEFAULT_SETTINGS, schedulingHorizonDays: 21 }
    };
    await saveBackup(snapshot);
    const latest = await getLatestBackup();
    assert.ok(latest);
    assert.strictEqual(latest.createdAt, snapshot.createdAt);
    assert.deepStrictEqual(latest.tasks, snapshot.tasks);
    assert.deepStrictEqual(latest.taskImages, snapshot.taskImages);
    assert.deepStrictEqual(latest.timeMaps, snapshot.timeMaps);
    assert.strictEqual(latest.settings.schedulingHorizonDays, 21);
  });

  it("restoreBackup replaces tasks, timemaps, and settings", async () => {
    await saveTask({ id: "task-old", title: "Old task" });
    await saveTaskImage({
      id: "img-old",
      taskId: "task-old",
      name: "old.png",
      type: "image/png",
      dataUrl: "data:image/png;base64,old",
      createdAt: "2026-01-08T12:00:00.000Z"
    });
    await saveTimeMap({ id: "tm-old", name: "Old map" });
    await saveSettings({ schedulingHorizonDays: 5, defaultTimeMapId: "tm-old" });
    const snapshot = {
      createdAt: "2026-01-08T14:00:00.000Z",
      tasks: [{ id: "task-new", title: "New task" }],
      taskImages: [{
        id: "img-new",
        taskId: "task-new",
        name: "new.png",
        type: "image/png",
        dataUrl: "data:image/png;base64,new",
        createdAt: "2026-01-08T14:00:00.000Z"
      }],
      timeMaps: [{ id: "tm-new", name: "New map" }],
      settings: {
        ...DEFAULT_SETTINGS,
        schedulingHorizonDays: 30,
        defaultTimeMapId: "tm-new",
        googleCalendarIds: ["cal-1"]
      }
    };
    await restoreBackup(snapshot);
    assert.deepStrictEqual(await getAllTasks(), snapshot.tasks);
    assert.deepStrictEqual(await getAllTaskImages(), snapshot.taskImages);
    assert.deepStrictEqual(await getAllTimeMaps(), snapshot.timeMaps);
    const settings = await getSettings();
    assert.strictEqual(settings.schedulingHorizonDays, 30);
    assert.strictEqual(settings.defaultTimeMapId, "tm-new");
    assert.deepStrictEqual(settings.googleCalendarIds, ["cal-1"]);
  });

  it("restoreBackup writes task templates from snapshot", async () => {
    const snapshot = {
      createdAt: "2026-01-08T14:00:00.000Z",
      tasks: [],
      timeMaps: [],
      taskTemplates: [{ id: "tpl-1", title: "Template from backup" }],
      settings: { ...DEFAULT_SETTINGS }
    };
    await restoreBackup(snapshot);
    assert.deepStrictEqual(await getAllTaskTemplates(), snapshot.taskTemplates);
  });

  it("restoreBackup writes chat skills from snapshot", async () => {
    const snapshot = {
      createdAt: "2026-01-08T14:00:00.000Z",
      tasks: [],
      timeMaps: [],
      taskTemplates: [],
      chatSkills: [{
        id: "skill-1",
        name: "Daily standup",
        trigger: "daily-standup",
        instructions: "Create standup notes."
      }],
      settings: { ...DEFAULT_SETTINGS }
    };
    await restoreBackup(snapshot);
    assert.deepStrictEqual(await getAllChatSkills(), snapshot.chatSkills);
  });

  it("restoreBackup throws when snapshot is missing", async () => {
    await assert.rejects(
      () => restoreBackup(null),
      (error) => error instanceof Error && error.message === "No backup available."
    );
  });

  it("calendar cache entry round trip", async () => {
    const entry = { key: "k1", value: { count: 3 } };
    await saveCalendarCacheEntry(entry);
    assert.deepStrictEqual(await getCalendarCacheEntry("k1"), entry);
    await deleteCalendarCacheEntry("k1");
    assert.strictEqual(await getCalendarCacheEntry("k1"), null);
  });

  it("trimTaskCollection removes completed and deleted tasks while preserving active parents", async () => {
    await saveTask({ id: "done-1", title: "Done", completed: true });
    await saveTask({ id: "deleted-1", title: "Deleted", deleted: true });
    await saveTaskImage({
      id: "img-done-1",
      taskId: "done-1",
      name: "done.png",
      type: "image/png",
      dataUrl: "data:image/png;base64,done",
      createdAt: "2026-01-08T14:00:00.000Z"
    });
    await saveTask({ id: "parent-1", title: "Parent", completed: true });
    await saveTask({
      id: "child-1",
      title: "Child",
      completed: false,
      subtaskParentId: "parent-1"
    });
    await saveTask({ id: "active-1", title: "Active", completed: false });
    await saveSettings({
      collapsedTasks: ["done-1", "deleted-1", "active-1"]
    });

    const result = await trimTaskCollection();
    assert.strictEqual(result.removedCount, 2);
    const tasks = await getAllTasks();
    const ids = new Set(tasks.map((task) => task.id));
    assert.ok(ids.has("parent-1"));
    assert.ok(ids.has("child-1"));
    assert.ok(ids.has("active-1"));
    assert.ok(!ids.has("done-1"));
    assert.ok(!ids.has("deleted-1"));
    assert.deepStrictEqual(await getAllTaskImages(), []);
    const settings = await getSettings();
    assert.deepStrictEqual(settings.collapsedTasks, ["active-1"]);
  });

  it("rejects when indexedDB open fails", async () => {
    const originalIndexedDB = global.indexedDB;
    try {
      global.indexedDB = {
        open: () => {
          const request = {};
          setTimeout(() => {
            request.error = new Error("open failed");
            request.onerror?.();
          }, 0);
          return request;
        }
      };
      await assert.rejects(() => getAllTasks());
    } finally {
      global.indexedDB = originalIndexedDB;
    }
  });
});
