import { getSafeSectionLabel, getSafeSubsectionLabel } from "./task-render-indexes.js";

export function encodeBulkEditMoveTarget(sectionId = "", subsectionId = "") {
  return JSON.stringify([sectionId || "", subsectionId || ""]);
}

export function decodeBulkEditMoveTarget(value) {
  if (!value) {
    return { section: undefined, subsection: undefined };
  }
  try {
    const parsed = JSON.parse(value);
    const [sectionValue, subsectionValue, extraValue] = Array.isArray(parsed) ? parsed : [];
    if (sectionValue === undefined || subsectionValue === undefined || extraValue !== undefined) {
      return { section: null, subsection: null };
    }
    const section = sectionValue || "";
    const subsection = section ? subsectionValue || "" : "";
    return { section, subsection };
  } catch (_error) {
    return { section: null, subsection: null };
  }
}

function buildMoveOptionDef(value, label, testId, disabled = false) {
  return { value, label, testId, disabled };
}

function buildSubsectionMoveOptionDefs(
  subsectionList = [],
  sectionId,
  parentId = "",
  depth = 1
) {
  const subsectionsWithChildren = new Set(
    subsectionList.map((subsection) => subsection?.parentId || "").filter(Boolean)
  );
  return subsectionList
    .filter((subsection) => (subsection?.parentId || "") === parentId && subsection?.id)
    .flatMap((subsection) => ([
      buildMoveOptionDef(
        encodeBulkEditMoveTarget(sectionId, subsection.id),
        `${"-- ".repeat(depth)}${getSafeSubsectionLabel(
          subsection.name,
          "Untitled subsection"
        )}`,
        "task-bulk-edit-move-to-option-subsection",
        subsectionsWithChildren.has(subsection.id)
      ),
      ...buildSubsectionMoveOptionDefs(subsectionList, sectionId, subsection.id, depth + 1)
    ]));
}

function buildSectionMoveOptionDefs(settings = {}) {
  const sections = Array.isArray(settings.sections) ? settings.sections : [];
  return sections.flatMap((section) => {
    if (!section?.id) {return [];}
    return [
      buildMoveOptionDef(
        encodeBulkEditMoveTarget(section.id, ""),
        getSafeSectionLabel(section.name),
        "task-bulk-edit-move-to-option-section"
      ),
      ...buildSubsectionMoveOptionDefs(settings?.subsections?.[section.id] || [], section.id)
    ];
  }).filter(Boolean);
}

export function buildBulkEditMoveOptionDefs(settings = {}) {
  return [
    buildMoveOptionDef("", "Keep", "task-bulk-edit-move-to-option-keep"),
    buildMoveOptionDef(
      encodeBulkEditMoveTarget("", ""),
      "No section",
      "task-bulk-edit-move-to-option-no-section"
    ),
    ...buildSectionMoveOptionDefs(settings)
  ];
}

export function applyBulkEditMoveUpdate(next, task, values) {
  if (values.section === undefined && values.subsection === undefined) {
    return false;
  }
  const nextSection = values.section || "";
  const nextSubsection = nextSection ? values.subsection || "" : "";
  const currentSection = task.section || "";
  const currentSubsection = task.subsection || "";
  if (currentSection === nextSection && currentSubsection === nextSubsection) {
    return false;
  }
  next.section = nextSection;
  next.subsection = nextSubsection;
  return true;
}

function movedToDifferentBulkEditContainer(task, values) {
  const nextSection = values.section || "";
  const nextSubsection = nextSection ? values.subsection || "" : "";
  return (task.section || "") !== nextSection || (task.subsection || "") !== nextSubsection;
}

function shouldDetachMovedBulkEditRoot(task, values, context = {}) {
  if (!task?.subtaskParentId) {return false;}
  if (!context?.rootMoveIds?.has?.(task.id)) {return false;}
  if (!movedToDifferentBulkEditContainer(task, values)) {return false;}
  return !context?.movedTaskIds?.has?.(task.subtaskParentId);
}

export function applyBulkEditMoveMetadataUpdate(next, task, values, context = {}) {
  let changed = applyBulkEditMoveUpdate(next, task, values);
  if (!changed) {return false;}
  if (shouldDetachMovedBulkEditRoot(task, values, context) && next.subtaskParentId) {
    next.subtaskParentId = null;
  }
  const nextOrder = context?.rootOrderByTaskId?.get?.(task.id);
  if (Number.isFinite(nextOrder) && next.order !== nextOrder) {
    next.order = nextOrder;
  }
  return true;
}

export function validateBulkEditMoveTarget(values) {
  if (values.section === null || values.subsection === null) {
    return "Select a valid move destination.";
  }
  return "";
}
