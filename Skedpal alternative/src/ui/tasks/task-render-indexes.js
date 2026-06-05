const DEFAULT_SECTION_NAMES = {
  "section-work-default": "Work",
  "section-personal-default": "Personal"
};
const UUID_LIKE_LABEL_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function normalizeSectionId(sectionId) {
  return sectionId === undefined ? "" : sectionId || "";
}

function getSafeLabel(value, fallback = "") {
  const label = String(value || "").trim();
  return label && !UUID_LIKE_LABEL_PATTERN.test(label) ? label : fallback;
}

export function isUuidLikeLabel(value) {
  return UUID_LIKE_LABEL_PATTERN.test(String(value || "").trim());
}

export function getSafeSectionLabel(value, fallback = "Untitled section") {
  return getSafeLabel(value, fallback);
}

export function getSafeSubsectionLabel(value, fallback = "Unnamed subsection") {
  return getSafeLabel(value, fallback);
}

export function buildSectionNameLookup(sections = []) {
  const lookup = new Map();
  (Array.isArray(sections) ? sections : []).forEach((section) => {
    if (!section?.id) {return;}
    lookup.set(section.id, getSafeLabel(section.name));
  });
  Object.entries(DEFAULT_SECTION_NAMES).forEach(([id, name]) => {
    if (!lookup.has(id)) {
      lookup.set(id, name);
    }
  });
  return lookup;
}

export function buildSubsectionNameLookup(subsectionsBySection = {}) {
  const lookup = new Map();
  Object.entries(subsectionsBySection || {}).forEach(([sectionId, list]) => {
    (Array.isArray(list) ? list : []).forEach((subsection) => {
      if (!subsection?.id) {return;}
      lookup.set(`${sectionId}:${subsection.id}`, getSafeLabel(subsection.name));
    });
  });
  return lookup;
}

export function getSectionNameFromLookup(lookup, sectionId) {
  if (!sectionId) {return "";}
  return getSafeLabel(lookup?.get(sectionId)) || DEFAULT_SECTION_NAMES[sectionId] || "";
}

export function getSubsectionNameFromLookup(lookup, sectionId, subsectionId) {
  if (!sectionId || !subsectionId) {return "";}
  return getSafeLabel(lookup?.get(`${sectionId}:${subsectionId}`));
}

export function buildTaskSectionIndex(tasks = []) {
  const sectionTasks = new Map();
  const ungroupedTasks = new Map();
  const subsectionIds = new Map();

  (Array.isArray(tasks) ? tasks : []).forEach((task) => {
    const sectionId = normalizeSectionId(task?.section);
    if (!sectionTasks.has(sectionId)) {
      sectionTasks.set(sectionId, []);
    }
    sectionTasks.get(sectionId).push(task);

    const subsectionId = task?.subsection || "";
    if (!subsectionIds.has(sectionId)) {
      subsectionIds.set(sectionId, new Set());
    }
    if (subsectionId) {
      subsectionIds.get(sectionId).add(subsectionId);
    } else {
      if (!ungroupedTasks.has(sectionId)) {
        ungroupedTasks.set(sectionId, []);
      }
      ungroupedTasks.get(sectionId).push(task);
    }
  });

  return { sectionTasks, ungroupedTasks, subsectionIds };
}

export function buildSubsectionChildrenIndex(subsections = []) {
  const childrenByParent = new Map();
  (Array.isArray(subsections) ? subsections : []).forEach((subsection) => {
    const parentId = subsection?.parentId || "";
    if (!childrenByParent.has(parentId)) {
      childrenByParent.set(parentId, []);
    }
    childrenByParent.get(parentId).push(subsection);
  });
  return childrenByParent;
}

export function buildRenderSectionsList(sections, filteredTasks, zoomFilter) {
  const normalizedSections = Array.isArray(sections) ? sections : [];
  const visibleTasks = Array.isArray(filteredTasks) ? filteredTasks : [];
  const seenSectionIds = new Set(normalizedSections.map((section) => section.id));
  const missingSections = [];

  visibleTasks.forEach((task) => {
    if (!task?.section || seenSectionIds.has(task.section)) {return;}
    seenSectionIds.add(task.section);
    missingSections.push({ id: task.section, name: "Untitled section", favorite: false });
  });

  const hasUnsectioned = visibleTasks.some((task) => !task?.section);
  const sectionsToRender = [
    ...normalizedSections,
    ...missingSections,
    ...(hasUnsectioned || normalizedSections.length === 0 ? [{ id: "", name: "No section" }] : [])
  ];
  if (
    zoomFilter?.type === "section" ||
    zoomFilter?.type === "subsection" ||
    zoomFilter?.type === "task"
  ) {
    const targetSectionId = zoomFilter.sectionId || "";
    return sectionsToRender.filter((section) => (section.id || "") === targetSectionId);
  }
  return sectionsToRender;
}
