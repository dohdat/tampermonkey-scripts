import {
  caretDownIconSvg,
  caretRightIconSvg
} from "../constants.js";
import {
  buildCollapsedAncestorChecker,
  buildCollapsedSubsectionTaskCount,
  buildParentMap,
  countSubsectionTasks
} from "./tasks-render-helpers.js";
import { syncRenderedTasksViewSignature } from "./task-view-signature.js";

function resetSubsectionDisclosureStyles(body) {
  if (!body?.style) {return;}
  body.style.maxHeight = "";
  body.style.opacity = "";
  body.style.overflow = "";
  body.style.willChange = "";
}

function findSubsectionBody(root, subsectionId) {
  if (!root || !subsectionId) {return null;}
  if (root.dataset?.subsectionBody === subsectionId) {return root;}
  const candidates = root.querySelectorAll?.("[data-subsection-body]") || [];
  return Array.from(candidates).find((node) => node.dataset?.subsectionBody === subsectionId) || null;
}

function getSubsectionBodyFromToggle(btn, subsectionId) {
  const card = btn?.closest?.("[data-test-skedpal='subsection-card']");
  const body = findSubsectionBody(card, subsectionId);
  if (body) {return body;}
  return findSubsectionBody(btn?.ownerDocument || globalThis.document, subsectionId);
}

function getSubsectionCardFromToggle(btn) {
  return btn?.closest?.("[data-test-skedpal='subsection-card']") || null;
}

function getSubsectionTitleFromCard(card) {
  return card?.querySelector?.("[data-test-skedpal='subsection-title']") || null;
}

function buildSubsectionChildrenGetter(state, sectionId) {
  const subsectionMap = state.settingsCache?.subsections || {};
  const sectionSubsections = Array.isArray(subsectionMap[sectionId]) ? subsectionMap[sectionId] : [];
  return (parentId = "") => sectionSubsections.filter((subsection) =>
    (subsection?.parentId || "") === (parentId || "")
  );
}

function getVisibleParentTasks(state) {
  const tasks = Array.isArray(state.tasksCache) ? state.tasksCache : [];
  const parentById = buildParentMap(tasks);
  const hasCollapsedAncestor = buildCollapsedAncestorChecker(parentById, state.collapsedTasks);
  return tasks.filter((task) => !task?.completed && !hasCollapsedAncestor(task?.id));
}

function getCollapsedSubsectionTaskCount(state, sectionId, subsectionId) {
  const sectionTasks = getVisibleParentTasks(state).filter((task) => (task?.section || "") === sectionId);
  const buildChildren = buildSubsectionChildrenGetter(state, sectionId);
  return countSubsectionTasks(subsectionId, sectionTasks, buildChildren);
}

function removeCollapsedCountBadge(card) {
  card?.querySelector?.("[data-test-skedpal='subsection-collapsed-task-count']")?.remove?.();
}

function renderCollapsedCountBadge(card, taskCount) {
  removeCollapsedCountBadge(card);
  if (taskCount <= 0) {return;}
  const title = getSubsectionTitleFromCard(card);
  const actions = title?.querySelector?.("[data-test-skedpal='subsection-title-actions']");
  const schedulingBadge = title?.querySelector?.("[data-test-skedpal='subsection-scheduling-disabled-badge']");
  title?.insertBefore?.(buildCollapsedSubsectionTaskCount(taskCount), schedulingBadge || actions || null);
}

function syncSubsectionToggleState(state) {
  syncRenderedTasksViewSignature(state.tasksCache, state.tasksTimeMapsCache);
}

function setSubsectionButtonExpanded(btn, expanded) {
  btn?.setAttribute?.("aria-expanded", expanded ? "true" : "false");
  if (btn) {
    btn.innerHTML = expanded ? caretDownIconSvg : caretRightIconSvg;
  }
}

function showSubsectionBody(body, renderTimeMapsAndTasks, state) {
  resetSubsectionDisclosureStyles(body);
  if (body?.style) {
    body.style.display = "";
  } else {
    renderTimeMapsAndTasks?.(state.tasksTimeMapsCache);
  }
}

function hideSubsectionBody(body, renderTimeMapsAndTasks, state) {
  resetSubsectionDisclosureStyles(body);
  if (body?.style) {
    body.style.display = "none";
  } else {
    renderTimeMapsAndTasks?.(state.tasksTimeMapsCache);
  }
}

function expandSubsection({ btn, body, card, state, toggleSetEntry, persistCollapsedState, subsectionId, renderTimeMapsAndTasks }) {
  toggleSetEntry(state.collapsedSubsections, subsectionId);
  persistCollapsedState("collapsedSubsections", state.collapsedSubsections);
  setSubsectionButtonExpanded(btn, true);
  removeCollapsedCountBadge(card);
  showSubsectionBody(body, renderTimeMapsAndTasks, state);
  syncSubsectionToggleState(state);
}

function collapseSubsection({
  btn,
  body,
  card,
  state,
  sectionId,
  toggleSetEntry,
  persistCollapsedState,
  subsectionId,
  renderTimeMapsAndTasks
}) {
  toggleSetEntry(state.collapsedSubsections, subsectionId);
  persistCollapsedState("collapsedSubsections", state.collapsedSubsections);
  setSubsectionButtonExpanded(btn, false);
  renderCollapsedCountBadge(card, getCollapsedSubsectionTaskCount(state, sectionId, subsectionId));
  hideSubsectionBody(body, renderTimeMapsAndTasks, state);
  syncSubsectionToggleState(state);
}

export function handleSubsectionCollapseAction({
  btn,
  state,
  toggleSetEntry,
  persistCollapsedState,
  renderTimeMapsAndTasks
}) {
  const subsectionId = btn?.dataset?.toggleSubsectionCollapse || "";
  if (!subsectionId) {return false;}
  const card = getSubsectionCardFromToggle(btn);
  const sectionId = card?.dataset?.sectionId || btn?.dataset?.parentSection || "";
  const body = getSubsectionBodyFromToggle(btn, subsectionId);
  const wasCollapsed = state.collapsedSubsections.has(subsectionId);
  if (wasCollapsed) {
    expandSubsection({ btn, body, card, state, toggleSetEntry, persistCollapsedState, subsectionId, renderTimeMapsAndTasks });
    return true;
  }
  collapseSubsection({ btn, body, card, state, sectionId, toggleSetEntry, persistCollapsedState, subsectionId, renderTimeMapsAndTasks });
  return true;
}
