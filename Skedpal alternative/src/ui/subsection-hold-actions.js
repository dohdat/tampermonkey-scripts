import { saveSettings } from "../data/db.js";
import { SUBSECTION_HOLD_UNTIL_RELEASE } from "../constants.js";
import { renderFavoriteShortcuts } from "./sections-favorites.js";
import { state } from "./state/page-state.js";
import { clearSchedulesForActiveHolds } from "./tasks/scheduling-hold-clear.js";

const DATE_ONLY_VALUE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

async function runLoadTasks() {
  const testOverride = globalThis?.__skedpalTestLoadTasks;
  if (typeof testOverride === "function") {
    await testOverride();
    return;
  }
  const { loadTasks } = await import("./tasks/tasks-actions.js");
  await loadTasks();
}

function updateSubsection(sectionId, subsectionId, updater) {
  if (!sectionId || !subsectionId) {return false;}
  const subsections = { ...(state.settingsCache.subsections || {}) };
  const list = subsections[sectionId] || [];
  const idx = list.findIndex((s) => s.id === subsectionId);
  if (idx < 0) {return false;}
  subsections[sectionId] = list.map((sub, index) => (index === idx ? updater(sub) : sub));
  state.settingsCache = { ...state.settingsCache, subsections };
  return true;
}

function collectDescendantSubsectionIds(subsections, subsectionId) {
  const descendants = new Set();
  const childrenByParent = new Map();
  (Array.isArray(subsections) ? subsections : []).forEach((subsection) => {
    if (!subsection?.id) {return;}
    const parentId = subsection.parentId || "";
    if (!childrenByParent.has(parentId)) {
      childrenByParent.set(parentId, []);
    }
    childrenByParent.get(parentId).push(subsection);
  });
  function collect(parentId) {
    (childrenByParent.get(parentId) || []).forEach((child) => {
      if (!child?.id || descendants.has(child.id)) {return;}
      descendants.add(child.id);
      collect(child.id);
    });
  }
  collect(subsectionId);
  return descendants;
}

function getChildrenByParent(subsections) {
  const childrenByParent = new Map();
  (Array.isArray(subsections) ? subsections : []).forEach((subsection) => {
    if (!subsection?.id) {return;}
    const parentId = subsection.parentId || "";
    if (!childrenByParent.has(parentId)) {
      childrenByParent.set(parentId, []);
    }
    childrenByParent.get(parentId).push(subsection);
  });
  return childrenByParent;
}

function hasSchedulingHold(subsection) {
  return Boolean(subsection?.schedulingHoldUntil || subsection?.schedulingPausedUntil);
}

function shouldReleaseParentHold(subsections, childSubsectionId) {
  const child = (Array.isArray(subsections) ? subsections : []).find((sub) => sub?.id === childSubsectionId);
  const parentId = child?.parentId || "";
  if (!parentId) {return null;}
  const parent = subsections.find((sub) => sub?.id === parentId);
  if (!hasSchedulingHold(parent)) {return null;}
  const siblings = getChildrenByParent(subsections).get(parentId) || [];
  if (!siblings.length) {return null;}
  return siblings.every((sub) => sub?.id === childSubsectionId || sub?.schedulingHoldInheritanceReleased)
    ? parentId
    : null;
}

function releaseSubsectionHoldAndDescendantReleaseFlags(sectionId, subsectionId) {
  const subsections = { ...(state.settingsCache.subsections || {}) };
  const list = subsections[sectionId] || [];
  const descendantIds = collectDescendantSubsectionIds(list, subsectionId);
  subsections[sectionId] = list.map((sub) => {
    if (sub?.id !== subsectionId && !descendantIds.has(sub?.id)) {return sub;}
    const updated = { ...sub };
    if (sub.id === subsectionId) {
      delete updated.schedulingHoldUntil;
      delete updated.schedulingPausedUntil;
    }
    delete updated.schedulingHoldInheritanceReleased;
    return updated;
  });
  state.settingsCache = { ...state.settingsCache, subsections };
}

async function saveSubsectionHoldChanges() {
  await saveSettings(state.settingsCache);
  renderFavoriteShortcuts();
  await clearSchedulesForActiveHolds();
  await runLoadTasks();
}

function normalizeSubsectionHoldUntil(value) {
  if (typeof value !== "string") {return "";}
  const trimmed = value.trim();
  if (trimmed === SUBSECTION_HOLD_UNTIL_RELEASE) {return trimmed;}
  if (DATE_ONLY_VALUE_PATTERN.test(trimmed)) {return trimmed;}
  const date = new Date(trimmed);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

export async function handleSetSubsectionHold(sectionId, subsectionId, holdUntil) {
  const schedulingHoldUntil = normalizeSubsectionHoldUntil(holdUntil);
  if (!updateSubsection(sectionId, subsectionId, (sub) => {
    const updated = { ...sub };
    delete updated.schedulingPausedUntil;
    delete updated.schedulingHoldInheritanceReleased;
    if (schedulingHoldUntil) {
      updated.schedulingHoldUntil = schedulingHoldUntil;
    } else {
      delete updated.schedulingHoldUntil;
    }
    return updated;
  })) {return;}
  if (schedulingHoldUntil) {
    const subsections = { ...(state.settingsCache.subsections || {}) };
    const list = subsections[sectionId] || [];
    const descendantIds = collectDescendantSubsectionIds(list, subsectionId);
    if (descendantIds.size) {
      subsections[sectionId] = list.map((sub) => {
        if (!descendantIds.has(sub?.id) || !sub.schedulingHoldInheritanceReleased) {return sub;}
        const updated = { ...sub };
        delete updated.schedulingHoldInheritanceReleased;
        return updated;
      });
      state.settingsCache = { ...state.settingsCache, subsections };
    }
  }
  await saveSubsectionHoldChanges();
}

export async function handleReleaseSubsectionInheritedHold(sectionId, subsectionId) {
  if (!updateSubsection(sectionId, subsectionId, (sub) => ({
    ...sub,
    schedulingHoldInheritanceReleased: true
  }))) {return;}
  const list = state.settingsCache.subsections?.[sectionId] || [];
  const parentId = shouldReleaseParentHold(list, subsectionId);
  if (parentId) {
    releaseSubsectionHoldAndDescendantReleaseFlags(sectionId, parentId);
  }
  await saveSubsectionHoldChanges();
}
