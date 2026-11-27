import { TASK_ZONE_CLASS } from "../constants.js";
import { state } from "../state/page-state.js";
import { renderTaskCard } from "./task-card.js";
import { renderTaskCards } from "./task-cards-render.js";
import { buildAddTaskRow } from "./task-add-row.js";

function buildZoomZoneMeta(zoomMeta) {
  return {
    sectionId: zoomMeta?.sectionId || "",
    subsectionId: zoomMeta?.subsectionId || "",
    parentId: zoomMeta?.parentId || ""
  };
}

function buildZoomParentAnchor(parentTask, context) {
  const anchor = document.createElement("div");
  anchor.className = "space-y-2";
  anchor.dataset.zoomParentAnchor = "true";
  anchor.setAttribute("data-test-skedpal", "task-zoom-parent-anchor");
  anchor.appendChild(renderTaskCard(parentTask, {
    ...context,
    suppressZoomTaskHandleIds: new Set([parentTask.id])
  }));
  return anchor;
}

export function buildZoomTaskZone(
  filteredTasks,
  context,
  renderToken,
  zoomMeta,
  shouldCancel
) {
  const zone = document.createElement("div");
  zone.className = "space-y-2";
  zone.classList.add(TASK_ZONE_CLASS);
  zone.setAttribute("data-test-skedpal", "task-zoom-zone");
  const meta = buildZoomZoneMeta(zoomMeta);
  const parentTask = meta.parentId
    ? filteredTasks.find((task) => task?.id === meta.parentId) || null
    : null;
  const sortableTasks = parentTask
    ? filteredTasks.filter((task) => task?.id !== parentTask.id)
    : filteredTasks;
  zone.dataset.dropSection = meta.sectionId;
  zone.dataset.dropSubsection = meta.subsectionId;
  zone.dataset.dropParent = meta.parentId;
  renderTaskCards(zone, sortableTasks, context, {
    renderToken,
    batchSize: 30,
    shouldCancel: typeof shouldCancel === "function" ? shouldCancel : null
  });
  if (state.zoomFilter) {
    zone.appendChild(
      buildAddTaskRow({
        sectionId: meta.sectionId,
        subsectionId: meta.subsectionId,
        parentId: meta.parentId
      })
    );
  }
  if (!parentTask) {return zone;}
  const container = document.createElement("div");
  container.className = "space-y-2";
  container.setAttribute("data-test-skedpal", "task-zoom-container");
  container.appendChild(buildZoomParentAnchor(parentTask, context));
  container.appendChild(zone);
  return container;
}
