import { domRefs } from "./constants.js";
import { cancelRepeatModalChanges } from "./repeat.js";
import { closeSectionForm, closeSubsectionModal } from "./sections.js";
import { closeTaskForm } from "./ui.js";
import { closeTaskOrganizationModal } from "./settings-task-organization.js";
import { closeRepeatCompleteModal } from "./tasks/tasks-actions.js";
import { closeTaskImageViewer, getOpenTaskImageViewer } from "./tasks/task-image-viewer.js";
import { triggerModalFormSubmit } from "./modal-keyboard.js";

export function buildPageModalKeyboardConfigs() {
  return [
    {
      getModal: () => domRefs.taskFormWrap,
      onClose: closeTaskForm,
      shortcuts: [
        {
          key: "Enter",
          commandKey: true,
          allowInInput: true,
          run: () => triggerModalFormSubmit(domRefs.taskForm, domRefs.taskModalSubmit)
        }
      ]
    },
    {
      getModal: () => domRefs.repeatCompleteModal,
      onClose: closeRepeatCompleteModal,
      shortcuts: [
        {
          key: "Enter",
          commandKey: true,
          allowInInput: true,
          run: () => {
            if (!domRefs.repeatCompleteConfirmBtn?.disabled) {
              domRefs.repeatCompleteConfirmBtn.click?.();
            }
          }
        }
      ]
    },
    {
      getModal: () => domRefs.taskOrganizationModal,
      onClose: closeTaskOrganizationModal
    },
    {
      getModal: () => domRefs.sectionModal,
      onClose: closeSectionForm
    },
    {
      getModal: () => domRefs.subsectionFormWrap,
      onClose: closeSubsectionModal,
      shortcuts: [
        {
          key: "Enter",
          commandKey: true,
          allowInInput: true,
          run: () => triggerModalFormSubmit(domRefs.subsectionForm)
        }
      ]
    },
    {
      getModal: () => domRefs.repeatModal,
      onClose: cancelRepeatModalChanges,
      shortcuts: [
        {
          key: "Enter",
          commandKey: true,
          allowInInput: true,
          run: () => {
            if (!domRefs.repeatModalSaveBtn?.disabled) {
              domRefs.repeatModalSaveBtn.click?.();
            }
          }
        }
      ]
    },
    {
      getModal: getOpenTaskImageViewer,
      onClose: closeTaskImageViewer
    }
  ];
}
