import {
  JIRA_DUE_DATE_PARAM,
  JIRA_ISSUE_ORIGIN,
  JIRA_ISSUE_PATH_PATTERN,
  JIRA_PRIORITY_PARAM,
  JIRA_START_DATE_PARAM,
  JIRA_TASK_PRIORITY_BY_CODE
} from "./constants.js";
import { parseLocalDateOnlyInput } from "./local-date.js";

function getJiraIssueUrl(link) {
  let url;
  try {
    url = new URL(link);
  } catch {
    return undefined;
  }
  return url.origin === JIRA_ISSUE_ORIGIN && JIRA_ISSUE_PATH_PATTERN.test(url.pathname) ? url : undefined;
}

function readSingleParam(params, name) {
  const values = params.getAll(name);
  return values.length === 1 ? values[0] : undefined;
}

function readJiraDate(params, name) {
  const date = readSingleParam(params, name);
  return parseLocalDateOnlyInput(date) ? date : undefined;
}

export function getJiraTaskDefaults(link) {
  const url = getJiraIssueUrl(link);
  if (!url) {return {};}
  const { searchParams } = url;
  const code = readSingleParam(searchParams, JIRA_PRIORITY_PARAM)?.toUpperCase();
  return {
    priority: Object.hasOwn(JIRA_TASK_PRIORITY_BY_CODE, code) ? JIRA_TASK_PRIORITY_BY_CODE[code] : undefined,
    deadline: readJiraDate(searchParams, JIRA_DUE_DATE_PARAM),
    startFrom: readJiraDate(searchParams, JIRA_START_DATE_PARAM)
  };
}
