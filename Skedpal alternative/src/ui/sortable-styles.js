import {
  TASK_DRAG_HIDDEN_CLASS,
  TASK_SELECTED_CLASS,
  TASK_SORTABLE_STYLE_ID
} from "./constants.js";

export function ensureSortableStyles() {
  if (document.getElementById(TASK_SORTABLE_STYLE_ID)) {return;}
  const style = document.createElement("style");
  style.id = TASK_SORTABLE_STYLE_ID;
  style.setAttribute("data-test-skedpal", "task-sortable-styles");
  style.textContent = `
.sortable-ghost { opacity: 0.6; }
.sortable-drag { opacity: 0.8; }
.task-card-shell:focus,
.task-card-shell:focus-visible {
  outline: none;
}
.task-card-shell.${TASK_SELECTED_CLASS} {
  border-radius: var(--radius-ui-sm);
  box-shadow: none;
}
.task-card-shell.${TASK_SELECTED_CLASS} > [data-test-skedpal="task-card-surface"] {
  border-radius: var(--radius-ui-sm);
  box-shadow: 0 0 0 1px rgba(var(--color-lime-400-rgb), 0.6), 0 0 0 3px rgba(var(--color-lime-400-rgb), 0.35);
}
.task-card-shell:has(.task-title-row--editing).${TASK_SELECTED_CLASS} > [data-test-skedpal="task-card-surface"] {
  box-shadow: none;
}
.sortable-chosen {
  border-radius: var(--radius-ui-sm);
  box-shadow: 0 0 0 2px rgba(74, 222, 128, 0.7), 0 10px 25px rgba(74, 222, 128, 0.45);
}
.${TASK_DRAG_HIDDEN_CLASS} { display: none !important; }
`;
  document.head.appendChild(style);
}
