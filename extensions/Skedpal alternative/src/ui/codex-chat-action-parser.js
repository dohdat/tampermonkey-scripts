import {
  CODEX_CHATBOT_ACTIONS_CLOSE_TAG,
  CODEX_CHATBOT_ACTIONS_OPEN_TAG,
  FIVE,
  SIX,
  TASK_FIELD_LABELS
} from "./constants.js";

function normalizeParsedActions(actions) {
  if (!Array.isArray(actions)) {return [];}
  return actions.filter((action) => action && typeof action === "object");
}

export function parseCodexChatActions(text = "") {
  const raw = String(text || "");
  const openIndex = raw.indexOf(CODEX_CHATBOT_ACTIONS_OPEN_TAG);
  const closeIndex = raw.indexOf(CODEX_CHATBOT_ACTIONS_CLOSE_TAG);
  if (openIndex < 0 || closeIndex <= openIndex) {
    return { reply: raw.trim(), actions: [] };
  }
  const before = raw.slice(0, openIndex);
  const actionText = raw.slice(openIndex + CODEX_CHATBOT_ACTIONS_OPEN_TAG.length, closeIndex);
  const after = raw.slice(closeIndex + CODEX_CHATBOT_ACTIONS_CLOSE_TAG.length);
  let parsed = [];
  try {
    const json = JSON.parse(actionText.trim());
    parsed = Array.isArray(json) ? json : json?.actions;
  } catch {
    parsed = [];
  }
  return {
    reply: `${before}${after}`.trim(),
    actions: normalizeParsedActions(parsed)
  };
}

export function formatCodexActionSummary(summary = {}) {
  const applied = summary.applied || [];
  const skipped = summary.skipped || [];
  const lines = [];
  if (applied.length) {
    lines.push(`Applied: ${applied.join(" ")}`);
  }
  if (skipped.length) {
    lines.push(`Skipped: ${skipped.join(" ")}`);
  }
  return lines.join("\n");
}

function cleanPreviewValue(value) {
  return String(value ?? "").trim();
}

function firstPreviewValue(...values) {
  return cleanPreviewValue(values.find((value) => cleanPreviewValue(value)));
}

function previewActionType(action = {}) {
  return cleanPreviewValue(action.type || action.action || action.kind).toLowerCase();
}

function firstActionValue(action = {}, keys = []) {
  return keys.map((key) => action[key]).find((value) => value !== undefined);
}

function formatStructuredRepeat(repeat = {}) {
  const unit = firstPreviewValue(repeat.unit, repeat.frequency, repeat.type, "custom");
  const interval = Number(firstActionValue(repeat, ["interval", "every"]) || 1);
  const intervalText = Number.isFinite(interval) && interval > 1 ? `every ${interval} ${unit}s` : unit;
  const daysValue = firstActionValue(repeat, ["weeklyDays", "daysOfWeek", "days"]);
  const days = Array.isArray(daysValue) ? ` on ${daysValue.join(", ")}` : "";
  return `${intervalText}${days}`;
}

function previewRepeatValue(repeat) {
  if (repeat === undefined) {return "not specified";}
  if (repeat === null || repeat === false) {return "none";}
  if (repeat?.type === "none" || repeat?.unit === "none") {return "none";}
  if (typeof repeat === "string") {return cleanPreviewValue(repeat) || "not specified";}
  if (typeof repeat !== "object") {return cleanPreviewValue(repeat) || "not specified";}
  return formatStructuredRepeat(repeat);
}

function previewRepeat(action = {}) {
  return previewRepeatValue(firstActionValue(action, [
    "repeat",
    "repeatText",
    "repeat_text",
    "repeatRule",
    "repeat_rule",
    "recurrence",
    "recurrenceText",
    "recurrence_text"
  ]));
}

function previewTaskTarget(action = {}) {
  return firstPreviewValue(action.title, action.taskTitle, action.task_title, action.taskId, action.task_id, action.id, "matching task");
}

function getTaskActionId(action = {}) {
  return firstPreviewValue(action.taskId, action.task_id, action.id);
}

function normalizeCompareValue(value) {
  return cleanPreviewValue(value).toLowerCase();
}

function isSamePreviewValue(before, after) {
  return normalizeCompareValue(before) === normalizeCompareValue(after);
}

function buildSectionNameById(settings = {}) {
  return new Map((settings.sections || []).filter((section) => section?.id).map((section) => [section.id, section.name || section.id]));
}

function buildSubsectionNameById(settings = {}) {
  const names = new Map();
  Object.values(settings.subsections || {}).forEach((subsections) => {
    (subsections || []).forEach((subsection) => {
      if (subsection?.id) {
        names.set(subsection.id, subsection.name || subsection.id);
      }
    });
  });
  return names;
}

function findPreviewTask(action = {}, tasks = []) {
  const id = getTaskActionId(action);
  const normalizedTitle = normalizeCompareValue(action.taskTitle || action.task_title || action.title);
  const activeTasks = (Array.isArray(tasks) ? tasks : []).filter((task) => task && !task.completed && !task.deleted && !task.isDeleted);
  if (id) {
    return activeTasks.find((task) => task.id === id) || null;
  }
  if (!normalizedTitle) {return null;}
  const matches = activeTasks.filter((task) => normalizeCompareValue(task.title) === normalizedTitle);
  return matches.length === 1 ? matches[0] : null;
}

function formatSectionPath(sectionId, subsectionId, settings = {}) {
  const sectionNames = buildSectionNameById(settings);
  const subsectionNames = buildSubsectionNameById(settings);
  return [sectionNames.get(sectionId) || sectionId, subsectionNames.get(subsectionId) || subsectionId]
    .filter(Boolean)
    .join(" / ") || "none";
}

function formatPriorityPreview(value) {
  const priority = Number(value);
  if (!Number.isFinite(priority)) {return cleanPreviewValue(value) || "unset";}
  return priority >= 1 && priority <= FIVE ? `P${SIX - priority}` : String(priority);
}

function formatDurationPreview(value) {
  const duration = Number(value);
  if (!Number.isFinite(duration)) {return cleanPreviewValue(value) || "unset";}
  return `${duration} min`;
}

function formatDatePreview(value) {
  return cleanPreviewValue(value) || "none";
}

function appendChangeLine(lines, label, before, after) {
  const beforeText = cleanPreviewValue(before) || "none";
  const afterText = cleanPreviewValue(after) || "none";
  if (isSamePreviewValue(beforeText, afterText)) {
    lines.push(`  - ${label}: ${beforeText} -> ${afterText} (same)`);
    return;
  }
  lines.push(`  - **${label}:** ${beforeText} -> **${afterText}** **CHANGE**`);
}

function hasActionField(action = {}, keys = []) {
  return firstActionValue(action, keys) !== undefined;
}

function appendTaskUpdateChangeLines(lines, action, task, settings) {
  if (hasActionField(action, ["repeat", "repeatText", "repeat_text", "repeatRule", "repeat_rule", "recurrence", "recurrenceText", "recurrence_text"])) {
    appendChangeLine(lines, TASK_FIELD_LABELS.repeat, previewRepeatValue(task?.repeat), previewRepeat(action));
  }
  if (hasActionField(action, ["sectionId", "section_id", "sectionName", "section", "subsectionId", "subsection_id", "subsectionName", "subsection"])) {
    appendChangeLine(
      lines,
      "Location",
      formatSectionPath(task?.section, task?.subsection, settings),
      firstPreviewValue(action.sectionName, action.section, action.sectionId, action.section_id, task?.section) +
        (firstPreviewValue(action.subsectionName, action.subsection, action.subsectionId, action.subsection_id) ? ` / ${firstPreviewValue(action.subsectionName, action.subsection, action.subsectionId, action.subsection_id)}` : "")
    );
  }
  if (hasActionField(action, ["durationMin", "durationMinutes", "duration_min"])) {
    appendChangeLine(lines, "Duration", formatDurationPreview(task?.durationMin), formatDurationPreview(firstActionValue(action, ["durationMin", "durationMinutes", "duration_min"])));
  }
  if (hasActionField(action, ["priority"])) {
    appendChangeLine(lines, "Priority", formatPriorityPreview(task?.priority), formatPriorityPreview(action.priority));
  }
  if (hasActionField(action, ["deadline"])) {
    appendChangeLine(lines, TASK_FIELD_LABELS.deadline, formatDatePreview(task?.deadline), formatDatePreview(action.deadline));
  }
  if (hasActionField(action, ["startFrom", "start_from"])) {
    appendChangeLine(lines, TASK_FIELD_LABELS.startFrom, formatDatePreview(task?.startFrom), formatDatePreview(firstActionValue(action, ["startFrom", "start_from"])));
  }
}

function previewSectionTarget(action = {}) {
  return firstPreviewValue(action.name, action.sectionName, action.section_name, action.section, action.sectionId, action.section_id, "matching section");
}

function previewSubsectionTarget(action = {}) {
  return firstPreviewValue(action.name, action.subsectionName, action.subsection_name, action.subsection, action.subsectionId, action.subsection_id, "matching subsection");
}

function appendPreviewDetail(details, label, ...values) {
  const value = firstPreviewValue(...values);
  if (value) {
    details.push(`${label}: ${value}`);
  }
}

function appendTaskPreviewDetails(details, action = {}) {
  appendPreviewDetail(details, "section", action.sectionName, action.section, action.sectionId, action.section_id);
  appendPreviewDetail(details, "subsection", action.subsectionName, action.subsection, action.subsectionId, action.subsection_id);
  appendPreviewDetail(details, "priority", action.priority);
  appendPreviewDetail(details, "duration", action.durationMin, action.durationMinutes, action.duration_min);
  appendPreviewDetail(details, "min block", action.minBlockMin, action.minBlockMinutes, action.min_block_min);
  appendPreviewDetail(details, "deadline", action.deadline);
  appendPreviewDetail(details, "start from", action.startFrom, action.start_from);
  details.push(`repeat: ${previewRepeat(action)}`);
}

function formatTaskActionPreview(action, verb) {
  const details = [];
  appendTaskPreviewDetails(details, action);
  return `${verb} task "${previewTaskTarget(action)}"; ${details.join("; ")}.`;
}

function formatSectionActionPreview(action, verb) {
  const details = [];
  appendPreviewDetail(details, "new name", action.newName, action.new_name);
  appendPreviewDetail(details, "favorite", typeof action.favorite === "boolean" ? String(action.favorite) : "");
  return `${verb} section "${previewSectionTarget(action)}"${details.length ? `; ${details.join("; ")}` : ""}.`;
}

function formatSubsectionActionPreview(action, verb) {
  const details = [];
  appendPreviewDetail(details, "section", action.sectionName, action.section, action.sectionId, action.section_id);
  appendPreviewDetail(details, "parent", action.parentSubsectionName, action.parentSubsection, action.parentSubsectionId, action.parent_subsection_id);
  appendPreviewDetail(details, "new name", action.newName, action.new_name);
  appendPreviewDetail(details, "favorite", typeof action.favorite === "boolean" ? String(action.favorite) : "");
  return `${verb} subsection "${previewSubsectionTarget(action)}"${details.length ? `; ${details.join("; ")}` : ""}.`;
}

const ACTION_PREVIEW_FORMATTER_BY_TYPE = Object.freeze({
  create_task: (action) => formatTaskActionPreview(action, "Create"),
  update_task: (action) => formatTaskActionPreview(action, "Update"),
  delete_task: (action) => `Delete task "${previewTaskTarget(action)}".`,
  create_section: (action) => formatSectionActionPreview(action, "Create"),
  update_section: (action) => formatSectionActionPreview(action, "Update"),
  delete_section: (action) => `Delete section "${previewSectionTarget(action)}".`,
  create_subsection: (action) => formatSubsectionActionPreview(action, "Create"),
  update_subsection: (action) => formatSubsectionActionPreview(action, "Update"),
  delete_subsection: (action) => `Delete subsection "${previewSubsectionTarget(action)}".`
});

function formatTaskUpdatePreview(action = {}, context = {}) {
  const task = findPreviewTask(action, context.tasks);
  const target = task?.title || previewTaskTarget(action);
  const lines = [`CHANGE: Task "${target}"`];
  appendTaskUpdateChangeLines(lines, action, task, context.settings || {});
  if (lines.length === 1) {
    lines.push(`  - ${formatTaskActionPreview(action, "Update").replace(/^Update task /, "Update fields on task ")}`);
  }
  return lines.join("\n");
}

function formatOneActionPreview(action = {}, context = {}) {
  const type = previewActionType(action);
  if (type === "update_task") {return formatTaskUpdatePreview(action, context);}
  const formatter = ACTION_PREVIEW_FORMATTER_BY_TYPE[type];
  return formatter ? formatter(action) : `Unsupported action "${type || "unknown"}".`;
}

export function formatCodexActionConfirmation(actions = [], context = {}) {
  const normalized = normalizeParsedActions(actions);
  if (!normalized.length) {return "";}
  return [
    "**Nothing has changed yet.** Review the proposed change:",
    ...normalized.map((action) => formatOneActionPreview(action, context)),
    "Press Confirm to apply this. Press Cancel to leave tasks unchanged."
  ].join("\n");
}
