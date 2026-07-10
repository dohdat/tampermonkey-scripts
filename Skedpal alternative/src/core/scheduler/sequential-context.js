import { buildSubsectionSequenceContext } from "./subsection-scheduling-utils.js";
import { buildPreviousSequentialTaskMap } from "./sequential-repeat-utils.js";
import {
  buildParentModeMap,
  buildSequentialInfoMap,
  buildSubtaskOrderMap,
  buildTaskMap
} from "./sequential-utils.js";

export function buildSchedulerSequentialContext(tasks, settings) {
  const subsectionSequenceContext = buildSubsectionSequenceContext(tasks, settings);
  const tasksById = buildTaskMap(tasks);
  const parentModeById = buildParentModeMap(tasks, subsectionSequenceContext.parentModeById);
  const subtaskOrderById = buildSubtaskOrderMap(tasks, subsectionSequenceContext.parentIdByTaskId);
  const sequentialInfoById = buildSequentialInfoMap(
    tasks,
    tasksById,
    parentModeById,
    subtaskOrderById,
    subsectionSequenceContext.parentIdByTaskId
  );
  return {
    sequentialInfoById,
    previousSequentialTaskById: buildPreviousSequentialTaskMap(tasks, sequentialInfoById)
  };
}
