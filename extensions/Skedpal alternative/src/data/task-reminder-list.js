import { openTransaction } from "./db.js";

export async function updateTaskReminders(taskId, buildReminders) {
  return (await updateTasksReminders([taskId], buildReminders)) > 0;
}

export async function updateTasksReminders(taskIds, buildReminders) {
  const transaction = await openTransaction("tasks", "readwrite");
  const store = transaction.objectStore("tasks");
  return new Promise((resolve, reject) => {
    let changedCount = 0;
    let updateError;
    transaction.oncomplete = () => resolve(changedCount);
    transaction.onabort = () => reject(updateError || transaction.error || new Error("Reminder update aborted"));
    new Set(taskIds).forEach((taskId) => {
      const request = store.get(taskId);
      request.onsuccess = () => {
        const task = request.result;
        if (!task) {return;}
        try {
          const reminders = buildReminders(task);
          if (!reminders) {return;}
          store.put({ ...task, reminders });
          changedCount += 1;
        } catch (error) {
          updateError = error;
          transaction.abort();
        }
      };
    });
  });
}
