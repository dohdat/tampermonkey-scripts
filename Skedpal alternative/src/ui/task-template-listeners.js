import { destroyTemplateSortables } from "./task-template-sortable.js";
import { domRefs } from "./constants.js";
import { openTemplateEditor } from "./tasks/tasks-actions.js";
import { cleanupTemplateAttachmentInput, createTemplateImagePasteController } from "./task-template-attachments.js";
import { handleTemplateListClick, loadTaskTemplates, syncTaskTemplatePanel } from "./task-templates.js";
import { setDisclosureButtonState } from "./task-templates-utils.js";

export function initTaskTemplates() {
  const { taskTemplateNewBtn, taskTemplateList, taskTemplateToggleBtn, taskTemplateListWrap } = domRefs;
  const cleanupFns = [];
  const templateImagePasteController = createTemplateImagePasteController();
  const handleNewClick = () => openTemplateEditor(null);
  if (taskTemplateNewBtn) {
    taskTemplateNewBtn.addEventListener("click", handleNewClick);
    cleanupFns.push(() => taskTemplateNewBtn.removeEventListener("click", handleNewClick));
  }
  const handleToggleClick = () => {
    if (!taskTemplateListWrap || !taskTemplateToggleBtn) {return;}
    const isHidden = taskTemplateListWrap.classList.toggle("hidden");
    syncTaskTemplatePanel();
    setDisclosureButtonState(taskTemplateToggleBtn, !isHidden, {
      expandedLabel: "Collapse templates",
      collapsedLabel: "Expand templates"
    });
  };
  if (taskTemplateToggleBtn) {
    setDisclosureButtonState(taskTemplateToggleBtn, !taskTemplateListWrap?.classList.contains("hidden"), {
      expandedLabel: "Collapse templates",
      collapsedLabel: "Expand templates"
    });
    taskTemplateToggleBtn.addEventListener("click", handleToggleClick);
    cleanupFns.push(() => taskTemplateToggleBtn.removeEventListener("click", handleToggleClick));
  }
  if (taskTemplateList) {
    taskTemplateList.addEventListener("click", handleTemplateListClick);
    cleanupFns.push(() => taskTemplateList.removeEventListener("click", handleTemplateListClick));
    const handleTemplatePasteTargetFocus = (event) => {
      templateImagePasteController.setActiveTargetFromNode(event.target);
    };
    const handleTemplatePasteTargetPointerDown = (event) => {
      templateImagePasteController.setActiveTargetFromNode(event.target);
    };
    taskTemplateList.addEventListener("focusin", handleTemplatePasteTargetFocus);
    taskTemplateList.addEventListener("pointerdown", handleTemplatePasteTargetPointerDown);
    cleanupFns.push(() => taskTemplateList.removeEventListener("focusin", handleTemplatePasteTargetFocus));
    cleanupFns.push(() =>
      taskTemplateList.removeEventListener("pointerdown", handleTemplatePasteTargetPointerDown)
    );
  }
  const handleTemplateImagePaste = (event) => {
    void templateImagePasteController.handlePaste(event);
  };
  document.addEventListener("paste", handleTemplateImagePaste);
  cleanupFns.push(() => document.removeEventListener("paste", handleTemplateImagePaste));
  const handleTemplatesUpdated = () => {
    void loadTaskTemplates();
  };
  window.addEventListener("skedpal:templates-updated", handleTemplatesUpdated);
  cleanupFns.push(() => window.removeEventListener("skedpal:templates-updated", handleTemplatesUpdated));
  return () => {
    destroyTemplateSortables();
    cleanupTemplateAttachmentInput();
    templateImagePasteController.clearActiveTarget();
    cleanupFns.forEach((cleanup) => cleanup());
  };
}
