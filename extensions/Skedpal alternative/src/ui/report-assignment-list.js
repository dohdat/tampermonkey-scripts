import { PRIORITY_MAX, PRIORITY_MIN } from "../constants.js";
import { REPORT_PRIORITY_RGB_VAR_BY_VALUE } from "./constants.js";
import { formatDurationLong } from "./duration-utils.js";
import { getPriorityLabel } from "./tasks/task-priority-dropdown.js";

export function buildReportAssignmentPanel(testId, title, description) {
  const panel = document.createElement("section");
  panel.setAttribute("data-test-skedpal", `${testId}-card`);
  panel.setAttribute("aria-labelledby", `${testId}-title`);

  const header = document.createElement("header");
  header.className = "workspace-panel-heading report-assignment-heading";
  header.setAttribute("data-test-skedpal", `${testId}-heading`);
  const heading = document.createElement("h2");
  heading.id = `${testId}-title`;
  heading.className = "settings-panel-title";
  heading.setAttribute("data-test-skedpal", `${testId}-title`);
  heading.textContent = title;
  const subtitle = document.createElement("p");
  subtitle.className = "settings-panel-description";
  subtitle.setAttribute("data-test-skedpal", `${testId}-subtitle`);
  subtitle.textContent = description;
  header.appendChild(heading);
  header.appendChild(subtitle);
  panel.appendChild(header);
  return panel;
}

export function buildReportAssignmentMeta(row, testId) {
  const meta = document.createElement("div");
  meta.className = "settings-list-meta report-assignment-meta";
  meta.setAttribute("data-test-skedpal", `${testId}-meta`);
  const count = document.createElement("span");
  count.setAttribute("data-test-skedpal", `${testId}-count`);
  count.textContent = `${row.taskCount} ${row.taskCount === 1 ? "task" : "tasks"}`;
  const duration = document.createElement("span");
  duration.className = "report-assignment-duration";
  duration.setAttribute("data-test-skedpal", `${testId}-duration`);
  duration.textContent = formatDurationLong(row.totalDurationMin || 0);
  meta.appendChild(count);
  meta.appendChild(duration);
  return meta;
}

export function buildReportAssignmentTask(task, testId) {
  const rawPriority = Number(task.priority) || 0;
  const priority = Math.min(PRIORITY_MAX, Math.max(PRIORITY_MIN, rawPriority));
  const priorityRgb = REPORT_PRIORITY_RGB_VAR_BY_VALUE[priority] || "--color-slate-400-rgb";
  const button = document.createElement("button");
  button.type = "button";
  button.className = "report-assignment-task";
  button.setAttribute("data-test-skedpal", testId);
  button.dataset.priority = String(rawPriority);
  button.setAttribute("aria-label", `${task.title} - Priority: ${getPriorityLabel(priority)} - Open task in Tasks view`);

  const dot = document.createElement("span");
  dot.className = "report-schedule-priority";
  dot.setAttribute("data-test-skedpal", `${testId}-priority`);
  dot.setAttribute("aria-hidden", "true");
  dot.style.backgroundColor = `rgb(var(${priorityRgb}))`;
  const label = document.createElement("span");
  label.className = "report-assignment-task-label";
  label.setAttribute("data-test-skedpal", `${testId}-label`);
  label.textContent = task.title;
  button.appendChild(dot);
  button.appendChild(label);
  return button;
}
