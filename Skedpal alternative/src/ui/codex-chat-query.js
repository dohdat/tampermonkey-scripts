import {
  CODEX_CHATBOT_QUERY_CLOSE_TAG,
  CODEX_CHATBOT_QUERY_OPEN_TAG,
  CODEX_CHATBOT_QUERY_RESULT_LIMIT
} from "./constants.js";
import { stripCodexChatSearchRequests } from "./codex-chat-search.js";

function normalizeText(value) {
  return String(value || "").trim().toLowerCase();
}

function getFirstStringValue(entry, keys) {
  const source = entry || {};
  const value = keys.find((key) => source[key]);
  return value ? String(source[value] || "").trim() : "";
}

function normalizeQueryRequest(entry = {}) {
  return {
    text: getFirstStringValue(entry, ["text", "query", "q"]),
    status: normalizeText(entry.status),
    section: getFirstStringValue(entry, ["section", "sectionId", "sectionName"]),
    subsection: getFirstStringValue(entry, ["subsection", "subsectionId", "subsectionName"]),
    completedFrom: getFirstStringValue(entry, ["completedFrom", "from", "date"]),
    completedTo: getFirstStringValue(entry, ["completedTo", "to", "date"]),
    limit: Number(entry.limit) || CODEX_CHATBOT_QUERY_RESULT_LIMIT
  };
}

function normalizeQueryRequests(queries) {
  if (!Array.isArray(queries)) {return [];}
  return queries
    .map(normalizeQueryRequest)
    .filter((entry) => entry.text || entry.status || entry.section || entry.subsection || entry.completedFrom || entry.completedTo);
}

export function parseCodexChatQueryRequests(text = "") {
  const raw = String(text || "");
  const openIndex = raw.indexOf(CODEX_CHATBOT_QUERY_OPEN_TAG);
  const closeIndex = raw.indexOf(CODEX_CHATBOT_QUERY_CLOSE_TAG);
  if (openIndex < 0 || closeIndex <= openIndex) {
    return { reply: raw.trim(), queries: [] };
  }
  const before = raw.slice(0, openIndex);
  const queryText = raw.slice(openIndex + CODEX_CHATBOT_QUERY_OPEN_TAG.length, closeIndex);
  const after = raw.slice(closeIndex + CODEX_CHATBOT_QUERY_CLOSE_TAG.length);
  let parsed = [];
  try {
    const json = JSON.parse(queryText.trim());
    parsed = Array.isArray(json) ? json : json?.queries;
  } catch {
    parsed = [];
  }
  return {
    reply: `${before}${after}`.trim(),
    queries: normalizeQueryRequests(parsed)
  };
}

export function stripCodexChatQueryRequests(text = "") {
  return parseCodexChatQueryRequests(text).reply;
}

function buildSectionNameMap(settings = {}) {
  return new Map((settings.sections || []).filter((section) => section?.id).map((section) => [
    section.id,
    section.name || section.id
  ]));
}

function buildSubsectionNameMap(settings = {}) {
  const names = new Map();
  Object.values(settings.subsections || {}).forEach((list) => {
    (Array.isArray(list) ? list : []).forEach((subsection) => {
      if (subsection?.id) {
        names.set(subsection.id, subsection.name || subsection.id);
      }
    });
  });
  return names;
}

function parseBoundaryDate(value, isEnd) {
  const raw = String(value || "").trim();
  if (!raw) {return null;}
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return new Date(`${raw}T${isEnd ? "23:59:59.999" : "00:00:00.000"}`);
  }
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function parseCompletionDate(value) {
  if (!value) {return null;}
  if (typeof value === "string") {
    const parsed = /^\d{4}-\d{2}-\d{2}$/.test(value)
      ? new Date(`${value}T23:59:59.999`)
      : new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  if (typeof value === "object") {
    return parseCompletionDate(value.completedAt || value.occurrenceDate);
  }
  return null;
}

function getCompletionEntryValue(value) {
  if (typeof value === "object" && value !== null) {
    return `occurrence=${value.occurrenceDate || ""}; completedAt=${value.completedAt || ""}`;
  }
  return String(value || "");
}

function getTaskCompletionDates(task) {
  const dates = [];
  const completedAt = parseCompletionDate(task.completedAt);
  if (completedAt) {dates.push(completedAt);}
  (Array.isArray(task.completedOccurrences) ? task.completedOccurrences : []).forEach((value) => {
    const completedDate = parseCompletionDate(value);
    if (completedDate) {dates.push(completedDate);}
  });
  return dates;
}

function completionMatchesRange(task, fromDate, toDate) {
  if (!fromDate && !toDate) {return true;}
  return getTaskCompletionDates(task).some((date) =>
    (!fromDate || date >= fromDate) && (!toDate || date <= toDate)
  );
}

function matchesNamedValue(filter, id, name) {
  const normalized = normalizeText(filter);
  if (!normalized) {return true;}
  return normalizeText(id) === normalized || normalizeText(name) === normalized || normalizeText(name).includes(normalized);
}

function matchesTextFilter(task, queryText, sectionName, subsectionName) {
  const terms = normalizeText(queryText).split(/\s+/).filter(Boolean);
  if (!terms.length) {return true;}
  const haystack = normalizeText([
    task.id,
    task.title,
    task.notes,
    task.section,
    sectionName,
    task.subsection,
    subsectionName,
    task.scheduleStatus
  ].filter(Boolean).join(" "));
  return terms.every((term) => haystack.includes(term));
}

function matchesStatus(task, status) {
  const normalized = normalizeText(status);
  if (!normalized || normalized === "all" || normalized === "any") {return true;}
  if (["completed", "done"].includes(normalized)) {
    return Boolean(task.completed) || getTaskCompletionDates(task).length > 0;
  }
  if (["active", "open"].includes(normalized)) {
    return !task.completed && !task.deleted && !task.isDeleted;
  }
  return normalizeText(task.scheduleStatus) === normalized;
}

function getMatchingCompletedOccurrences(task, fromDate, toDate) {
  return (Array.isArray(task.completedOccurrences) ? task.completedOccurrences : [])
    .filter((value) => {
      const completedDate = parseCompletionDate(value);
      return completedDate && (!fromDate || completedDate >= fromDate) && (!toDate || completedDate <= toDate);
    })
    .map(getCompletionEntryValue);
}

function getFormattedTaskCompletionOccurrences(task, fromDate, toDate) {
  const matchingOccurrences = getMatchingCompletedOccurrences(task, fromDate, toDate);
  const allOccurrences = (Array.isArray(task.completedOccurrences) ? task.completedOccurrences : []).map(getCompletionEntryValue);
  return {
    matchingOccurrences,
    completedOccurrences: matchingOccurrences.length ? matchingOccurrences : allOccurrences
  };
}

function getDisplayValue(value, fallback = "") {
  return value || fallback;
}

function getTaskQueryLocation(task, sectionName, subsectionName) {
  return {
    section: task.section || "",
    sectionName: getDisplayValue(sectionName, task.section || "none"),
    subsection: task.subsection || "",
    subsectionName: getDisplayValue(subsectionName, task.subsection || "none")
  };
}

function formatTaskQueryResult(task, sectionName, subsectionName, fromDate, toDate) {
  const occurrences = getFormattedTaskCompletionOccurrences(task, fromDate, toDate);
  const location = getTaskQueryLocation(task, sectionName, subsectionName);
  return {
    id: task.id,
    title: task.title,
    status: task.completed ? "completed" : "active",
    completedAt: task.completedAt || "",
    matchingCompletedOccurrences: occurrences.matchingOccurrences,
    completedOccurrences: occurrences.completedOccurrences,
    section: location.section,
    sectionName: location.sectionName,
    subsection: location.subsection,
    subsectionName: location.subsectionName,
    scheduleStatus: task.scheduleStatus || "",
    priority: task.priority || "",
    durationMin: task.durationMin || ""
  };
}

export function runCodexChatQueries(queries = [], options = {}) {
  const sectionNames = buildSectionNameMap(options.settings || {});
  const subsectionNames = buildSubsectionNameMap(options.settings || {});
  const tasks = Array.isArray(options.tasks) ? options.tasks : [];
  return normalizeQueryRequests(queries).map((query) => {
    const fromDate = parseBoundaryDate(query.completedFrom, false);
    const toDate = parseBoundaryDate(query.completedTo, true);
    const limit = Math.min(Math.max(query.limit || CODEX_CHATBOT_QUERY_RESULT_LIMIT, 1), CODEX_CHATBOT_QUERY_RESULT_LIMIT);
    const results = tasks
      .filter((task) => task?.id && task?.title && !task.deleted && !task.isDeleted)
      .filter((task) => {
        const sectionName = sectionNames.get(task.section);
        const subsectionName = subsectionNames.get(task.subsection);
        return matchesStatus(task, query.status)
          && matchesNamedValue(query.section, task.section, sectionName)
          && matchesNamedValue(query.subsection, task.subsection, subsectionName)
          && matchesTextFilter(task, query.text, sectionName, subsectionName)
          && completionMatchesRange(task, fromDate, toDate);
      })
      .sort((first, second) => {
        const firstTime = Math.max(...getTaskCompletionDates(first).map((date) => date.getTime()), 0);
        const secondTime = Math.max(...getTaskCompletionDates(second).map((date) => date.getTime()), 0);
        return secondTime - firstTime || String(first.title).localeCompare(String(second.title));
      })
      .slice(0, limit)
      .map((task) => formatTaskQueryResult(task, sectionNames.get(task.section), subsectionNames.get(task.subsection), fromDate, toDate));
    return { query, tasks: results };
  });
}

function formatCompletionList(values) {
  return values.length ? values.join(" | ") : "none";
}

export function formatCodexChatQueryResults(results = []) {
  return (Array.isArray(results) ? results : []).map((result, index) => [
    `Query ${index + 1}: ${JSON.stringify(result.query)}`,
    result.tasks.length
      ? result.tasks.map((task) => `- id=${task.id}; title=${task.title}; status=${task.status}; completedAt=${task.completedAt || "none"}; completedOccurrences=${formatCompletionList(task.completedOccurrences || [])}; matchingCompletedOccurrences=${formatCompletionList(task.matchingCompletedOccurrences || [])}; section=${task.sectionName}(${task.section}); subsection=${task.subsectionName}(${task.subsection}); scheduleStatus=${task.scheduleStatus || "unset"}; priority=${task.priority || "unset"}; durationMin=${task.durationMin || "unset"}`).join("\n")
      : "- none"
  ].join("\n")).join("\n\n");
}

export async function resolveCodexChatQueryResponse(responseText, request, options, sendRequest) {
  const parsed = parseCodexChatQueryRequests(responseText);
  if (!parsed.queries.length) {return stripCodexChatQueryRequests(responseText);}
  const results = formatCodexChatQueryResults(runCodexChatQueries(parsed.queries, options));
  const prompt = [
    request.prompt,
    `ASSISTANT:\n${stripCodexChatSearchRequests(parsed.reply) || "Requested read-only task query."}`,
    `SYSTEM:\nRead-only task query results from the current IndexedDB-backed task data:\n${results || "- none"}`,
    "USER:\nUse these query results to answer the original request. Include task action markup only if a create, update, or delete is needed."
  ].filter(Boolean).join("\n\n");
  const followUp = await sendRequest({ ...request, prompt });
  if (!followUp?.ok) {
    throw new Error(followUp?.error || "Codex chat query follow-up failed.");
  }
  return stripCodexChatQueryRequests(followUp.text || "");
}
