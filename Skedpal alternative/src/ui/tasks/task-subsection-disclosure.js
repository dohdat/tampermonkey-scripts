import {
  caretDownIconSvg,
  caretRightIconSvg,
  SUBSECTION_DISCLOSURE_ANIMATION_TIMEOUT_MS
} from "../constants.js";
import { areAnimationsEnabled } from "../theme.js";
import {
  buildCollapsedAncestorChecker,
  buildCollapsedSubsectionTaskCount,
  buildParentMap,
  countSubsectionTasks
} from "./tasks-render-helpers.js";
import { syncRenderedTasksViewSignature } from "./task-view-signature.js";

function clearSubsectionDisclosureAnimation(body) {
  const cleanup = body?._subsectionDisclosureAnimationCleanup;
  if (typeof cleanup === "function") {
    cleanup();
  }
}

function resetSubsectionDisclosureStyles(body) {
  if (!body?.style) {return;}
  body.style.maxHeight = "";
  body.style.opacity = "";
  body.style.overflow = "";
  body.style.willChange = "";
}

function getSubsectionDisclosureHeight(body) {
  if (!body) {return 0;}
  const height = Number(body.scrollHeight);
  return Number.isFinite(height) && height > 0 ? height : 0;
}

function canAnimateSubsectionDisclosure(body, contentHeight) {
  if (!body || contentHeight <= 0 || typeof requestAnimationFrame !== "function") {
    return false;
  }
  return areAnimationsEnabled(globalThis.document?.documentElement || null);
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
  if (!animateSubsectionDisclosure(body, true)) {
    if (body?.style) {
      body.style.display = "";
    } else {
      renderTimeMapsAndTasks?.(state.tasksTimeMapsCache);
    }
  }
}

function hideSubsectionBody(body, renderTimeMapsAndTasks, state) {
  if (!animateSubsectionDisclosure(body, false)) {
    if (body?.style) {
      body.style.display = "none";
    } else {
      renderTimeMapsAndTasks?.(state.tasksTimeMapsCache);
    }
  }
}

function animateSubsectionDisclosure(body, expanded, onFinish) {
  const contentHeight = getSubsectionDisclosureHeight(body);
  if (!canAnimateSubsectionDisclosure(body, contentHeight)) {
    return false;
  }
  clearSubsectionDisclosureAnimation(body);
  body.classList?.add?.("subsection-collapse-body");
  body.hidden = false;
  if (body.style.display === "none") {
    body.style.display = "";
  }
  body.style.overflow = "hidden";
  body.style.willChange = "max-height, opacity";
  body.style.maxHeight = expanded ? "0px" : `${contentHeight}px`;
  body.style.opacity = expanded ? "0" : "1";

  let rafId = null;
  let timeoutId = null;
  const cleanup = () => {
    body.removeEventListener?.("transitionend", handleTransitionEnd);
    if (rafId !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(rafId);
    }
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
    }
    resetSubsectionDisclosureStyles(body);
    body._subsectionDisclosureAnimationCleanup = null;
  };
  const finish = () => {
    cleanup();
    if (!expanded && body.style) {
      body.style.display = "none";
    }
    onFinish?.();
  };
  function handleTransitionEnd(event) {
    if (event?.target && event.target !== body) {return;}
    finish();
  }

  body._subsectionDisclosureAnimationCleanup = cleanup;
  body.addEventListener?.("transitionend", handleTransitionEnd);
  rafId = requestAnimationFrame(() => {
    body.style.maxHeight = expanded ? `${body.scrollHeight}px` : "0px";
    body.style.opacity = expanded ? "1" : "0";
  });
  timeoutId = setTimeout(finish, SUBSECTION_DISCLOSURE_ANIMATION_TIMEOUT_MS);
  return true;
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
