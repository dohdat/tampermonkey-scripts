import { saveSettings, saveTask } from "../data/db.js";
import { applyFavoriteButtonDataset, buildFavoriteKey, applyFavoriteOrder, applyTaskFavoriteOrder } from "./favorites.js";
import { buildPinnedStreaks } from "./sidebar-pinned-streaks.js";
import { state } from "./state/page-state.js";
import { areAnimationsEnabled } from "./theme.js";
import { FAVORITE_DISCLOSURE_DURATION_MS, domRefs } from "./constants.js";
import {
  getFavoriteGroups,
  getTaskCountForFavorite,
  normalizeFavoriteOrder,
  sortFavoriteItems
} from "./sections-favorite-groups.js";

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
  if (root.getAttribute("data-test-skedpal") === value) {return root;}
  for (const child of root.children || []) {
    const match = findNodeByTestAttr(child, value);
    if (match) {return match;}
  }
  return null;
}

let activeFavoriteButtons = [];
const favoriteDisclosureAnimations = new Map();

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
  if (filter?.type === "task") {
    return buildFavoriteKey({ type: "task", taskId: filter.taskId || "" });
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
  const animation = favoriteDisclosureAnimations.get(list);
  favoriteDisclosureAnimations.delete(list);
  animation?.cancel();
}

function updateFavoriteDisclosureAttributes(toggleNode, listNode, expanded) {
  toggleNode?.classList?.toggle("is-collapsed", !expanded);
  toggleNode?.setAttribute?.("aria-expanded", expanded ? "true" : "false");
  listNode.dataset.collapsed = expanded ? "false" : "true";
  listNode.setAttribute("aria-hidden", expanded ? "false" : "true");
}

function setFavoriteDisclosureVisibility(listNode, visible) {
  listNode.classList.toggle("hidden", !visible);
  listNode.hidden = !visible;
}

function setFavoriteDisclosureState(toggleNode, listNode, expanded) {
  clearFavoriteAnimation(listNode);
  updateFavoriteDisclosureAttributes(toggleNode, listNode, expanded);
  setFavoriteDisclosureVisibility(listNode, expanded);
}

function animateFavoriteDisclosure(toggleNode, listNode, expanded) {
  if (
    !areAnimationsEnabled() ||
    globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ||
    typeof listNode.animate !== "function"
  ) {
    setFavoriteDisclosureState(toggleNode, listNode, expanded);
    return;
  }

  // Read the rendered state before cancelling an in-progress animation.
  const startHeight = listNode.getBoundingClientRect().height;
  const startOpacity = listNode.hidden ? 0 : Number(getComputedStyle(listNode).opacity);
  clearFavoriteAnimation(listNode);
  updateFavoriteDisclosureAttributes(toggleNode, listNode, expanded);
  setFavoriteDisclosureVisibility(listNode, true);
  const endHeight = expanded ? listNode.getBoundingClientRect().height : 0;
  const animation = listNode.animate(
    [
      { maxHeight: `${startHeight}px`, opacity: startOpacity },
      { maxHeight: `${endHeight}px`, opacity: expanded ? 1 : 0 }
    ],
    { duration: FAVORITE_DISCLOSURE_DURATION_MS, easing: "ease-in-out", fill: "both" }
  );
  favoriteDisclosureAnimations.set(listNode, animation);
  animation.finished.then(() => {
    if (favoriteDisclosureAnimations.get(listNode) === animation) {
      setFavoriteDisclosureVisibility(listNode, expanded);
      clearFavoriteAnimation(listNode);
    }
  }, () => {});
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

function buildFavoriteButton(item, options = {}) {
  const { hasChildren = false, expanded = true } = options;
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
  applyFavoriteButtonDataset(btn, item);
  const count = getTaskCountForFavorite(item, state.tasksCache || []);
  const countMarkup =
    count > 0
      ? `<span class="sidebar-fav-count" data-test-skedpal="sidebar-fav-count">${count}</span>`
      : `<span class="sidebar-fav-count sidebar-fav-count--empty" data-test-skedpal="sidebar-fav-count" aria-hidden="true"></span>`;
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
      <span class="sidebar-fav-dot" aria-hidden="true" data-test-skedpal="sidebar-fav-dot" style="background:${item.dot};"></span>
      <span class="sidebar-fav-text">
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

function buildFavoriteSubsectionTree(items, taskItems = []) {
  const nodesById = new Map();
  items.forEach((item) => {
    nodesById.set(item.subsectionId, { item, children: [], tasks: [] });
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
  const rootTasks = [];
  taskItems.forEach((item) => {
    const parentNode = item.subsectionId ? nodesById.get(item.subsectionId) : null;
    if (parentNode) {
      parentNode.tasks.push(item);
    } else {
      rootTasks.push(item);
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
  nodesById.forEach((node) => {
    node.tasks = sortFavoriteItems(node.tasks);
  });
  return { roots, rootTasks: sortFavoriteItems(rootTasks) };
}

function renderFavoriteSubsectionNode(node, expandedMap, depth = 0) {
  const hasChildren = node.children.length > 0 || node.tasks.length > 0;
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
    node.tasks.forEach((item) => {
      list.appendChild(buildFavoriteRow(item, { depth: depth + 1 }));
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
  const taskItems = group.items.filter((item) => item.type === "task");
  const subsectionItems = group.items.filter((item) => item.type === "subsection");
  sortFavoriteItems(sectionItems).forEach((item) => list.appendChild(buildFavoriteRow(item)));
  const subsectionTree = buildFavoriteSubsectionTree(subsectionItems, taskItems);
  subsectionTree.rootTasks.forEach((item) => list.appendChild(buildFavoriteRow(item)));
  subsectionTree.roots.forEach((node) => {
    list.appendChild(renderFavoriteSubsectionNode(node, expandedSubsections));
  });
  setFavoriteDisclosureState(header, list, expanded);
  wrapper.appendChild(list);
  return wrapper;
}

function buildEmptyFavoriteRow() {
  const sections = state.settingsCache.sections || [];
  const subsectionMap = state.settingsCache.subsections || {};
  const hasConfiguredFavorites =
    sections.some((section) => section.favorite) ||
    Object.values(subsectionMap).some((list) => (list || []).some((subsection) => subsection.favorite)) ||
    (state.tasksCache || []).some((task) => task.favorite);
  const empty = document.createElement("li");
  empty.className = "sidebar-fav-empty";
  empty.setAttribute("data-test-skedpal", "sidebar-fav-empty");
  empty.textContent = hasConfiguredFavorites
    ? "No favorites available right now"
    : "No favorites yet";
  return empty;
}

export function renderFavoriteShortcuts() {
  const sidebarFavorites = getSidebarFavorites();
  if (!sidebarFavorites) {return;}
  favoriteDisclosureAnimations.forEach((animation) => animation.cancel());
  favoriteDisclosureAnimations.clear();
  sidebarFavorites.innerHTML = "";
  sidebarFavorites.classList.remove("hidden");
  const pinnedStreaks = buildPinnedStreaks(state.tasksCache || []);
  if (pinnedStreaks) {sidebarFavorites.appendChild(pinnedStreaks);}
  const groups = getFavoriteGroups();
  if (!groups.length) {
    if (!pinnedStreaks) {sidebarFavorites.appendChild(buildEmptyFavoriteRow());}
    syncFavoriteShortcutActiveState();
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
  const updatedTasks = applyTaskFavoriteOrder(state.tasksCache || [], orderedKeys);
  const changedTasks = updatedTasks.filter((task, index) => {
    const original = (state.tasksCache || [])[index];
    return task !== original && task.favoriteOrder !== original?.favoriteOrder;
  });
  state.settingsCache = updatedSettings;
  state.tasksCache = updatedTasks;
  await saveSettings(state.settingsCache);
  await Promise.all(changedTasks.map((task) => saveTask(task)));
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
