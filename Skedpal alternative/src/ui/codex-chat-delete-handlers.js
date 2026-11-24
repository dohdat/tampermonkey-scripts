import { LAST_SECTION_DELETE_BLOCKED_MESSAGE } from "./constants.js";

export function createCodexDeleteHandlers(deps) {
  return {
    delete_task: (action, context) => applyDeleteTask(action, context, deps),
    delete_section: (action, context) => applyDeleteSection(action, context, deps),
    delete_subsection: (action, context) => applyDeleteSubsection(action, context, deps)
  };
}

async function applyDeleteTask(action, context, deps) {
  const existingTask = deps.resolveTask(action, context.tasks);
  if (!existingTask) {
    return { skipped: "Could not find one matching active task to delete." };
  }
  deps.capturePreviousTask(context, existingTask);
  await context.deleteTaskFn(existingTask.id);
  context.tasks = context.tasks.filter((task) => task.id !== existingTask.id);
  return { applied: `Deleted task "${existingTask.title}".` };
}

async function applyDeleteSection(action, context, deps) {
  const section = deps.resolveSection(action, context.settings);
  if (!section) {return { skipped: "Could not find a matching section to delete." };}
  if (context.settings.sections.length <= 1) {
    return { skipped: LAST_SECTION_DELETE_BLOCKED_MESSAGE };
  }
  deps.capturePreviousSettings(context);
  context.settings.sections = (context.settings.sections || []).filter((entry) => entry.id !== section.id);
  delete context.settings.subsections[section.id];
  context.settingsChanged = true;
  await updateTasksForDeletedSection(section.id, context, deps);
  return { applied: `Deleted section "${section.name}".` };
}

async function applyDeleteSubsection(action, context, deps) {
  const section = deps.resolveSection(action, context.settings);
  const entry = deps.resolveSubsection(action, context.settings, section);
  if (!entry) {
    return { skipped: "Could not find one matching subsection to delete." };
  }
  const list = context.settings.subsections?.[entry.sectionId] || [];
  const parentId = entry.subsection.parentId || "";
  const nextList = list
    .filter((subsection) => subsection.id !== entry.subsection.id)
    .map((subsection) => subsection.parentId === entry.subsection.id ? { ...subsection, parentId } : subsection);
  if (nextList.length === list.length) {return { skipped: "Could not delete subsection." };}
  deps.capturePreviousSettings(context);
  context.settings.subsections[entry.sectionId] = nextList;
  context.settingsChanged = true;
  await updateTasksForDeletedSubsection(entry.sectionId, entry.subsection.id, parentId, context, deps);
  return { applied: `Deleted subsection "${entry.subsection.name}".` };
}

async function updateTasksForDeletedSection(sectionId, context, deps) {
  const fallbackSectionId = context.settings.sections[0].id;
  await updateMatchingTasks(
    context,
    deps,
    (task) => task.section === sectionId,
    (task) => ({ ...task, section: fallbackSectionId, subsection: "" })
  );
}

async function updateTasksForDeletedSubsection(sectionId, subsectionId, parentId, context, deps) {
  await updateMatchingTasks(
    context,
    deps,
    (task) => task.section === sectionId && task.subsection === subsectionId,
    (task) => ({ ...task, subsection: parentId || "" })
  );
}

async function updateMatchingTasks(context, deps, predicate, buildNextTask) {
  const updates = [];
  context.tasks = context.tasks.map((task) => {
    if (!predicate(task)) {return task;}
    deps.capturePreviousTask(context, task);
    const nextTask = buildNextTask(task);
    updates.push(nextTask);
    return nextTask;
  });
  await Promise.all(updates.map((task) => context.saveTaskFn(task)));
}
