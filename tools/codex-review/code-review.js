// ==UserScript==
// @name         GitLab auto reviewers + review tools
// @namespace    http://tampermonkey.net/
// @version      0.68
// @description  Automatically add reviewers to GitLab merge requests and expose review prompt tooling
// @author       Mohammad Sh + Dat Do
// @match        https://cd.splunkdev.com/it-markets/app-itsi/-/merge_requests/*
// @match        https://cd.splunkdev.com/sparta/aie/itsi-ai-assistants/episode-summarization/-/merge_requests/*
// @match        https://cd.splunkdev.com/observability/aidd/aidd-ims/-/merge_requests/*
// @match        https://cd.splunkdev.com/observability/shared/olly/-/merge_requests/*
// @match        https://cd.splunkdev.com/observability/platform/notification-server/-/merge_requests/*
// @match        https://cd.splunkdev.com/observability/aidd/aidd-anomaly-detection/-/merge_requests/*
// @match        https://cd.splunkdev.com/*/-/merge_requests/*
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
        '@dgrant',
        '@dhowell',
        '@jessechung',
        '@junfeiz',
        '@mpawar',
        '@ssuryawanshi',
        '@skharnar',
        '@nstawski',
        '@vshainiak'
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

    var REVIEW_MODE = {
        MAKE_CHANGES: 'make-changes',
        REVIEW_ONLY: 'review-only'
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
        AUTHOR_LINK: '.author-link[data-username]',
        REVIEWER_VALUE_CONTAINER: '.value.hide-collapsed',
        REVIEWER_GRID: '[data-testid="reviewer"]',
        DESCRIPTION_CONTENT: '[data-testid="description-content"]',
        APPROVE_BUTTON: '[data-testid="approve-button"]',
        APPROVALS_SECTION: '.js-mr-approvals'
    };

    var DESCRIPTION_COLLAPSE = {
        COLLAPSE_WHEN_TALLER_THAN: 520,
        COLLAPSED_HEIGHT: 320
    };

    var STATE = {
        expanded: false,
        refreshTimer: null,
        previewRefreshTimer: null,
        previewObserver: null,
        previewEnvironmentExpansionAttempted: false,
        statusTimer: null,
        reviewersReady: false,
        reviewerLoadStartedAt: 0,
        reviewerLastCount: -1,
        reviewerStablePasses: 0,
        reviewMode: REVIEW_MODE.MAKE_CHANGES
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
            '  display: grid;' +
            '  gap: 1rem;' +
            '  margin-top: 0.875rem;' +
            '  padding: 1rem;' +
            '  border: 1px solid #45404f;' +
            '  border-radius: 14px;' +
            '  background: linear-gradient(145deg, #1c1828 0%, #15131d 100%);' +
            '  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.16);' +
            '  color: #f1f0f5;' +
            '}' +
            '.auto-reviewers-toolbar-header {' +
            '  display: flex;' +
            '  align-items: center;' +
            '  justify-content: space-between;' +
            '  gap: 0.75rem;' +
            '}' +
            '.auto-reviewers-toolbar-title {' +
            '  margin: 0;' +
            '  color: #f8f7fb;' +
            '  font-size: 0.875rem;' +
            '  font-weight: 700;' +
            '  letter-spacing: 0.01em;' +
            '}' +
            '.auto-reviewers-toolbar-subtitle {' +
            '  margin: 0.2rem 0 0;' +
            '  color: #a9a4b5;' +
            '  font-size: 0.75rem;' +
            '}' +
            '.auto-reviewers-mode {' +
            '  display: flex;' +
            '  align-items: stretch;' +
            '  flex-direction: column;' +
            '  gap: 0.75rem;' +
            '  padding: 0.7rem 0.75rem;' +
            '  border: 1px solid #3e3948;' +
            '  border-radius: 10px;' +
            '  background: rgba(10, 8, 15, 0.28);' +
            '}' +
            '.auto-reviewers-mode-label {' +
            '  display: flex;' +
            '  flex-direction: column;' +
            '  gap: 0.15rem;' +
            '  color: #e8e5ee;' +
            '  font-size: 0.8125rem;' +
            '  font-weight: 700;' +
            '}' +
            '.auto-reviewers-mode-help {' +
            '  color: #9e98aa;' +
            '  font-size: 0.6875rem;' +
            '  font-weight: 500;' +
            '}' +
            '.auto-reviewers-mode-options {' +
            '  display: flex;' +
            '  width: 100%;' +
            '  box-sizing: border-box;' +
            '  padding: 0.2rem;' +
            '  border: 1px solid #4a4455;' +
            '  border-radius: 8px;' +
            '  background: #211d2c;' +
            '}' +
            '.auto-reviewers-mode-option {' +
            '  min-width: 0;' +
            '  flex: 1 1 0;' +
            '  min-height: 2rem;' +
            '  padding: 0.4rem 0.65rem;' +
            '  border: 0;' +
            '  border-radius: 6px;' +
            '  background: transparent;' +
            '  color: #aaa5b5;' +
            '  cursor: pointer;' +
            '  font-size: 0.75rem;' +
            '  font-weight: 700;' +
            '  white-space: nowrap;' +
            '}' +
            '.auto-reviewers-mode-option:hover {' +
            '  color: #f3f1f7;' +
            '}' +
            '.auto-reviewers-mode-option:focus-visible, .auto-reviewers-btn:focus-visible {' +
            '  outline: 2px solid #a78bfa;' +
            '  outline-offset: 2px;' +
            '}' +
            '.auto-reviewers-mode-option[aria-checked="true"] {' +
            '  background: #8151e8;' +
            '  color: #ffffff;' +
            '  box-shadow: 0 2px 8px rgba(129, 81, 232, 0.28);' +
            '}' +
            '.auto-reviewers-action-groups {' +
            '  display: grid;' +
            '  gap: 0.875rem;' +
            '}' +
            '.auto-reviewers-action-group {' +
            '  display: grid;' +
            '  gap: 0.5rem;' +
            '}' +
            '.auto-reviewers-actions-label {' +
            '  margin: 0;' +
            '  color: #9e98aa;' +
            '  font-size: 0.6875rem;' +
            '  font-weight: 700;' +
            '  letter-spacing: 0.08em;' +
            '  text-transform: uppercase;' +
            '}' +
            '.auto-reviewers-actions {' +
            '  display: flex;' +
            '  flex-wrap: wrap;' +
            '  gap: 0.5rem;' +
            '}' +
            '.auto-reviewers-native-approve {' +
            '  display: none !important;' +
            '}' +
            '.auto-reviewers-description-collapsed {' +
            '  position: relative;' +
            '  max-height: ' + DESCRIPTION_COLLAPSE.COLLAPSED_HEIGHT + 'px;' +
            '  overflow: hidden;' +
            '}' +
            '.auto-reviewers-description-collapsed::after {' +
            '  position: absolute;' +
            '  right: 0;' +
            '  bottom: 0;' +
            '  left: 0;' +
            '  height: 4rem;' +
            '  content: "";' +
            '  pointer-events: none;' +
            '  background: linear-gradient(transparent, var(--gl-background-color-default, #fff));' +
            '}' +
            '.auto-reviewers-description-toggle {' +
            '  display: inline-flex !important;' +
            '  align-items: center;' +
            '  gap: 0.4rem;' +
            '  min-height: 2.25rem;' +
            '  margin-top: 0.75rem;' +
            '  padding: 0.45rem 0.7rem;' +
            '  border: 1px solid #625b6d !important;' +
            '  border-radius: 8px;' +
            '  background: #292532 !important;' +
            '  color: #e9e6ef !important;' +
            '  cursor: pointer !important;' +
            '  font-size: 0.8125rem;' +
            '  font-weight: 700;' +
            '}' +
            '.auto-reviewers-description-toggle:hover {' +
            '  background: #363040 !important;' +
            '  border-color: #8b5cf6 !important;' +
            '}' +
            '.auto-reviewers-description-toggle::before {' +
            '  display: inline-flex;' +
            '  align-items: center;' +
            '  justify-content: center;' +
            '  width: 1rem;' +
            '  height: 1rem;' +
            '  flex: 0 0 1rem;' +
            '  content: "";' +
            '  background: center / 1rem 1rem no-repeat;' +
            '}' +
            '.auto-reviewers-description-toggle[data-state="collapsed"]::before {' +
            '  background-image: url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 16 16%27 fill=%27none%27%3E%3Cpath d=%27m4 6 4 4 4-4%27 stroke=%27%23e9e6ef%27 stroke-linecap=%27round%27 stroke-linejoin=%27round%27 stroke-width=%272%27/%3E%3C/svg%3E");' +
            '}' +
            '.auto-reviewers-description-toggle[data-state="expanded"]::before {' +
            '  background-image: url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 16 16%27 fill=%27none%27%3E%3Cpath d=%27m4 10 4-4 4 4%27 stroke=%27%23e9e6ef%27 stroke-linecap=%27round%27 stroke-linejoin=%27round%27 stroke-width=%272%27/%3E%3C/svg%3E");' +
            '}' +
            '.auto-reviewers-status {' +
            '  min-height: 1rem;' +
            '  color: #aaa5b5;' +
            '  font-size: 0.75rem;' +
            '  font-weight: 600;' +
            '  line-height: 1.35;' +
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
            '  min-height: 2.375rem;' +
            '  padding: 0.55rem 0.9rem;' +
            '  border: 1px solid transparent;' +
            '  border-radius: 8px;' +
            '  cursor: pointer;' +
            '  font-size: 0.875rem;' +
            '  font-weight: 600;' +
            '  line-height: 1.1;' +
            '  transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease, box-shadow 0.15s ease, transform 0.15s ease;' +
            '  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.12);' +
            '}' +
            '.auto-reviewers-btn:hover {' +
            '  transform: translateY(-1px);' +
            '  box-shadow: 0 4px 10px rgba(0, 0, 0, 0.2);' +
            '}' +
            '.auto-reviewers-btn:disabled {' +
            '  cursor: wait;' +
            '  opacity: 0.72;' +
            '  transform: none;' +
            '  box-shadow: none;' +
            '}' +
            '.auto-reviewers-btn[data-state="approved"]:disabled {' +
            '  cursor: default;' +
            '  opacity: 1;' +
            '  background: #3f3a49;' +
            '  border-color: #625b6d;' +
            '  color: #d9d5e0;' +
            '}' +
            '.auto-reviewers-btn[data-variant="toggle"] {' +
            '  background: transparent;' +
            '  color: #c5bfce;' +
            '  border-color: #514b5c;' +
            '}' +
            '.auto-reviewers-btn[data-variant="toggle"]:hover {' +
            '  background: #2b2736;' +
            '}' +
            '.auto-reviewers-btn[data-variant="frontend"] {' +
            '  background: #438fdc;' +
            '  border-color: #438fdc;' +
            '  color: #ffffff;' +
            '}' +
            '.auto-reviewers-btn[data-variant="frontend"]:hover {' +
            '  background: #5aa1e7;' +
            '  border-color: #5aa1e7;' +
            '}' +
            '.auto-reviewers-btn[data-variant="preview"] {' +
            '  background: #0f766e;' +
            '  border-color: #0f766e;' +
            '  color: #ffffff;' +
            '}' +
            '.auto-reviewers-btn[data-variant="preview"]:hover {' +
            '  background: #0d9488;' +
            '  border-color: #0d9488;' +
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
            '  background: #292532;' +
            '  color: #e9e6ef;' +
            '  border-color: #514b5c;' +
            '}' +
            '.auto-reviewers-btn[data-variant="copy"]:hover {' +
            '  background: #363040;' +
            '}' +
            '.auto-reviewers-btn[data-variant="launch"] {' +
            '  background: #7d3fe5;' +
            '  border-color: #7d3fe5;' +
            '  color: #ffffff;' +
            '}' +
            '.auto-reviewers-btn[data-variant="launch"]:hover {' +
            '  background: #925cf2;' +
            '  border-color: #925cf2;' +
            '}' +
            '.auto-reviewers-btn[data-variant="remote"] {' +
            '  background: transparent;' +
            '  border-color: #8b5cf6;' +
            '  color: #c4b5fd;' +
            '}' +
            '.auto-reviewers-btn[data-variant="remote"]:hover {' +
            '  background: rgba(139, 92, 246, 0.14);' +
            '  border-color: #a78bfa;' +
            '  color: #ede9fe;' +
            '}' +
            '.auto-reviewers-reviewers-loading {' +
            '  display: none !important;' +
            '}' +
            '.auto-reviewers-hidden {' +
            '  display: none !important;' +
            '}' +
            '@media (max-width: 560px) {' +
            '  .auto-reviewers-toolbar-header {' +
            '    align-items: flex-start;' +
            '    flex-direction: column;' +
            '  }' +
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

    function getPreviewDeploymentUrl() {
        var deploymentLinks = document.querySelectorAll('a[href]');

        for (var index = 0; index < deploymentLinks.length; index += 1) {
            var previewUrl = new URL(deploymentLinks[index].href);

            if (
                previewUrl.hostname !== 'preview-server.lab0.observability.splunkcloud.com' ||
                !/^\/olly\/preview\/refs\/changes\//.test(previewUrl.pathname)
            ) {
                continue;
            }

            if (!/\/app\/?$/.test(previewUrl.pathname)) {
                previewUrl = new URL('app/', previewUrl.href);
            }

            return previewUrl.href;
        }

        return '';
    }

    function buildFreshPreviewUrl(previewUrl) {
        var freshPreviewUrl = new URL(previewUrl);

        // Preview deployments can be rebuilt at the same route. Give each
        // explicit Open preview action a unique URL so the browser does not
        // reuse a previous document or asset cache entry.
        freshPreviewUrl.searchParams.set('preview_refresh', String(Date.now()));
        return freshPreviewUrl.href;
    }

    function openPreviewDeployment() {
        var previewUrl = getPreviewDeploymentUrl();

        if (!previewUrl) {
            setStatusMessage('No preview deployment is available for this merge request.', 'error');
            return false;
        }

        window.open(buildFreshPreviewUrl(previewUrl), '_blank', 'noopener');
        setStatusMessage('Opened a fresh preview deployment.', 'success');
        return true;
    }

    function expandEnvironmentsForPreview() {
        if (STATE.previewEnvironmentExpansionAttempted) return false;

        var environmentCards = document.querySelectorAll('.mr-widget-extension');
        for (var index = 0; index < environmentCards.length; index += 1) {
            var card = environmentCards[index];
            if (!/\benvironments impacted\b/.test(normalizeText(card.textContent))) {
                continue;
            }

            var expandButton = card.querySelector('button[aria-label="Expand"]');
            if (!expandButton) continue;

            STATE.previewEnvironmentExpansionAttempted = true;
            expandButton.click();
            log('Expanded the environments card to look for a preview deployment');
            return true;
        }

        return false;
    }

    function syncPreviewButton(previewActions) {
        if (!previewActions) return;

        var previewUrl = getPreviewDeploymentUrl();
        var previewButton = previewActions.querySelector(
            '[data-auto-reviewers-role="open-preview"]'
        );
        var environmentGroup = previewActions.parentElement;

        if (!previewUrl) {
            if (previewButton) previewButton.remove();
            if (environmentGroup) environmentGroup.classList.add('auto-reviewers-hidden');
            expandEnvironmentsForPreview();
            return;
        }

        if (!previewButton) {
            previewButton = createButton({
                label: 'Open preview',
                busyLabel: 'Opening preview...',
                variant: 'preview',
                testId: 'gitlab-open-preview',
                title: 'Open this merge request\'s preview deployment',
                callback: openPreviewDeployment
            });
            previewButton.dataset.autoReviewersRole = 'open-preview';
            previewActions.appendChild(previewButton);
        }

        if (environmentGroup) environmentGroup.classList.remove('auto-reviewers-hidden');
        previewButton.dataset.previewUrl = previewUrl;
    }

    function schedulePreviewButtonRefresh() {
        clearTimeout(STATE.previewRefreshTimer);
        STATE.previewRefreshTimer = setTimeout(function () {
            addCustomButtons();
        }, 100);
    }

    function watchPreviewDeployment() {
        if (STATE.previewObserver || !document.body || !window.MutationObserver) return;

        STATE.previewObserver = new window.MutationObserver(function () {
            schedulePreviewButtonRefresh();
        });
        STATE.previewObserver.observe(document.body, { childList: true, subtree: true });
    }

    function onDescriptionToggle(event) {
        var button = event.currentTarget;
        var description = document.querySelector(
            '[data-auto-reviewers-role="description-content"]'
        );
        if (!button || !description) return;

        var isCollapsed = description.classList.toggle('auto-reviewers-description-collapsed');
        button.textContent = isCollapsed ? 'Show full description' : 'Collapse description';
        button.dataset.state = isCollapsed ? 'collapsed' : 'expanded';
        button.setAttribute('aria-expanded', String(!isCollapsed));
    }

    function removeDescriptionToggle(button) {
        if (!button) return;

        button.removeEventListener('click', onDescriptionToggle);
        button.remove();
    }

    function syncDescriptionCollapse() {
        var description = findElement(SELECTORS.DESCRIPTION_CONTENT);
        var toggle = document.querySelector('[data-auto-reviewers-role="description-toggle"]');

        if (!description) {
            removeDescriptionToggle(toggle);
            return;
        }

        if (description.dataset.autoReviewersDescriptionManaged === 'true') {
            return;
        }

        description.dataset.autoReviewersDescriptionManaged = 'true';
        description.dataset.autoReviewersRole = 'description-content';
        description.dataset.testSkedpal = 'gitlab-mr-description';

        if (description.scrollHeight <= DESCRIPTION_COLLAPSE.COLLAPSE_WHEN_TALLER_THAN) {
            removeDescriptionToggle(toggle);
            return;
        }

        description.classList.add('auto-reviewers-description-collapsed');

        if (!toggle) {
            toggle = document.createElement('button');
            toggle.type = 'button';
            toggle.className = 'btn gl-button btn-default btn-sm btn-default-tertiary auto-reviewers-description-toggle';
            toggle.dataset.autoReviewersRole = 'description-toggle';
            toggle.dataset.testSkedpal = 'gitlab-description-toggle';
            toggle.addEventListener('click', onDescriptionToggle);
            description.insertAdjacentElement('afterend', toggle);
        }

        toggle.textContent = 'Show full description';
        toggle.dataset.state = 'collapsed';
        toggle.setAttribute('aria-expanded', 'false');
        toggle.setAttribute('aria-controls', 'auto-reviewers-description-content');
        description.id = 'auto-reviewers-description-content';
    }

    function approveMergeRequest() {
        var nativeApproveButton = findElement(SELECTORS.APPROVE_BUTTON);

        if (!nativeApproveButton || nativeApproveButton.disabled) {
            setStatusMessage('Approval is not currently available for this merge request.', 'error');
            return false;
        }

        nativeApproveButton.click();
        return true;
    }

    function isCurrentUserApproved() {
        var approvalsSection = findElement(SELECTORS.APPROVALS_SECTION);
        return /\bapproved by you\b/.test(
            normalizeText(approvalsSection ? approvalsSection.textContent : '')
        );
    }

    function syncApproveButton(approvalActions) {
        if (!approvalActions) return;

        var approvalGroup = approvalActions.parentElement;
        var approveButton = findElement(SELECTORS.APPROVE_BUTTON);
        var approvalProxy = approvalActions.querySelector(
            '[data-auto-reviewers-role="approve"]'
        );
        var approved = isCurrentUserApproved();

        if (!approveButton && !approved) {
            if (approvalGroup) approvalGroup.classList.add('auto-reviewers-hidden');
            if (approvalProxy) approvalProxy.remove();
            return;
        }

        if (approveButton) {
            approveButton.dataset.autoReviewersRole = 'native-approve';
            approveButton.dataset.testSkedpal = 'gitlab-approve-merge-request';
            approveButton.classList.add('auto-reviewers-native-approve');
        }

        if (!approvalProxy) {
            approvalProxy = createButton({
                label: 'Approve',
                busyLabel: 'Approving...',
                variant: 'backend',
                testId: 'gitlab-approve-merge-request-proxy',
                title: 'Approve this merge request',
                callback: approveMergeRequest
            });
            approvalProxy.dataset.autoReviewersRole = 'approve';
            approvalActions.appendChild(approvalProxy);
        }

        approvalProxy.disabled = approved || !approveButton || approveButton.disabled;
        approvalProxy.dataset.state = approved ? 'approved' : '';
        approvalProxy.textContent = approved ? 'Approved' : 'Approve';
        approvalProxy.setAttribute(
            'aria-label',
            approved ? 'You approved this merge request' : 'Approve this merge request'
        );
        if (approvalGroup) approvalGroup.classList.remove('auto-reviewers-hidden');
    }

    function getMergeRequestAuthor() {
        var authorLink = findElement(SELECTORS.AUTHOR_LINK);
        return normalizeText(authorLink ? authorLink.getAttribute('data-username') : '').replace(
            /^@/,
            ''
        );
    }

    function isOwnMergeRequest() {
        return getMergeRequestAuthor() === 'ddo';
    }

    function updateReviewModeButtons(mode) {
        var modeButtons = document.querySelectorAll('[data-auto-reviewers-role="mode-option"]');

        Array.prototype.forEach.call(modeButtons, function (button) {
            var isSelected = button.dataset.reviewMode === mode;
            button.setAttribute('aria-checked', String(isSelected));
        });
    }

    function createReviewModeControl() {
        var mode = document.createElement('div');
        mode.className = 'auto-reviewers-mode';
        mode.dataset.autoReviewersRole = 'review-mode';
        mode.dataset.testSkedpal = 'gitlab-review-mode';

        var label = document.createElement('div');
        label.className = 'auto-reviewers-mode-label';
        label.textContent = 'Review mode';

        var helpText = document.createElement('span');
        helpText.className = 'auto-reviewers-mode-help';
        helpText.textContent = 'Choose what Codex should do with findings';
        label.appendChild(helpText);

        var options = document.createElement('div');
        options.className = 'auto-reviewers-mode-options';
        options.setAttribute('role', 'radiogroup');
        options.setAttribute('aria-label', 'Review mode');

        [
            { value: REVIEW_MODE.MAKE_CHANGES, label: 'Make changes' },
            { value: REVIEW_MODE.REVIEW_ONLY, label: 'Review only' }
        ].forEach(function (reviewOption) {
            var option = document.createElement('button');
            option.type = 'button';
            option.className = 'auto-reviewers-mode-option';
            option.dataset.autoReviewersRole = 'mode-option';
            option.dataset.reviewMode = reviewOption.value;
            option.dataset.testSkedpal = 'gitlab-review-mode-' + reviewOption.value;
            option.textContent = reviewOption.label;
            option.setAttribute('role', 'radio');
            option.setAttribute('aria-checked', String(reviewOption.value === STATE.reviewMode));
            option.addEventListener('click', function (event) {
                event.stopPropagation();
                STATE.reviewMode = reviewOption.value;
                updateReviewModeButtons(STATE.reviewMode);
                setStatusMessage(
                    STATE.reviewMode === REVIEW_MODE.MAKE_CHANGES
                        ? 'Codex will implement findings on this branch.'
                        : 'Codex will return findings without changing the branch.',
                    'neutral'
                );
            });
            options.appendChild(option);
        });

        mode.appendChild(label);
        mode.appendChild(options);
        return mode;
    }

    function createActionGroup(labelText, role, testId) {
        var group = document.createElement('div');
        group.className = 'auto-reviewers-action-group';
        group.dataset.autoReviewersRole = role;
        group.dataset.testSkedpal = testId;

        var label = document.createElement('p');
        label.className = 'auto-reviewers-actions-label';
        label.textContent = labelText;

        var actions = document.createElement('div');
        actions.className = 'auto-reviewers-actions';
        actions.dataset.autoReviewersRole = role + '-actions';
        actions.dataset.testSkedpal = testId + '-actions';

        group.appendChild(label);
        group.appendChild(actions);
        return group;
    }

    function ensureEnvironmentActionGroup(toolbar) {
        var group = toolbar.querySelector('[data-auto-reviewers-role="environment-group"]');
        if (group) return group;

        var actionGroups = toolbar.querySelector('.auto-reviewers-action-groups');
        if (!actionGroups) return null;

        group = createActionGroup('Environment', 'environment-group', 'gitlab-environment');
        group.classList.add('auto-reviewers-hidden');
        actionGroups.appendChild(group);
        return group;
    }

    function ensureApprovalActionGroup(toolbar) {
        var group = toolbar.querySelector('[data-auto-reviewers-role="approval-group"]');
        if (group) return group;

        var actionGroups = toolbar.querySelector('.auto-reviewers-action-groups');
        if (!actionGroups) return null;

        group = createActionGroup('Approval', 'approval-group', 'gitlab-approval');
        group.classList.add('auto-reviewers-hidden');
        actionGroups.appendChild(group);
        return group;
    }

    function ensureReviewModeControl(toolbar) {
        if (!isOwnMergeRequest() || toolbar.querySelector('[data-auto-reviewers-role="review-mode"]')) {
            return;
        }

        var actionsSection = toolbar.querySelector('.auto-reviewers-actions-section');
        toolbar.insertBefore(createReviewModeControl(), actionsSection || toolbar.firstChild);
    }

    function ensureActionToolbar(reviewerBlock) {
        var toolbar = reviewerBlock.querySelector('[data-auto-reviewers-role="toolbar"]');
        if (toolbar) {
            ensureReviewModeControl(toolbar);
            ensureEnvironmentActionGroup(toolbar);
            ensureApprovalActionGroup(toolbar);
            return toolbar;
        }

        toolbar = document.createElement('div');
        toolbar.className = 'auto-reviewers-toolbar';
        toolbar.dataset.autoReviewersRole = 'toolbar';
        toolbar.dataset.testSkedpal = 'gitlab-reviewer-toolbar';

        var header = document.createElement('div');
        header.className = 'auto-reviewers-toolbar-header';

        var heading = document.createElement('div');
        var title = document.createElement('p');
        title.className = 'auto-reviewers-toolbar-title';
        title.textContent = 'Review workspace';
        var subtitle = document.createElement('p');
        subtitle.className = 'auto-reviewers-toolbar-subtitle';
        subtitle.textContent = 'Manage reviewers and start a focused Codex review.';
        heading.appendChild(title);
        heading.appendChild(subtitle);
        header.appendChild(heading);
        toolbar.appendChild(header);

        var actionsSection = document.createElement('div');
        actionsSection.className = 'auto-reviewers-actions-section';

        var actionGroups = document.createElement('div');
        actionGroups.className = 'auto-reviewers-action-groups';
        actionGroups.appendChild(
            createActionGroup(
                'Reviewer management',
                'reviewer-group',
                'gitlab-reviewer-management'
            )
        );
        actionGroups.appendChild(
            createActionGroup('Codex review', 'codex-group', 'gitlab-codex-review')
        );
        actionsSection.appendChild(actionGroups);

        var status = document.createElement('div');
        status.className = 'auto-reviewers-status';
        status.dataset.autoReviewersRole = 'status';
        status.dataset.testSkedpal = 'gitlab-reviewer-status';
        status.dataset.tone = 'neutral';

        toolbar.appendChild(actionsSection);
        ensureEnvironmentActionGroup(toolbar);
        ensureApprovalActionGroup(toolbar);
        ensureReviewModeControl(toolbar);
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

    function getGitLabProjectPath() {
        var pathname =
            (typeof window !== 'undefined' && window.location && window.location.pathname) || '';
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

        return (window.location && window.location.origin ? window.location.origin : '') +
            '/' + projectPath + '.git';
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

    function getRemoteReviewRepositoryPath(projectPath) {
        var projectSegments = (projectPath || '').split('/');
        var repositoryName = projectSegments[projectSegments.length - 1];

        if (!repositoryName || !/^[a-zA-Z0-9._-]+$/.test(repositoryName)) {
            return '';
        }

        return '~/git/' + repositoryName;
    }

    function buildReviewPrompt(branchName, author, targetBranchName, options) {
        options = options || {};
        var targetBranch = normalizeWhitespace(targetBranchName) || 'develop';
        var remoteRepositoryPath = options.remote
            ? getRemoteReviewRepositoryPath(options.gitLabProjectPath)
            : '';
        var gitDiffCommand =
            'git fetch origin && git diff --minimal origin/' +
            targetBranch +
            '...origin/' +
            branchName;
        var textToCopy =
            branchName + ' MR Review:\n' +
            '<System>\n' +
            'You are a strict senior engineer reviewing a merge request. Use simple language and provide thorough, actionable, detail-oriented findings. Do not use any external review workflow or skill. Follow only the instructions in this prompt.\n' +
            '</System>\n\n' +
            '<Context>\n' +
            '1. Examine the diff:\n' +
            (remoteRepositoryPath
                ? '   Remote repository: `' + remoteRepositoryPath + '`. Run every Git command from this directory; the current directory may be another repository.\n'
                : '') +
            '   ( ' +
            (remoteRepositoryPath ? 'cd ' + remoteRepositoryPath + ' && ' : '') +
            gitDiffCommand +
            ' )\n\n' +
            '2. Enforce the following review filters:\n' +
            '   - For UI work, ensure developers use only components from @splunk/react-ui and avoid handcrafted replacements.\n' +
            '   - For frontend tests and page objects, verify Splunk UI controls use the correct `SUI` selector suffix when targeting rendered SUI elements, for example `${SUI.link}`, `${SUI.button}`, `${SUI.select}`, `${SUI.dropdown}`, `${SUI.multiselect}`, `${SUI.table}`, or `${SUI.modal}`. Flag bare `[data-test-itsi="..."]` selectors for obvious SUI controls unless the element is custom/non-SUI or `data-test-itsi` is already on the exact rendered element.\n' +
            '   - Identify duplicate code that should be consolidated into functions.\n' +
            '   - Flag magic numbers that should be constants.\n' +
//             '   - Add comprehensive test coverage for all newly introduced code paths, including edge cases and failure scenarios. Do not allow new WDIO `.spec` tests; existing `.spec` tests may be modified, but any net-new integration tests must be written in Playwright.\n' +
            '   - Add comprehensive test coverage for all newly introduced code paths, including edge cases and failure scenarios.' +
//             '   - Treat missing or stale automated coverage as a real review finding when the diff changes critical behavior. If user-facing flows, cross-page workflows, data mutations, save/edit paths, permissions, or other regression-prone behavior change without adequate Playwright integration coverage, call that out explicitly and name the missing scenario.\n' +
            '   - Treat missing or stale automated coverage as a real review finding when the diff changes critical behavior. If user-facing flows, cross-page workflows, data mutations, save/edit paths, permissions, or other regression-prone behavior change without adequate test coverage, call that out explicitly and name the missing scenario.\n' +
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

            '<MR Comment Style>\n' +
            'Write Example MR Comments like a real engineer reviewing a coworker\'s code.\n' +
            '- Be very casual, friendly, direct, and natural.\n' +
            '- Keep comments usually 3-12 sentences and under 400 words.\n' +
            '- Sound like a teammate leaving quick GitLab feedback, not an AI reviewer.\n' +
            '- Use normal phrases like "I think...", "Looks like...", "What happens if...", "Do we need...", "It might be...", or "Can we...".\n' +
            '- Vary the wording and do not force these phrases. Do not start every comment the same way.\n' +
            '- Mention the actual concern without explaining the entire issue.\n' +
            '- For bugs, briefly say what might break.\n' +
            '- For missing tests, ask for the specific scenario.\n' +
            '- For suggestions, explain what could be simplified.\n' +
            '- For nits, keep it extremely short.\n' +
            '- Avoid formal phrases like "Please ensure", "Consider implementing", "To prevent regressions", "This introduces a risk", or "This lacks coverage".\n' +
            '- Avoid corporate language, unnecessary jargon, and overly polished sentences.\n' +
            '- Do not mention P1/P2 severity inside comments.\n' +
            '- Do not exaggerate issues or sound demanding.\n' +
            '- Keep the Issue section technical and detailed. Only Example MR Comment should be casual.\n' +
            'Examples of good comments:\n' +
            '- "Can we add a test for loading the second page? Want to make sure the IDs are mapped correctly."\n' +
            '- "Looks like we have this logic in two places. Maybe we should move it into a helper?"\n' +
            '- "What happens if this API call fails? Looks like we might get stuck loading."\n' +
            '- "I think we should use a theme variable here so it works in dark mode too?"\n' +
            '- "Could this show stale data if the user switches episodes?"\n' +
            '</MR Comment Style>\n\n' +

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
//             '- Missing or insufficient Playwright coverage for critical behavior is a valid standalone finding when the diff changes that behavior.\n' +
            '- Before finishing, verify every finding has all required fields: numbered item, Severity, File, Lines, Issue, Snippet, and Example MR Comment.\n' +
            '- If there are no findings, write `No findings.` under `## Findings`.\n\n' +
            '## Final Note\n' +
            'Write one brief sentence about constraints that did not apply, missing runtime verification, or anything you could not validate.\n\n' +

            '</Output Format>\n';

        if (normalizeText(author).replace(/^@/, '') === 'ddo') {
            if (options.reviewMode === REVIEW_MODE.REVIEW_ONLY) {
                textToCopy +=
                    'Review only. Do not modify files, make commits, or implement findings on ' +
                    branchName +
                    '.\n';
            } else {
                textToCopy +=
                    'Address and implement all review feedback directly, including bugs, suggestions, and nits directly on ' +
                    branchName +
                    ' (Do not commit).\n';
            }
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
            reviewContext.targetBranchName,
            { reviewMode: STATE.reviewMode }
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
            reviewContext.targetBranchName,
            {
                remote: options.remote,
                gitLabProjectPath: reviewContext.gitLabProjectPath,
                reviewMode: STATE.reviewMode
            }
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
        var reviewerActions = toolbar.querySelector(
            '[data-auto-reviewers-role="reviewer-group-actions"]'
        );
        var codexActions = toolbar.querySelector('[data-auto-reviewers-role="codex-group-actions"]');
        var environmentActions = toolbar.querySelector(
            '[data-auto-reviewers-role="environment-group-actions"]'
        );
        var approvalActions = toolbar.querySelector(
            '[data-auto-reviewers-role="approval-group-actions"]'
        );
        if (!reviewerActions || !codexActions || !environmentActions || !approvalActions) return;

        if (!reviewerActions.querySelector('[data-auto-reviewers-role="toggle"]')) {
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
            reviewerActions.appendChild(toggleBtn);
        }

        if (!reviewerActions.querySelector('[data-auto-reviewers-role="add-reviewers"]')) {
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
            reviewerActions.insertBefore(addReviewersBtn, reviewerActions.firstChild);
        }

        if (!codexActions.querySelector('[data-auto-reviewers-role="copy"]')) {
            var copyBtn = createButton({
                label: 'Copy review prompt',
                busyLabel: 'Copying...',
                variant: 'copy',
                testId: 'gitlab-copy-review-prompt',
                title: 'Copy the branch review prompt to the clipboard',
                callback: copyReviewPrompt
            });
            copyBtn.dataset.autoReviewersRole = 'copy';
            codexActions.appendChild(copyBtn);
        }

        if (!codexActions.querySelector('[data-auto-reviewers-role="launch"]')) {
            var launchBtn = createButton({
                label: getPowerShellFlowButtonLabel(),
                busyLabel: 'Opening...',
                variant: 'launch',
                testId: 'gitlab-open-powershell-flow',
                title: getPowerShellFlowButtonTitle(),
                callback: openPowerShellFlow
            });
            launchBtn.dataset.autoReviewersRole = 'launch';
            codexActions.insertBefore(launchBtn, codexActions.firstChild);
        }

        if (!codexActions.querySelector('[data-auto-reviewers-role="remote-launch"]')) {
            var remoteLaunchBtn = createButton({
                label: getRemoteFlowButtonLabel(),
                busyLabel: 'Opening...',
                variant: 'remote',
                testId: 'gitlab-open-remote-flow',
                title: getRemoteFlowButtonTitle(),
                callback: openRemoteFlow
            });
            remoteLaunchBtn.dataset.autoReviewersRole = 'remote-launch';
            var copyButton = codexActions.querySelector('[data-auto-reviewers-role="copy"]');
            codexActions.insertBefore(remoteLaunchBtn, copyButton || null);
        }

        syncPreviewButton(environmentActions);
        syncApproveButton(approvalActions);
    }

    function init() {
        injectStyles();
        syncDescriptionCollapse();
        addCustomButtons();
        watchPreviewDeployment();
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
        buildFreshPreviewUrl: buildFreshPreviewUrl,
        buildReviewPrompt: buildReviewPrompt,
        copyReviewPrompt: copyReviewPrompt,
        expandEnvironmentsForPreview: expandEnvironmentsForPreview,
        getPreviewDeploymentUrl: getPreviewDeploymentUrl,
        getReviewContext: getReviewContext,
        getPowerShellFlowButtonLabel: getPowerShellFlowButtonLabel,
        getPowerShellFlowButtonTitle: getPowerShellFlowButtonTitle,
        getRemoteFlowButtonLabel: getRemoteFlowButtonLabel,
        getRemoteFlowButtonTitle: getRemoteFlowButtonTitle,
        openRemoteFlow: openRemoteFlow,
        openPowerShellFlow: openPowerShellFlow,
        openPreviewDeployment: openPreviewDeployment,
        approveMergeRequest: approveMergeRequest,
        isCurrentUserApproved: isCurrentUserApproved,
        sanitizeCodexTitleSegment: sanitizeCodexTitleSegment,
        syncApproveButton: syncApproveButton,
        syncDescriptionCollapse: syncDescriptionCollapse
    };
})();

if (typeof module !== 'undefined' && module.exports) {
    module.exports = GitLabAutoReviewers;
}
