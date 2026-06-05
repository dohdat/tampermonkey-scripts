import {
  CODEX_CHATBOT_ACTIONS_CLOSE_TAG,
  CODEX_CHATBOT_ACTIONS_OPEN_TAG,
  CODEX_CHATBOT_CONTEXT_MATCH_MIN_LENGTH,
  CODEX_CHATBOT_CONTEXT_TASK_LIMIT,
  CODEX_CHATBOT_HISTORY_MAX_MESSAGES,
  CODEX_CHATBOT_QUERY_CLOSE_TAG,
  CODEX_CHATBOT_QUERY_OPEN_TAG,
  FIVE,
  SIX
} from "./constants.js";
import { isCodexActionFirstPrompt } from "./codex-chat-prompt.js";
import { buildCodexChatInitialSearchContext } from "./codex-chat-search.js";

const PRIORITY_CONTEXT_SCALE = "Priority scale: internal 5=P1 highest, 4=P2 high, 3=P3 medium, 2=P4 low, 1=P5 lowest. Higher internal number means higher priority; lower P label means higher priority.";

function getSectionNameById(settings = {}) {
  return new Map(
    (settings?.sections || [])
      .filter((section) => section?.id)
      .map((section) => [section.id, section.name || section.id])
  );
}

function getSubsectionNameById(settings = {}) {
  const names = new Map();
  Object.values(settings?.subsections || {}).forEach((list) => {
    (list || []).forEach((subsection) => {
      if (subsection?.id) {
        names.set(subsection.id, subsection.name || subsection.id);
      }
    });
  });
  return names;
}

function getTimeMapNameById(timeMaps = []) {
  return new Map(
    (Array.isArray(timeMaps) ? timeMaps : [])
      .filter((timeMap) => timeMap?.id)
      .map((timeMap) => [timeMap.id, timeMap.name || timeMap.id])
  );
}

function appendTaskContextPart(parts, condition, value) { if (condition) { parts.push(value); } }

function formatRepeatContext(repeat) { return !repeat || repeat.type === "none" ? "none" : JSON.stringify(repeat); }
function formatPriorityContext(value) { const priority = Number(value); if (!Number.isFinite(priority) || priority < 1) {return "unset";} return priority <= FIVE ? `P${SIX - priority}(internal=${priority})` : `internal=${priority}`; }

function formatTimeMapRefs(ids = [], timeMapNames = new Map()) {
  const normalized = Array.isArray(ids) ? ids.filter(Boolean) : [];
  if (!normalized.length) {return "none";}
  return normalized.map((id) => `${timeMapNames.get(id) || id}(${id})`).join(",");
}

function formatTaskContextLine(task, sectionNames, subsectionNames) {
  const sectionName = sectionNames.get(task.section) || task.section || "none";
  const subsectionName = subsectionNames.get(task.subsection) || task.subsection || "none";
  const parts = [
    `id=${task.id || "missing"}`,
    `title=${task.title}`,
    `section=${sectionName}(${task.section || ""})`,
    `subsection=${subsectionName}(${task.subsection || ""})`,
    `priority=${formatPriorityContext(task.priority)}`,
    `durationMin=${task.durationMin || "unset"}`,
    `repeat=${formatRepeatContext(task.repeat)}`
  ];
  appendTaskContextPart(parts, task.deadline, `deadline=${task.deadline}`);
  appendTaskContextPart(parts, task.startFrom, `startFrom=${task.startFrom}`);
  appendTaskContextPart(parts, task.scheduleStatus, `scheduleStatus=${task.scheduleStatus}`);
  appendTaskContextPart(parts, task.subtaskParentId, `parentTask=${task.subtaskParentId}`);
  return `- ${parts.join("; ")}`;
}

function normalizeContextText(value) { return String(value || "").trim().toLowerCase(); }

function promptIncludesContextValue(promptText, value) {
  const normalized = normalizeContextText(value);
  return normalized.length >= CODEX_CHATBOT_CONTEXT_MATCH_MIN_LENGTH && promptText.includes(normalized);
}

function taskMatchesPromptContext(task, sectionNames, subsectionNames, promptText) {
  return [
    task.title,
    task.section,
    task.subsection,
    sectionNames.get(task.section),
    subsectionNames.get(task.subsection)
  ].some((value) => promptIncludesContextValue(promptText, value));
}

function prioritizeTasksForPrompt(activeTasks, sectionNames, subsectionNames, prompt) {
  const promptText = normalizeContextText(prompt);
  if (!promptText) {return activeTasks;}
  const matching = [];
  const remaining = [];
  activeTasks.forEach((task) => {
    if (taskMatchesPromptContext(task, sectionNames, subsectionNames, promptText)) {
      matching.push(task);
      return;
    }
    remaining.push(task);
  });
  return matching.length ? [...matching, ...remaining] : activeTasks;
}

function formatSectionContext(settings = {}) {
  const lines = [];
  const subsectionsBySection = settings?.subsections || {};
  (settings?.sections || []).forEach((section) => {
    if (!section?.id) {return;}
    const subsectionCount = (subsectionsBySection[section.id] || []).filter((subsection) => subsection?.id).length;
    lines.push(`- section id=${section.id}; name=${section.name || section.id}; subsectionCount=${subsectionCount}`);
  });
  return lines.length ? `${lines.join("\n")}\n- Exact subsection ids/templates are available through in-app search.` : "- none";
}

function buildTaskContext(tasks = [], settings = {}, timeMaps = [], prompt = "") {
  const allTasks = Array.isArray(tasks) ? tasks : [];
  const activeTasks = allTasks.filter(
    (task) => task?.title && !task.completed && !task.deleted && !task.isDeleted
  );
  const sectionNames = getSectionNameById(settings);
  const subsectionNames = getSubsectionNameById(settings);
  const prioritizedActiveTasks = prioritizeTasksForPrompt(activeTasks, sectionNames, subsectionNames, prompt);
  const visibleTasks = prioritizedActiveTasks.slice(0, CODEX_CHATBOT_CONTEXT_TASK_LIMIT);
  const taskLines = visibleTasks.map((task) => formatTaskContextLine(task, sectionNames, subsectionNames));
  const searchContext = buildCodexChatInitialSearchContext(prompt, { tasks: allTasks, settings });
  return [
    `Active task count: ${activeTasks.length}`,
    `Initial task context: showing ${visibleTasks.length} prioritized active task${visibleTasks.length === 1 ? "" : "s"}; use in-app search for exact IDs or omitted tasks.`,
    PRIORITY_CONTEXT_SCALE,
    `Default TimeMap: ${formatTimeMapRefs([settings?.defaultTimeMapId].filter(Boolean), getTimeMapNameById(timeMaps))}`,
    `Sections and subsections:\n${formatSectionContext(settings)}`,
    searchContext,
    `Active tasks:\n${taskLines.join("\n") || "- none"}`
  ].filter(Boolean).join("\n");
}

function getActionFirstInstruction(prompt) {
  return isCodexActionFirstPrompt(prompt)
    ? "This looks like an edit request: include action markup in the same response, use preloaded or searched ids first, and make the visible reply a concise detailed preview of proposed changes. "
    : "";
}

export function buildCodexChatMessages({
  prompt,
  history = [],
  tasks = [],
  settings = {},
  timeMaps = []
} = {}) {
  const recentHistory = (Array.isArray(history) ? history : [])
    .slice(-CODEX_CHATBOT_HISTORY_MAX_MESSAGES)
    .filter((entry) => entry?.role && typeof entry.content === "string");
  return [
    {
      role: "system",
      content:
        "You are Codex inside the user's SkedPal-style scheduler. Answer concisely and practically. " +
        "When asked about current tasks, use the provided context only and say when more detail is needed. " +
        `When the user asks you to create, update, or delete tasks, sections, or subsections, include a JSON array between ${CODEX_CHATBOT_ACTIONS_OPEN_TAG} and ${CODEX_CHATBOT_ACTIONS_CLOSE_TAG}. ` +
        "Supported action types are create_task, update_task, delete_task, create_section, update_section, delete_section, create_subsection, update_subsection, and delete_subsection. " +
        "Task actions support title, sectionId/sectionName, subsectionId/subsectionName, durationMin, minBlockMin, priority, deadline, startFrom, notes, timeMapId/timeMapIds, repeatText, repeat, and streakEnabled. " +
        "If you need exact task, section, or subsection matches before answering, request an in-app search with <skedpal-searches>[{\"query\":\"text\"}]</skedpal-searches>; the app will send search results back before the final answer. " +
        `If you need read-only task database details such as completedAt, completedOccurrences, section filtering, or completion windows, request task queries with ${CODEX_CHATBOT_QUERY_OPEN_TAG}[{"status":"completed","section":"Work","completedFrom":"2026-06-04","completedTo":"2026-06-04"}]${CODEX_CHATBOT_QUERY_CLOSE_TAG}. ` +
        "Task query filters support text, status, section, subsection, completedFrom, completedTo, date, and limit. " +
        `${PRIORITY_CONTEXT_SCALE} Set action priority with the internal number, not the P label. ` +
        "Delete actions must use ids from context when available; prefer delete_subsection when cleaning up extra subsections. " +
        "For repeating tasks, always set repeatText such as daily, weekly, every weekday, every 2 weeks on Mon Wed, monthly, or yearly; or set repeat as {type:'custom',unit:'day|week|month|year',interval:1}. " +
        "For action responses, make the visible reply detailed enough to verify before applying, for example: Create task \"Name\"; repeat: weekly; section: Personal; duration: 30 min; deadline: date. " +
        "The app will ask the user to confirm before applying any action. " +
        getActionFirstInstruction(prompt) +
        "Use ids from context when available. Keep the user-facing reply concise and do not mention the action markup."
    },
    {
      role: "system",
      content: `Current SkedPal context:\n${buildTaskContext(tasks, settings, timeMaps, prompt)}`
    },
    ...recentHistory,
    {
      role: "user",
      content: String(prompt || "").trim()
    }
  ];
}

export function buildCodexChatPrompt(options = {}) {
  return buildCodexChatMessages(options)
    .map((message) => `${message.role.toUpperCase()}:\n${message.content}`)
    .join("\n\n");
}
