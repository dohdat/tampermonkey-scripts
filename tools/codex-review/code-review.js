// ==UserScript==
// @name         GitLab auto reviewers + review tools
// @namespace    http://tampermonkey.net/
// @version      0.53
// @description  Automatically add reviewers to GitLab merge requests and expose review prompt tooling
// @author       Mohammad Sh + Dat Do
// @match        https://cd.splunkdev.com/it-markets/app-itsi/-/merge_requests/*
// @match        https://cd.splunkdev.com/sparta/aie/itsi-ai-assistants/episode-summarization/-/merge_requests/*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=gitlab.com
// @updateURL    file:///D:/tampermonkey-scripts/tools/codex-review/code-review.js
// @downloadURL  file:///D:/tampermonkey-scripts/tools/codex-review/code-review.js
// @grant        none
// @license MIT
// ==/UserScript==

var GitLabAutoReviewers = (function () {
    'use strict';

    var ENABLE_LOGGING = true;

    var defaultReviewers = [
        '@mpawar',
        '@yfang',
        '@jessechung',
        '@aniketp',
        '@meharg',
        '@ssuryawanshi',
        '@skharnar',
        '@matthewscott',
        '@hoyeoll',
        '@samuellee',
        '@ekotler',
        '@jmak'
    ];

    var TIMING = {
        SHORT_DELAY: 200,
        MAX_WAIT_TIME: 5000,
        REVIEWER_STABLE_DELAY: 180,
        REVIEWER_READY_TIMEOUT: 4000
    };

    var CODEX_LAUNCHER = {
        URL: 'codex-review://open',
        PROJECT_PATH: 'C:\\Users\\datd\\Repos\\app-itsi',
        CLEANUP_DELAY: 1000,
        TITLE_PREFIX: 'codex-review',
        TITLE_MAX_LENGTH: 110
    };

    var COLLAPSE_CONFIG = {
        ENABLE_WHEN_OVER: 8,
        SHOW_FIRST: 5
    };

    var SELECTORS = {
        REVIEWER_BLOCK: '.block.reviewer',
        DROPDOWN: '.reviewers-dropdown.gl-ml-auto.gl-new-dropdown',
        DROPDOWN_BUTTON: '[data-testid="reviewers-edit-button"]',
        SEARCH_INPUT: '[data-testid="listbox-search-input"].gl-listbox-search-input',
        DROPDOWN_ITEM: '.gl-new-dropdown-item',
        USERNAME_ELEMENT: '.gl-text-subtle',
        ASSIGNEE_BLOCK: '.block.assignee',
        BRANCH_LINK: 'a.ref-container',
        MERGE_REQUEST_TITLE: '[data-testid="issuable-title"], .detail-page-header h1, h1.title',
        REVIEWER_VALUE_CONTAINER: '.value.hide-collapsed',
        REVIEWER_GRID: '[data-testid="reviewer"]'
    };

    var STATE = {
        expanded: false,
        refreshTimer: null,
        statusTimer: null,
        reviewersReady: false,
        reviewerLoadStartedAt: 0,
        reviewerLastCount: -1,
        reviewerStablePasses: 0
    };

    function sleep(ms) {
        return new Promise(function (resolve) {
            setTimeout(resolve, ms);
        });
    }

    function log(msg, type) {
        if (!ENABLE_LOGGING) return;
        if (!type) type = 'log';
        console[type]('[GitLab Auto Reviewers] ' + msg);
    }

    function findElement(selector, root) {
        return (root || document).querySelector(selector);
    }

    function isElementVisible(element) {
        if (!element || !element.isConnected || !element.getClientRects().length) return false;

        var styles = window.getComputedStyle(element);
        return styles.display !== 'none' && styles.visibility !== 'hidden';
    }

    function findVisibleElement(selector, root) {
        var elements = (root || document).querySelectorAll(selector);

        for (var i = 0; i < elements.length; i++) {
            if (isElementVisible(elements[i])) return elements[i];
        }

        return null;
    }

    function getOpenReviewerSearchInput() {
        var input = findVisibleElement(SELECTORS.SEARCH_INPUT);
        if (!input || input.getAttribute('aria-expanded') !== 'true') return null;

        return input;
    }

    async function waitForOpenReviewerSearchInput() {
        var startedAt = Date.now();

        while (Date.now() - startedAt < TIMING.MAX_WAIT_TIME) {
            var input = getOpenReviewerSearchInput();
            if (input) return input;

            await sleep(TIMING.SHORT_DELAY);
        }

        return null;
    }

    function setSearchInputValue(input, value) {
        var valueSetter = Object.getOwnPropertyDescriptor(
            window.HTMLInputElement.prototype,
            'value'
        ).set;

        valueSetter.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
    }

    function injectStyles() {
        if (document.getElementById('auto-reviewers-style')) return;

        var style = document.createElement('style');
        style.id = 'auto-reviewers-style';
        style.textContent =
            '.auto-reviewers-toolbar {' +
            '  display: flex;' +
            '  flex-wrap: wrap;' +
            '  align-items: center;' +
            '  gap: 0.75rem;' +
            '  margin-top: 0.75rem;' +
            '  padding: 0.875rem;' +
            '  border: 1px solid #43454f;' +
            '  border-radius: 12px;' +
            '  background: #171321;' +
            '}' +
            '.auto-reviewers-actions {' +
            '  display: flex;' +
            '  flex-wrap: wrap;' +
            '  gap: 0.625rem;' +
            '  flex: 1 1 420px;' +
            '}' +
            '.auto-reviewers-status {' +
            '  min-height: 1.25rem;' +
            '  font-size: 0.8125rem;' +
            '  font-weight: 600;' +
            '  color: #cbd5e1;' +
            '}' +
            '.auto-reviewers-status[data-tone="success"] {' +
            '  color: #86efac;' +
            '}' +
            '.auto-reviewers-status[data-tone="loading"] {' +
            '  color: #93c5fd;' +
            '}' +
            '.auto-reviewers-status[data-tone="loading"]::before {' +
            '  content: "";' +
            '  display: inline-block;' +
            '  width: 0.55rem;' +
            '  height: 0.55rem;' +
            '  margin-right: 0.45rem;' +
            '  border-radius: 999px;' +
            '  background: #60a5fa;' +
            '  box-shadow: 0 0 0 0 rgba(96, 165, 250, 0.55);' +
            '  animation: auto-reviewers-pulse 1.4s ease infinite;' +
            '}' +
            '.auto-reviewers-status[data-tone="error"] {' +
            '  color: #fca5a5;' +
            '}' +
            '.auto-reviewers-btn {' +
            '  display: inline-flex;' +
            '  align-items: center;' +
            '  justify-content: center;' +
            '  min-height: 2.25rem;' +
            '  padding: 0.5rem 0.875rem;' +
            '  border: 1px solid transparent;' +
            '  border-radius: 6px;' +
            '  cursor: pointer;' +
            '  font-size: 0.875rem;' +
            '  font-weight: 600;' +
            '  line-height: 1.1;' +
            '  transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;' +
            '  box-shadow: none;' +
            '}' +
            '.auto-reviewers-btn:hover {' +
            '  transform: none;' +
            '  box-shadow: none;' +
            '}' +
            '.auto-reviewers-btn:disabled {' +
            '  cursor: wait;' +
            '  opacity: 0.72;' +
            '  transform: none;' +
            '  box-shadow: none;' +
            '}' +
            '.auto-reviewers-btn[data-variant="toggle"] {' +
            '  background: #2b2836;' +
            '  color: #e5e7eb;' +
            '  border-color: #43454f;' +
            '}' +
            '.auto-reviewers-btn[data-variant="toggle"]:hover {' +
            '  background: #363342;' +
            '}' +
            '.auto-reviewers-btn[data-variant="frontend"] {' +
            '  background: #428fdc;' +
            '  border-color: #428fdc;' +
            '  color: #ffffff;' +
            '}' +
            '.auto-reviewers-btn[data-variant="frontend"]:hover {' +
            '  background: #559ae0;' +
            '  border-color: #559ae0;' +
            '}' +
            '.auto-reviewers-btn[data-variant="backend"] {' +
            '  background: #2f7f58;' +
            '  border-color: #2f7f58;' +
            '  color: #ffffff;' +
            '}' +
            '.auto-reviewers-btn[data-variant="backend"]:hover {' +
            '  background: #3b9067;' +
            '  border-color: #3b9067;' +
            '}' +
            '.auto-reviewers-btn[data-variant="copy"] {' +
            '  background: #2b2836;' +
            '  color: #e5e7eb;' +
            '  border-color: #43454f;' +
            '}' +
            '.auto-reviewers-btn[data-variant="copy"]:hover {' +
            '  background: #363342;' +
            '}' +
            '.auto-reviewers-btn[data-variant="launch"] {' +
            '  background: #7c3aed;' +
            '  border-color: #7c3aed;' +
            '  color: #ffffff;' +
            '}' +
            '.auto-reviewers-btn[data-variant="launch"]:hover {' +
            '  background: #8b5cf6;' +
            '  border-color: #8b5cf6;' +
            '}' +
            '.auto-reviewers-reviewers-loading {' +
            '  display: none !important;' +
            '}' +
            '.auto-reviewers-hidden {' +
            '  display: none !important;' +
            '}' +
            '@keyframes auto-reviewers-pulse {' +
            '  0% { box-shadow: 0 0 0 0 rgba(96, 165, 250, 0.55); }' +
            '  70% { box-shadow: 0 0 0 8px rgba(96, 165, 250, 0); }' +
            '  100% { box-shadow: 0 0 0 0 rgba(96, 165, 250, 0); }' +
            '}';
        document.head.appendChild(style);
    }

    function normalizeText(value) {
        return normalizeWhitespace(value).toLowerCase();
    }

    function normalizeWhitespace(value) {
        return (value || '').replace(/\s+/g, ' ').trim();
    }

    function setStatusMessage(message, tone) {
        var status = document.querySelector('[data-auto-reviewers-role="status"]');
        if (!status) return;

        clearTimeout(STATE.statusTimer);
        status.textContent = message || '';
        status.dataset.tone = tone || 'neutral';

        if (message && tone !== 'error' && tone !== 'loading') {
            STATE.statusTimer = setTimeout(function () {
                status.textContent = '';
                status.dataset.tone = 'neutral';
            }, 2500);
        }
    }

    function setReviewerLoading(isLoading, message) {
        var result = getReviewerElements();
        var toggleBtn = document.querySelector('[data-auto-reviewers-role="toggle"]');
        var status = document.querySelector('[data-auto-reviewers-role="status"]');

        STATE.reviewersReady = !isLoading;

        if (result.valueContainer) {
            result.valueContainer.classList.toggle('auto-reviewers-reviewers-loading', isLoading);
        }

        if (toggleBtn) {
            toggleBtn.style.display = isLoading ? 'none' : '';
            toggleBtn.disabled = isLoading;
        }

        if (message) {
            setStatusMessage(message, isLoading ? 'loading' : 'neutral');
        } else if (!isLoading && status && status.dataset.tone === 'loading') {
            setStatusMessage('', 'neutral');
        }
    }

    function beginReviewerLoading(message) {
        STATE.reviewersReady = false;
        STATE.reviewerLoadStartedAt = Date.now();
        STATE.reviewerLastCount = -1;
        STATE.reviewerStablePasses = 0;
        setReviewerLoading(true, message);
    }

    function createButton(options) {
        var btn = document.createElement('button');
        btn.textContent = options.label;
        btn.className = 'auto-reviewers-btn';
        btn.type = 'button';
        btn.dataset.variant = options.variant;
        btn.dataset.testSkedpal = options.testId;
        btn.setAttribute('aria-label', options.title || options.label);
        btn.onclick = async function (e) {
            var originalLabel = options.label;
            e.stopPropagation();
            e.preventDefault();

            if (btn.disabled) return;

            btn.disabled = true;
            if (options.busyLabel) {
                btn.textContent = options.busyLabel;
            }

            try {
                await options.callback();
            } catch (err) {
                setStatusMessage('Action failed. Check console for details.', 'error');
                log('Button callback error: ' + err, 'error');
            } finally {
                btn.disabled = false;
                btn.textContent = originalLabel;
            }
        };
        return btn;
    }

    function ensureActionToolbar(reviewerBlock) {
        var toolbar = reviewerBlock.querySelector('[data-auto-reviewers-role="toolbar"]');
        if (toolbar) return toolbar;

        toolbar = document.createElement('div');
        toolbar.className = 'auto-reviewers-toolbar';
        toolbar.dataset.autoReviewersRole = 'toolbar';
        toolbar.dataset.testSkedpal = 'gitlab-reviewer-toolbar';

        var actions = document.createElement('div');
        actions.className = 'auto-reviewers-actions';
        actions.dataset.autoReviewersRole = 'actions';
        actions.dataset.testSkedpal = 'gitlab-reviewer-actions';

        var status = document.createElement('div');
        status.className = 'auto-reviewers-status';
        status.dataset.autoReviewersRole = 'status';
        status.dataset.testSkedpal = 'gitlab-reviewer-status';
        status.dataset.tone = 'neutral';

        toolbar.appendChild(actions);
        toolbar.appendChild(status);
        reviewerBlock.appendChild(toolbar);

        return toolbar;
    }

    function getReviewerElements() {
        var reviewerBlock = findElement(SELECTORS.REVIEWER_BLOCK);
        if (!reviewerBlock) return {};

        var valueContainer = findElement(SELECTORS.REVIEWER_VALUE_CONTAINER, reviewerBlock);
        if (!valueContainer) return { reviewerBlock: reviewerBlock };

        var allReviewers = Array.prototype.slice.call(
            valueContainer.querySelectorAll(SELECTORS.REVIEWER_GRID)
        );

        allReviewers.forEach(function (row) {
            row.dataset.testSkedpal = 'gitlab-reviewer-row';
        });

        return {
            reviewerBlock: reviewerBlock,
            valueContainer: valueContainer,
            allReviewers: allReviewers,
            reviewers: allReviewers
        };
    }

    function getReviewerSortPriority(row) {
        var icon = row.querySelector('[data-testid="reviewer-state-icon"]');
        if (!icon) return 3;

        var label = (icon.getAttribute('aria-label') || '').toLowerCase();

        if (label.indexOf('approved') !== -1) return 0;
        if (label.indexOf('requested') !== -1) return 1;
        if (label.indexOf('awaiting') !== -1) return 2;

        return 3;
    }

    function sortReviewersByApproval() {
        var result = getReviewerElements();
        if (!result.valueContainer || !result.reviewers || !result.reviewers.length) return;

        var reviewers = result.reviewers.slice();

        reviewers.sort(function (a, b) {
            var priorityA = getReviewerSortPriority(a);
            var priorityB = getReviewerSortPriority(b);

            if (priorityA !== priorityB) {
                return priorityA - priorityB;
            }

            var nameA = a.textContent.trim().toLowerCase();
            var nameB = b.textContent.trim().toLowerCase();
            if (nameA < nameB) return -1;
            if (nameA > nameB) return 1;
            return 0;
        });

        reviewers.forEach(function (row) {
            result.valueContainer.appendChild(row);
        });
    }

    function applyReviewerCollapse() {
        var result = getReviewerElements();
        if (!result.reviewers) return 0;

        var reviewers = result.reviewers;
        var count = reviewers.length;
        var shouldCollapse = count > COLLAPSE_CONFIG.ENABLE_WHEN_OVER;

        reviewers.forEach(function (row, index) {
            var hide = shouldCollapse && !STATE.expanded && index >= COLLAPSE_CONFIG.SHOW_FIRST;
            row.classList.toggle('auto-reviewers-hidden', hide);
        });

        return count;
    }

    function updateToggleButtonLabel() {
        var toggleBtn = document.querySelector('[data-auto-reviewers-role="toggle"]');
        if (!toggleBtn) return;

        var result = getReviewerElements();
        var count = result.reviewers ? result.reviewers.length : 0;

        if (count > COLLAPSE_CONFIG.ENABLE_WHEN_OVER) {
            toggleBtn.style.display = '';
            toggleBtn.textContent = STATE.expanded
                ? 'Show fewer reviewers'
                : 'Show all reviewers (' + count + ')';
        } else {
            toggleBtn.style.display = 'none';
        }
    }

    function refreshReviewerUI() {
        var result = getReviewerElements();
        var currentCount = result.allReviewers ? result.allReviewers.length : 0;
        var loadingTimedOut =
            Date.now() - STATE.reviewerLoadStartedAt > TIMING.REVIEWER_READY_TIMEOUT;

        if (!STATE.reviewersReady) {
            if (currentCount === STATE.reviewerLastCount) {
                STATE.reviewerStablePasses += 1;
            } else {
                STATE.reviewerLastCount = currentCount;
                STATE.reviewerStablePasses = 0;
            }

            if (!loadingTimedOut && (!currentCount || STATE.reviewerStablePasses < 2)) {
                setReviewerLoading(true, 'Loading reviewers...');
                scheduleRefresh();
                return;
            }

            setReviewerLoading(false);
        }

        sortReviewersByApproval();
        applyReviewerCollapse();
        updateToggleButtonLabel();
    }

    function scheduleRefresh() {
        clearTimeout(STATE.refreshTimer);
        STATE.refreshTimer = setTimeout(function () {
            refreshReviewerUI();
        }, TIMING.REVIEWER_STABLE_DELAY);
    }

    async function clickReviewersDropdown() {
        var dropdown = findElement(SELECTORS.DROPDOWN);
        if (!dropdown) {
            log('Reviewers dropdown not found', 'error');
            return false;
        }

        if (getOpenReviewerSearchInput()) return true;

        var button = findVisibleElement(SELECTORS.DROPDOWN_BUTTON, dropdown);
        if (!button) {
            log('Dropdown button not found', 'error');
            return false;
        }

        button.focus();
        button.click();
        var input = await waitForOpenReviewerSearchInput();

        if (!input) {
            log('Reviewers dropdown did not open', 'error');
            return false;
        }

        return true;
    }

    async function searchForReviewer(reviewer) {
        var input = getOpenReviewerSearchInput();
        if (!input) {
            log('Reviewer search input is not open', 'error');
            return false;
        }

        input.focus();
        setSearchInputValue(input, '');
        await sleep(TIMING.SHORT_DELAY);

        setSearchInputValue(input, reviewer);
        await sleep(TIMING.SHORT_DELAY);

        return input.value === reviewer;
    }

    async function findAndClickReviewer(reviewer) {
        var startTime = Date.now();

        while (Date.now() - startTime < TIMING.MAX_WAIT_TIME) {
            var items = Array.prototype.slice.call(
                document.querySelectorAll(SELECTORS.DROPDOWN_ITEM)
            ).filter(isElementVisible);

            for (var i = 0; i < items.length; i++) {
                var item = items[i];
                var nameEl =
                    item.querySelector(SELECTORS.USERNAME_ELEMENT) ||
                    item.querySelector('.gl-avatar-labeled-title');

                if (
                    nameEl &&
                    nameEl.textContent.trim().toLowerCase() === reviewer.toLowerCase()
                ) {
                    item.click();
                    await sleep(TIMING.SHORT_DELAY);
                    return true;
                }
            }

            await sleep(200);
        }

        log('Reviewer not found: ' + reviewer, 'error');
        return false;
    }

    function getSelectedReviewers() {
        return Array.prototype.slice.call(
            document.querySelectorAll(
                SELECTORS.REVIEWER_BLOCK +
                    ' .gl-new-dropdown-item-text-wrapper .gl-text-subtle'
            )
        ).map(function (el) {
            return normalizeText(el.textContent);
        });
    }

    async function addReviewer(reviewer) {
        var selected = getSelectedReviewers();

        if (selected.includes(normalizeText(reviewer))) {
            log('Reviewer already selected: ' + reviewer);
            return true;
        }

        if (!(await searchForReviewer(reviewer))) return false;
        return await findAndClickReviewer(reviewer);
    }

    async function addReviewers(reviewers) {
        log('Adding ' + reviewers.length + ' reviewers');
        beginReviewerLoading('Updating reviewers...');

        if (!(await clickReviewersDropdown())) {
            setStatusMessage('Could not open the reviewer picker.', 'error');
            return;
        }

        for (var i = 0; i < reviewers.length; i++) {
            await addReviewer(reviewers[i]);
        }

        await clickReviewersDropdown();

        var assigneeBlock = findElement(SELECTORS.ASSIGNEE_BLOCK);
        if (assigneeBlock) assigneeBlock.click();

        setTimeout(scheduleRefresh, 400);
        setTimeout(scheduleRefresh, 1200);
        setStatusMessage('Reviewer list updated.', 'success');
        log('Finished adding reviewers');
    }

    function getMergeRequestBranchLinks() {
        return Array.prototype.slice.call(
            document.querySelectorAll(SELECTORS.BRANCH_LINK)
        ).filter(function (branchLink) {
            return normalizeWhitespace(branchLink.textContent);
        });
    }

    function getMergeRequestBranchNames() {
        var branchLinks = getMergeRequestBranchLinks();

        return {
            source: branchLinks[0] ? normalizeWhitespace(branchLinks[0].textContent) : '',
            target: branchLinks[1] ? normalizeWhitespace(branchLinks[1].textContent) : 'develop'
        };
    }

    function buildReviewPrompt(branchName, author, targetBranchName) {
        var targetBranch = normalizeWhitespace(targetBranchName) || 'develop';
        var textToCopy =
            branchName + ' MR Review:\n' +
            '<System>\n' +
            'You are a strict senior engineer reviewing a merge request. Use simple language and provide thorough, actionable, detail-oriented findings. Do not use any external review workflow or skill. Follow only the instructions in this prompt.\n' +
            '</System>\n\n' +
            '<Context>\n' +
            '1. Examine the diff:\n' +
            '   ( git fetch origin && git diff --minimal origin/' + targetBranch + '...origin/' + branchName + ' )\n\n' +
            '2. Enforce the following review filters:\n' +
            '   - For UI work, ensure developers use only components from @splunk/react-ui and avoid handcrafted replacements.\n' +
            '   - For frontend tests and page objects, verify Splunk UI controls use the correct `SUI` selector suffix when targeting rendered SUI elements, for example `${SUI.link}`, `${SUI.button}`, `${SUI.select}`, `${SUI.dropdown}`, `${SUI.multiselect}`, `${SUI.table}`, or `${SUI.modal}`. Flag bare `[data-test-itsi="..."]` selectors for obvious SUI controls unless the element is custom/non-SUI or `data-test-itsi` is already on the exact rendered element.\n' +
            '   - Identify duplicate code that should be consolidated into functions.\n' +
            '   - Flag magic numbers that should be constants.\n' +
            '   - Add comprehensive test coverage for all newly introduced code paths, including edge cases and failure scenarios. Do not allow new WDIO `.spec` tests; existing `.spec` tests may be modified, but any net-new integration tests must be written in Playwright.\n' +
            '   - Treat missing or stale automated coverage as a real review finding when the diff changes critical behavior. If user-facing flows, cross-page workflows, data mutations, save/edit paths, permissions, or other regression-prone behavior change without adequate Playwright integration coverage, call that out explicitly and name the missing scenario.\n' +
            '   - Check for performance issues or unnecessary complexity.\n' +
            '   - Watch for deprecated Splunk UI patterns: react-toast-notifications, Accordion, Monogram, Message appearance="banner", Message.Link, and component-specific deprecated props/values such as Switch appearance="checkbox", Select appearance="link"/"primary", Button appearance="flat"/"pill"/"toggle" or selected, SplitButton appearance="default", Popover appearance="inverted", TabBar/TabLayout appearance/iconSize/iconPosition, Card selected/showBorder, Card.Header anchor, RadioList direction, Text/TextArea/Number placeholder, Text multiline/rowsMax/rowsMin, TextArea canClear, Menu retainFocus, CollapsiblePanel titleWithActions, NavigationProvider prefix, and JSONTree expandChildren="withShiftModifier".\n' +
            '   - For UI styling, flag hardcoded values when Splunk theme/design-system variables should be used, especially colors, borders, backgrounds, typography, SVG fills, spacing, and any value that must work in both dark mode and light mode. Examples: prefer `gap: ${variables.spacingMedium}` over `gap: 12px`, `border-color: ${variables.borderColorWeak}` over `border-color: #c3cbd4`, and theme-aware SVG fills over fixed hex colors. In React prefer `@splunk/themes/variables` with styled components; in Backbone or legacy JS transition code prefer variables from `apps/itsi/ui/src/common/utils/cssUtils`, for example `const styles = { gap: variables.spacingMedium, borderColor: variables.borderColorWeak };`.\n' +
            '   - Verify consistency with the project style.\n' +
            '   - Identify potential security issues or inadequate logging.\n' +
            '   - Verify that read only modes or views are handled correctly.\n' +
            '   - Check for any eslint-disable comments and see if we can remove them.\n' +
            '   - Ensure no browser.pause or setTimeout calls are used.\n' +
            '   - Skip any .test.js.snap files.\n' +
            '   - Skip checking for apps/itsi/locale/messages.pot\n' +
            '   - For frontend files (.js, .jsx, .tsx), verify dark and light theme handling when theme variables are involved.\n' +
            '   - New frontend components must be in .tsx, not .js, and flag violations.\n' +
            '   - Avoid any and unknown unless absolutely necessary in typescript, prefer specific types.\n' +
            '   - When modifying .conf files, make sure to include a corresponding change in the .spec file. If a .spec file already exists, update it accordingly, if not, no .spec change is required.\n' +
            '   - Check for logic inconsistencies or surprising behavior anywhere in the diff.\n' +
            '   - Note missing comments or documentation.\n\n' +
            '3. Depth expectations:\n' +
            '   - If the diff is sizable, aim to produce 10 to 15 or more findings as needed and do not stop early if additional issues are visible.\n\n' +
            '</Context>\n\n' +
            '<Output Format>\n' +
            'Return only markdown using exactly the sections below. Do not add any extra intro, work log summary, or additional sections.\n' +
            'Use this exact structure:\n\n' +
            '## Short Overall Summary\n' +
            'Write 2 or 3 sentences describing overall code quality and the main risks.\n\n' +
            '## Findings\n' +
            'List findings as numbered items only, ordered by severity from P0 to P4.\n' +
            'Use this exact template for every finding:\n\n' +
            '1. [P1] Short finding title\n' +
            'Severity: P1\n' +
            'File: [path/to/file:123](./path/to/file#L123)\n' +
            'Lines: 123-128\n\n' +
            'Issue:\n' +
            'Snippet:\n' +
            '```ts\n' +
            '// representative snippet\n' +
            '```\n\n' +
            'Reproduction:\n' +
            '> 1. Do ...\n' +
            '> 2. Do ...\n' +
            '> 3. Observe ...\n' +
            '> Expected: ...\n' +
            '> Actual: ...\n\n' +
            'Example MR Comment:\n' +
            '> 🛑bug: very simple one-line MR comment\n\n' +
            'Rules:\n' +
            '- Every finding must include an explicit lines line exactly like `Lines: 123-128`.\n' +
            '- Every finding must include an exact clickable file link with a concrete line number.\n' +
            '- If multiple files are involved, still choose one primary file and exact line for the `File:` and `Lines:` fields, then mention the other files in `Issue:`.\n' +
            '- Reproduction is required only for P0 and P1. Omit it for P2 to P4.\n' +
            '- Example MR Comment is required for every finding.\n' +
            '- The MR comment must start with exactly one of: 🛑bug:, 💡suggestion:, 🔍nit:, ❓question:.\n' +
            '- Include a fenced code block for every finding whenever possible.\n' +
            '- Missing or insufficient Playwright coverage for critical behavior is a valid standalone finding when the diff changes that behavior.\n' +
            '- Before finishing, verify every finding has all required fields: numbered item, Severity, File, Lines, Issue, Snippet, and Example MR Comment.\n' +
            '- If there are no findings, write `No findings.` under `## Findings`.\n\n' +
            '## Final Note\n' +
            'Write one brief sentence about constraints that did not apply, missing runtime verification, or anything you could not validate.\n\n' +
            '</Output Format>\n';

        if (author.toLowerCase() === 'ddo') {
            textToCopy +=
                'Address and implement all review feedback directly, including bugs, suggestions, and nits directly on ' +
                branchName +
                ' (Do not commit).\n';
        }

        return textToCopy;
    }

    function showCopyNotification(message) {
        var notification = document.createElement('div');
        notification.textContent = message;
        notification.dataset.testSkedpal = 'gitlab-copy-notification';
        notification.style.position = 'fixed';
        notification.style.top = '20px';
        notification.style.right = '20px';
        notification.style.background = '#3b82f6';
        notification.style.color = 'white';
        notification.style.padding = '0.5em 1em';
        notification.style.borderRadius = '4px';
        notification.style.boxShadow = '0 2px 6px rgba(0,0,0,0.2)';
        notification.style.zIndex = '9999';
        notification.style.fontWeight = 'bold';
        notification.style.opacity = '0';
        notification.style.transition = 'opacity 0.3s ease';

        document.body.appendChild(notification);

        requestAnimationFrame(function () {
            notification.style.opacity = '1';
        });

        setTimeout(function () {
            notification.style.opacity = '0';
            setTimeout(function () {
                notification.remove();
            }, 300);
        }, 1200);
    }

    function getMergeRequestTitle() {
        var titleElement = findElement(SELECTORS.MERGE_REQUEST_TITLE);
        var titleText = normalizeWhitespace(titleElement ? titleElement.textContent : '');

        if (titleText) {
            return titleText;
        }

        return normalizeWhitespace(document.title)
            .replace(/\s+[·|-]\s+merge requests?\s+[·|-]\s+gitlab.*$/i, '')
            .replace(/\s+[·|-]\s+gitlab.*$/i, '');
    }

    function sanitizeCodexTitleSegment(value) {
        return normalizeWhitespace(value)
            .replace(/[|\u0000-\u001F]/g, '-');
    }

    function buildCodexWindowTitle(branchName, mergeRequestTitle) {
        var titleSource =
            sanitizeCodexTitleSegment(mergeRequestTitle) ||
            sanitizeCodexTitleSegment(branchName) ||
            'review';
        var title = CODEX_LAUNCHER.TITLE_PREFIX + ' | ' + titleSource;

        if (title.length <= CODEX_LAUNCHER.TITLE_MAX_LENGTH) {
            return title;
        }

        return title.slice(0, CODEX_LAUNCHER.TITLE_MAX_LENGTH);
    }

    function getGitLabProjectPath() {
        var pathname = (typeof window !== 'undefined' && window.location && window.location.pathname) || '';
        var mergeRequestMarker = '/-/merge_requests/';
        var markerIndex = pathname.indexOf(mergeRequestMarker);

        if (markerIndex <= 1) {
            return '';
        }

        return decodeURIComponent(pathname.slice(1, markerIndex));
    }

    function getGitLabRepositoryUrl(projectPath) {
        if (!projectPath || !/^(?:[a-zA-Z0-9._-]+\/)+[a-zA-Z0-9._-]+$/.test(projectPath)) {
            return '';
        }

        var origin = typeof window !== 'undefined' && window.location && window.location.origin
            ? window.location.origin
            : '';

        return origin + '/' + projectPath + '.git';
    }

    function getLocalReviewRepositoryPath(projectPath) {
        var projectSegments = (projectPath || '').split('/');
        var repositoryName = projectSegments[projectSegments.length - 1];
        var separatorIndex = Math.max(
            CODEX_LAUNCHER.PROJECT_PATH.lastIndexOf('\\'),
            CODEX_LAUNCHER.PROJECT_PATH.lastIndexOf('/')
        );

        if (!repositoryName || !/^[a-zA-Z0-9._-]+$/.test(repositoryName) || separatorIndex === -1) {
            return CODEX_LAUNCHER.PROJECT_PATH;
        }

        return CODEX_LAUNCHER.PROJECT_PATH.slice(0, separatorIndex + 1) + repositoryName;
    }

    function getPowerShellFlowButtonLabel() {
        return 'Open the PowerShell flow';
    }

    function getPowerShellFlowButtonTitle() {
        return 'Open the PowerShell review flow for this merge request';
    }

    function getRemoteFlowButtonLabel() {
        return 'Open remote flow';
    }

    function getRemoteFlowButtonTitle() {
        return 'Open the remote PowerShell review flow for this merge request';
    }

    function buildCodexLaunchUrl(branchName, mergeRequestTitle, promptText, options) {
        options = options || {};
        var searchParams = new URLSearchParams({
            cwd: CODEX_LAUNCHER.PROJECT_PATH,
            title: buildCodexWindowTitle(branchName, mergeRequestTitle)
        });

        if (promptText && !options.omitPrompt) {
            searchParams.set('prompt', promptText);
        }

        if (options.remote) {
            searchParams.set('remote', '1');
        }

        if (options.gitLabProjectPath) {
            searchParams.set('project', options.gitLabProjectPath);
            searchParams.set('repository', getGitLabRepositoryUrl(options.gitLabProjectPath));
            searchParams.set('cwd', getLocalReviewRepositoryPath(options.gitLabProjectPath));
        }

        return CODEX_LAUNCHER.URL + '?' + searchParams.toString();
    }

    function openCodexLauncher(branchName, mergeRequestTitle, promptText, options) {
        var launcherLink = document.createElement('a');
        launcherLink.href = buildCodexLaunchUrl(branchName, mergeRequestTitle, promptText, options);
        launcherLink.style.display = 'none';
        launcherLink.dataset.testSkedpal = 'gitlab-codex-launcher-link';

        document.body.appendChild(launcherLink);
        launcherLink.click();

        setTimeout(function () {
            launcherLink.remove();
        }, CODEX_LAUNCHER.CLEANUP_DELAY);
    }

    function getReviewContext() {
        var branchNames = getMergeRequestBranchNames();
        if (!branchNames.source) {
            log('Branch link not found', 'error');
            setStatusMessage('Branch link not found.', 'error');
            return null;
        }

        var authorLink = document.querySelector('.author-link[data-username]');
        return {
            author: authorLink ? authorLink.getAttribute('data-username') : 'author',
            branchName: branchNames.source,
            targetBranchName: branchNames.target,
            mergeRequestTitle: getMergeRequestTitle(),
            gitLabProjectPath: getGitLabProjectPath()
        };
    }

    async function copyReviewPrompt() {
        var reviewContext = getReviewContext();
        if (!reviewContext) {
            return false;
        }

        var textToCopy = buildReviewPrompt(
            reviewContext.branchName,
            reviewContext.author,
            reviewContext.targetBranchName
        );

        try {
            await navigator.clipboard.writeText(textToCopy);
            log('Copied review prompt');
        } catch (err) {
            log('Clipboard write failed: ' + err, 'error');
            setStatusMessage('Copy failed. Check clipboard permissions.', 'error');
            return false;
        }

        setStatusMessage('Copied review prompt for ' + reviewContext.branchName + '.', 'success');
        showCopyNotification('Copied review prompt: ' + reviewContext.branchName);
        return true;
    }

    async function openReviewFlow(options) {
        options = options || {};
        var reviewContext = getReviewContext();
        var promptCopied = false;
        if (!reviewContext) {
            return false;
        }

        var promptText = buildReviewPrompt(
            reviewContext.branchName,
            reviewContext.author,
            reviewContext.targetBranchName
        );

        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                try {
                    await navigator.clipboard.writeText(promptText);
                    promptCopied = true;
                } catch (clipboardError) {
                    log('Clipboard write failed before launch: ' + clipboardError, 'warn');
                }
            }

            openCodexLauncher(
                reviewContext.branchName,
                reviewContext.mergeRequestTitle,
                promptText,
                Object.assign({}, options, {
                    gitLabProjectPath: reviewContext.gitLabProjectPath,
                    omitPrompt: options.remote && promptCopied
                })
            );
            log('Requested Codex launch via protocol handler');
        } catch (err) {
            log('Codex protocol launch failed: ' + err, 'warn');
            setStatusMessage(
                (options.remote ? 'Remote flow' : 'PowerShell flow') +
                    ' launch failed. Codex launcher may not be registered.',
                'error'
            );
            return false;
        }

        setStatusMessage(
            'Requested ' +
                (options.remote ? 'remote flow' : 'PowerShell flow') +
                ' for ' +
                reviewContext.branchName +
                '.',
            'success'
        );
        showCopyNotification(
            'Opened ' +
                (options.remote ? 'remote flow' : 'PowerShell flow') +
                ': ' +
                reviewContext.branchName
        );
        return true;
    }

    async function openPowerShellFlow() {
        return openReviewFlow({ remote: false });
    }

    async function openRemoteFlow() {
        return openReviewFlow({ remote: true });
    }

    function addCustomButtons() {
        var reviewerBlock = findElement(SELECTORS.REVIEWER_BLOCK);
        if (!reviewerBlock) return;

        var toolbar = ensureActionToolbar(reviewerBlock);
        var actions = toolbar.querySelector('[data-auto-reviewers-role="actions"]');
        if (!actions) return;

        if (!actions.querySelector('[data-auto-reviewers-role="toggle"]')) {
            var toggleBtn = createButton({
                label: 'Show all reviewers',
                busyLabel: 'Updating...',
                variant: 'toggle',
                testId: 'gitlab-reviewer-toggle',
                title: 'Expand or collapse the visible reviewer list',
                callback: function () {
                    STATE.expanded = !STATE.expanded;
                    refreshReviewerUI();
                    setStatusMessage(
                        STATE.expanded ? 'Showing all visible reviewers.' : 'Showing fewer reviewers.',
                        'neutral'
                    );
                }
            });
            toggleBtn.dataset.autoReviewersRole = 'toggle';
            actions.appendChild(toggleBtn);
        }

        if (!actions.querySelector('[data-auto-reviewers-role="add-reviewers"]')) {
            var addReviewersBtn = createButton({
                label: 'Add reviewers',
                busyLabel: 'Adding reviewers...',
                variant: 'frontend',
                testId: 'gitlab-add-reviewers',
                title: 'Add the usual reviewer group',
                callback: function () {
                    return addReviewers(defaultReviewers);
                }
            });
            addReviewersBtn.dataset.autoReviewersRole = 'add-reviewers';
            actions.appendChild(addReviewersBtn);
        }

        if (!actions.querySelector('[data-auto-reviewers-role="copy"]')) {
            var copyBtn = createButton({
                label: 'Copy review prompt',
                busyLabel: 'Copying...',
                variant: 'copy',
                testId: 'gitlab-copy-review-prompt',
                title: 'Copy the branch review prompt to the clipboard',
                callback: copyReviewPrompt
            });
            copyBtn.dataset.autoReviewersRole = 'copy';
            actions.appendChild(copyBtn);
        }

        if (!actions.querySelector('[data-auto-reviewers-role="launch"]')) {
            var launchBtn = createButton({
                label: getPowerShellFlowButtonLabel(),
                busyLabel: 'Opening...',
                variant: 'launch',
                testId: 'gitlab-open-powershell-flow',
                title: getPowerShellFlowButtonTitle(),
                callback: openPowerShellFlow
            });
            launchBtn.dataset.autoReviewersRole = 'launch';
            actions.appendChild(launchBtn);
        }

        if (!actions.querySelector('[data-auto-reviewers-role="remote-launch"]')) {
            var remoteLaunchBtn = createButton({
                label: getRemoteFlowButtonLabel(),
                busyLabel: 'Opening...',
                variant: 'launch',
                testId: 'gitlab-open-remote-flow',
                title: getRemoteFlowButtonTitle(),
                callback: openRemoteFlow
            });
            remoteLaunchBtn.dataset.autoReviewersRole = 'remote-launch';
            actions.appendChild(remoteLaunchBtn);
        }
    }

    function init() {
        injectStyles();
        addCustomButtons();
        beginReviewerLoading('Loading reviewers...');

        scheduleRefresh();

        log('GitLab Auto Reviewers initialized');
    }

    function onReady() {
        document.removeEventListener('DOMContentLoaded', onReady);
        init();
    }

    if (typeof document !== 'undefined') {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', onReady);
        } else {
            onReady();
        }
    }

    return {
        addCustomButtons: addCustomButtons,
        buildCodexLaunchUrl: buildCodexLaunchUrl,
        buildCodexWindowTitle: buildCodexWindowTitle,
        buildReviewPrompt: buildReviewPrompt,
        copyReviewPrompt: copyReviewPrompt,
        getReviewContext: getReviewContext,
        getPowerShellFlowButtonLabel: getPowerShellFlowButtonLabel,
        getPowerShellFlowButtonTitle: getPowerShellFlowButtonTitle,
        getRemoteFlowButtonLabel: getRemoteFlowButtonLabel,
        getRemoteFlowButtonTitle: getRemoteFlowButtonTitle,
        openRemoteFlow: openRemoteFlow,
        openPowerShellFlow: openPowerShellFlow,
        sanitizeCodexTitleSegment: sanitizeCodexTitleSegment
    };
})();

if (typeof module !== 'undefined' && module.exports) {
    module.exports = GitLabAutoReviewers;
}
