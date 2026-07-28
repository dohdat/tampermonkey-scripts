import { TASK_SCHEDULE_GROUP_MODE_SAME_DAY } from "./constants.js";
import { state } from "./state/page-state.js";
import { setupTaskScheduleGroupListeners } from "./tasks/task-schedule-group-listeners.js";
import {
  getTaskScheduleGroupFormValues,
  renderTaskScheduleGroupOptions,
  setTaskScheduleGroupValue
} from "./tasks/task-schedule-group-form.js";
import { toggleClearButtonVisibility, uuid } from "./utils.js";

function getSubsectionScheduleGroupRefs(domRefs) {
  return {
    taskScheduleGroupIdInput: domRefs.subsectionTaskScheduleGroupIdInput,
    taskScheduleGroupNameInput: domRefs.subsectionTaskScheduleGroupNameInput,
    taskScheduleGroupTrigger: domRefs.subsectionTaskScheduleGroupTrigger,
    taskScheduleGroupSummary: domRefs.subsectionTaskScheduleGroupSummary,
    taskScheduleGroupSearchInput: domRefs.subsectionTaskScheduleGroupSearchInput,
    taskScheduleGroupSearchClearBtn: domRefs.subsectionTaskScheduleGroupSearchClearBtn,
    taskScheduleGroupPanel: domRefs.subsectionTaskScheduleGroupPanel,
    taskScheduleGroupOptions: domRefs.subsectionTaskScheduleGroupOptions,
    taskScheduleGroupEmptyState: domRefs.subsectionTaskScheduleGroupEmptyState,
    taskScheduleGroupClearBtn: domRefs.subsectionTaskScheduleGroupClearBtn
  };
}

export function getSubsectionScheduleGroupTemplateValues(domRefs) {
  const values = getTaskScheduleGroupFormValues(getSubsectionScheduleGroupRefs(domRefs));
  if (!values.scheduleGroupName) {return values;}
  return {
    ...values,
    scheduleGroupId: values.scheduleGroupId || `schedule-group-${uuid()}`,
    scheduleGroupMode: values.scheduleGroupMode || TASK_SCHEDULE_GROUP_MODE_SAME_DAY
  };
}

export function setupSubsectionScheduleGroupListeners(domRefs, cleanupFns) {
  setupTaskScheduleGroupListeners(getSubsectionScheduleGroupRefs(domRefs), cleanupFns, {
    inputWrapTestId: "subsection-task-schedule-group-input-wrap"
  });
}

export function applySubsectionScheduleGroupTemplate(domRefs, template) {
  const refs = getSubsectionScheduleGroupRefs(domRefs);
  setTaskScheduleGroupValue(refs, {
    scheduleGroupId: template.scheduleGroupId || "",
    scheduleGroupName: template.scheduleGroupName || ""
  }, toggleClearButtonVisibility);
  renderTaskScheduleGroupOptions(refs, state.tasksCache, {
    optionTestId: "subsection-task-schedule-group-option"
  });
}
