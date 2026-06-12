import { saveSettings } from "../data/db.js";
import { buildFavoriteKey, applyFavoriteOrder } from "./favorites.js";
import { getSectionName } from "./sections-data.js";
import { getSectionColorMap, getSubsectionDescendantIds, isStartFromNotToday } from "./utils.js";
import { state } from "./state/page-state.js";
import { areAnimationsEnabled, themeColors } from "./theme.js";
import { FAVORITE_DISCLOSURE_ANIMATION_TIMEOUT_MS, FOURTEEN, domRefs } from "./constants.js";

function normalizeFavoriteOrder(order) {
  return Number.isFinite(order) ? order : Number.MAX_SAFE_INTEGER;
}

function getSidebarFavorites() {
  return domRefs.sidebarFavorites;
}

function findNodeByDataset(root, key, value) {
  if (!root) {return null;}
  if (root.dataset?.[key] === value) {return root;}
  for (const child of root.children || []) {
    const match = findNodeByDataset(child, key, value);
    if (match) {return match;}
  }
  return null;
}

function findNodeByTestAttr(root, value) {
  if (!root) {return null;}
  if (root.attributes?.["data-test-skedpal"] === value) {return root;}
  for (const child of root.children || []) {
    const match = findNodeByTestAttr(child, value);
    if (match) {return match;}
  }
  return null;
}

let activeFavoriteButtons = [];

function getFavoriteActiveKey(node) {
  return node?.dataset?.favKey || node?.dataset?.favActiveKey || "";
}

function findFavoriteButtonsByKey(root, key, matches = []) {
  if (!root || !key) {return matches;}
  if (root.dataset?.favButton === "true" && getFavoriteActiveKey(root) === key) {
    matches.push(root);
  }
  for (const child of root.children || []) {
    findFavoriteButtonsByKey(child, key, matches);
  }
  return matches;
}

function nodeContains(root, target) {
  if (!root || !target) {return false;}
  if (root === target) {return true;}
  for (const child of root.children || []) {
    if (nodeContains(child, target)) {return true;}
  }
  return false;
}

function setFavoriteButtonActive(button, active) {
  if (!button) {return;}
  button.classList?.toggle?.("is-active", active);
  button.setAttribute?.("aria-current", active ? "page" : "false");
}

function getActiveFavoriteKey(filter) {
  if (filter?.type === "section") {
    return buildFavoriteKey({ type: "section", sectionId: filter.sectionId || "" });
  }
  if (filter?.type === "subsection") {
    return buildFavoriteKey({
      type: "subsection",
      sectionId: filter.sectionId || "",
      subsectionId: filter.subsectionId || ""
    });
  }
  return "";
}

export function syncFavoriteShortcutActiveState(filter = state.zoomFilter) {
  const sidebarFavorites = getSidebarFavorites();
  const activeKey = getActiveFavoriteKey(filter);
  const currentButtons = activeFavoriteButtons.filter((button) =>
    nodeContains(sidebarFavorites, button)
  );
  currentButtons.forEach((button) => setFavoriteButtonActive(button, false));
  const nextButtons = findFavoriteButtonsByKey(sidebarFavorites, activeKey);
  nextButtons.forEach((button) => setFavoriteButtonActive(button, true));
  activeFavoriteButtons = nextButtons;
}

function clearFavoriteAnimation(list) {
  const cleanup = list?._favoriteAnimationCleanup;
  if (typeof cleanup === "function") {
    cleanup();
  }
}

function setFavoriteDisclosureState(toggleNode, listNode, expanded) {
  toggleNode?.classList?.toggle("is-collapsed", !expanded);
  toggleNode?.setAttribute?.("aria-expanded", expanded ? "true" : "false");
  if (!listNode) {return;}
  clearFavoriteAnimation(listNode);
  listNode.dataset.collapsed = expanded ? "false" : "true";
  listNode.setAttribute("aria-hidden", expanded ? "false" : "true");
  listNode.classList.toggle("hidden", !expanded);
  listNode.hidden = !expanded;
  listNode.style.maxHeight = "";
  listNode.style.opacity = "";
  listNode.style.transform = "";
  listNode.style.overflow = "";
  listNode.style.willChange = "";
}

function getFavoriteDisclosureHeight(listNode) {
  if (!listNode) {return 0;}
  const initialHeight = Number(listNode.scrollHeight);
  if (Number.isFinite(initialHeight) && initialHeight > 0) {
    return initialHeight;
  }

  const wasHidden = listNode.classList?.contains?.("hidden");
  const wasHiddenAttr = Boolean(listNode.hidden);
  if (!wasHidden && !wasHiddenAttr) {
    return 0;
  }

  const previousVisibility = listNode.style.visibility;
  const previousPosition = listNode.style.position;
  const previousPointerEvents = listNode.style.pointerEvents;
  const previousMaxHeight = listNode.style.maxHeight;
  const previousOpacity = listNode.style.opacity;
  const previousTransform = listNode.style.transform;
  const previousOverflow = listNode.style.overflow;

  listNode.classList?.remove?.("hidden");
  listNode.hidden = false;
  listNode.style.visibility = "hidden";
  listNode.style.position = "absolute";
  listNode.style.pointerEvents = "none";
  listNode.style.maxHeight = "none";
  listNode.style.opacity = "1";
  listNode.style.transform = "translateY(0)";
  listNode.style.overflow = "visible";

  const measuredHeight = Number(listNode.scrollHeight);

  if (wasHidden) {
    listNode.classList?.add?.("hidden");
  }
  listNode.hidden = wasHiddenAttr;
  listNode.style.visibility = previousVisibility;
  listNode.style.position = previousPosition;
  listNode.style.pointerEvents = previousPointerEvents;
  listNode.style.maxHeight = previousMaxHeight;
  listNode.style.opacity = previousOpacity;
  listNode.style.transform = previousTransform;
  listNode.style.overflow = previousOverflow;

  return Number.isFinite(measuredHeight) && measuredHeight > 0 ? measuredHeight : 0;
}

function canAnimateFavoriteDisclosure(listNode, contentHeight) {
  if (!areAnimationsEnabled(globalThis.document?.documentElement || null)) {
    return false;
  }
  return Boolean(listNode && contentHeight > 0 && typeof requestAnimationFrame === "function");
}

function animateFavoriteDisclosure(toggleNode, listNode, expanded) {
  const contentHeight = getFavoriteDisclosureHeight(listNode);
  if (!canAnimateFavoriteDisclosure(listNode, contentHeight)) {
    setFavoriteDisclosureState(toggleNode, listNode, expanded);
    return;
  }
  clearFavoriteAnimation(listNode);
  toggleNode?.classList?.toggle("is-collapsed", !expanded);
  toggleNode?.setAttribute?.("aria-expanded", expanded ? "true" : "false");
  listNode.classList.remove("hidden");
  listNode.hidden = false;
  listNode.dataset.collapsed = expanded ? "false" : "true";
  listNode.setAttribute("aria-hidden", expanded ? "false" : "true");
  listNode.style.overflow = "hidden";
  listNode.style.willChange = "max-height, opacity, transform";

  let rafId = null;
  let timeoutId = null;
  const cleanup = () => {
    listNode.removeEventListener?.("transitionend", handleTransitionEnd);
    if (rafId !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(rafId);
    }
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
    }
    listNode._favoriteAnimationCleanup = null;
  };
  const finish = () => {
    cleanup();
    if (!expanded) {
      listNode.classList.add("hidden");
      listNode.hidden = true;
    }
    listNode.style.maxHeight = "";
    listNode.style.opacity = "";
    listNode.style.transform = "";
    listNode.style.overflow = "";
    listNode.style.willChange = "";
  };
  const handleTransitionEnd = (event) => {
    if (event?.target && event.target !== listNode) {return;}
    finish();
  };

  listNode._favoriteAnimationCleanup = cleanup;
  listNode.style.maxHeight = expanded ? "0px" : `${contentHeight}px`;
  listNode.style.opacity = expanded ? "0" : "1";
  listNode.style.transform = expanded ? "translateY(-4px)" : "translateY(0)";
  listNode.addEventListener?.("transitionend", handleTransitionEnd);
  rafId = requestAnimationFrame(() => {
    listNode.style.maxHeight = expanded ? `${listNode.scrollHeight}px` : "0px";
    listNode.style.opacity = expanded ? "1" : "0";
    listNode.style.transform = expanded ? "translateY(0)" : "translateY(-4px)";
  });
  timeoutId = setTimeout(finish, FAVORITE_DISCLOSURE_ANIMATION_TIMEOUT_MS);
}

function sortFavoriteItems(items = []) {
  return [...items].sort((a, b) => {
    const aOrder = normalizeFavoriteOrder(a.favoriteOrder);
    const bOrder = normalizeFavoriteOrder(b.favoriteOrder);
    if (aOrder !== bOrder) {return aOrder - bOrder;}
    return a.label.localeCompare(b.label);
  });
}

function getFavoriteGroups() {
  const tasks = state.tasksCache || [];
  const sections = state.settingsCache.sections || [];
  const favoriteSections = sections
    .filter((s) => s.favorite)
    .filter((s) => hasRelevantTasksForFavoriteSection(s.id, tasks));
  const subsectionMap = state.settingsCache.subsections || {};
  const favoriteSubsections = Object.entries(subsectionMap).flatMap(([sectionId, list]) =>
    (list || [])
      .filter((s) => s.favorite)
      .filter(
        (s) =>
          s.showWhenEmptyInFavorites ||
          hasRelevantTasksForFavoriteSubsection(sectionId, s.id, tasks)
      )
      .map((s) => ({ ...s, sectionId, parentId: s.parentId || "" }))
  );
  if (!favoriteSections.length && !favoriteSubsections.length) {
    return [];
  }
  const sectionColorMap = getSectionColorMap(sections);
  const fallbackColor = {
    dot: themeColors.lime400,
    glow: themeColors.lime400Glow
  };
  const groups = new Map();

  const ensureGroup = (sectionId) => {
    if (groups.has(sectionId)) {return groups.get(sectionId);}
    const label = getSectionName(sectionId) || "No section";
    const colors = (sectionColorMap.get(sectionId) || fallbackColor) ?? fallbackColor;
    const group = {
      sectionId,
      label,
      colors,
      items: []
    };
    groups.set(sectionId, group);
    return group;
  };

  favoriteSections.forEach((section) => {
    const group = ensureGroup(section.id || "");
    group.items.push({
      type: "section",
      label: getSectionName(section.id) || section.name || "Untitled section",
      sectionId: section.id || "",
      favoriteOrder: section.favoriteOrder,
      ...group.colors
    });
  });

  favoriteSubsections.forEach((sub) => {
    const group = ensureGroup(sub.sectionId || "");
    group.items.push({
      type: "subsection",
      label: sub.name || "Untitled subsection",
      sectionId: sub.sectionId || "",
      subsectionId: sub.id,
      parentId: sub.parentId || "",
      favoriteOrder: sub.favoriteOrder,
      ...group.colors
    });
  });

  const sortedGroups = [...groups.values()].map((group) => ({
    ...group,
    items: sortFavoriteItems(group.items)
  }));

  sortedGroups.sort((a, b) => {
    const aMin = Math.min(...a.items.map((item) => normalizeFavoriteOrder(item.favoriteOrder)));
    const bMin = Math.min(...b.items.map((item) => normalizeFavoriteOrder(item.favoriteOrder)));
    if (aMin !== bMin) {return aMin - bMin;}
    return a.label.localeCompare(b.label);
  });

  return sortedGroups;
}

function buildGroupUsageMap(groups) {
  const usageBySection = new Map();
  (state.tasksCache || []).forEach((task) => {
    const sectionId = task.section || "";
    usageBySection.set(sectionId, (usageBySection.get(sectionId) || 0) + 1);
  });
  return new Map(
    groups.map((group) => {
      const usage = usageBySection.get(group.sectionId) || 0;
      return [group.sectionId, usage || group.items.length];
    })
  );
}

function resolveExpandedGroups(groups) {
  const saved = state.settingsCache.favoriteGroupExpanded || {};
  const savedKeys = Object.keys(saved || {});
  if (savedKeys.length) {
    const filtered = {};
    groups.forEach((group) => {
      if (Object.prototype.hasOwnProperty.call(saved, group.sectionId)) {
        filtered[group.sectionId] = Boolean(saved[group.sectionId]);
      }
    });
    return filtered;
  }
  if (!groups.length) {return {};}
  const usageMap = buildGroupUsageMap(groups);
  let topSectionId = groups[0].sectionId;
  let topScore = usageMap.get(topSectionId) || 0;
  groups.forEach((group) => {
    const score = usageMap.get(group.sectionId) || 0;
    if (score > topScore) {
      topScore = score;
      topSectionId = group.sectionId;
    }
  });
  return { [topSectionId]: true };
}

function resolveExpandedSubsections(items) {
  const saved = state.settingsCache.favoriteSubsectionExpanded || {};
  const expanded = {};
  items.forEach((item) => {
    if (Object.prototype.hasOwnProperty.call(saved, item.subsectionId)) {
      expanded[item.subsectionId] = Boolean(saved[item.subsectionId]);
    } else {
      expanded[item.subsectionId] = true;
    }
  });
  return expanded;
}

function getTaskCountForFavorite(item, tasks) {
  if (!item) {return 0;}
  return getFavoriteTasks(item, tasks).length;
}

function getActiveFavoriteTasks(tasks, includeSubtasks = false) {
  if (!Array.isArray(tasks)) {return [];}
  return tasks.filter((task) => !task.completed && (includeSubtasks || !task.subtaskParentId));
}

function getFavoriteTasks(item, tasks, { includeSubtasks = false } = {}) {
  const visibleTasks = getActiveFavoriteTasks(tasks, includeSubtasks);
  if (item.type === "subsection") {
    const subsectionList = state.settingsCache.subsections?.[item.sectionId] || [];
    const descendantIds = getSubsectionDescendantIds(subsectionList, item.subsectionId);
    if (!descendantIds.size) {return [];}
    return visibleTasks.filter(
      (task) => task.section === item.sectionId && descendantIds.has(task.subsection)
    );
  }
  return visibleTasks.filter((task) => task.section === item.sectionId);
}

function isFutureOnlyTask(task, referenceDate = new Date()) {
  return isStartFromNotToday(task?.startFrom, referenceDate);
}

function hasRelevantTasksForFavorite(item, tasks) {
  return getFavoriteTasks(item, tasks, { includeSubtasks: true }).some(
    (task) => !isFutureOnlyTask(task)
  );
}

function hasRelevantTasksForFavoriteSection(sectionId, tasks) {
  return hasRelevantTasksForFavorite(
    {
      type: "section",
      sectionId: sectionId || ""
    },
    tasks
  );
}

function hasRelevantTasksForFavoriteSubsection(sectionId, subsectionId, tasks) {
  return (
    hasRelevantTasksForFavorite(
      {
        type: "subsection",
        sectionId: sectionId || "",
        subsectionId: subsectionId || ""
      },
      tasks
    )
  );
}

function buildFavoriteButton(item, options = {}) {
  const { hasChildren = false, expanded = true, depth = 0 } = options;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "sidebar-fav-item";
  if (hasChildren) {
    btn.classList.add("has-children");
    if (!expanded) {
      btn.classList.add("is-collapsed");
    }
    btn.setAttribute("aria-expanded", expanded ? "true" : "false");
  }
  btn.setAttribute("data-test-skedpal", "sidebar-fav-button");
  btn.setAttribute("data-fav-button", "true");
  btn.dataset.favKey = buildFavoriteKey(item);
  btn.dataset.favJump = "true";
  btn.dataset.favType = item.type;
  btn.dataset.sectionId = item.sectionId || "";
  if (item.subsectionId) {btn.dataset.subsectionId = item.subsectionId;}
  const count = getTaskCountForFavorite(item, state.tasksCache || []);
  const countMarkup =
    count > 0
      ? `<span class="sidebar-fav-count" data-test-skedpal="sidebar-fav-count">${count}</span>`
      : `<span class="sidebar-fav-count sidebar-fav-count--empty" data-test-skedpal="sidebar-fav-count" aria-hidden="true"></span>`;
  const indent = depth > 0 ? `style="margin-left:${depth * FOURTEEN}px"` : "";
  const toggle = hasChildren
    ? `
      <span class="sidebar-fav-sub-toggle" data-test-skedpal="sidebar-fav-sub-toggle" data-fav-sub-toggle="${item.subsectionId}">
        <span class="sidebar-fav-sub-chevron" aria-hidden="true">
          <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6">
            <path d="m6 8 4 4 4-4" stroke-linecap="round" stroke-linejoin="round"></path>
          </svg>
        </span>
      </span>
    `
    : "";
  btn.innerHTML = `
      <span class="sidebar-fav-dot" aria-hidden="true" data-test-skedpal="sidebar-fav-dot" style="background:${item.dot};box-shadow:0 0 0 2px ${item.glow};"></span>
      <span class="sidebar-fav-text" ${indent}>
        <span class="sidebar-fav-label" data-test-skedpal="sidebar-fav-label">${item.label}</span>
      </span>
      ${countMarkup}
      ${toggle}
    `;
  return btn;
}

function buildFavoriteRow(item, options = {}) {
  const li = document.createElement("li");
  li.setAttribute("data-test-skedpal", "sidebar-fav-row");
  li.setAttribute("data-fav-row", "true");
  li.dataset.favKey = buildFavoriteKey(item);
  li.dataset.favGroup = item.sectionId || "";
  li.draggable = true;
  const btn = buildFavoriteButton(item, options);
  li.appendChild(btn);
  return li;
}

function buildFavoriteSubsectionTree(items) {
  const nodesById = new Map();
  items.forEach((item) => {
    nodesById.set(item.subsectionId, { item, children: [] });
  });
  const roots = [];
  nodesById.forEach((node) => {
    const parentId = node.item.parentId || "";
    const parent = parentId ? nodesById.get(parentId) : null;
    if (parent) {
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  });
  const sortNodes = (nodes) => {
    nodes.sort((a, b) => {
      const aOrder = normalizeFavoriteOrder(a.item.favoriteOrder);
      const bOrder = normalizeFavoriteOrder(b.item.favoriteOrder);
      if (aOrder !== bOrder) {return aOrder - bOrder;}
      return a.item.label.localeCompare(b.item.label);
    });
    nodes.forEach((node) => sortNodes(node.children));
  };
  sortNodes(roots);
  return roots;
}

function renderFavoriteSubsectionNode(node, expandedMap, depth = 0) {
  const hasChildren = node.children.length > 0;
  const expanded = Boolean(expandedMap[node.item.subsectionId]);
  const row = buildFavoriteRow(node.item, { hasChildren, expanded, depth });
  if (hasChildren) {
    const list = document.createElement("ul");
    list.className = "sidebar-fav-sub-list";
    list.setAttribute("data-test-skedpal", "sidebar-fav-sub-list");
    list.dataset.favSubList = node.item.subsectionId;
    node.children.forEach((child) => {
      list.appendChild(renderFavoriteSubsectionNode(child, expandedMap, depth + 1));
    });
    setFavoriteDisclosureState(findNodeByDataset(row, "subsectionId", node.item.subsectionId), list, expanded);
    row.appendChild(list);
  }
  return row;
}

function buildFavoriteGroup(group, expanded, expandedSubsections) {
  const wrapper = document.createElement("li");
  wrapper.className = "sidebar-fav-group";
  wrapper.setAttribute("data-test-skedpal", "sidebar-fav-group");
  wrapper.dataset.favGroup = group.sectionId;
  const header = document.createElement("button");
  header.type = "button";
  header.className = "sidebar-fav-group-header";
  header.setAttribute("data-test-skedpal", "sidebar-fav-group-toggle");
  header.setAttribute("data-fav-button", "true");
  header.dataset.favActiveKey = buildFavoriteKey({
    type: "section",
    sectionId: group.sectionId || ""
  });
  header.dataset.favJump = "true";
  header.dataset.favType = "section";
  header.dataset.sectionId = group.sectionId || "";
  header.innerHTML = `
      <span class="sidebar-fav-group-title" data-test-skedpal="sidebar-fav-group-title">
        ${group.label}
      </span>
      <span class="sidebar-fav-group-chevron" data-test-skedpal="sidebar-fav-group-chevron" data-fav-toggle="${
        group.sectionId
      }" aria-hidden="true">
        <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6">
          <path d="m6 8 4 4 4-4" stroke-linecap="round" stroke-linejoin="round"></path>
        </svg>
      </span>
    `;
  wrapper.appendChild(header);
  const list = document.createElement("ul");
  list.className = "sidebar-fav-group-list";
  list.setAttribute("data-test-skedpal", "sidebar-fav-group-list");
  list.dataset.favGroupList = group.sectionId;
  const sectionItems = group.items.filter((item) => item.type === "section");
  const subsectionItems = group.items.filter((item) => item.type === "subsection");
  sortFavoriteItems(sectionItems).forEach((item) => list.appendChild(buildFavoriteRow(item)));
  const subsectionTree = buildFavoriteSubsectionTree(subsectionItems);
  subsectionTree.forEach((node) => {
    list.appendChild(renderFavoriteSubsectionNode(node, expandedSubsections));
  });
  setFavoriteDisclosureState(header, list, expanded);
  wrapper.appendChild(list);
  return wrapper;
}

export function renderFavoriteShortcuts() {
  const sidebarFavorites = getSidebarFavorites();
  if (!sidebarFavorites) {return;}
  sidebarFavorites.innerHTML = "";
  sidebarFavorites.classList.remove("hidden");
  const groups = getFavoriteGroups();
  const sections = state.settingsCache.sections || [];
  const subsectionMap = state.settingsCache.subsections || {};
  const hasConfiguredFavorites =
    sections.some((section) => section.favorite) ||
    Object.values(subsectionMap).some((list) => (list || []).some((subsection) => subsection.favorite));

  if (!groups.length) {
    const empty = document.createElement("li");
    empty.className = "sidebar-fav-empty";
    empty.setAttribute("data-test-skedpal", "sidebar-fav-empty");
    empty.textContent = hasConfiguredFavorites
      ? "No favorites available right now"
      : "No favorites yet";
    sidebarFavorites.appendChild(empty);
    return;
  }

  const expandedGroups = resolveExpandedGroups(groups);
  const favoriteSubsections = groups.flatMap((group) =>
    group.items.filter((item) => item.type === "subsection")
  );
  const expandedSubsections = resolveExpandedSubsections(favoriteSubsections);
  groups.forEach((group) => {
    const expanded = Boolean(expandedGroups[group.sectionId]);
    sidebarFavorites.appendChild(buildFavoriteGroup(group, expanded, expandedSubsections));
  });
  syncFavoriteShortcutActiveState();
}

export async function updateFavoriteOrder(orderedKeys = []) {
  const updatedSettings = applyFavoriteOrder(state.settingsCache, orderedKeys);
  state.settingsCache = updatedSettings;
  await saveSettings(state.settingsCache);
  renderFavoriteShortcuts();
}

export async function toggleFavoriteGroup(sectionId) {
  if (!sectionId) {return;}
  const sidebarFavorites = getSidebarFavorites();
  const expanded = { ...(state.settingsCache.favoriteGroupExpanded || {}) };
  expanded[sectionId] = !expanded[sectionId];
  state.settingsCache = { ...state.settingsCache, favoriteGroupExpanded: expanded };
  const wrapper = findNodeByDataset(sidebarFavorites, "favGroup", sectionId);
  const header = findNodeByTestAttr(wrapper, "sidebar-fav-group-toggle");
  const list = findNodeByDataset(wrapper, "favGroupList", sectionId);
  if (header && list) {
    animateFavoriteDisclosure(header, list, Boolean(expanded[sectionId]));
  } else {
    renderFavoriteShortcuts();
  }
  await saveSettings(state.settingsCache);
}

export async function toggleFavoriteSubsection(subsectionId) {
  if (!subsectionId) {return;}
  const sidebarFavorites = getSidebarFavorites();
  const expanded = { ...(state.settingsCache.favoriteSubsectionExpanded || {}) };
  expanded[subsectionId] = !expanded[subsectionId];
  state.settingsCache = { ...state.settingsCache, favoriteSubsectionExpanded: expanded };
  const button = findNodeByDataset(sidebarFavorites, "subsectionId", subsectionId);
  const list = findNodeByDataset(sidebarFavorites, "favSubList", subsectionId);
  if (button && list) {
    animateFavoriteDisclosure(button, list, Boolean(expanded[subsectionId]));
  } else {
    renderFavoriteShortcuts();
  }
  await saveSettings(state.settingsCache);
}
