import { ADD_TASK_BUTTON_TEST_ID, ADD_TASK_GRAMMAR_BUTTON_TEST_ID, ADD_TASK_GRAMMAR_DEFAULT_LABEL, ADD_TASK_GRAMMAR_WRAP_TEST_ID, ADD_TASK_INPUT_TEST_ID, ADD_TASK_ROW_TEST_ID, DEFAULT_TASK_DURATION_MIN, DEFAULT_TASK_MIN_BLOCK_MIN, DEFAULT_TASK_PRIORITY, DEFAULT_TASK_REPEAT, SUBTASK_SCHEDULE_PARALLEL, TASK_CHILD_INDENT_PX, TASK_CHILD_SPLIT_INDENT_PX, TASK_SCHEDULE_GROUP_MODE_SAME_DAY, TASK_STATUS_UNSCHEDULED, TASK_TITLE_MAX_LENGTH, plusIconSvg, sparklesIconSvg } from "../constants.js";
import { REMINDER_CADENCE_REPEAT, REMINDER_REPEAT_MODE_LAST_REMINDER } from "../../constants.js";
import { state } from "../state/page-state.js";
import { getSubsectionTemplate } from "../sections.js";
import {
  captureTitleInputSnapshot,
  restoreTitleInputSnapshot,
  showTaskTitleGrammarUndoBanner
} from "./task-title-grammar-undo.js";
import { saveQuickAddTaskWithTemplate } from "./task-quick-add-template.js";
import { maybeAutoSortSubsectionOnAdd } from "./task-auto-sort.js";
import { fixTaskTitleGrammar } from "./task-ai.js";
import {
  applyAddTaskGrammarReplacement,
  resolveAddTaskGrammarSelectionContext,
  resolveAddTaskInputFromEventTarget,
  syncAddTaskGrammarButtonState
} from "./task-add-row-grammar.js";
import { isGrammarFixEnabled } from "./task-grammar-feature.js";
import {
  buildInheritedSubtaskUpdate,
  getNextOrder,
  getNextSubtaskOrder,
  normalizeSubtaskScheduleMode,
  parseLocalDateInput,
  resolveRepeatAnchor,
  uuid
} from "../utils.js";
import {
  buildTitleConversionHighlightsHtml,
  parseTitleDates,
  parseTitleLiteralList,
  pruneTitleLiteralList,
  resolveMergedDateRange,
  serializeTitleLiteralList
} from "../title-date-utils.js";
import { mergeReminderEntries } from "./task-reminders-helpers.js";
const CLIPBOARD_LINE_REGEX = /\r?\n/;
const CLIPBOARD_BULLET_REGEX = /^(?:[-*]|\d+[).])\s+/;
async function noopAsync() {} function getRowParts(row) {
  if (!row) {return { button: null, input: null, grammarWrap: null, grammarButton: null };}
  return {
    button: row.querySelector?.("[data-add-task-button]") || null,
    input: row.querySelector?.("[data-add-task-input]") || null,
    grammarWrap: row.querySelector?.("[data-add-task-grammar-wrap]") || null,
    grammarButton: row.querySelector?.("[data-add-task-grammar-button]") || null
  };
}
function setAddTaskGrammarButtonLoading(button, isLoading) {
  if (!button) {return;}
  button.disabled = isLoading;
  button.dataset.loading = isLoading ? "true" : "false";
  button.setAttribute("aria-busy", isLoading ? "true" : "false");
}
function updateAddTaskGrammarButtonVisibility(input) {
  if (!input) {return;}
  const row = input.closest?.("[data-add-task-row]");
  if (!row) {return;}
  const { grammarButton } = getRowParts(row);
  if (!grammarButton) {return;}
  syncAddTaskGrammarButtonState({ input, row, grammarButton });
}
function collapseAddTaskRow(row, options = {}) {
  const { clear = true } = options;
  const { button, input, grammarWrap, grammarButton } = getRowParts(row);
  const preview = row?.querySelector?.('[data-test-skedpal="task-add-conversion-preview"]');
  row?.removeAttribute("data-add-task-active");
  if (input) {
    input.classList.add("hidden");
    if (clear) {
      input.value = "";
      delete input.dataset.titleLiterals;
    }
  }
  if (preview) {
    preview.textContent = "";
    preview.classList.add("opacity-0", "pointer-events-none");
  }
  if (grammarWrap) {
    grammarWrap.classList.add("hidden");
  }
  setAddTaskGrammarButtonLoading(grammarButton, false);
  syncAddTaskGrammarButtonState({ input, row, grammarButton });
  button?.classList.remove("hidden");
}
function collapseOtherAddTaskRows(activeRow) {
  const rows = document.querySelectorAll?.("[data-add-task-row]") || [];
  rows.forEach((row) => {
    if (row === activeRow) {return;}
    if (row.dataset?.addTaskActive !== "true") {return;}
    collapseAddTaskRow(row);
  });
}
function resolveQuickAddDefaultTitle(sectionId = "", subsectionId = "", parentId = "") {
  return parentId || !sectionId || !subsectionId ? "" : (getSubsectionTemplate(sectionId, subsectionId)?.title || "").trim();
}
function applyQuickAddDefaultTitle(input) {
  const defaultTitle = !input || (input.value || "").trim() ? "" : resolveQuickAddDefaultTitle(
    input.dataset.addTaskSection || "",
    input.dataset.addTaskSubsection || "",
    input.dataset.addTaskParent || ""
  );
  if (defaultTitle) {input.value = defaultTitle.slice(0, TASK_TITLE_MAX_LENGTH);}
}
function activateAddTaskRow(row) {
  if (!row) {return;}
  const { button, input, grammarWrap, grammarButton } = getRowParts(row);
  if (!input || !button) {return;}
  if (row.dataset.addTaskActive === "true") {return;}
  collapseOtherAddTaskRows(row);
  row.dataset.addTaskActive = "true";
  button.classList.add("hidden");
  input.classList.remove("hidden");
  grammarWrap?.classList.remove("hidden");
  setAddTaskGrammarButtonLoading(grammarButton, false);
  applyQuickAddDefaultTitle(input);
  updateAddTaskConversionPreview(input);
  input.focus();
  const selectionEnd = input.value.length;
  input.setSelectionRange?.(selectionEnd, selectionEnd);
  updateAddTaskGrammarButtonVisibility(input);
}
export function handleAddTaskRowClick(button) {
  const row = button?.closest?.("[data-add-task-row]");
  if (!row) {return false;}
  activateAddTaskRow(row);
  return true;
}
export function collapseAddTaskRowForInput(input) {
  if (!input) {return;}
  const row = input.closest?.("[data-add-task-row]");
  if (!row) {return;}
  collapseAddTaskRow(row);
}
function resolveTemplateForLocation(sectionId, subsectionId, templateOverride) {
  if (templateOverride) {return templateOverride;}
  if (!sectionId || !subsectionId) {return null;}
  return getSubsectionTemplate(sectionId, subsectionId);
}
function resolveTimeMapIds(template, settings) {
  const ids = Array.isArray(template?.timeMapIds) && template.timeMapIds.length
    ? [...template.timeMapIds]
    : [];
  const defaultId = settings?.defaultTimeMapId;
  if (ids.length) {return ids;}
  return defaultId ? [defaultId] : [];
}
function resolveNumber(value, fallback) { const parsed = Number(value); return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback; }
function resolveQuickAddContext(sectionId, subsectionId, parentTask, template) {
  const inheritedSection = parentTask?.section || sectionId;
  const inheritedSubsection = parentTask?.subsection || subsectionId;
  const resolvedTemplate = resolveTemplateForLocation(
    inheritedSection,
    inheritedSubsection,
    template
  );
  return { inheritedSection, inheritedSubsection, resolvedTemplate };
}
function resolveQuickAddOrder(parentTask, sectionId, subsectionId, tasks) { return parentTask ? getNextSubtaskOrder(parentTask, sectionId, subsectionId, tasks) : getNextOrder(sectionId, subsectionId, tasks); }
function resolveTemplateRepeat(template) {
  return template?.repeat ? { ...template.repeat } : { ...DEFAULT_TASK_REPEAT };
}
function resolveTemplateScheduleMode(template) { return normalizeSubtaskScheduleMode(template?.subtaskScheduleMode || SUBTASK_SCHEDULE_PARALLEL); }
function resolveTemplateDeadline(template) { return parseLocalDateInput(template?.deadline || ""); }
function resolveTemplateStartFrom(template) { return parseLocalDateInput(template?.startFrom || ""); }
function resolveQuickAddDefaults(resolvedTemplate, settings) {
  return {
    durationMin: resolveNumber(
      resolvedTemplate?.durationMin,
      DEFAULT_TASK_DURATION_MIN
    ),
    minBlockMin: resolveNumber(
      resolvedTemplate?.minBlockMin,
      DEFAULT_TASK_MIN_BLOCK_MIN
    ),
    priority: resolveNumber(resolvedTemplate?.priority, DEFAULT_TASK_PRIORITY),
    timeMapIds: resolveTimeMapIds(resolvedTemplate, settings),
    zoneId: resolvedTemplate?.zoneId || "",
    streakEnabled: Boolean(resolvedTemplate?.streakEnabled),
    repeat: resolveTemplateRepeat(resolvedTemplate),
    scheduleGroupId: resolvedTemplate?.scheduleGroupName ? String(resolvedTemplate?.scheduleGroupId || "").trim() : "", scheduleGroupName: String(resolvedTemplate?.scheduleGroupName || "").trim(), scheduleGroupMode: resolvedTemplate?.scheduleGroupName ? String(resolvedTemplate?.scheduleGroupMode || TASK_SCHEDULE_GROUP_MODE_SAME_DAY) : "",
    subtaskScheduleMode: resolveTemplateScheduleMode(resolvedTemplate),
    deadline: resolveTemplateDeadline(resolvedTemplate),
    startFrom: resolveTemplateStartFrom(resolvedTemplate)
  };
}
function normalizeOptionalString(value) { return value || ""; }
function normalizeClipboardTaskTitle(value) {
  const trimmed = (value || "").trim();
  return trimmed ? trimmed.replace(CLIPBOARD_BULLET_REGEX, "").trim() : "";
}
function readTitleLiterals(input, value) {
  if (!input) {return [];}
  const stored = parseTitleLiteralList(input.dataset.titleLiterals);
  const pruned = pruneTitleLiteralList(value, stored);
  if (pruned.length) {
    input.dataset.titleLiterals = serializeTitleLiteralList(pruned);
  } else {
    delete input.dataset.titleLiterals;
  }
  return pruned;
}
function addTitleLiteral(input, value, literal) {
  if (!input || !literal) {return false;}
  const existing = readTitleLiterals(input, value);
  if (existing.includes(literal)) {return false;}
  const next = [...existing, literal];
  input.dataset.titleLiterals = serializeTitleLiteralList(next);
  return true;
}
function updateAddTaskConversionPreview(input) {
  if (!input) {return;}
  const row = input.closest?.("[data-add-task-row]");
  const preview = row?.querySelector?.('[data-test-skedpal="task-add-conversion-preview"]');
  if (!preview) {return;}
  const value = input.value || "";
  const literals = readTitleLiterals(input, value);
  const result = buildTitleConversionHighlightsHtml(value, { literals });
  if (!result.hasRanges) {
    preview.textContent = "";
    preview.classList.add("opacity-0", "pointer-events-none");
    return;
  }
  preview.innerHTML = result.html;
  preview.classList.remove("opacity-0", "pointer-events-none");
}
export function parseClipboardTaskTitles(text) {
  if (!text) {return [];}
  return text
    .split(CLIPBOARD_LINE_REGEX)
    .map(normalizeClipboardTaskTitle)
    .filter(Boolean);
}
function resolveQuickAddDateRange(parsedStartFrom, parsedDeadline, defaults) {
  const startFrom = parsedStartFrom ?? defaults.startFrom;
  const deadline = parsedDeadline ?? defaults.deadline;
  return resolveMergedDateRange({
    startFrom,
    deadline,
    startFromSource: parsedStartFrom ? "parsed" : "existing",
    deadlineSource: parsedDeadline ? "parsed" : "existing"
  });
}
function buildQuickAddBasePayload({
  id,
  title,
  defaults,
  dateRange,
  repeat,
  reminders,
  inheritedSection,
  inheritedSubsection,
  order,
  now
}) {
  return {
    id,
    title,
    createdAt: now.toISOString(),
    durationMin: defaults.durationMin,
    minBlockMin: defaults.minBlockMin,
    priority: defaults.priority,
    deadline: dateRange.deadline,
    startFrom: dateRange.startFrom,
    link: "",
    timeMapIds: defaults.timeMapIds,
    zoneId: defaults.zoneId || "",
    section: normalizeOptionalString(inheritedSection),
    subsection: normalizeOptionalString(inheritedSubsection),
    order,
    subtaskParentId: null,
    scheduleGroupId: defaults.scheduleGroupId, scheduleGroupName: defaults.scheduleGroupName, scheduleGroupMode: defaults.scheduleGroupMode,
    subtaskScheduleMode: defaults.subtaskScheduleMode,
    streakEnabled: defaults.streakEnabled && repeat?.type !== DEFAULT_TASK_REPEAT.type,
    repeat,
    reminders: Array.isArray(reminders) ? reminders : [],
    completed: false,
    completedAt: null,
    completedOccurrences: [],
    scheduleStatus: TASK_STATUS_UNSCHEDULED,
    scheduledStart: null,
    scheduledEnd: null,
    scheduledTimeMapId: null,
    scheduledInstances: [],
    repeatAnchor: resolveRepeatAnchor({
      repeat,
      startFrom: dateRange.startFrom,
      deadline: dateRange.deadline
    })
  };
}
function finalizeQuickAddPayload(basePayload, parentTask) {
  if (!parentTask) {return basePayload;}
  const inherited = buildInheritedSubtaskUpdate(basePayload, parentTask) || basePayload;
  return {
    ...inherited,
    repeatAnchor: resolveRepeatAnchor({
      repeat: inherited.repeat,
      startFrom: inherited.startFrom,
      deadline: inherited.deadline,
      existingAnchor: parentTask?.repeatAnchor || basePayload.repeatAnchor
    })
  };
}
function buildQuickAddPayload({
  id,
  title,
  parsedDeadline,
  parsedStartFrom,
  parsedRepeat,
  parsedReminderDays,
  sectionId,
  subsectionId,
  parentTask,
  tasks,
  template,
  settings,
  now
}) {
  const { inheritedSection, inheritedSubsection, resolvedTemplate } = resolveQuickAddContext(
    sectionId,
    subsectionId,
    parentTask,
    template
  );
  const defaults = resolveQuickAddDefaults(resolvedTemplate, settings);
  const dateRange = resolveQuickAddDateRange(parsedStartFrom, parsedDeadline, defaults);
  const order = resolveQuickAddOrder(parentTask, inheritedSection, inheritedSubsection, tasks);
  const repeat = parsedRepeat || defaults.repeat;
  const templateReminderDays = Array.isArray(resolvedTemplate?.reminderDays)
    ? resolvedTemplate.reminderDays
    : [];
  const reminderTask = { timeMapIds: defaults.timeMapIds, availabilityRules: defaults.availabilityRules, timeMapOverrides: defaults.timeMapOverrides };
  const reminderOptions = { task: reminderTask, timeMaps: state.tasksTimeMapsCache || [], settings };
  const templateReminders = mergeReminderEntries([], templateReminderDays, now, { ...reminderOptions, cadence: REMINDER_CADENCE_REPEAT, repeatMode: REMINDER_REPEAT_MODE_LAST_REMINDER }).reminders;
  const reminders = mergeReminderEntries(templateReminders, parsedReminderDays || [], now, reminderOptions).reminders;
  const basePayload = buildQuickAddBasePayload({
    id,
    title,
    defaults,
    dateRange,
    repeat,
    reminders,
    inheritedSection,
    inheritedSubsection,
    order,
    now
  });
  return finalizeQuickAddPayload(basePayload, parentTask);
}
export function buildQuickAddTaskPayload({
  title,
  sectionId = "",
  subsectionId = "",
  tasks = [],
  id = uuid(),
  parentTask = null,
  template = null,
  settings = state.settingsCache,
  titleLiterals = [],
  now = new Date()
} = {}) {
  const parsed = parseTitleDates(title, { literals: titleLiterals });
  const trimmedTitle = (parsed.title || "").trim().slice(0, TASK_TITLE_MAX_LENGTH);
  if (parentTask) {
    return buildQuickAddPayload({
      id,
      title: trimmedTitle,
      parsedDeadline: parsed.deadline,
      parsedStartFrom: parsed.startFrom,
      parsedRepeat: parsed.repeat,
      parsedReminderDays: parsed.reminderDays,
      parentTask,
      tasks,
      template,
      settings,
      now
    });
  }
  return buildQuickAddPayload({
    id,
    title: trimmedTitle,
    parsedDeadline: parsed.deadline,
    parsedStartFrom: parsed.startFrom,
    parsedRepeat: parsed.repeat,
    parsedReminderDays: parsed.reminderDays,
    sectionId,
    subsectionId,
    parentTask,
    tasks,
    template,
    settings,
    now
  });
}
export function buildQuickAddTaskPayloadsFromTitles({
  titles = [],
  sectionId = "",
  subsectionId = "",
  tasks = [],
  parentTask = null,
  template = null,
  settings = state.settingsCache,
  now = new Date()
} = {}) {
  const payloads = [];
  let taskSnapshot = Array.isArray(tasks) ? [...tasks] : [];
  titles.filter(Boolean).forEach((title) => {
    const payload = buildQuickAddTaskPayload({
      title,
      sectionId,
      subsectionId,
      tasks: taskSnapshot,
      parentTask,
      template,
      settings,
      now
    });
    payloads.push(payload);
    taskSnapshot = [...taskSnapshot, payload];
  });
  return payloads;
}
export async function handleAddTaskInputSubmit(input, { refreshTasksFn = noopAsync } = {}) { if (!input) {return false;}
  const rawTitle = input.value || "";
  if (!rawTitle.trim()) {
    collapseAddTaskRowForInput(input);
    return false;
  }
  const sectionId = input.dataset.addTaskSection || "";
  const subsectionId = input.dataset.addTaskSubsection || "";
  const parentId = input.dataset.addTaskParent || "";
  const parentTask = parentId
    ? state.tasksCache.find((task) => task.id === parentId)
    : null;
  const literals = readTitleLiterals(input, rawTitle);
  const payload = buildQuickAddTaskPayload({
    title: rawTitle,
    sectionId,
    subsectionId,
    tasks: state.tasksCache,
    parentTask,
    titleLiterals: literals
  });
  await saveQuickAddTaskWithTemplate(payload, state.tasksCache);
  if (!payload.subtaskParentId) {await maybeAutoSortSubsectionOnAdd(payload.section, payload.subsection);}
  await refreshTasksFn();
  collapseAddTaskRowForInput(input);
  window.dispatchEvent(new Event("skedpal:tasks-updated"));
  return true;
}
export function handleAddTaskInputConversion(event) {
  const input = event.target;
  if (!(input instanceof HTMLElement) || !input.matches("[data-add-task-input]")) {return;}
  updateAddTaskConversionPreview(input);
  updateAddTaskGrammarButtonVisibility(input);
}
export function handleAddTaskInputSelection(event) {
  const input = resolveAddTaskInputFromEventTarget(event.target); if (input) {updateAddTaskGrammarButtonVisibility(input);}
}
export function handleAddTaskLiteralClick(event) {
  const target = event.target;
  const chip = target?.closest?.("[data-title-literal]");
  if (!chip) {return false;}
  const row = chip.closest?.("[data-add-task-row]");
  const input = row?.querySelector?.("[data-add-task-input]");
  if (!input) {return false;}
  const literal = chip.dataset?.titleLiteral || "";
  if (!literal) {return false;}
  const value = input.value || "";
  if (!addTitleLiteral(input, value, literal)) {return false;}
  updateAddTaskConversionPreview(input);
  event.preventDefault();
  event.stopPropagation();
  return true;
}
function isPlainTabKey(event) { return event?.key === "Tab" && !event?.shiftKey && !event?.altKey && !event?.metaKey && !event?.ctrlKey; }
function shouldUseTabForAddTaskGrammar(event, input, grammarButton, value) {
  if (!(input instanceof HTMLElement) || !input.matches("[data-add-task-input]") || !isPlainTabKey(event) || !isGrammarFixEnabled()) {return false;}
  return !!(grammarButton && grammarButton.dataset?.loading !== "true" && value && grammarButton.dataset?.lastGrammarValue !== value);
}
export async function handleAddTaskInputTabGrammar(event, options = {}) {
  const input = event?.target;
  const grammarButton = input?.closest?.("[data-add-task-row]")?.querySelector?.("[data-add-task-grammar-button]");
  const value = String(input?.value || "").trim();
  if (!shouldUseTabForAddTaskGrammar(event, input, grammarButton, value)) {return false;}
  return handleAddTaskGrammarClick({ target: { closest: (selector) => selector === "[data-add-task-grammar-button]" ? grammarButton : null }, preventDefault: () => event.preventDefault(), stopPropagation: () => event.stopPropagation?.() }, options);
}
export async function handleAddTaskGrammarClick(event, options = {}) {
  const grammarButton = event.target?.closest?.("[data-add-task-grammar-button]");
  if (!grammarButton) {return false;}
  if (!isGrammarFixEnabled()) { event.preventDefault?.(); event.stopPropagation?.(); return true; }
  const row = grammarButton.closest?.("[data-add-task-row]");
  const input = row?.querySelector?.("[data-add-task-input]");
  if (!input) {return true;}
  event.preventDefault();
  event.stopPropagation();
  const selectionContext = resolveAddTaskGrammarSelectionContext(input);
  if (!selectionContext.sourceTitle.trim()) {
    input.focus();
    syncAddTaskGrammarButtonState({ input, row, grammarButton });
    return true;
  }
  const fixGrammarFn = typeof options.fixGrammarFn === "function" ? options.fixGrammarFn : fixTaskTitleGrammar;
  setAddTaskGrammarButtonLoading(grammarButton, true);
  try {
    const previousSnapshot = captureTitleInputSnapshot(input);
    const fixedTitle = await fixGrammarFn(selectionContext.sourceTitle);
    const nextTitleSegment = String(fixedTitle || "").trim();
    if (!nextTitleSegment) {return true;}
    applyAddTaskGrammarReplacement({ input, context: selectionContext, nextTitleSegment, maxTitleLength: TASK_TITLE_MAX_LENGTH });
    grammarButton.dataset.lastGrammarValue = String(input.value || "").trim();
    updateAddTaskConversionPreview(input);
    syncAddTaskGrammarButtonState({ input, row, grammarButton });
    showTaskTitleGrammarUndoBanner(() => {
      restoreTitleInputSnapshot({
        input,
        snapshot: previousSnapshot,
        updatePreview: () => {
          updateAddTaskConversionPreview(input);
          syncAddTaskGrammarButtonState({ input, row, grammarButton });
        }
      });
    });
  } catch (error) {
    console.error("Failed to fix add task title grammar.", error);
  } finally {
    setAddTaskGrammarButtonLoading(grammarButton, false);
    input.focus();
    syncAddTaskGrammarButtonState({ input, row, grammarButton });
  }
  return true;
}
export function buildAddTaskRow({ sectionId = "", subsectionId = "", parentId = "" } = {}) {
  const row = document.createElement("div");
  const isSubtaskRow = Boolean(parentId);
  row.className =
    `task-add-row group opacity-40 transition-opacity hover:opacity-90 focus-within:opacity-100${isSubtaskRow ? " task-add-row--subtask" : ""}`;
  row.dataset.addTaskRow = "true";
  row.dataset.sectionId = sectionId;
  row.dataset.subsectionId = subsectionId;
  row.dataset.addTaskParent = parentId;
  if (isSubtaskRow) {
    const indentPx = state.tasksCalendarSplit ? TASK_CHILD_SPLIT_INDENT_PX : TASK_CHILD_INDENT_PX;
    row.style.marginLeft = `${indentPx}px`;
  }
  row.setAttribute("data-test-skedpal", ADD_TASK_ROW_TEST_ID);
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.addTaskSection = sectionId;
  button.dataset.addTaskSubsection = subsectionId;
  button.dataset.addTaskParent = parentId;
  button.dataset.addTaskButton = "true";
  button.className =
    "flex w-full items-center gap-2 rounded-lg border border-transparent bg-transparent px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500/80 hover:text-lime-300 hover:bg-slate-900/30";
  button.setAttribute("data-test-skedpal", ADD_TASK_BUTTON_TEST_ID);
  const iconWrap = document.createElement("span");
  iconWrap.className = "inline-flex items-center text-slate-500/80 group-hover:text-lime-300";
  iconWrap.setAttribute("data-test-skedpal", "task-add-icon");
  iconWrap.innerHTML = plusIconSvg;
  const label = document.createElement("span");
  label.textContent = "Add task";
  label.setAttribute("data-test-skedpal", "task-add-label");
  button.appendChild(iconWrap);
  button.appendChild(label);
  const input = document.createElement("input");
  input.type = "text";
  input.maxLength = TASK_TITLE_MAX_LENGTH;
  input.placeholder = "Add task";
  input.dataset.addTaskInput = "true";
  input.dataset.addTaskSection = sectionId;
  input.dataset.addTaskSubsection = subsectionId;
  input.dataset.addTaskParent = parentId;
  input.className =
    "hidden w-full rounded-lg border-slate-800 bg-slate-950/80 px-3 py-2 pr-10 text-xs text-slate-100 placeholder:text-slate-500 focus:border-lime-400 focus:outline-none";
  input.setAttribute("data-test-skedpal", ADD_TASK_INPUT_TEST_ID);
  const grammarWrap = document.createElement("div");
  grammarWrap.dataset.addTaskGrammarWrap = "true";
  grammarWrap.className = "hidden relative w-full";
  grammarWrap.setAttribute("data-test-skedpal", ADD_TASK_GRAMMAR_WRAP_TEST_ID);
  const grammarButton = document.createElement("button");
  grammarButton.type = "button";
  grammarButton.dataset.addTaskGrammarButton = "true";
  grammarButton.className = "title-icon-btn absolute right-2 top-1/2 -translate-y-1/2 hidden";
  grammarButton.setAttribute("data-skedpal-tooltip", ADD_TASK_GRAMMAR_DEFAULT_LABEL);
  grammarButton.setAttribute("aria-label", ADD_TASK_GRAMMAR_DEFAULT_LABEL);
  grammarButton.innerHTML = sparklesIconSvg;
  grammarButton.setAttribute("data-test-skedpal", ADD_TASK_GRAMMAR_BUTTON_TEST_ID);
  grammarWrap.appendChild(input);
  grammarWrap.appendChild(grammarButton);
  row.appendChild(button);
  row.appendChild(grammarWrap);
  const preview = document.createElement("div");
  preview.className =
    "mt-1 w-full min-w-0 break-words text-left text-[10px] leading-tight text-slate-400 opacity-0 pointer-events-none pl-3";
  preview.setAttribute("data-test-skedpal", "task-add-conversion-preview");
  row.appendChild(preview);
  return row;
}
