import { REPORT_SECTION_TASK_BATCHES } from "./constants.js";
import { state } from "./state/page-state.js";
import { hasTaskTimeMapOverride } from "./tasks/task-timemap-overrides-state.js";

function runClose(options = {}) {
  if (typeof options.onClose === "function") {
    options.onClose();
  }
}

function openTaskDetails(taskId, options = {}) {
  if (!options.openDetails || !taskId) {return;}
  state.expandedTaskDetails = new Set([taskId]);
}

export async function zoomFromCalendarEventModal(sectionId, subsectionId, type, options = {}) {
  if (!sectionId) {return;}
  if (typeof window !== "undefined" && typeof window.__skedpalZoomFromModal === "function") {
    window.__skedpalZoomFromModal({
      type,
      sectionId,
      subsectionId: subsectionId || ""
    });
    runClose(options);
    return;
  }
  const { navigateToZoomFilter } = await import("./navigation.js");
  if (type === "subsection") {
    navigateToZoomFilter({
      type: "subsection",
      sectionId,
      subsectionId: subsectionId || ""
    });
  } else {
    navigateToZoomFilter({ type: "section", sectionId });
  }
  runClose(options);
}

export async function zoomTaskFromCalendarEventModal(task, options = {}) {
  if (!task) {return;}
  openTaskDetails(task.id, options);
  const payload = {
    type: "task",
    taskId: task.id,
    sectionId: task.section || "",
    subsectionId: task.subsection || ""
  };
  if (typeof window !== "undefined" && typeof window.__skedpalZoomFromModal === "function") {
    window.__skedpalZoomFromModal(payload);
    runClose(options);
    return;
  }
  const { navigateToZoomFilter } = await import("./navigation.js");
  navigateToZoomFilter(payload);
  runClose(options);
}

export async function openTimeMapEditFromCalendarEventModal(timeMapId, options = {}) {
  if (!timeMapId) {return;}
  const { openTimeMapEditById } = await import("./time-maps.js");
  runClose(options);
  await openTimeMapEditById(timeMapId, state.tasksTimeMapsCache || [], { openInPlace: true });
}

export async function openTaskTimeMapOverrideFromCalendarEventModal(taskId, timeMapId, options = {}) {
  if (!taskId || !timeMapId) {return;}
  if (
    typeof window !== "undefined" &&
    typeof window.__skedpalOpenTaskTimeMapOverrideFromModal === "function"
  ) {
    runClose(options);
    await window.__skedpalOpenTaskTimeMapOverrideFromModal({ taskId, timeMapId });
    return;
  }
  const { openTaskRecordTimeMapOverrideModal } = await import("./tasks/task-timemap-overrides.js");
  const task = (state.tasksCache || []).find((entry) => entry?.id === taskId) || null;
  runClose(options);
  openTaskRecordTimeMapOverrideModal(task, timeMapId);
}

export async function openCalendarEventTimeMapFromCalendarEventModal(task, timeMapId, options = {}) {
  if (!timeMapId) {return;}
  if (hasTaskTimeMapOverride(task?.timeMapOverrides, timeMapId)) {
    await openTaskTimeMapOverrideFromCalendarEventModal(task.id, timeMapId, options);
    return;
  }
  await openTimeMapEditFromCalendarEventModal(timeMapId, options);
}

export async function openTaskBatchesReportFromCalendarEventModal(options = {}) {
  const { setActiveReportSection } = await import("./report.js");
  const { switchView } = await import("./navigation.js");
  setActiveReportSection(REPORT_SECTION_TASK_BATCHES);
  switchView("report", { focusCalendar: false });
  runClose(options);
}
