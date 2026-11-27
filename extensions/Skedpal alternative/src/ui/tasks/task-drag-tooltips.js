import { hideActiveTooltip } from "../tooltip.js";

let taskDragTooltipRestores = [];

function getTaskDragTooltipNodes(event) {
  const items = Array.isArray(event?.items) && event.items.length ? event.items : [];
  return [...new Set([event?.item, ...items].filter(Boolean))];
}

export function restoreTaskDragTooltips() {
  taskDragTooltipRestores.forEach((restore) => restore());
  taskDragTooltipRestores = [];
}

export function suppressTaskDragTooltips(event) {
  restoreTaskDragTooltips();
  const nodes = getTaskDragTooltipNodes(event);
  nodes.forEach((node) => {
    if (!node || typeof node.getAttribute !== "function") {return;}
    const previousIgnore = node.getAttribute("data-skedpal-tooltip-ignore");
    node.setAttribute("data-skedpal-tooltip-ignore", "true");
    taskDragTooltipRestores.push(() => {
      if (previousIgnore === null) {
        node.removeAttribute?.("data-skedpal-tooltip-ignore");
        return;
      }
      node.setAttribute("data-skedpal-tooltip-ignore", previousIgnore);
    });
  });
  if (nodes.length) {
    hideActiveTooltip();
  }
}
