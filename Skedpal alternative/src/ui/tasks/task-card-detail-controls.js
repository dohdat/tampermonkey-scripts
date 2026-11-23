import { closeIconSvg } from "../constants.js";
import { buildIconButton } from "../icon-button.js";

export function buildTaskDetailClearButton(label, testId) {
  return buildIconButton({
    label,
    testId,
    iconSvg: closeIconSvg,
    className: "task-detail-clear-btn",
    iconTestId: `${testId}-icon`,
    labelTestId: `${testId}-label`
  });
}

export function buildTaskDetailSelect(className, testId) {
  const select = document.createElement("select");
  select.className = `task-detail-select ${className}`;
  select.setAttribute("data-test-skedpal", testId);

  const button = document.createElement("button");
  button.type = "button";
  button.setAttribute("data-test-skedpal", `${testId}-trigger`);
  const label = document.createElement("selectedcontent");
  label.setAttribute("data-test-skedpal", `${testId}-label`);
  button.appendChild(label);
  select.appendChild(button);
  return select;
}
