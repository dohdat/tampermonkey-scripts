import { saveTask } from "../../data/db.js";
import { state } from "../state/page-state.js";
import { uuid } from "../utils.js";
import { collapseTaskAfterTemplateSubtasks } from "./task-template-collapse.js";
import { copyTemplateImagesToTasks } from "./task-template-images.js";
import { buildSubtasksFromTemplateForParent } from "./task-templates-helpers.js";

export async function applySelectedTemplateSubtasks(selectedTemplateId, updatedTask) {
  if (!selectedTemplateId) {return;}
  const template = state.taskTemplatesCache.find((entry) => entry.id === selectedTemplateId);
  if (!template) {return;}
  const templateTaskMappings = template.id && updatedTask?.id
    ? [{ templateId: template.id, taskId: updatedTask.id }]
    : [];
  const subtasks = buildSubtasksFromTemplateForParent(
    template,
    updatedTask,
    [...state.tasksCache, updatedTask],
    uuid,
    { templateTaskMappings }
  );
  await copyTemplateImagesToTasks(template, [updatedTask, ...subtasks], templateTaskMappings);
  await saveTask(updatedTask);
  if (!subtasks.length) {return;}
  await Promise.all(subtasks.map((task) => saveTask(task)));
  await collapseTaskAfterTemplateSubtasks(updatedTask, subtasks);
}
