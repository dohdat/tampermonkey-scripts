import { dayOptions, duplicateIconSvg, plusIconSvg } from "./constants.js";
import { createTimeline } from "./time-map-timeline.js";

function createInlineActionButton({ actionName, label, iconSvg, testId }) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "timemap-day-inline-action";
  button.title = label;
  button.setAttribute("aria-label", label);
  button.setAttribute("data-test-skedpal", testId || `timemap-day-${actionName}`);
  button.setAttribute(`data-day-${actionName}`, "true");

  const icon = document.createElement("span");
  icon.className = "pointer-events-none timemap-day-inline-action__icon";
  icon.setAttribute("data-test-skedpal", `timemap-day-${actionName}-icon`);
  icon.innerHTML = iconSvg;

  const text = document.createElement("span");
  text.textContent = label;
  text.setAttribute("data-test-skedpal", `timemap-day-${actionName}-label`);

  button.appendChild(icon);
  button.appendChild(text);
  return button;
}

function createDayLabel(day) {
  const label = document.createElement("span");
  label.className = "timemap-day-label";
  label.textContent = dayOptions.find((opt) => opt.value === Number(day))?.label || String(day);
  label.setAttribute("data-test-skedpal", "timemap-day-label");
  return label;
}

function createDayActions(day) {
  const actions = document.createElement("div");
  actions.className = "timemap-day-footer";
  actions.setAttribute("data-test-skedpal", "timemap-day-actions");

  const addBlockBtn = createInlineActionButton({
    actionName: "block-add",
    label: "Add time range",
    iconSvg: plusIconSvg,
    testId: "timemap-block-add"
  });
  addBlockBtn.dataset.day = String(day);
  addBlockBtn.setAttribute("data-block-add", "true");

  const duplicateDayBtn = createInlineActionButton({
    actionName: "duplicate",
    label: "Duplicate to all",
    iconSvg: duplicateIconSvg
  });

  actions.appendChild(addBlockBtn);
  actions.appendChild(duplicateDayBtn);
  return actions;
}

function createDayBody(day, blocks) {
  const body = document.createElement("div");
  body.className = "timemap-day-body";
  body.setAttribute("data-test-skedpal", "timemap-day-body");
  body.appendChild(createTimeline(day, blocks));
  body.appendChild(createDayActions(day));
  return body;
}

function createDayLayout(day, blocks) {
  const layout = document.createElement("div");
  layout.className = "timemap-day-layout";
  layout.setAttribute("data-test-skedpal", "timemap-day-header");
  const label = createDayLabel(day);
  const body = createDayBody(day, blocks);
  layout.appendChild(label);
  layout.appendChild(body);
  return layout;
}

export function createTimeMapDayRow(day, blocks = []) {
  const row = document.createElement("div");
  row.dataset.dayRow = String(day);
  row.className = "timemap-day-row";
  row.setAttribute("data-test-skedpal", "timemap-day-row");
  row.appendChild(createDayLayout(day, blocks));
  return row;
}
