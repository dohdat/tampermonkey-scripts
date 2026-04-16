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

function appendMoveOption(select, optionDef) {
  const option = document.createElement("option");
  option.value = optionDef.value;
  option.textContent = optionDef.label;
  option.disabled = Boolean(optionDef.disabled);
  option.setAttribute("data-test-skedpal", optionDef.testId);
  select.appendChild(option);
  return option;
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
        `${"-- ".repeat(depth)}${subsection.name || "Untitled subsection"}`,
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
        section.name || "Untitled section",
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

export function renderBulkEditMoveOptions(select, settings = {}) {
  if (!select) {return;}
  select.innerHTML = "";
  if (Array.isArray(select.children)) {
    select.children.length = 0;
  }
  buildBulkEditMoveOptionDefs(settings).forEach((optionDef) => appendMoveOption(select, optionDef));
  select.value = "";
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

export function validateBulkEditMoveTarget(values) {
  if (values.section === null || values.subsection === null) {
    return "Select a valid move destination.";
  }
  return "";
}
