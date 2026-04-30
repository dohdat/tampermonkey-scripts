import { saveTask } from "../../data/db.js";
import { state } from "../state/page-state.js";
import { getSubsectionTemplate } from "../sections.js";
import { uuid } from "../utils.js";
import { buildSubtasksFromTemplateForParent } from "./task-templates-helpers.js";
import { collapseTaskAfterTemplateSubtasks } from "./task-template-collapse.js";

function resolveSubsectionTaskTemplate(task) {
  if (!task?.section || !task?.subsection || task?.subtaskParentId) {return null;}
  const subsectionTemplate = getSubsectionTemplate(task.section, task.subsection);
  const taskTemplateId = subsectionTemplate?.taskTemplateId || "";
  if (!taskTemplateId) {return null;}
  return (
    (Array.isArray(state.taskTemplatesCache) ? state.taskTemplatesCache : []).find(
      (template) => template?.id === taskTemplateId
    ) || null
  );
}

export function buildQuickAddTemplateSubtasks(task, tasks = state.tasksCache) {
  const template = resolveSubsectionTaskTemplate(task);
  if (!template || !task) {return [];}
  const taskSnapshot = Array.isArray(tasks) ? tasks : [];
  return buildSubtasksFromTemplateForParent(template, task, [...taskSnapshot, task], uuid, {
    now: task.createdAt || new Date()
  });
}

export async function saveQuickAddTaskWithTemplate(task, tasks = state.tasksCache) {
  if (!task) {return [];}
  await saveTask(task);
  const subtasks = buildQuickAddTemplateSubtasks(task, tasks);
  if (subtasks.length) {
    await Promise.all(subtasks.map((subtask) => saveTask(subtask)));
    await collapseTaskAfterTemplateSubtasks(task, subtasks);
  }
  return [task, ...subtasks];
}
