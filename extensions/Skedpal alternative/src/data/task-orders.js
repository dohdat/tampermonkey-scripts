import { openTransaction } from "./db.js";

function hasMatchingTaskOrderScope(task, update) {
  return task &&
    (task.section || "") === (update.section || "") &&
    (task.subsection || "") === (update.subsection || "") &&
    (task.subtaskParentId || "") === (update.subtaskParentId || "");
}

export async function saveTaskOrders(updates) {
  const transaction = await openTransaction("tasks", "readwrite");
  return new Promise((resolve, reject) => {
    const store = transaction.objectStore("tasks");
    let conflict = null;
    updates.forEach((update) => {
      const request = store.get(update.id);
      request.onsuccess = () => {
        const task = request.result;
        if (!hasMatchingTaskOrderScope(task, update)) {
          conflict = new Error("Task moved or was removed before its order was saved");
          transaction.abort();
          return;
        }
        store.put({ ...task, order: update.order });
      };
    });
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(conflict || transaction.error || new Error("Task order transaction aborted"));
  });
}
