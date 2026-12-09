import assert from "node:assert/strict";
import { describe, it } from "mocha";
import { getJiraTaskDefaults } from "../src/core/jira-task-defaults.js";

const jiraIssue = "https://splunk.atlassian.net/browse/ALAC-872";

describe("Jira task defaults", () => {
  it("converts Jira ranks to SkedPal's stored priority values", () => {
    for (const [code, value] of Object.entries({ P0: 5, P1: 5, P2: 4, P3: 3, P4: 2, P5: 1 })) {
      assert.strictEqual(getJiraTaskDefaults(`${jiraIssue}/?priority=${code}#details`).priority, value);
    }
    assert.strictEqual(getJiraTaskDefaults(`${jiraIssue}?priority=p2`).priority, 4);
  });

  it("ignores missing, invalid, and ambiguous priorities outside the trusted format", () => {
    for (const link of [
      "not a URL",
      jiraIssue,
      `${jiraIssue}?priority=P6`,
      `${jiraIssue}?priority=constructor`,
      `${jiraIssue}?priority=P2&priority=P5`,
      "https://splunk.atlassian.net/browse/not-an-issue?priority=P2",
      "https://splunk.atlassian.net.example.com/browse/ALAC-872?priority=P2",
      "http://splunk.atlassian.net/browse/ALAC-872?priority=P2"
    ]) {
      assert.strictEqual(getJiraTaskDefaults(link).priority, undefined, link);
    }
  });

  it("reads date-only URL markers independently and rejects ambiguous or impossible dates", () => {
    assert.deepStrictEqual(getJiraTaskDefaults(`${jiraIssue}?priority=P2&dueDate=2028-02-29&startDate=2028-02-03`), {
      priority: 4,
      deadline: "2028-02-29",
      startFrom: "2028-02-03"
    });
    assert.deepStrictEqual(getJiraTaskDefaults(`${jiraIssue}?dueDate=2027-02-29&startDate=2027-02-03`), {
      priority: undefined,
      deadline: undefined,
      startFrom: "2027-02-03"
    });
    assert.deepStrictEqual(getJiraTaskDefaults(`${jiraIssue}?dueDate=2026-11-20&dueDate=2026-11-30&startDate=2026-11-04T12:00:00Z`), {
      priority: undefined,
      deadline: undefined,
      startFrom: undefined
    });
    assert.deepStrictEqual(getJiraTaskDefaults("https://example.com/browse/ALAC-872?dueDate=2026-11-20"), {});
  });
});
