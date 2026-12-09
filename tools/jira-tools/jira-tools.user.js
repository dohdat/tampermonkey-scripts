// ==UserScript==
// @name         Jira Tools
// @namespace    skedpal-jira-tools
// @version      1.10.0
// @description  Adds Jira shortcuts, priority, date and Salesforce case URL markers, Skynet and SplunkBOT links, and troubleshooting and RCA prompts.
// @match        https://splunk.atlassian.net/*
// @match        *://*.atlassian.net/*
// @match        *://*/browse/*
// @match        *://*/jira/*
// @exclude      https://splunk.atlassian.net/wiki/*
// @grant        GM_setClipboard
// @updateURL    https://raw.githubusercontent.com/dohdat/tampermonkey-scripts/refs/heads/main/tools/jira-tools/jira-tools.user.js
// @downloadURL  https://raw.githubusercontent.com/dohdat/tampermonkey-scripts/refs/heads/main/tools/jira-tools/jira-tools.user.js
// ==/UserScript==

(function () {
    'use strict';

    const INJECT_GUARD_KEY = '__tmJiraToolsInjected';
    const SPLUNK_JIRA_ORIGIN = 'https://splunk.atlassian.net';
    const SALESFORCE_CASE_PARAM = 'salesforceCase';
    const SALESFORCE_CASE_LABEL = 'Salesforce Case #';
    const JIRA_PRIORITY_PARAM = 'priority';
    const JIRA_PRIORITY_SELECTOR = '[data-testid="issue-field-priority-readview-full.ui.priority.wrapper"]';
    const JIRA_PRIORITY_CODE = /^P[0-5](?=$|[\s:–—-])/i;
    const JIRA_DATE_PARAM_BY_FIELD = {
        duedate: 'dueDate',
        customfield_23101: 'startDate',
    };
    const JIRA_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const JIRA_EMPTY_DATE = /^Add (?:due |start )?date$/i;
    const JIRA_DISPLAY_DATE = /\b([A-Za-z]{3})\s+(\d{1,2}),\s+(\d{4})\b/;
    const ISSUE_URL_SYNC_DELAY = 300;
    const ISSUE_URL_POLL_INTERVAL = 1500;
    const COPY_PROMPT_RESET_DELAY = 1500;
    const COPY_ACTION_RESET_DELAY = 1200;
    const SPLUNKBOT_LINK_CONTAINER = 'jira-splunkbot-container';

    if (window[INJECT_GUARD_KEY]) return;
    window[INJECT_GUARD_KEY] = true;

    const cardCleanups = new Map();
    const detailButtonCleanups = new Map();
    const actionButtonCleanups = new Map();
    const copyFeedback = new Map();
    let issueUrlTimer;

    const FIELD_LABELS = {
        description: ['Description'],
        affectsVersions: ['Affects versions', 'Affect versions', 'Affects Versions'],
        customerDeployment: ['Customer Deployment', 'Customer deployment'],
        missionTeam: ['Mission Team', 'Mission team'],
        components: ['Components', 'Component', 'Component(s)'],
        environment: ['Environment', 'Environments']
    };

    const BUTTON_ID = 'tm-copy-jira-fields-btn';
    const EPIC_BUTTON_ID = 'tm-go-epic-btn';
    const SEARCH_BUTTON_ID = 'tm-go-search-btn';
    const RCA_BUTTON_ID = 'tm-rca-btn';
    const STYLE_ID = 'tm-jira-copy-go-style';

    const EPIC_URL = 'https://splunk.atlassian.net/browse/ITSI-41436';
    const SEARCH_URL = 'https://splunk.atlassian.net/issues/?jql=parent%3DITSI-41436%20ORDER%20BY%20rank';

    async function writeClipboard(text) {
        if (navigator.clipboard?.writeText) {
            try {
                await navigator.clipboard.writeText(text);
                return;
            } catch {
                // Continue with the userscript manager or the DOM clipboard fallback.
            }
        }

        if (typeof GM_setClipboard === 'function') {
            GM_setClipboard(text);
            return;
        }

        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.style.position = 'fixed';
        textarea.style.left = '-9999px';
        textarea.readOnly = true;
        textarea.setAttribute('data-test-skedpal', 'jira-copy-prompt-fallback');
        document.body.appendChild(textarea);

        try {
            textarea.select();
            if (!document.execCommand('copy')) throw new Error('Clipboard copy failed');
        } finally {
            textarea.remove();
        }
    }

    async function copyWithFeedback(button, text, successLabel, resetDelay) {
        if (copyFeedback.has(button)) return;
        const previousLabel = button.textContent;
        const previousTitle = button.title;
        let timer;

        function reset() {
            window.clearTimeout(timer);
            button.textContent = previousLabel;
            button.title = previousTitle;
            button.disabled = false;
            copyFeedback.delete(button);
        }

        copyFeedback.set(button, reset);
        button.disabled = true;
        let label = successLabel;

        try {
            await writeClipboard(text);
        } catch {
            label = 'Copy failed';
        }

        if (copyFeedback.get(button) !== reset) return;
        button.textContent = label;
        button.title = label;
        timer = window.setTimeout(reset, resetDelay);
    }

    // Issue links and troubleshooting prompt
    const JIRA_CUSTOMER_ISSUE_PROMPT_BODY = `Jira Tickets
https://splunk.atlassian.net/browse/ITSI-43836: ITSI v4.21.1 is not accessible with Splunk 10.2.1 and is showing a 500 Internal Server Error. [On-Prem]
ITSI-40536
https://splunk.atlassian.net/browse/ITSI-40536
NATS nats-js.conf does not automatically remove decommissioned SHC members, leaving stale routes and causing Rules Engine/NATS instability after SH removal.
ITSI-41265
https://splunk.atlassian.net/browse/ITSI-41265
Enhancement request to automatically update NATS route configuration when SHC membership changes.
ITSI-39557
https://splunk.atlassian.net/browse/ITSI-39557
ITSI scheduled backups became extremely slow after upgrade due to NATS failures and massive growth in itsi_notable_group_system and itsi_notable_group_user collections.
ITSI-41356
https://splunk.atlassian.net/browse/ITSI-41356
After upgrade to 4.20.1, events stopped processing from itsi_tracked_alerts into itsi_grouped_alerts, preventing episode creation.
ITSI-35622
https://splunk.atlassian.net/browse/ITSI-35622
Smart Mode v2 / AI-assisted correlation engine initiative for ML-based alert grouping and scalable event correlation.
ITSI-3493
https://splunk.atlassian.net/browse/ITSI-3493
NEAP action queue registration issue causing actions to execute incorrectly or before episode state synchronization.
ITSI-6306
https://splunk.atlassian.net/browse/ITSI-6306
VictorOps/Splunk On-Call action UI bug preventing proper API key selection in ITSI action configuration.
ITSI-38346
https://splunk.atlassian.net/browse/ITSI-38346
Episode state mismatch issue where activity logs showed closed episodes but Episode Review page still displayed them as active or pending.
ITSI-38160
https://splunk.atlassian.net/browse/ITSI-38160
NEAP email actions appeared successful in activity logs but actions/emails were not actually executed after upgrade.
ITSI-37411
https://splunk.atlassian.net/browse/ITSI-37411
Large-scale Rules Engine performance issue involving skipped events, excessive periodic backfill, huge Java memory usage, and excessive active episodes.
ITSI-37556
https://splunk.atlassian.net/browse/ITSI-37556
NEAP actions and SNOW integrations stopped executing, with no episode activities being generated.
ITSI-42472
https://splunk.atlassian.net/browse/ITSI-42472
Duplicate HEC tokens after upgrade prevented notable ingestion into itsi_tracked_alerts, causing downstream Event Analytics failures.
ITSI-42447
https://splunk.atlassian.net/browse/ITSI-42447
Correlation searches intermittently failed to create notables even though scheduled searches returned matching events.
ITSI-42940
https://splunk.atlassian.net/browse/ITSI-42940
NATS and Rules Engine failed in FIPS-enabled environments due to incompatible OpenJDK/FIPS SSL handling.
ITSI-43057
https://splunk.atlassian.net/browse/ITSI-43057
Extreme action queue flood caused stale records in itsi_notable_event_actions_queue_lookup, preventing pending SNOW actions from executing.
ITSI-33838
https://splunk.atlassian.net/browse/ITSI-33838
Webhook integration feature for ITSI Event Analytics actions and NEAP workflows.
Related ADDON / SPL Tickets
ADDON-8986
https://splunk.atlassian.net/browse/ADDON-8986
ServiceNow add-on enhancement for retrieving incident details from correlation IDs during refresh operations.
ADDON-10403
https://splunk.atlassian.net/browse/ADDON-10403
Remedy add-on enhancement for retrieving Remedy incident details using correlation IDs.
SPL-169046
https://splunk.atlassian.net/browse/SPL-169046
Core SHC bug where multiple copies of itsi_event_grouping realtime searches ran concurrently, causing duplicate grouping behavior.
SPL-171341
https://splunk.atlassian.net/browse/SPL-171341
Follow-up Splunk platform fix related to duplicate realtime search scheduling.
SPL-188575
https://splunk.atlassian.net/browse/SPL-188575
Additional fix for duplicate realtime search execution in Splunk 7.3.x.
SPL-189811
https://splunk.atlassian.net/browse/SPL-189811
Additional fix for duplicate realtime search execution in Splunk 8.0.x.
SPL-229975
https://splunk.atlassian.net/browse/SPL-229975
Indexed realtime searches intermittently dropping ITSI events before Rules Engine processing.
SPL-247405
https://splunk.atlassian.net/browse/SPL-247405
Search concurrency/performance issue impacting ITSI realtime processing throughput.
Architecture / Runbooks / ERDs
ERD: Replace realtime search with NATS queue
https://splunk.atlassian.net/wiki/spaces/PROD/pages/1078374532253
Architecture design for replacing indexed realtime search with NATS-based queue ingestion.
Event Analytics: NATS
https://splunk.atlassian.net/wiki/spaces/~ssuryawanshi/pages/963492091966
Internal Event Analytics NATS architecture and implementation details.
ITSI EA NATS Runbook
https://splunk.atlassian.net/wiki/spaces/SUP/pages/3046432448
Support runbook for NATS setup, TLS, queue mode, metrics, and troubleshooting.
ITSI EA Correlations and Notables
https://splunk.atlassian.net/wiki/spaces/SUP/pages/3084697328
Runbook covering notable ingestion, correlation searches, and action execution.
ITSI EA NEAP and Episodes
https://splunk.atlassian.net/wiki/spaces/SUP/pages/3212131144
Runbook covering Rules Engine, NEAPs, episode lifecycle, backfill, and retention behavior.
ITSI EA Rules Engine common issues
https://splunk.atlassian.net/wiki/spaces/SUP/pages/3521875471
Common Rules Engine troubleshooting scenarios, scaling limits, skipped events, and backfill guidance.
ITSI EA Engineering Runbook
https://splunk.atlassian.net/wiki/spaces/PROD/pages/1078403271216
Engineering debugging queries, dashboards, RCA templates, and operational checks.
ITSI EA NEAP actions and third-party integrations
https://splunk.atlassian.net/wiki/spaces/SUP/pages/3403402343
Troubleshooting SNOW, Remedy, SOAR, PagerDuty, VictorOps, and NEAP action execution.
ERD: AI-based Alert Grouping / Smart Mode v2
https://splunk.atlassian.net/wiki/spaces/PROD/pages/313786607291
Design documentation for AI-assisted event grouping and ML-based correlation.
ERD: Webhook integration for ITSI EA
https://splunk.atlassian.net/browse/ITSI-33838
Webhook action integration design for Event Analytics.

Please compare the current customer issue against the above references and determine:

Whether this matches a known defect or limitation
Whether NATS queue mode or realtime mode is involved
Whether there are Rules Engine restarts, skipped events, or excessive backfill
Whether collection growth or action queue buildup exists
Whether HEC ingestion or KVStore synchronization is failing
Recommended workaround, mitigation, or upgrade path
Additional logs/SPL searches required for RCA if unresolved`;

    function normalizeWhitespace(value) {
        return String(value || '').replace(/\s+/g, ' ').trim();
    }

    function getIssueKeyFromUrl(issueUrl) {
        const match = String(issueUrl || '').match(/\/browse\/([A-Z][A-Z0-9]+-\d+)/i);
        return match ? match[1].toUpperCase() : '';
    }

    function getJiraIssueUrlFromPageUrl(pageUrl, origin) {
        const urlText = String(pageUrl || '');
        const issueKey = getIssueKeyFromUrl(urlText);

        if (issueKey && origin) {
            return origin + '/browse/' + issueKey;
        }

        try {
            const url = new URL(urlText);
            const selectedIssue = url.searchParams.get('selectedIssue');

            if (selectedIssue && /^[A-Z][A-Z0-9]+-\d+$/i.test(selectedIssue)) {
                return url.origin + '/browse/' + selectedIssue.toUpperCase();
            }
        } catch (urlError) {
            return urlText;
        }

        return urlText;
    }

    function buildJiraCustomerIssuePrompt(issueUrl) {
        const normalizedIssueUrl = normalizeWhitespace(issueUrl);
        const issueContext = normalizedIssueUrl
            ? 'Current customer issue: ' + normalizedIssueUrl + '\n\n'
            : '';

        return (
            'Use skynet or splunkbot to search. Here are related Jira tickets and references that may help with troubleshooting, identifying known defects, understanding architecture behavior, or finding existing workarounds.\n\n' +
            issueContext +
            JIRA_CUSTOMER_ISSUE_PROMPT_BODY
        );
    }

    function applyButtonStyles(btn) {
        btn.style.padding = '2px 8px';
        btn.style.fontSize = '12px';
        btn.style.lineHeight = '18px';
        btn.style.whiteSpace = 'nowrap';
        btn.style.cursor = 'pointer';
        btn.style.borderRadius = '4px';
        btn.style.border = '1px solid var(--ds-border, #3c3f44)';
        btn.style.background = 'var(--ds-surface-overlay, #1f1f21)';
        btn.style.color = 'var(--ds-text, #f1f2f4)';
        btn.style.boxShadow = 'none';
    }

    function setButtonHoverBackground(btn) {
        btn.style.background =
            'var(--ds-background-neutral-subtle-hovered, #2c2f33)';
    }

    function setButtonDefaultBackground(btn) {
        btn.style.background = 'var(--ds-surface-overlay, #1f1f21)';
    }

    function getCurrentJiraIssueUrl() {
        return getJiraIssueUrlFromPageUrl(window.location.href, window.location.origin);
    }

    function createCardButton(options) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = options.className;
        btn.textContent = options.label;
        btn.title = options.title;
        btn.setAttribute('data-test-skedpal', options.testId);
        applyButtonStyles(btn);
        return btn;
    }

    function cleanupDetachedCardButtons() {
        cardCleanups.forEach(function cleanupIfDetached(cleanup, cardContainer) {
            if (!document.body.contains(cardContainer)) {
                cleanup();
                cardCleanups.delete(cardContainer);
            }
        });
    }

    function cleanupDetachedDetailButtons() {
        detailButtonCleanups.forEach(function cleanupIfDetached(
            cleanup,
            improveWrapper
        ) {
            if (!document.body.contains(improveWrapper)) {
                cleanup();
                detailButtonCleanups.delete(improveWrapper);
            }
        });
    }

    function addDetailCopyPromptButton() {
        cleanupDetachedDetailButtons();

        const improveWrapper = document.querySelector(
            '[data-testid="issue-improve-issue-dropdown.wrapper"]'
        );

        if (!improveWrapper || detailButtonCleanups.has(improveWrapper)) {
            return;
        }

        const copyPromptBtn = createCardButton({
            className: 'jira-copy-detail-prompt-btn',
            label: 'Copy prompt',
            title: 'Copy the ITSI troubleshooting prompt for this Jira ticket',
            testId: 'jira-copy-detail-prompt',
        });

        copyPromptBtn.style.marginLeft = '8px';

        function onDetailButtonMouseEnter(event) {
            setButtonHoverBackground(event.currentTarget);
        }

        function onDetailButtonMouseLeave(event) {
            setButtonDefaultBackground(event.currentTarget);
        }

        function onDetailCopyPromptClick(e) {
            e.stopPropagation();
            e.preventDefault();
            copyWithFeedback(copyPromptBtn, buildJiraCustomerIssuePrompt(getCurrentJiraIssueUrl()),
                'Copied', COPY_PROMPT_RESET_DELAY);
        }

        copyPromptBtn.addEventListener('mouseenter', onDetailButtonMouseEnter);
        copyPromptBtn.addEventListener('mouseleave', onDetailButtonMouseLeave);
        copyPromptBtn.addEventListener('click', onDetailCopyPromptClick);

        improveWrapper.after(copyPromptBtn);

        detailButtonCleanups.set(improveWrapper, function cleanupDetailButton() {
            copyFeedback.get(copyPromptBtn)?.();

            copyPromptBtn.removeEventListener('mouseenter', onDetailButtonMouseEnter);
            copyPromptBtn.removeEventListener('mouseleave', onDetailButtonMouseLeave);
            copyPromptBtn.removeEventListener('click', onDetailCopyPromptClick);
            copyPromptBtn.remove();
        });
    }

    function syncIssueLinksAndCards() {
        cleanupDetachedCardButtons();
        addDetailCopyPromptButton();

        // Convert sh-i- Node ID to a clickable link
        const nodeIdElement = document.querySelector(
            '[data-testid="issue-internal-fields.text-area.text-content-area"]'
        );
        if (nodeIdElement) {
            nodeIdElement.setAttribute('data-test-skedpal', 'jira-node-id');
            const nodeIdText = nodeIdElement.textContent.trim();
            const nodeIdMatch = nodeIdText.match(/\bsh-i-[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*/);

            if (nodeIdMatch && !nodeIdElement.querySelector('a')) {
                const nodeId = nodeIdMatch[0];
                const nodeLink = `https://skynet-search.splunkcloud.com/en-US/app/cloudops/search?earliest=-7d%40h&latest=now&q=search%20index%3Dcustomer_internal%20host%3D${encodeURIComponent(nodeId)}%20%7C%20head%20100&display.page.search.mode=fast&dispatch.sample_ratio=1&display.general.type=events&display.page.search.tab=events`;

                const anchor = document.createElement('a');
                anchor.href = nodeLink;
                anchor.target = '_blank';
                anchor.rel = 'noopener noreferrer';
                anchor.textContent = `Skynet link: ${nodeId}`;
                anchor.setAttribute('data-test-skedpal', 'jira-node-id-link');

                nodeIdElement.textContent = '';
                nodeIdElement.appendChild(anchor);
            }
        }

        // SFDC link
        const recordIdElement = document.querySelector(
            '[data-testid="issue.views.field.single-line-text.read-view.customfield_23001"]'
        );
        if (recordIdElement && !recordIdElement.querySelector('a')) {
            recordIdElement.setAttribute('data-test-skedpal', 'jira-sfdc-id');
            const recordId = recordIdElement.textContent.trim();
            const link = `https://splunk.lightning.force.com/lightning/r/Case/${encodeURIComponent(recordId)}/view`;

            const anchor = document.createElement('a');
            anchor.href = link;
            anchor.target = '_blank';
            anchor.rel = 'noopener noreferrer';
            anchor.textContent = recordId;
            anchor.setAttribute('data-test-skedpal', 'jira-sfdc-id-link');

            recordIdElement.textContent = '';
            recordIdElement.appendChild(anchor);
        }

        // SplunkBOT link
        const splunkbotRecordIdElement = document.querySelector(
            '[data-testid="issue.views.field.single-line-text.read-view.customfield_23000"]'
        );
        if (
            splunkbotRecordIdElement &&
            !splunkbotRecordIdElement.querySelector('.splunkbot-link')
        ) {
            splunkbotRecordIdElement.setAttribute(
                'data-test-skedpal',
                'jira-splunkbot-id'
            );
            const recordId = splunkbotRecordIdElement.textContent.trim();
            const splunkbotLink = `https://splunkbot.splunk.com/en-US/app/SplunkBOT/home?caseListView=selected&selectedCase=${encodeURIComponent(recordId)}`;

            const splunkbotAnchor = document.createElement('a');
            splunkbotAnchor.href = splunkbotLink;
            splunkbotAnchor.target = '_blank';
            splunkbotAnchor.rel = 'noopener noreferrer';
            splunkbotAnchor.textContent = 'View in SplunkBOT';
            splunkbotAnchor.className = 'splunkbot-link';
            splunkbotAnchor.setAttribute(
                'data-test-skedpal',
                'jira-splunkbot-link'
            );

            const container = document.createElement('div');
            container.style.marginLeft = '5px';
            container.setAttribute('data-test-skedpal', SPLUNKBOT_LINK_CONTAINER);
            container.appendChild(splunkbotAnchor);

            splunkbotRecordIdElement.appendChild(container);
        }

        // Add "Open in new tab" button to Jira board cards
        document.querySelectorAll(
            '[data-testid="software-board.board-container.board.card-container.card-with-icc"]'
        ).forEach((cardContainer) => {
            if (cardCleanups.has(cardContainer)) return;

            const issueLink = cardContainer.querySelector(
                '[data-testid="platform-card.common.ui.key.key"] a[href^="/browse/"]'
            );
            if (!issueLink) return;

            const { href, origin, pathname } = new URL(issueLink.href);
            if (origin !== SPLUNK_JIRA_ORIGIN || !pathname.startsWith('/browse/')) return;

            const footerSection =
                cardContainer.querySelector(
                    '[data-testid="platform-card.ui.card.card-content.footer"]'
                ) || cardContainer.querySelector('.yse7za_footer');

            if (!footerSection) return;

            const btn = createCardButton({
                className: 'jira-open-new-tab-btn',
                label: 'Open',
                title: 'Open issue in new tab',
                testId: 'jira-open-card-new-tab',
            });

            const copyPromptBtn = createCardButton({
                className: 'jira-copy-card-prompt-btn',
                label: 'Copy prompt',
                title: 'Copy the ITSI troubleshooting prompt for this Jira ticket',
                testId: 'jira-copy-card-prompt',
            });

            function onButtonMouseEnter(event) {
                setButtonHoverBackground(event.currentTarget);
            }

            function onButtonMouseLeave(event) {
                setButtonDefaultBackground(event.currentTarget);
            }

            function onOpenClick(e) {
                e.stopPropagation();
                e.preventDefault();
                window.open(href, '_blank', 'noopener,noreferrer');
            }

            function onCopyPromptClick(e) {
                e.stopPropagation();
                e.preventDefault();
                copyWithFeedback(copyPromptBtn, buildJiraCustomerIssuePrompt(href),
                    'Copied', COPY_PROMPT_RESET_DELAY);
            }

            btn.addEventListener('mouseenter', onButtonMouseEnter);
            btn.addEventListener('mouseleave', onButtonMouseLeave);
            btn.addEventListener('click', onOpenClick);
            copyPromptBtn.addEventListener('mouseenter', onButtonMouseEnter);
            copyPromptBtn.addEventListener('mouseleave', onButtonMouseLeave);
            copyPromptBtn.addEventListener('click', onCopyPromptClick);

            const wrapper = document.createElement('div');
            wrapper.style.display = 'inline-flex';
            wrapper.style.alignItems = 'center';
            wrapper.style.gap = '4px';
            wrapper.style.marginLeft = '8px';
            wrapper.setAttribute('data-test-skedpal', 'jira-card-actions');
            wrapper.appendChild(btn);
            wrapper.appendChild(copyPromptBtn);

            footerSection.appendChild(wrapper);

            cardCleanups.set(cardContainer, function cleanupCardButtons() {
                btn.removeEventListener('mouseenter', onButtonMouseEnter);
                btn.removeEventListener('mouseleave', onButtonMouseLeave);
                btn.removeEventListener('click', onOpenClick);
                copyFeedback.get(copyPromptBtn)?.();

                copyPromptBtn.removeEventListener('mouseenter', onButtonMouseEnter);
                copyPromptBtn.removeEventListener('mouseleave', onButtonMouseLeave);
                copyPromptBtn.removeEventListener('click', onCopyPromptClick);
                wrapper.remove();
            });
        });
    }

    // Jira issue URL markers
    function isIssuePage() {
        return location.origin === SPLUNK_JIRA_ORIGIN && /^\/browse\/[A-Z][A-Z0-9]*-\d+\/?$/i.test(location.pathname);
    }

    function getCaseFieldText(element) {
        let value = element.textContent;
        if (element.getAttribute('data-test-skedpal') === 'jira-splunkbot-id') {
            // The appended SplunkBOT link is an action rather than part of the case number.
            value = Array.from(element.childNodes)
                .filter((node) => node.getAttribute?.('data-test-skedpal') !== SPLUNKBOT_LINK_CONTAINER)
                .map((node) => node.textContent)
                .join('');
        }
        return normalizeWhitespace(value);
    }

    function isVisible(element, rect) {
        if (rect.width <= 0 || rect.height <= 0) return false;
        const style = window.getComputedStyle(element);
        return style.visibility !== 'hidden' && style.display !== 'none';
    }

    function findSalesforceCaseValue() {
        const labels = document.querySelectorAll('span, div, label, p, dt');
        const label = Array.from(labels).find((element) =>
            getCaseFieldText(element) === SALESFORCE_CASE_LABEL &&
            isVisible(element, element.getBoundingClientRect())
        );
        if (!label) return '';

        const labelRect = label.getBoundingClientRect();
        const labelCenter = (labelRect.top + labelRect.bottom) / 2;
        let caseNumber = '';
        let nearestLeft = Infinity;
        for (const element of document.querySelectorAll('span, div, a, p, dd')) {
            const value = getCaseFieldText(element);
            if (!/^\d{5,}$/.test(value)) continue;
            const rect = element.getBoundingClientRect();
            const center = (rect.top + rect.bottom) / 2;
            if (rect.left <= labelRect.right || rect.left >= nearestLeft ||
                Math.abs(center - labelCenter) > 18 || !isVisible(element, rect)) continue;
            caseNumber = value;
            nearestLeft = rect.left;
        }
        return caseNumber;
    }

    function getVisibleField(selector) {
        return Array.from(document.querySelectorAll(selector))
            .find((element) => isVisible(element, element.getBoundingClientRect()));
    }

    function getJiraDateValue(fieldId) {
        const field = getVisibleField(
            `[data-testid="issue.issue-view-layout.issue-view-date-field.${fieldId}"] ` +
            '[data-testid="issue-field-date.ui.issue-field-date--container"]'
        );
        if (!field) return undefined;

        const text = normalizeWhitespace(field.textContent);
        if (!text || JIRA_EMPTY_DATE.test(text)) return '';
        const parts = text.match(JIRA_DISPLAY_DATE);
        if (!parts) return undefined;
        const [, monthName, day, year] = parts;
        const month = JIRA_MONTHS.indexOf(monthName) + 1;
        if (!month) return undefined;

        const value = `${year}-${String(month).padStart(2, '0')}-${day.padStart(2, '0')}`;
        const date = new Date(`${value}T00:00:00Z`);
        return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value) ? value : undefined;
    }

    function syncIssueUrlParam(params, name, value) {
        if (value === undefined) return;
        const current = params.getAll(name);
        if (value && (current.length !== 1 || current[0] !== value)) {
            params.set(name, value);
        } else if (!value && current.length) {
            params.delete(name);
        }
    }

    function syncIssueUrl() {
        if (!isIssuePage()) return;

        const url = new URL(location.href);
        syncIssueUrlParam(url.searchParams, SALESFORCE_CASE_PARAM, findSalesforceCaseValue() || undefined);

        const priorityField = getVisibleField(JIRA_PRIORITY_SELECTOR);
        if (priorityField) {
            const priority = priorityField.textContent.trim().match(JIRA_PRIORITY_CODE)?.[0].toUpperCase() || '';
            syncIssueUrlParam(url.searchParams, JIRA_PRIORITY_PARAM, priority);
        }
        for (const [fieldId, param] of Object.entries(JIRA_DATE_PARAM_BY_FIELD)) {
            syncIssueUrlParam(url.searchParams, param, getJiraDateValue(fieldId));
        }

        if (url.href !== location.href) {
            window.history.replaceState(window.history.state, '', url.href);
        }
    }

    function scheduleIssueUrlSync() {
        window.clearTimeout(issueUrlTimer);
        if (isIssuePage()) issueUrlTimer = window.setTimeout(syncIssueUrl, ISSUE_URL_SYNC_DELAY);
    }

    // Jira shortcuts and RCA prompt
    function normalizeText(node) {
        if (!node) return '';
        let text = (node.innerText || node.textContent || '').replace(/\u00A0/g, ' ');
        return text
            .replace(/[ \t]+/g, ' ')
            .replace(/[ \t]*\n[ \t]*/g, '\n')
            .replace(/\n{3,}/g, '\n\n')
            .trim();
    }

    function normLabel(s) {
        return (s || '')
            .replace(/\u00A0/g, ' ')
            .replace(/\s*:\s*$/, '')
            .replace(/[ \t]+/g, ' ')
            .trim()
            .toLowerCase();
    }

    function textBySelectors(selectors) {
        for (const sel of selectors) {
            const el = document.querySelector(sel);
            const t = normalizeText(el);
            if (t) return t;
        }
        return '';
    }

    function valueByLabel(label) {
        const want = normLabel(label);
        const candidates = Array.from(
            document.querySelectorAll('h1,h2,h3,h4,dt,label,span,div,strong,th')
        ).filter(el => el.childElementCount <= 2 && normLabel(el.textContent) === want);

        for (const labelEl of candidates) {
            const nodes = [
                labelEl.nextElementSibling,
                labelEl.parentElement && labelEl.parentElement.nextElementSibling,
                labelEl.closest('section,article,div,li,tr,dl,tbody')
            ].filter(Boolean);

            for (const node of nodes) {
                const containers = [
                    node,
                    node.querySelector('.ak-renderer-document'),
                    node.querySelector('dd'),
                    node.querySelector('.value'),
                    node.querySelector('.field-value'),
                    node.querySelector('ul,ol,p')
                ].filter(Boolean);

                for (const c of containers) {
                    const t = normalizeText(c);
                    if (t && normLabel(t) !== want) return t;
                }
            }
        }
        return '';
    }

    function getDescription() {
        return textBySelectors([
            '[data-testid="issue-field-description.view"]',
            '#description-val'
        ]) || valueByLabel('Description');
    }

    function getAffectsVersions() {
        return textBySelectors([
            '[data-testid="issue-field-versions.view"]',
            '#versions-val'
        ]) || valueByLabel('Affects versions');
    }

    function getCustomerDeployment() {
        return valueByLabel('Customer Deployment');
    }

    function getMissionTeam() {
        return valueByLabel('Mission Team');
    }

    function getComponents() {
        return textBySelectors([
            '[data-testid="issue-field-components.view"]',
            '#components-val'
        ]) || valueByLabel('Components');
    }

    function getEnvironment() {
        return textBySelectors([
            '[data-testid="issue-field-environment.view"]',
            '#environment-val'
        ]) || valueByLabel('Environment');
    }

    function getComments() {
        const comments = [];
        document.querySelectorAll('[data-testid^="issue-comment"]').forEach(c => {
            const author = normalizeText(c.querySelector('h3 span')) || 'Unknown';
            const time = normalizeText(c.querySelector('time'));
            const body = normalizeText(c.querySelector('.ak-renderer-document'));
            if (!body) return;
            comments.push(`${author}${time ? ` (${time})` : ''}\n${body}`);
        });
        return comments.join('\n\n---\n\n');
    }

    function buildClipboardText() {
        const parts = [];

        parts.push(
`Review this Jira using mcp_servers.atlassian:
${window.location.href}

Required actions:
- Review attachments and comments for logs, timelines, or prior analysis.
- Actively search for similar *closed* Jira cases with matching symptoms.
- Review Confluence runbooks and extract **page-level and section-level** guidance only.
Generic or top-level runbook links are NOT sufficient.`
    );

        parts.push(
`
Codex must respond as if helping Dat craft an internal escalation or Jira comment to Support.

HARD REQUIREMENTS (do not skip):

1. Evidence-based guidance only
Every troubleshooting step MUST be justified by one of the following:
- A specific Confluence runbook page AND section name
- A summarized closed Jira case (case ID + 1–2 sentence outcome)
- Or an explicit statement: "No internal reference found for this step"

2. Runbook usage rules
When referencing runbooks:
- Name the exact Confluence page
- Mention the relevant section header
- Summarize what that section instructs
Do NOT include generic runbook links without context.

Primary runbooks to search:
- ITSI EA Engineering Runbook
  https://splunk.atlassian.net/wiki/spaces/PROD/pages/1078151789172/ITSI+EA+Engineering+Runbook
- ITSI – EA NATS Runbook
  https://splunk.atlassian.net/wiki/spaces/SUP/pages/1078743466218/ITSI+-+EA+NATS+Runbook
- Troubleshooting App: ITSI
  https://splunk.atlassian.net/wiki/spaces/SUP/pages/3046432448

3. Similar closed cases
Search for closed Jira cases with similarity based on:
- Duplicate incidents or duplicate NEAP execution
- Episodes triggering multiple external actions
- ServiceNow or external ticketing integrations
- NATS-based ingestion or action queue retries

If no similar case is found, explicitly state:
"No similar closed Jira case found."

Unknown or New Issue Handling (Investigation Mode):

If no matching runbook section or similar closed Jira case is found, Codex must switch to Investigation Mode.

In Investigation Mode:
- Treat the issue as a potentially new or undocumented behavior.
- Do not assume product defects or known bugs.
- Form a hypothesis based on architecture and data flow.
- Propose validation and isolation steps instead of fixes.
- Clearly label steps as "Investigation" or "Hypothesis Validation".

Codex must explicitly state:
"No existing runbook or prior Jira case found. Proceeding with investigation."

Investigation output must include:
- Hypothesis of what component may be misbehaving
- What signals, logs, or metrics would confirm or falsify the hypothesis
- How to safely reproduce or narrow scope without customer impact

RESPONSE STRUCTURE (strict):

Summary / Context:
Concise technical hypothesis grounded in Jira data.

Recommended Steps / Troubleshooting:
Step-by-step actions.
Each step must cite a runbook section or a prior Jira case.
If none exists, state that explicitly.

References:
- Confluence page title + section name
- Closed Jira cases (ID + short summary)
If none exist, say so.

Notes for Support:
Validation steps, customer communication tips, and caveats.

If additional info is required before proceeding:
List the exact logs or artifacts to request, such as:
- itsi_event_grouping.log
- itsi_rules_engine.log
- itsi_notable_events.conf
- itsi_notable_event_actions_queue_lookup output
- TA-SNOW logs, scheduler.log, splunkd.log

Focus areas include:
ITSI Episodes, NEAP, Action Queue behavior, NATS queue mode, and external ticketing integrations.
`
    );

        return parts.join('\n\n').trim();
    }


    function buildRCAText() {
        const parts = [];

        parts.push(
`Act as a senior SRE / ITSI engineer.
Populate the Root Cause Analysis table with concise, technical entries.
If something does not apply, say Not required or N/A.

Context:`
        );

        [
            ['Description', getDescription()],
            ['Affects versions', getAffectsVersions()],
            ['Customer Deployment', getCustomerDeployment()],
            ['Mission Team', getMissionTeam()],
            ['Components', getComponents()],
            ['Environment', getEnvironment()],
            ['Comments', getComments()]
        ].forEach(([k, v]) => {
            if (v) parts.push(`${k}:\n${v}`);
        });

        parts.push(`
Generate a Root Cause Analysis in table format with two columns: "Field" and "Comments".

Root cause data collection
- Issue category (Documentation, Enhancement Request, Code Defect, Monitoring or Dashboard, Performance or Scalability, Stability, Core Issue, Config Issue)
- What is the issue?
- What is the root cause?
- Is it a fix or a workaround?
- How to prevent similar issues in the future?
- Mean time to resolve

Action
- Summary of the resolution?
- Any runbook updates required? (answer strictly with Yes, No, or N/A, Do not add any explanation, justification, or additional text.)
- Any dashboard updates required? (answer strictly with Yes, No, or N/A, Do not add any explanation, justification, or additional text.)
- Any logging changes required? (answer strictly with Yes, No, or N/A, Do not add any explanation, justification, or additional text.)
- Any pre-validation required in code? (answer strictly with Yes, No, or N/A, Do not add any explanation, justification, or additional text.)
- Any ITSI documentation changes required? (answer strictly with Yes, No, or N/A, Do not add any explanation, justification, or additional text.)
- Test automation added (answer strictly with Yes, No, or N/A, Do not add any explanation, justification, or additional text.)

Each row must correspond to one bullet above.
Use concise, technical language.
If information is missing, state assumptions explicitly.
`);


        return parts.join('\n\n').trim();
    }

    function onCopyFieldsClick(event) {
        copyWithFeedback(event.currentTarget, buildClipboardText(), 'Copied!', COPY_ACTION_RESET_DELAY);
    }

    function onRCAClick(event) {
        copyWithFeedback(event.currentTarget, buildRCAText(), 'RCA Copied!', COPY_ACTION_RESET_DELAY);
    }

    function onEpicClick() {
        location.href = EPIC_URL;
    }

    function onSearchClick() {
        location.href = SEARCH_URL;
    }

    function removeActionButton(id) {
        actionButtonCleanups.get(id)?.();
        actionButtonCleanups.delete(id);
    }

    function ensureButtons() {
        if (isIssuePage()) {
            addButton(BUTTON_ID, 'Copy Jira Fields', onCopyFieldsClick, 24);
            addButton(RCA_BUTTON_ID, 'RCA', onRCAClick, 144);
        } else {
            removeActionButton(BUTTON_ID);
            removeActionButton(RCA_BUTTON_ID);
        }

        addButton(EPIC_BUTTON_ID, 'Go to Epic', onEpicClick, 64);
        addButton(SEARCH_BUTTON_ID, 'Go to Search', onSearchClick, 104);
    }

    function addButton(id, text, handler, bottom) {
        if (document.getElementById(id)) return;
        removeActionButton(id);
        const button = document.createElement('button');
        button.id = id;
        button.type = 'button';
        button.textContent = text;
        button.style.bottom = bottom + 'px';
        button.setAttribute('data-test-skedpal', id);
        button.addEventListener('click', handler);
        document.body.appendChild(button);

        actionButtonCleanups.set(id, function cleanupActionButton() {
            copyFeedback.get(button)?.();
            button.removeEventListener('click', handler);
            button.remove();
        });
    }

    const styleBlock = `
    #${BUTTON_ID}, #${EPIC_BUTTON_ID}, #${SEARCH_BUTTON_ID}, #${RCA_BUTTON_ID} {
      position: fixed;
      right: 24px;
      z-index: 2147483647;
      height: 32px;
      padding: 0 12px;
      border-radius: 3px;
      border: none;
      font-size: 14px;
      font-weight: 500;
      cursor: pointer;
      color: #fff;
    }
    #${BUTTON_ID} { background: #0052CC; }
    #${EPIC_BUTTON_ID} { background: #00875A; }
    #${SEARCH_BUTTON_ID} { background: #6554C0; }
    #${RCA_BUTTON_ID} { background: #FF8B00; }
    `;

    if (!document.getElementById(STYLE_ID)) {
        const s = document.createElement('style');
        s.id = STYLE_ID;
        s.setAttribute('data-test-skedpal', STYLE_ID);
        s.textContent = styleBlock;
        document.head.appendChild(s);
    }

    function cleanUpButtons(cleanups) {
        for (const cleanup of cleanups.values()) cleanup();
        cleanups.clear();
    }

    function syncPage() {
        if (!document.body) return;
        const onSplunkJira = location.origin === SPLUNK_JIRA_ORIGIN;
        if (onSplunkJira && /^\/wiki(?:\/|$)/.test(location.pathname)) {
            cleanUpButtons(cardCleanups);
            cleanUpButtons(detailButtonCleanups);
            cleanUpButtons(actionButtonCleanups);
            return;
        }

        ensureButtons();
        if (onSplunkJira) {
            syncIssueLinksAndCards();
            scheduleIssueUrlSync();
        }
    }

    const observer = new MutationObserver(syncPage);
    const issueUrlInterval = location.origin === SPLUNK_JIRA_ORIGIN
        ? window.setInterval(syncIssueUrl, ISSUE_URL_POLL_INTERVAL)
        : undefined;

    function onPageHide(event) {
        if (event.persisted) return;
        observer.disconnect();
        window.clearInterval(issueUrlInterval);
        window.clearTimeout(issueUrlTimer);
        window.removeEventListener('popstate', syncPage);
        window.removeEventListener('pagehide', onPageHide);
        cleanUpButtons(cardCleanups);
        cleanUpButtons(detailButtonCleanups);
        cleanUpButtons(actionButtonCleanups);
    }

    window.addEventListener('popstate', syncPage);
    window.addEventListener('pagehide', onPageHide);
    observer.observe(document.documentElement, { childList: true, subtree: true });
    syncPage();
})();
