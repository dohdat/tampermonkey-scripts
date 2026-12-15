import { getSectionName } from "./sections-data.js";
import { isPinnedStreakTask } from "./repeat-summary.js";
import { getSectionColorMap, getSubsectionDescendantIds, isStartFromNotToday } from "./utils.js";
import { state } from "./state/page-state.js";
import { themeColors } from "./theme.js";

export function normalizeFavoriteOrder(order) {
  return Number.isFinite(order) ? order : Number.MAX_SAFE_INTEGER;
}

export function sortFavoriteItems(items = []) {
  return [...items].sort((a, b) => {
    const aOrder = normalizeFavoriteOrder(a.favoriteOrder);
    const bOrder = normalizeFavoriteOrder(b.favoriteOrder);
    if (aOrder !== bOrder) {return aOrder - bOrder;}
    return a.label.localeCompare(b.label);
  });
}

function getActiveFavoriteTasks(tasks, includeSubtasks = false) {
  if (!Array.isArray(tasks)) {return [];}
  return tasks.filter((task) => !task.completed && (includeSubtasks || !task.subtaskParentId));
}

function getFavoriteTasks(item, tasks, { includeSubtasks = false } = {}) {
  const visibleTasks = getActiveFavoriteTasks(tasks, includeSubtasks);
  if (item.type === "task") {
    return visibleTasks.filter((task) => task.id === item.taskId);
  }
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

export function getTaskCountForFavorite(item, tasks) {
  if (!item) {return 0;}
  return getFavoriteTasks(item, tasks).length;
}

function hasRelevantTasksForFavorite(item, tasks) {
  return getFavoriteTasks(item, tasks, { includeSubtasks: true }).some(
    (task) => !isStartFromNotToday(task?.startFrom, new Date())
  );
}

function collectFavoriteSections(sections, tasks) {
  return sections
    .filter((section) => section.favorite)
    .filter((section) =>
      hasRelevantTasksForFavorite({ type: "section", sectionId: section.id || "" }, tasks)
    );
}

function collectFavoriteSubsections(subsectionMap, tasks) {
  return Object.entries(subsectionMap).flatMap(([sectionId, list]) =>
    (list || [])
      .filter((subsection) => subsection.favorite)
      .filter(
        (subsection) =>
          subsection.showWhenEmptyInFavorites ||
          hasRelevantTasksForFavorite(
            { type: "subsection", sectionId, subsectionId: subsection.id || "" },
            tasks
          )
      )
      .map((subsection) => ({ ...subsection, sectionId, parentId: subsection.parentId || "" }))
  );
}

function collectFavoriteTasks(tasks) {
  return tasks
    .filter((task) => task.favorite && !task.completed && !isPinnedStreakTask(task))
    .map((task) => ({
      ...task,
      sectionId: task.section || "",
      subsectionId: task.subsection || ""
    }));
}

function createGroupResolver(sections) {
  const sectionColorMap = getSectionColorMap(sections);
  const fallbackColor = {
    dot: themeColors.lime400,
    glow: themeColors.lime400Glow
  };
  const groups = new Map();

  return {
    groups,
    ensure(sectionId) {
      if (groups.has(sectionId)) {return groups.get(sectionId);}
      const label = getSectionName(sectionId) || "No section";
      const colors = (sectionColorMap.get(sectionId) || fallbackColor) ?? fallbackColor;
      const group = { sectionId, label, colors, items: [] };
      groups.set(sectionId, group);
      return group;
    }
  };
}

function addFavoriteSections(groups, favoriteSections) {
  favoriteSections.forEach((section) => {
    const group = groups.ensure(section.id || "");
    group.items.push({
      type: "section",
      label: getSectionName(section.id) || section.name || "Untitled section",
      sectionId: section.id || "",
      favoriteOrder: section.favoriteOrder,
      ...group.colors
    });
  });
}

function addFavoriteSubsections(groups, favoriteSubsections) {
  favoriteSubsections.forEach((subsection) => {
    const group = groups.ensure(subsection.sectionId || "");
    group.items.push({
      type: "subsection",
      label: subsection.name || "Untitled subsection",
      sectionId: subsection.sectionId || "",
      subsectionId: subsection.id,
      parentId: subsection.parentId || "",
      favoriteOrder: subsection.favoriteOrder,
      ...group.colors
    });
  });
}

function addFavoriteTasks(groups, favoriteTasks) {
  favoriteTasks.forEach((task) => {
    const group = groups.ensure(task.sectionId || "");
    group.items.push({
      type: "task",
      label: task.title || "Untitled task",
      sectionId: task.sectionId || "",
      subsectionId: task.subsectionId || "",
      taskId: task.id,
      favoriteOrder: task.favoriteOrder,
      ...group.colors
    });
  });
}

function sortFavoriteGroups(groups) {
  const sortedGroups = [...groups.values()].map((group) => ({
    ...group,
    items: sortFavoriteItems(group.items)
  }));

  return sortedGroups.sort((a, b) => {
    const aMin = Math.min(...a.items.map((item) => normalizeFavoriteOrder(item.favoriteOrder)));
    const bMin = Math.min(...b.items.map((item) => normalizeFavoriteOrder(item.favoriteOrder)));
    if (aMin !== bMin) {return aMin - bMin;}
    return a.label.localeCompare(b.label);
  });
}

export function getFavoriteGroups() {
  const tasks = state.tasksCache || [];
  const sections = state.settingsCache.sections || [];
  const favoriteSections = collectFavoriteSections(sections, tasks);
  const favoriteSubsections = collectFavoriteSubsections(
    state.settingsCache.subsections || {},
    tasks
  );
  const favoriteTasks = collectFavoriteTasks(tasks);
  if (!favoriteSections.length && !favoriteSubsections.length && !favoriteTasks.length) {
    return [];
  }

  const groupResolver = createGroupResolver(sections);
  addFavoriteSections(groupResolver, favoriteSections);
  addFavoriteSubsections(groupResolver, favoriteSubsections);
  addFavoriteTasks(groupResolver, favoriteTasks);
  return sortFavoriteGroups(groupResolver.groups);
}
