import {
  dayOptions,
  editIconSvg,
  removeIconSvg,
  TIME_MAP_RULE_FALLBACK_SUFFIX
} from "./constants.js";
import { TIME_MAP_RULE_MODE_FALLBACK } from "../constants.js";
import { buildIconButton } from "./icon-button.js";
import { themeColors } from "./theme.js";

function buildRulesText(timeMap) {
  return timeMap.rules
    ?.map(
      (rule) =>
        `${dayOptions.find((day) => day.value === Number(rule.day))?.label || rule.day}: ${rule.startTime} - ${rule.endTime}${rule?.mode === TIME_MAP_RULE_MODE_FALLBACK ? TIME_MAP_RULE_FALLBACK_SUFFIX : ""}`
    )
    .join("; ") || "";
}

function buildTimeMapTitleBlock(timeMap, taskCount, isDefault) {
  const titleBlock = document.createElement("div");
  titleBlock.className = "min-w-0";
  titleBlock.setAttribute("data-test-skedpal", "timemap-title-block");

  const titleRow = document.createElement("div");
  titleRow.className = "flex flex-wrap items-center gap-1.5";
  titleRow.setAttribute("data-test-skedpal", "timemap-title-row");

  const name = document.createElement("span");
  name.className = "truncate text-sm font-semibold text-slate-100";
  name.textContent = timeMap.name;
  name.setAttribute("data-test-skedpal", "timemap-name");
  name.title = timeMap.name || "Untitled TimeMap";
  titleRow.appendChild(name);

  if (isDefault) {
    const defaultBadge = document.createElement("span");
    defaultBadge.className =
      "rounded-full border-lime-400/60 bg-lime-400/10 px-2 py-0.5 text-[10px] font-semibold text-lime-300";
    defaultBadge.textContent = "Default";
    defaultBadge.setAttribute("data-test-skedpal", "timemap-default");
    titleRow.appendChild(defaultBadge);
  }

  const taskCountBadge = document.createElement("span");
  taskCountBadge.className =
    "rounded-full border-slate-700 bg-slate-800/70 px-2 py-0.5 text-[10px] font-semibold text-slate-200";
  taskCountBadge.textContent = String(taskCount);
  taskCountBadge.setAttribute("data-test-skedpal", "timemap-task-count");
  titleRow.appendChild(taskCountBadge);

  titleBlock.appendChild(titleRow);
  return titleBlock;
}

function buildTimeMapActions(timeMap, editButtonStyle) {
  const actions = document.createElement("div");
  actions.className = "flex shrink-0 items-center gap-1";
  actions.setAttribute("data-test-skedpal", "timemap-actions");

  const editBtn = buildIconButton({
    label: "Edit TimeMap",
    iconSvg: editIconSvg,
    className: "title-icon-btn timemap-edit-btn",
    dataset: { edit: timeMap.id },
    testId: "timemap-edit",
    iconTestId: "timemap-edit-icon",
    labelTestId: "timemap-edit-label"
  });
  editBtn.style.background = editButtonStyle.background;
  editBtn.style.borderColor = editButtonStyle.borderColor;
  editBtn.style.color = editButtonStyle.color;

  const deleteBtn = buildIconButton({
    label: "Delete TimeMap",
    iconSvg: removeIconSvg,
    className: "title-icon-btn",
    dataset: { delete: timeMap.id },
    testId: "timemap-delete",
    iconTestId: "timemap-delete-icon",
    labelTestId: "timemap-delete-label"
  });
  if (deleteBtn.style) {
    deleteBtn.style.borderColor = themeColors.orange500;
    deleteBtn.style.color = themeColors.orange500;
  }

  actions.appendChild(editBtn);
  actions.appendChild(deleteBtn);
  return actions;
}

export function buildTimeMapCard(timeMap, { taskCount = 0, isDefault = false } = {}) {
  const editButtonStyle = {
    background: timeMap.color || "transparent",
    borderColor: timeMap.color || themeColors.slate500,
    color: timeMap.color ? themeColors.slate800 : themeColors.slate100
  };
  const card = document.createElement("div");
  card.className = "rounded-xl border-slate-800 bg-slate-900/60 px-3 py-2 shadow";
  card.setAttribute("data-test-skedpal", "timemap-card");
  if (timeMap.color) {
    card.style.borderColor = timeMap.color;
    card.style.backgroundColor = `${timeMap.color}1a`;
  }

  const header = document.createElement("div");
  header.className = "flex items-start justify-between gap-3";
  header.setAttribute("data-test-skedpal", "timemap-card-header");
  header.appendChild(buildTimeMapTitleBlock(timeMap, taskCount, isDefault));
  header.appendChild(buildTimeMapActions(timeMap, editButtonStyle));
  card.appendChild(header);

  const rules = document.createElement("div");
  rules.className = "mt-1 truncate text-[11px] text-slate-400";
  rules.textContent = buildRulesText(timeMap) || "No time ranges yet.";
  rules.setAttribute("data-test-skedpal", "timemap-rules");
  rules.title = rules.textContent;
  card.appendChild(rules);

  return card;
}
