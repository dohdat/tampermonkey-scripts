import { state } from "./state/page-state.js";
import { renderTaskTemplateSelect } from "./tasks/task-template-select.js";

export function renderSubsectionTaskTemplateOptions(select, selectedTemplateId = "") {
  renderTaskTemplateSelect(select, state.taskTemplatesCache || [], {
    placeholderText: "No default template",
    emptyText: "No templates yet",
    placeholderTestId: "subsection-task-template-placeholder",
    emptyTestId: "subsection-task-template-empty",
    optionTestId: "subsection-task-template-option",
    selectedValue: selectedTemplateId
  });
}
