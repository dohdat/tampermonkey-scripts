import { DEFAULT_SETTINGS, openTransaction } from "./db.js";

export async function deleteSectionAndReassignTasks(sectionId) {
  const tx = await openTransaction(["settings", "tasks"], "readwrite");
  const settingsStore = tx.objectStore("settings");
  const tasksStore = tx.objectStore("tasks");

  return new Promise((resolve, reject) => {
    let result;
    const request = settingsStore.get("settings");
    request.onsuccess = () => {
      const settings = { ...DEFAULT_SETTINGS, ...request.result?.value };
      const sections = settings.sections || [];
      const remaining = sections.filter((section) => section.id !== sectionId);
      const deleted = remaining.length > 0 && remaining.length < sections.length;
      if (!deleted) {
        result = { settings, deleted: false };
        return;
      }

      const subsections = { ...settings.subsections };
      delete subsections[sectionId];
      const nextSettings = { ...settings, sections: remaining, subsections };
      result = { settings: nextSettings, deleted: true };
      settingsStore.put({ id: "settings", value: nextSettings });

      const tasksRequest = tasksStore.getAll();
      tasksRequest.onsuccess = () => {
        (tasksRequest.result || []).forEach((task) => {
          if (task.section !== sectionId) {return;}
          tasksStore.put({ ...task, section: remaining[0].id, subsection: "" });
        });
      };
    };
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(tx.error || new Error("Section deletion was aborted."));
  });
}
