import {
  dayOptions,
  editIconSvg,
  removeIconSvg,
  TIME_MAP_RULE_FALLBACK_SUFFIX
} from "./constants.js";
import { TIME_MAP_RULE_MODE_FALLBACK } from "../constants.js";
import { getWeekdayOffsetFromWeekStart } from "../core/scheduler/date-utils.js";
import { buildIconButton } from "./icon-button.js";

function formatRuleDays(days) {
  const week = [...dayOptions.slice(1), dayOptions[0]];
  const labels = [];
  let start = 0;
  while (start < week.length) {
    if (!days.has(week[start].value)) {
      start += 1;
      continue;
    }
    let end = start;
    while (end + 1 < week.length && days.has(week[end + 1].value)) {
      end += 1;
    }
    labels.push(start === end ? week[start].label : `${week[start].label}–${week[end].label}`);
    start = end + 1;
  }
  if (days.size === week.length && labels.length === 1) {
    return "Every day";
  }
  for (const day of days) {
    if (!dayOptions.some((option) => option.value === day)) {
      labels.push(String(day));
    }
  }
  return labels.join(", ");
}

function buildRulesText(timeMap) {
  const rules = [...(timeMap.rules || [])].sort(
    (a, b) => getWeekdayOffsetFromWeekStart(a.day) - getWeekdayOffsetFromWeekStart(b.day)
  );
  const daysByRange = new Map();
  for (const rule of rules) {
    const suffix = rule.mode === TIME_MAP_RULE_MODE_FALLBACK ? TIME_MAP_RULE_FALLBACK_SUFFIX : "";
    const range = `${rule.startTime}–${rule.endTime}${suffix}`;
    if (!daysByRange.has(range)) {
      daysByRange.set(range, new Set());
    }
    daysByRange.get(range).add(Number(rule.day));
  }
  return [...daysByRange].map(([range, days]) => `${formatRuleDays(days)} ${range}`).join(" · ");
}

function buildTimeMapTitleBlock(timeMap, isDefault) {
  const titleBlock = document.createElement("div");
  titleBlock.className = "timemap-row__details";
  titleBlock.setAttribute("data-test-skedpal", "timemap-title-block");

  const swatch = document.createElement("span");
  swatch.className = "timemap-row__swatch";
  swatch.style.backgroundColor = timeMap.color || "";
  swatch.setAttribute("aria-hidden", "true");
  swatch.setAttribute("data-test-skedpal", "timemap-row-swatch");
  titleBlock.appendChild(swatch);

  const titleRow = document.createElement("div");
  titleRow.className = "timemap-row__title";
  titleRow.setAttribute("data-test-skedpal", "timemap-title-row");

  const name = document.createElement("span");
  name.className = "settings-list-name truncate";
  name.textContent = timeMap.name || "Untitled TimeMap";
  name.setAttribute("data-test-skedpal", "timemap-name");
  name.setAttribute("data-skedpal-tooltip", name.textContent);
  name.setAttribute("data-skedpal-tooltip-overflow-target", "self");
  titleRow.appendChild(name);

  if (isDefault) {
    const defaultBadge = document.createElement("span");
    defaultBadge.className = "settings-list-meta";
    defaultBadge.textContent = "Default";
    defaultBadge.setAttribute("data-test-skedpal", "timemap-default");
    titleRow.appendChild(defaultBadge);
  }

  if (timeMap.skipHolidays) {
    const holidayBadge = document.createElement("span");
    holidayBadge.className = "settings-list-meta";
    holidayBadge.textContent = "Skips holidays";
    holidayBadge.setAttribute("data-test-skedpal", "timemap-skip-holidays-badge");
    titleRow.appendChild(holidayBadge);
  }

  titleBlock.appendChild(titleRow);

  const rules = document.createElement("div");
  rules.className = "settings-list-meta timemap-row__rules truncate";
  rules.textContent = buildRulesText(timeMap) || "No time ranges yet.";
  rules.setAttribute("data-test-skedpal", "timemap-rules");
  rules.setAttribute("data-skedpal-tooltip", rules.textContent);
  rules.setAttribute("data-skedpal-tooltip-overflow-target", "self");
  titleBlock.appendChild(rules);
  return titleBlock;
}

function appendTimeMapActions(row, timeMap) {

  const editBtn = buildIconButton({
    label: "Edit TimeMap",
    iconSvg: editIconSvg,
    className: "settings-list-action",
    dataset: { edit: timeMap.id },
    testId: "timemap-edit",
    iconTestId: "timemap-edit-icon",
    labelTestId: "timemap-edit-label"
  });

  const deleteBtn = buildIconButton({
    label: "Delete TimeMap",
    iconSvg: removeIconSvg,
    className: "settings-list-action settings-list-action--danger",
    dataset: { delete: timeMap.id },
    testId: "timemap-delete",
    iconTestId: "timemap-delete-icon",
    labelTestId: "timemap-delete-label"
  });

  row.appendChild(editBtn);
  row.appendChild(deleteBtn);
}

export function buildTimeMapCard(timeMap, { taskCount = 0, isDefault = false } = {}) {
  const row = document.createElement("li");
  row.className = "settings-list-row timemap-row";
  row.setAttribute("data-test-skedpal", "timemap-card");
  row.appendChild(buildTimeMapTitleBlock(timeMap, isDefault));

  const count = document.createElement("span");
  count.className = "settings-list-meta whitespace-nowrap";
  count.textContent = `${taskCount} task${taskCount === 1 ? "" : "s"}`;
  count.setAttribute("data-test-skedpal", "timemap-task-count");
  row.appendChild(count);

  appendTimeMapActions(row, timeMap);
  return row;
}
