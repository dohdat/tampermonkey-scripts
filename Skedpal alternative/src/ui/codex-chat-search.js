import {
  CODEX_CHATBOT_SEARCH_CLOSE_TAG,
  CODEX_CHATBOT_SEARCH_OPEN_TAG,
  FIVE,
  ONE,
  ONE_HUNDRED,
  SIX,
  THREE,
  TWENTY,
  TWO
} from "./constants.js";

const PROMPT_SEARCH_IGNORED_WORDS = new Set(["a", "an", "and", "can", "for", "from", "i", "in", "is", "it", "me", "of", "on", "or", "the", "to", "under", "update", "with"]);
const SCORE_EXACT_MATCH = ONE_HUNDRED;
const SCORE_PHRASE_MATCH = TWENTY;
const SCORE_TITLE_TERM = TWENTY;
const SCORE_PRIMARY_FIELD_TERM = FIVE;
const SCORE_SECONDARY_FIELD_TERM = TWO;
const SCORE_ACTIVE_TASK = TWENTY;
const SCORE_COMPLETED_TASK = -TWENTY;

function normalizeSearchText(value) {
  return String(value || "").trim().toLowerCase();
}

function getSearchTerms(query) {
  return normalizeSearchText(query).split(/\s+/).filter(Boolean);
}

function getPromptSearchTerms(query) {
  return getSearchTerms(query).filter((term) => !PROMPT_SEARCH_IGNORED_WORDS.has(term));
}

function includesAllTerms(haystack, terms) {
  const normalized = normalizeSearchText(haystack);
  return terms.length > 0 && terms.every((term) => normalized.includes(term));
}

function normalizeSearchRequests(searches) {
  if (!Array.isArray(searches)) {return [];}
  return searches
    .map((entry) => ({
      query: String(entry?.query || entry?.q || "").trim()
    }))
    .filter((entry) => entry.query);
}

export function parseCodexChatSearchRequests(text = "") {
  const raw = String(text || "");
  const openIndex = raw.indexOf(CODEX_CHATBOT_SEARCH_OPEN_TAG);
  const closeIndex = raw.indexOf(CODEX_CHATBOT_SEARCH_CLOSE_TAG);
  if (openIndex < 0 || closeIndex <= openIndex) {
    return { reply: raw.trim(), searches: [] };
  }
  const before = raw.slice(0, openIndex);
  const searchText = raw.slice(openIndex + CODEX_CHATBOT_SEARCH_OPEN_TAG.length, closeIndex);
  const after = raw.slice(closeIndex + CODEX_CHATBOT_SEARCH_CLOSE_TAG.length);
  let parsed = [];
  try {
    const json = JSON.parse(searchText.trim());
    parsed = Array.isArray(json) ? json : json?.searches;
  } catch {
    parsed = [];
  }
  return {
    reply: `${before}${after}`.trim(),
    searches: normalizeSearchRequests(parsed)
  };
}

export function stripCodexChatSearchRequests(text = "") {
  return parseCodexChatSearchRequests(text).reply;
}

function buildSectionNameMap(settings = {}) {
  return new Map((settings.sections || []).filter((section) => section?.id).map((section) => [
    section.id,
    section.name || section.id
  ]));
}

function buildSubsectionEntries(settings = {}) {
  const sectionNames = buildSectionNameMap(settings);
  return Object.entries(settings.subsections || {}).flatMap(([sectionId, list]) =>
    (Array.isArray(list) ? list : []).filter((subsection) => subsection?.id).map((subsection) => ({
      sectionId,
      sectionName: sectionNames.get(sectionId) || sectionId,
      subsection
    }))
  );
}

function buildSubsectionNameMap(settings = {}) {
  return new Map(buildSubsectionEntries(settings).map(({ subsection }) => [
    subsection.id,
    subsection.name || subsection.id
  ]));
}

function getPriorityLabel(value) {
  const priority = Number(value);
  if (!Number.isFinite(priority) || priority < 1) {return "unset";}
  return priority <= FIVE ? `P${SIX - priority}(internal=${priority})` : `internal=${priority}`;
}

function appendTemplatePart(parts, value, label) {
  if (value) { parts.push(`${label}=${value}`); }
}

function formatTemplateValue(template) {
  if (!template || typeof template !== "object") {return "none";}
  const parts = [];
  appendTemplatePart(parts, template.durationMin, "durationMin");
  appendTemplatePart(parts, template.minBlockMin, "minBlockMin");
  appendTemplatePart(parts, template.priority ? getPriorityLabel(template.priority) : "", "priority");
  appendTemplatePart(parts, Array.isArray(template.timeMapIds) ? template.timeMapIds.join(",") : "", "timeMapIds");
  appendTemplatePart(parts, template.repeat ? JSON.stringify(template.repeat) : "", "repeat");
  appendTemplatePart(parts, template.deadline, "deadline");
  appendTemplatePart(parts, template.startFrom, "startFrom");
  return parts.join("; ") || "none";
}

function buildTaskHaystack(task, sectionName, subsectionName) {
  return [
    task.id,
    task.title,
    task.notes,
    task.section,
    task.subsection,
    sectionName,
    subsectionName
  ].filter(Boolean).join(" ");
}

function getFieldTermScore(value, terms, score) {
  const normalized = normalizeSearchText(value);
  return terms.filter((term) => normalized.includes(term)).length * score;
}

function getPhraseScore(value, queryText) {
  const normalized = normalizeSearchText(value);
  if (!queryText || !normalized.includes(queryText)) {return 0;}
  return normalized === queryText ? SCORE_EXACT_MATCH : SCORE_PHRASE_MATCH;
}

function compareScoredItems(first, second) {
  return second.score - first.score || first.label.localeCompare(second.label);
}

function getTaskSearchScore(task, queryText, terms, sectionName, subsectionName) {
  const priority = Number(task.priority);
  return [
    getPhraseScore(task.title, queryText),
    getPhraseScore(task.id, queryText),
    getFieldTermScore(task.title, terms, SCORE_TITLE_TERM),
    getFieldTermScore(subsectionName, terms, SCORE_PRIMARY_FIELD_TERM),
    getFieldTermScore(sectionName, terms, SCORE_PRIMARY_FIELD_TERM),
    getFieldTermScore(task.id, terms, SCORE_SECONDARY_FIELD_TERM),
    getFieldTermScore(task.notes, terms, ONE),
    task.completed ? SCORE_COMPLETED_TASK : SCORE_ACTIVE_TASK,
    Number.isFinite(priority) ? priority : 0
  ].reduce((total, score) => total + score, 0);
}

function getNamedItemSearchScore(queryText, terms, ...values) {
  return values.reduce(
    (score, value, index) => score + getPhraseScore(value, queryText) + getFieldTermScore(value, terms, index ? SCORE_PRIMARY_FIELD_TERM : SCORE_TITLE_TERM),
    0
  );
}

function searchTasks(query, tasks = [], settings = {}) {
  const terms = getSearchTerms(query);
  const queryText = normalizeSearchText(query);
  const sectionNames = buildSectionNameMap(settings);
  const subsectionNames = buildSubsectionNameMap(settings);
  return (Array.isArray(tasks) ? tasks : [])
    .filter((task) => task?.id && task?.title && !task.deleted && !task.isDeleted)
    .map((task) => {
      const sectionName = sectionNames.get(task.section);
      const subsectionName = subsectionNames.get(task.subsection);
      return { label: normalizeSearchText(task.title), score: getTaskSearchScore(task, queryText, terms, sectionName, subsectionName), task };
    })
    .filter(({ task }) => includesAllTerms(buildTaskHaystack(task, sectionNames.get(task.section), subsectionNames.get(task.subsection)), terms))
    .sort(compareScoredItems)
    .map(({ task }) => task)
    .map((task) => ({
      id: task.id,
      title: task.title,
      status: task.completed ? "completed" : "active",
      section: task.section || "",
      sectionName: sectionNames.get(task.section) || task.section || "none",
      subsection: task.subsection || "",
      subsectionName: subsectionNames.get(task.subsection) || task.subsection || "none",
      priority: getPriorityLabel(task.priority),
      durationMin: task.durationMin || "unset"
    }));
}

function searchSections(query, settings = {}) {
  const terms = getSearchTerms(query);
  const queryText = normalizeSearchText(query);
  return (settings.sections || [])
    .filter((section) => section?.id && includesAllTerms(`${section.id} ${section.name || ""}`, terms))
    .map((section) => ({ label: normalizeSearchText(section.name || section.id), score: getNamedItemSearchScore(queryText, terms, section.name, section.id), section }))
    .sort(compareScoredItems)
    .map(({ section }) => section)
    .map((section) => ({ id: section.id, name: section.name || section.id }));
}

function searchSubsections(query, settings = {}) {
  const terms = getSearchTerms(query);
  const queryText = normalizeSearchText(query);
  return buildSubsectionEntries(settings)
    .filter(({ subsection, sectionId, sectionName }) =>
      includesAllTerms(`${subsection.id} ${subsection.name || ""} ${sectionId} ${sectionName}`, terms)
    )
    .map((entry) => ({
      ...entry,
      label: normalizeSearchText(entry.subsection.name || entry.subsection.id),
      score: getNamedItemSearchScore(queryText, terms, entry.subsection.name, entry.subsection.id, entry.sectionName, entry.sectionId)
    }))
    .sort(compareScoredItems)
    .map(({ sectionId, sectionName, subsection }) => ({
      id: subsection.id,
      name: subsection.name || subsection.id,
      parentId: subsection.parentId || "",
      sectionId,
      sectionName,
      template: formatTemplateValue(subsection.template)
    }));
}

export function runCodexChatSearches(searches = [], options = {}) {
  return normalizeSearchRequests(searches).map((search) => ({
    query: search.query,
    tasks: searchTasks(search.query, options.tasks, options.settings),
    sections: searchSections(search.query, options.settings),
    subsections: searchSubsections(search.query, options.settings)
  }));
}

function promptIncludesCandidate(promptText, value) {
  const normalized = normalizeSearchText(value);
  return normalized.length >= THREE && (promptText.includes(normalized) || includesAllTerms(promptText, getSearchTerms(normalized)));
}

function getTermOverlapCount(promptTerms, candidateTerms) {
  return candidateTerms.filter((term) => promptTerms.includes(term)).length;
}

function addUniqueQuery(queries, query) {
  const normalized = String(query || "").trim();
  if (normalized && !queries.includes(normalized)) {
    queries.push(normalized);
  }
}

export function buildCodexChatPreSearches(prompt = "", options = {}) {
  const promptText = normalizeSearchText(prompt);
  const promptTerms = getPromptSearchTerms(prompt);
  if (!promptText || !promptTerms.length) {return [];}
  const queries = [];
  (options.settings?.sections || []).forEach((section) => {
    if (promptIncludesCandidate(promptText, section?.name || section?.id)) {addUniqueQuery(queries, section.name || section.id);}
  });
  buildSubsectionEntries(options.settings).forEach(({ subsection }) => {
    if (promptIncludesCandidate(promptText, subsection?.name || subsection?.id)) {addUniqueQuery(queries, subsection.name || subsection.id);}
  });
  (Array.isArray(options.tasks) ? options.tasks : []).forEach((task) => {
    const titleTerms = getPromptSearchTerms(task?.title);
    const minOverlap = titleTerms.length < THREE ? titleTerms.length : THREE;
    if (promptIncludesCandidate(promptText, task?.title) || (titleTerms.length >= TWO && getTermOverlapCount(promptTerms, titleTerms) >= minOverlap)) {
      addUniqueQuery(queries, task.title);
    }
  });
  return queries.slice(0, THREE).map((query) => ({ query }));
}

export function buildCodexChatInitialSearchContext(prompt = "", options = {}) {
  const results = runCodexChatSearches(buildCodexChatPreSearches(prompt, options), options)
    .filter((result) => result.tasks.length || result.sections.length || result.subsections.length);
  const formatted = formatCodexChatSearchResults(results);
  return formatted ? `Preloaded in-app search results for likely matches:\n${formatted}` : "";
}

function formatSearchList(items, formatter) {
  return items.length ? items.map(formatter).join("\n") : "- none";
}

export function formatCodexChatSearchResults(results = []) {
  return (Array.isArray(results) ? results : []).map((result, index) => [
    `Search ${index + 1}: "${result.query}"`,
    `Tasks:\n${formatSearchList(result.tasks || [], (task) => `- id=${task.id}; title=${task.title}; status=${task.status}; section=${task.sectionName}(${task.section}); subsection=${task.subsectionName}(${task.subsection}); priority=${task.priority}; durationMin=${task.durationMin}`)}`,
    `Sections:\n${formatSearchList(result.sections || [], (section) => `- id=${section.id}; name=${section.name}`)}`,
    `Subsections:\n${formatSearchList(result.subsections || [], (subsection) => `- id=${subsection.id}; name=${subsection.name}; section=${subsection.sectionName}(${subsection.sectionId}); parent=${subsection.parentId || "none"}; template=${subsection.template || "none"}`)}`
  ].join("\n")).join("\n\n");
}

export async function resolveCodexChatSearchResponse(responseText, request, options, sendRequest) {
  const parsed = parseCodexChatSearchRequests(responseText);
  if (!parsed.searches.length) {return parsed.reply;}
  const results = formatCodexChatSearchResults(runCodexChatSearches(parsed.searches, options));
  const prompt = [
    request.prompt,
    `ASSISTANT:\n${parsed.reply || "Requested in-app search."}`,
    `SYSTEM:\nIn-app search results:\n${results || "- none"}`,
    "USER:\nUse these search results to answer the original request. Include task action markup only if a create, update, or delete is needed."
  ].filter(Boolean).join("\n\n");
  const followUp = await sendRequest({ ...request, prompt });
  if (!followUp?.ok) {
    throw new Error(followUp?.error || "Codex chat search follow-up failed.");
  }
  return stripCodexChatSearchRequests(followUp.text || "");
}
