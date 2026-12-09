const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const script = new vm.Script(fs.readFileSync(path.join(__dirname, 'jira-tools.user.js'), 'utf8'));
const prioritySelector = '[data-testid="issue-field-priority-readview-full.ui.priority.wrapper"]';
const jiraDateContainer = '[data-testid="issue-field-date.ui.issue-field-date--container"]';

function makeField(textContent, hidden = false) {
    return {
        textContent,
        getBoundingClientRect: () => ({ width: hidden ? 0 : 100, height: 20 })
    };
}

function startJiraUrlSync(href) {
    const location = new URL(href);
    const state = { page: 'issue' };
    const fixture = { fields: [], dateFields: {}, location, replacements: 0 };
    const window = {
        addEventListener() {},
        getComputedStyle: () => ({ visibility: 'visible', display: 'block' }),
        setInterval(callback) { fixture.sync = callback; },
        history: {
            state,
            replaceState(value, _title, url) {
                assert.equal(value, state);
                location.href = url;
                fixture.replacements += 1;
            }
        }
    };
    const document = {
        documentElement: {},
        getElementById: () => ({}),
        querySelectorAll(selector) {
            if (selector === prioritySelector) return fixture.fields;
            for (const [id, fields] of Object.entries(fixture.dateFields)) {
                if (selector === `[data-testid="issue.issue-view-layout.issue-view-date-field.${id}"] ${jiraDateContainer}`) {
                    return fields;
                }
            }
            return [];
        }
    };
    class MutationObserver {
        observe() {}
    }
    script.runInNewContext({ window, location, document, MutationObserver, URL });
    return fixture;
}

test('writes the visible priority, preserves other URL state, and tracks priority changes', () => {
    const fixture = startJiraUrlSync('https://splunk.atlassian.net/browse/ALAC-872?salesforceCase=0123456#details');
    fixture.fields = [makeField('P5-Low', true), makeField('P2-High')];
    fixture.sync();
    assert.equal(fixture.location.href, 'https://splunk.atlassian.net/browse/ALAC-872?salesforceCase=0123456&priority=P2#details');

    fixture.sync();
    assert.equal(fixture.replacements, 1);

    fixture.fields = [makeField('P1 - Critical')];
    fixture.sync();
    assert.equal(fixture.location.searchParams.get('priority'), 'P1');

    fixture.fields = [makeField('Unassigned')];
    fixture.sync();
    assert.equal(fixture.location.searchParams.has('priority'), false);
});

test('replaces duplicate markers and ignores pages outside the Jira issue view', () => {
    const fixture = startJiraUrlSync('https://splunk.atlassian.net/browse/ALAC-872?priority=P2&priority=P5');
    fixture.fields = [makeField('P2-High')];
    fixture.sync();
    assert.deepEqual(fixture.location.searchParams.getAll('priority'), ['P2']);

    fixture.location.href = 'https://splunk.atlassian.net/jira/software/projects/ALAC/boards/123';
    fixture.sync();
    assert.equal(fixture.location.searchParams.has('priority'), false);
});

test('writes visible, date-only markers alongside priority and other URL information', () => {
    const fixture = startJiraUrlSync('https://splunk.atlassian.net/browse/ALAC-872?salesforceCase=0123456#details');
    fixture.fields = [makeField('P2-High')];
    fixture.dateFields.duedate = [makeField('Due date: Nov 20, 2026 (overdue)Nov 20, 2026')];
    fixture.dateFields.customfield_23101 = [makeField('Jan 1, 2026', true), makeField('Nov 4, 2026')];

    fixture.sync();

    assert.equal(fixture.location.href, 'https://splunk.atlassian.net/browse/ALAC-872?salesforceCase=0123456&priority=P2&dueDate=2026-11-20&startDate=2026-11-04#details');
    assert.equal(fixture.replacements, 1);
});

test('clears dates when Jira clears the field and ignores invalid dates', () => {
    const fixture = startJiraUrlSync('https://splunk.atlassian.net/browse/ALAC-872?dueDate=2026-11-20');
    fixture.dateFields.duedate = [makeField('Add due date')];
    fixture.dateFields.customfield_23101 = [makeField('Feb 29, 2027')];

    fixture.sync();

    assert.equal(fixture.location.searchParams.has('dueDate'), false);
    assert.equal(fixture.location.searchParams.has('startDate'), false);
});
