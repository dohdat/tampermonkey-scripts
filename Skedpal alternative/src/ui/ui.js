import { FIFTY, domRefs } from "./constants.js";
import { expandTaskModalNotesSection, resetTaskModalSections } from "./task-modal-sections.js";
import { focusTaskNotesEditor } from "./tasks/task-notes.js";

function getTaskFormRefs() {
  return {
    taskFormWrap: domRefs.taskFormWrap,
    taskToggle: domRefs.taskToggle
  };
}

export function openTaskForm(options = {}) {
  const { taskFormWrap, taskToggle } = getTaskFormRefs();
  if (!taskFormWrap) {return;}
  const { focusTarget = "title" } = options;
  taskFormWrap.classList.remove("hidden");
  resetTaskModalSections();
  if (taskToggle) {
    taskToggle.textContent = "Add task";
  }
  document.body.classList.add("modal-open");
  setTimeout(() => {
    if (focusTarget === "notes") {
      expandTaskModalNotesSection();
      if (focusTaskNotesEditor()) {
        return;
      }
    }
    const focusTargetIdByName = {
      duration: "task-duration",
      minBlock: "task-min-block"
    };
    const focusTargetId = focusTargetIdByName[focusTarget] || "";
    const focusTargetNode = focusTargetId ? document.getElementById(focusTargetId) : null;
    if (focusTargetNode) {
      focusTargetNode.focus?.();
      focusTargetNode.select?.();
      return;
    }
    document.getElementById("task-title")?.focus();
  }, FIFTY);
}

export function closeTaskForm() {
  const { taskFormWrap, taskToggle } = getTaskFormRefs();
  if (!taskFormWrap) {return;}
  taskFormWrap.classList.add("hidden");
  if (taskToggle) {
    taskToggle.textContent = "Add task";
  }
  document.body.classList.remove("modal-open");
}
