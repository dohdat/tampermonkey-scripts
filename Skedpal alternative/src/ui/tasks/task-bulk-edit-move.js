function encodeBulkEditMoveTarget(sectionId = "", subsectionId = "") {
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

function appendMoveOption(select, value, label, testId) {
  const option = document.createElement("option");
  option.value = value;
  option.textContent = label;
  option.setAttribute("data-test-skedpal", testId);
  select.appendChild(option);
  return option;
}

function appendSubsectionMoveOptions(select, subsectionList = [], sectionId, parentId = "", depth = 1) {
  const subsectionsWithChildren = new Set(
    subsectionList.map((subsection) => subsection?.parentId || "").filter(Boolean)
  );
  subsectionList
    .filter((subsection) => (subsection?.parentId || "") === parentId && subsection?.id)
    .forEach((subsection) => {
      const option = appendMoveOption(
        select,
        encodeBulkEditMoveTarget(sectionId, subsection.id),
        `${"-- ".repeat(depth)}${subsection.name || "Untitled subsection"}`,
        "task-bulk-edit-move-to-option-subsection"
      );
      option.disabled = subsectionsWithChildren.has(subsection.id);
      appendSubsectionMoveOptions(select, subsectionList, sectionId, subsection.id, depth + 1);
    });
}

function appendSectionMoveOptions(select, settings = {}) {
  const sections = Array.isArray(settings.sections) ? settings.sections : [];
  sections.forEach((section) => {
    if (!section?.id) {return;}
    appendMoveOption(
      select,
      encodeBulkEditMoveTarget(section.id, ""),
      section.name || "Untitled section",
      "task-bulk-edit-move-to-option-section"
    );
    appendSubsectionMoveOptions(select, settings?.subsections?.[section.id] || [], section.id);
  });
}

export function renderBulkEditMoveOptions(select, settings = {}) {
  if (!select) {return;}
  select.innerHTML = "";
  if (Array.isArray(select.children)) {
    select.children.length = 0;
  }
  appendMoveOption(select, "", "Keep", "task-bulk-edit-move-to-option-keep");
  appendMoveOption(
    select,
    encodeBulkEditMoveTarget("", ""),
    "No section",
    "task-bulk-edit-move-to-option-no-section"
  );
  appendSectionMoveOptions(select, settings);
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
