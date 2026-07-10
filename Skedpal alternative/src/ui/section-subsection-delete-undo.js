import { getAllTasks, saveSettings, saveTask } from "../data/db.js";
import { showUndoBanner } from "./notifications.js";
import { state } from "./state/page-state.js";

function clonePlain(value) {
  if (value === null || value === undefined) {return value;}
  return JSON.parse(JSON.stringify(value));
}

function buildSubsectionRemoval(sectionId, subsectionId) {
  if (!sectionId || !subsectionId) {return null;}
  const subsections = { ...(state.settingsCache.subsections || {}) };
  const sectionList = subsections[sectionId] || [];
  const target = sectionList.find((s) => s.id === subsectionId);
  if (!target) {return null;}
  const parentId = target.parentId || "";
  const nextList = sectionList
    .filter((s) => s.id !== subsectionId)
    .map((s) => (s.parentId === subsectionId ? { ...s, parentId } : s));
  if (nextList.length === sectionList.length) {return null;}
  return { subsections, sectionList, target, parentId, nextList };
}

export function buildSubsectionDeleteUndoSnapshot({
  sectionId,
  sectionList,
  deletedSubsection,
  previousTasks
}) {
  const deletedId = deletedSubsection?.id || "";
  const childSubsectionIds = (sectionList || [])
    .filter((subsection) => subsection?.parentId === deletedId)
    .map((subsection) => subsection.id)
    .filter(Boolean);
  return {
    sectionId,
    deletedSubsection: clonePlain(deletedSubsection),
    childSubsectionIds,
    originalIndex: Math.max(0, (sectionList || []).findIndex((subsection) => subsection?.id === deletedId)),
    previousTasks: clonePlain(previousTasks || [])
  };
}

export async function restoreDeletedSubsection(snapshot, options = {}) {
  const {
    saveSettingsFn = saveSettings,
    saveTaskFn = saveTask,
    renderAfterRestore
  } = options;
  const sectionId = snapshot?.sectionId || "";
  const deletedSubsection = clonePlain(snapshot?.deletedSubsection);
  if (!sectionId || !deletedSubsection?.id) {return false;}

  const subsections = { ...(state.settingsCache.subsections || {}) };
  const childIds = new Set(snapshot.childSubsectionIds || []);
  const currentList = (subsections[sectionId] || [])
    .filter((subsection) => subsection?.id !== deletedSubsection.id)
    .map((subsection) => childIds.has(subsection?.id)
      ? { ...subsection, parentId: deletedSubsection.id }
      : subsection);
  const insertAt = Math.min(
    Math.max(0, snapshot.originalIndex ?? currentList.length),
    currentList.length
  );
  subsections[sectionId] = [
    ...currentList.slice(0, insertAt),
    deletedSubsection,
    ...currentList.slice(insertAt)
  ];
  state.settingsCache = { ...state.settingsCache, subsections };
  await saveSettingsFn(state.settingsCache);
  await Promise.all((snapshot.previousTasks || []).map((task) => saveTaskFn(clonePlain(task))));
  await renderAfterRestore?.();
  return true;
}

export function showSubsectionDeleteUndoBanner(snapshot, options = {}) {
  const {
    showUndoBannerFn = showUndoBanner,
    renderAfterRestore
  } = options;
  const name = snapshot?.deletedSubsection?.name || "Untitled subsection";
  return showUndoBannerFn(
    `Deleted subsection "${name}".`,
    () => restoreDeletedSubsection(snapshot, { renderAfterRestore }),
    {
      activityMessage: `Deleted subsection "${name}".`,
      activityUndoLabel: "Undo"
    }
  );
}

export async function removeSubsectionWithUndo({
  sectionId,
  subsectionId,
  confirmFn = confirm,
  renderAfterDelete,
  renderAfterRestore
}) {
  const removal = buildSubsectionRemoval(sectionId, subsectionId);
  if (!removal) {return;}
  const { subsections, sectionList, target, parentId, nextList } = removal;
  const confirmRemove = confirmFn(
    `Delete subsection "${target?.name || "Untitled subsection"}" and move its tasks to the parent subsection?`
  );
  if (!confirmRemove) {return;}
  const tasks = await getAllTasks();
  const affectedTasks = tasks.filter((t) => t.section === sectionId && t.subsection === subsectionId);
  const undoSnapshot = buildSubsectionDeleteUndoSnapshot({
    sectionId,
    sectionList,
    deletedSubsection: target,
    previousTasks: affectedTasks
  });
  subsections[sectionId] = nextList;
  state.settingsCache = { ...state.settingsCache, subsections };
  await saveSettings(state.settingsCache);
  const nextSubsectionId = parentId || "";
  const updates = affectedTasks.map((t) => saveTask({ ...t, subsection: nextSubsectionId }));
  if (updates.length) {
    await Promise.all(updates);
  }
  await renderAfterDelete?.();
  showSubsectionDeleteUndoBanner(undoSnapshot, { renderAfterRestore });
}
