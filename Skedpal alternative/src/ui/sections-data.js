import {
  DEFAULT_TASK_DURATION_MIN,
  DEFAULT_TASK_MIN_BLOCK_MIN,
  DEFAULT_TASK_PRIORITY,
  DEFAULT_TASK_REPEAT,
  SUBTASK_SCHEDULE_PARALLEL
} from "./constants.js";
import { normalizeSubtaskScheduleMode } from "./utils.js";
import { state } from "./state/page-state.js";
import { normalizeGuestEmails } from "./calendar-create-guests.js";
import { SUBSECTION_DEADLINE_MODE_DATE } from "../core/constants.js";

export function getSectionById(id) {
  return (state.settingsCache.sections || []).find((s) => s.id === id);
}

export function getSectionName(id) {
  if (!id) {return "";}
  const section = getSectionById(id);
  if (section?.name) {return section.name;}
  if (id === "section-work-default") {return "Work";}
  if (id === "section-personal-default") {return "Personal";}
  return "";
}

export function getSubsectionsFor(sectionId) {
  const subsections = state.settingsCache.subsections || {};
  let list = subsections[sectionId] || [];
  if (!list.length) {
    const section = getSectionById(sectionId);
    const nameKey = section?.name || "";
    if (nameKey && Array.isArray(subsections[nameKey])) {
      list = subsections[nameKey];
    }
  }
  return (list || []).map((s) => {
    const template = {
      title: "",
      link: "",
      taskTemplateId: "",
      durationMin: DEFAULT_TASK_DURATION_MIN,
      minBlockMin: DEFAULT_TASK_MIN_BLOCK_MIN,
      priority: DEFAULT_TASK_PRIORITY,
      deadlineMode: SUBSECTION_DEADLINE_MODE_DATE,
      deadline: "",
      deadlineDays: "",
      startFrom: "",
      guestEmails: [],
      scheduleGroupId: "",
      scheduleGroupName: "",
      scheduleGroupMode: "",
      repeat: { ...DEFAULT_TASK_REPEAT },
      timeMapIds: [],
      zoneId: "",
      subtaskScheduleMode: SUBTASK_SCHEDULE_PARALLEL,
      ...(s.template || {})
    };
    return {
      favorite: false,
      showWhenEmptyInFavorites: false,
      parentId: "",
      ...s,
      template: {
        ...template,
        guestEmails: normalizeGuestEmails(template.guestEmails || []),
        subtaskScheduleMode: normalizeSubtaskScheduleMode(template.subtaskScheduleMode)
      }
    };
  });
}

function buildReferenceCandidates(value) {
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) {
    return [value];
  }
  return [value, `https://${value}`];
}

function normalizeReferenceHost(rawHost = "") {
  const host = (rawHost || "").replace(/^www\./i, "").toLowerCase();
  if (host === "slack.com" || host.endsWith(".slack.com")) {
    return "slack.com";
  }
  return host;
}

function normalizeParsedReferenceUrl(url) {
  const host = normalizeReferenceHost(url.hostname || "");
  const path = (url.pathname || "").replace(/\/+$/u, "");
  const search = url.search || "";
  return `${host}${path === "/" ? "" : path}${search}`;
}

function parseReferenceCandidate(candidate) {
  try {
    return normalizeParsedReferenceUrl(new URL(candidate));
  } catch {
    return "";
  }
}

function parseReferenceLink(rawValue) {
  const value = String(rawValue || "").trim();
  if (!value) {return "";}
  const candidates = buildReferenceCandidates(value);
  for (const candidate of candidates) {
    const normalized = parseReferenceCandidate(candidate);
    if (normalized) {
      return normalized;
    }
  }
  return normalizeReferenceHost(value).replace(/\/+$/u, "").toLowerCase();
}

function getReferenceLinks(rawValue) {
  return String(rawValue || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

function hasReferenceMatch(targetValue, referenceValue) {
  if (!targetValue || !referenceValue) {return false;}
  if (targetValue === referenceValue) {return true;}
  if (!targetValue.startsWith(referenceValue)) {return false;}
  const boundary = targetValue.charAt(referenceValue.length);
  return boundary === "/" || boundary === "?" || boundary === "&" || boundary === "#";
}

function escapeReferencePattern(value = "") {
  return value.replace(/[|\\{}()[\]^$+?.]/gu, "\\$&");
}

function getWildcardReferenceMatchScore(targetValue, referenceValue) {
  if (!targetValue || !referenceValue.includes("*")) {return 0;}
  const pattern = `^${referenceValue.split("*").map(escapeReferencePattern).join(".*")}$`;
  return new RegExp(pattern, "u").test(targetValue)
    ? referenceValue.replace(/\*/gu, "").length
    : 0;
}

function getReferenceMatchScore(referenceLink, targetLink) {
  const targetValue = parseReferenceLink(targetLink);
  return getReferenceLinks(referenceLink).reduce((bestScore, referenceLinkValue) => {
    const referenceValue = parseReferenceLink(referenceLinkValue);
    const wildcardScore = getWildcardReferenceMatchScore(targetValue, referenceValue);
    if (wildcardScore) {return Math.max(bestScore, wildcardScore);}
    if (!hasReferenceMatch(targetValue, referenceValue)) {return bestScore;}
    return Math.max(bestScore, referenceValue.length);
  }, 0);
}

export function findSubsectionMatchByReferenceLink(targetLink = "") {
  if (!parseReferenceLink(targetLink)) {return null;}
  const sections = Array.isArray(state.settingsCache.sections) ? state.settingsCache.sections : [];
  let bestMatch = null;

  sections.forEach((section) => {
    const subsectionList = getSubsectionsFor(section.id);
    const parentIds = new Set(
      subsectionList.map((subsection) => subsection.parentId || "").filter(Boolean)
    );
    subsectionList.forEach((subsection) => {
      if (parentIds.has(subsection.id)) {return;}
      const score = getReferenceMatchScore(subsection?.template?.link, targetLink);
      if (!score) {return;}
      if (!bestMatch || score > bestMatch.score) {
        bestMatch = {
          sectionId: section.id,
          subsectionId: subsection.id,
          score
        };
      }
    });
  });

  if (!bestMatch) {return null;}
  return {
    sectionId: bestMatch.sectionId,
    subsectionId: bestMatch.subsectionId
  };
}
