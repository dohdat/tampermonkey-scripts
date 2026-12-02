// ==UserScript==
// @name         GitLab auto reviewers + review tools
// @namespace    http://tampermonkey.net/
// @version      0.90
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

    var REVIEW_LAUNCHER = {
        ZED: 'zed',
        CLI: 'cli'
    };

    var REVIEW_LAUNCH_ACTIONS = {
        ZED: {
            role: 'zed-launch',
            label: 'Open in Zed',
            busyLabel: 'Opening...',
            testId: 'gitlab-open-local-zed',
            title: 'Start a Codex review in your local Zed workspace',
            callback: openLocalZedReview
        },
        REMOTE: {
            role: 'remote-launch',
            label: 'Remote CLI',
            busyLabel: 'Opening...',
            testId: 'gitlab-open-remote-flow',
            title: 'Start a Codex review over SSH',
            callback: openRemoteFlow
        }
    };

    var REVIEW_DOCK = {
        WIDTH: 278,
        RIGHT_INSET: 12,
        SIDEBAR_GAP: 8
    };

    var COLLAPSE_CONFIG = {
        ENABLE_WHEN_OVER: 8,
        SHOW_FIRST: 5
    };

    var SELECTORS = {
        REVIEWER_BLOCK: '.block.reviewer',
        MR_SIDEBAR: '.right-sidebar-merge-requests',
        MR_SCROLL_PANEL: '.js-static-panel-inner',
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
        APPROVALS_SECTION: '.js-mr-approvals',
        APPROVAL_PROXY: '[data-auto-reviewers-role="approve"]'
    };

    var DESCRIPTION_COLLAPSE = {
        COLLAPSE_WHEN_TALLER_THAN: 520,
        COLLAPSED_HEIGHT: 320
    };

    var PREVIEW_ORIGIN = 'https://preview-server.lab0.observability.splunkcloud.com';

    var STATE = {
        expanded: false,
        refreshTimer: null,
        toolbarActionsRefreshTimer: null,
        toolbarActionsObserver: null,
        previewLookup: null,
        statusTimer: null,
        reviewersReady: false,
        reviewerLoadStartedAt: 0,
        reviewerLastCount: -1,
        reviewerStablePasses: 0,
        reviewMode: REVIEW_MODE.MAKE_CHANGES,
        toolbar: null,
        toolbarHost: null,
        toolbarPlacementObserver: null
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
        var style = document.createElement('style');
        style.id = 'auto-reviewers-style';
        style.dataset.testSkedpal = 'gitlab-review-styles';
        style.textContent = `
            .auto-reviewers-toolbar {
                --review-surface: var(--gl-background-color-default, Canvas);
                --review-text: var(--gl-text-color-default, CanvasText);
                --review-muted: var(--gl-text-color-subtle, color-mix(in srgb, var(--review-text) 67%, var(--review-surface)));
                --review-border: var(--gl-border-color-default, color-mix(in srgb, var(--review-text) 16%, transparent));
                --review-hover: color-mix(in srgb, var(--review-text) 7%, var(--review-surface));
                --review-accent: var(--review-text);
                --review-accent-text: var(--review-surface);
                display: grid;
                margin-top: 0.875rem;
                border: 1px solid var(--review-border);
                border-radius: 8px;
                background: var(--review-surface);
                color: var(--review-text);
                font: 0.8125rem/1.4 "Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif;
            }
            .auto-reviewers-toolbar[data-placement="right"] {
                --review-dock-top: 6rem;
                --review-dock-inset: ${REVIEW_DOCK.RIGHT_INSET}px;
                position: fixed;
                top: var(--review-dock-top);
                right: var(--review-dock-inset);
                z-index: 10;
                box-sizing: border-box;
                width: ${REVIEW_DOCK.WIDTH}px;
                max-height: calc(100dvh - var(--review-dock-top) - var(--review-dock-inset));
                margin: 0;
                overflow-y: auto;
            }
            .auto-reviewers-toolbar-title {
                margin: 0;
                padding: 0.875rem 0.875rem 0.25rem;
                color: inherit;
                font-size: 1rem;
                font-weight: 650;
            }
            .auto-reviewers-config {
                display: grid;
                gap: 0.5rem;
                padding: 0.5rem 0.875rem 0.75rem;
            }
            .auto-reviewers-config:empty {
                display: none;
            }
            .auto-reviewers-choice {
                display: flex;
                flex-wrap: wrap;
                align-items: center;
                justify-content: space-between;
                gap: 0.25rem 0.375rem;
            }
            .auto-reviewers-choice-title {
                color: var(--review-muted);
                font-size: 0.75rem;
            }
            .auto-reviewers-choice-options {
                display: flex;
                max-width: 100%;
                padding: 2px;
                border: 1px solid var(--review-border);
                border-radius: 6px;
                background: var(--review-hover);
            }
            .auto-reviewers-choice-option {
                position: relative;
                display: flex;
                align-items: stretch;
                margin: 0;
                cursor: pointer;
            }
            .auto-reviewers-choice-option input {
                position: absolute;
                width: 1px;
                height: 1px;
                opacity: 0;
            }
            .auto-reviewers-choice-option span {
                display: grid;
                place-items: center;
                min-height: 1.625rem;
                padding: 0.125rem 0.375rem;
                border-radius: 4px;
                color: var(--review-muted);
                font-size: 0.75rem;
                text-align: center;
            }
            .auto-reviewers-choice-option:hover span {
                color: var(--review-text);
            }
            .auto-reviewers-choice-option input:checked + span {
                background: var(--review-surface);
                color: var(--review-text);
                box-shadow: 0 0 0 1px var(--review-border);
                font-weight: 600;
            }
            .auto-reviewers-choice-option input:focus-visible + span,
            .auto-reviewers-btn:focus-visible {
                outline: 2px solid var(--gl-focus-ring-outer-color, Highlight);
                outline-offset: 2px;
            }
            .auto-reviewers-action-group {
                display: flex;
                flex-wrap: wrap;
                align-items: center;
                justify-content: space-between;
                gap: 0.25rem 0.5rem;
                padding: 0.375rem 0.875rem;
                border-top: 1px solid var(--review-border);
            }
            .auto-reviewers-actions-label {
                margin: 0;
                color: var(--review-muted);
                font-size: 0.75rem;
            }
            .auto-reviewers-actions {
                display: flex;
                flex-wrap: wrap;
                gap: 0.25rem;
            }
            .auto-reviewers-actions[data-auto-reviewers-role="codex-group-actions"] {
                display: grid;
                grid-template-columns: minmax(0, 1fr) 2rem;
                padding: 0 0.875rem 0.625rem;
            }
            .auto-reviewers-btn {
                min-height: 1.875rem;
                padding: 0.25rem 0.4375rem;
                border: 1px solid transparent;
                border-radius: 5px;
                background: transparent;
                color: var(--review-text);
                cursor: pointer;
                font: inherit;
            }
            .auto-reviewers-btn:hover:not(:disabled) {
                background: var(--review-hover);
            }
            .auto-reviewers-btn:disabled {
                cursor: wait;
                opacity: 0.65;
            }
            .auto-reviewers-btn[data-state="approved"]:disabled {
                color: var(--review-muted);
                cursor: default;
                opacity: 1;
            }
            .auto-reviewers-btn[data-variant="launch"] {
                display: flex;
                align-items: center;
                justify-content: center;
                min-height: 2.125rem;
                padding-inline: 0.625rem;
                background: var(--review-accent);
                color: var(--review-accent-text);
                font-weight: 600;
                white-space: nowrap;
            }
            .auto-reviewers-btn[data-variant="launch"]:hover:not(:disabled) {
                background: color-mix(in srgb, var(--review-accent) 86%, var(--review-accent-text));
            }
            .auto-reviewers-more-trigger {
                display: grid;
                place-items: center;
                padding: 0;
                color: var(--review-muted);
                font-size: 1.125rem;
                line-height: 1;
            }
            .auto-reviewers-actions:has(.auto-reviewers-more-panel:popover-open) .auto-reviewers-more-trigger {
                background: var(--review-hover);
                color: var(--review-text);
            }
            .auto-reviewers-more-panel {
                box-sizing: border-box;
                min-inline-size: 9rem;
                padding: 0.25rem;
                border: 1px solid var(--review-border);
                border-radius: 6px;
                background: var(--review-surface);
                color: var(--review-text);
                box-shadow: var(--gl-shadow-lg, 0 0.375rem 1rem rgb(0 0 0 / 0.28));
                font: inherit;
            }
            .auto-reviewers-more-panel:popover-open {
                display: grid;
            }
            .auto-reviewers-more-panel .auto-reviewers-btn {
                padding-inline: 0.5rem;
                text-align: start;
            }
            @supports (position-area: block-end span-inline-start) {
                .auto-reviewers-more-panel {
                    inset: auto;
                    margin: 0.25rem 0;
                    position-area: block-end span-inline-start;
                    position-try-fallbacks: flip-block;
                    position-visibility: anchors-visible;
                    justify-self: end;
                }
            }
            .auto-reviewers-status:not(:empty) {
                padding: 0.5rem 0.875rem;
                border-top: 1px solid var(--review-border);
                color: var(--review-muted);
                font-size: 0.75rem;
                overflow-wrap: anywhere;
            }
            .auto-reviewers-status[data-tone="error"] {
                color: var(--gl-text-color-danger, #c74c58);
            }
            .auto-reviewers-reviewers-loading,
            .auto-reviewers-hidden {
                display: none !important;
            }
        ` +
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
        var getLabel = typeof options.label === 'function'
            ? options.label
            : function () { return options.label; };
        var btn = document.createElement('button');
        btn.textContent = getLabel();
        btn.className = 'auto-reviewers-btn';
        btn.type = 'button';
        btn.dataset.variant = options.variant;
        btn.dataset.testSkedpal = options.testId;
        if (options.title) btn.title = options.title;
        btn.onclick = async function (e) {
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
                btn.textContent = getLabel();
            }
        };
        return btn;
    }

    function normalizePreviewDeploymentUrl(value) {
        if (!value) return '';

        try {
            var previewUrl = new URL(value);
            if (previewUrl.origin !== PREVIEW_ORIGIN || previewUrl.username || previewUrl.password ||
                !/^\/olly\/preview\/refs\/changes\/[^/]+(?:\/app)?\/?$/.test(previewUrl.pathname)) {
                return '';
            }
            if (!/\/app\/?$/.test(previewUrl.pathname)) {
                previewUrl.pathname = previewUrl.pathname.replace(/\/$/, '') + '/app/';
            }
            return previewUrl.href;
        } catch (err) {
            return '';
        }
    }

    function getPreviewDeploymentUrl() {
        var deploymentLinks = document.querySelectorAll('a[href]');
        for (var index = 0; index < deploymentLinks.length; index += 1) {
            var previewUrl = normalizePreviewDeploymentUrl(deploymentLinks[index].href);
            if (previewUrl) return previewUrl;
        }
        return '';
    }

    function getPreviewStatusPath() {
        var pathname = typeof window !== 'undefined' && window.location && window.location.pathname;
        var mergeRequest = pathname && pathname.match(/^(\/.+\/-\/merge_requests\/\d+)(?:\/|$)/);
        return mergeRequest ? mergeRequest[1] + '/ci_environments_status' : '';
    }

    async function fetchPreviewDeploymentUrl(statusPath) {
        var response = await fetch(statusPath, {
            cache: 'no-store',
            headers: { Accept: 'application/json' },
            signal: AbortSignal.timeout(TIMING.MAX_WAIT_TIME)
        });
        if (!response.ok) throw new Error('Environment status returned HTTP ' + response.status);

        var deployments = await response.json();
        if (!Array.isArray(deployments)) throw new Error('Unexpected environment status response');
        for (var index = 0; index < deployments.length; index += 1) {
            var previewUrl = normalizePreviewDeploymentUrl(deployments[index]?.external_url);
            if (previewUrl) return previewUrl;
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

    async function openPreviewDeployment() {
        var statusPath = getPreviewStatusPath();
        var previewUrl = getPreviewDeploymentUrl();
        // Open during the click so an asynchronous status lookup can reuse the tab.
        var previewTab = window.open('about:blank', '_blank');
        if (!previewTab) {
            setStatusMessage('Allow pop-ups to open the preview.', 'error');
            return false;
        }
        previewTab.opener = null;

        if (statusPath) {
            try {
                previewUrl = await fetchPreviewDeploymentUrl(statusPath);
            } catch (err) {
                log('Preview lookup failed: ' + err, 'warn');
                if (!previewUrl && STATE.previewLookup?.path === statusPath) {
                    previewUrl = STATE.previewLookup.url;
                }
            }
        }

        if (getPreviewStatusPath() !== statusPath || previewTab.closed) {
            previewTab.close();
            return false;
        }

        if (!previewUrl) {
            previewTab.close();
            setStatusMessage('No preview deployment is available for this merge request.', 'error');
            return false;
        }

        previewTab.location.replace(buildFreshPreviewUrl(previewUrl));
        setStatusMessage('Opened a fresh preview deployment.', 'success');
        return true;
    }

    function getPreviewLookupUrl(previewActions) {
        var statusPath = getPreviewStatusPath();
        if (!statusPath) return '';
        var previous = STATE.previewLookup?.path === statusPath ? STATE.previewLookup : null;
        var cards = document.querySelectorAll('.mr-widget-extension');
        var card = Array.prototype.find.call(cards, function (candidate) {
            return /\benvironments impacted\b/.test(normalizeText(candidate.textContent)) &&
                candidate.querySelector('button[aria-label="Expand"]');
        });
        var summary = card && normalizeText(card.textContent);
        if (!summary || previous?.summary === summary) return previous?.url || '';

        var lookup = { path: statusPath, summary: summary, url: previous?.url || '' };
        STATE.previewLookup = lookup;
        fetchPreviewDeploymentUrl(statusPath).then(function (previewUrl) {
            lookup.url = previewUrl;
            if (STATE.previewLookup === lookup && getPreviewStatusPath() === statusPath && previewActions.isConnected) {
                syncPreviewButton(previewActions);
            }
        }).catch(function (err) {
            log('Preview lookup failed: ' + err, 'warn');
        });
        return lookup.url;
    }

    function syncPreviewButton(previewActions) {
        if (!previewActions) return;

        var previewUrl = getPreviewDeploymentUrl() || getPreviewLookupUrl(previewActions);
        var previewButton = previewActions.querySelector(
            '[data-auto-reviewers-role="open-preview"]'
        );
        var environmentGroup = previewActions.parentElement;

        if (!previewUrl) {
            if (previewButton) previewButton.remove();
            if (environmentGroup) environmentGroup.classList.add('auto-reviewers-hidden');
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

    function scheduleToolbarActionsRefresh() {
        clearTimeout(STATE.toolbarActionsRefreshTimer);
        STATE.toolbarActionsRefreshTimer = setTimeout(function () {
            addCustomButtons();
        }, 100);
    }

    function watchToolbarActions() {
        if (STATE.toolbarActionsObserver || !document.body || !window.MutationObserver) return;

        STATE.toolbarActionsObserver = new window.MutationObserver(function (mutations) {
            var shouldRefresh = mutations.some(function (mutation) {
                if (mutation.type === 'childList') return true;
                if (mutation.attributeName === 'data-username') return mutation.target.matches('.author-link');
                var element = mutation.type === 'characterData' ? mutation.target.parentElement : mutation.target;
                return element && element.closest(SELECTORS.APPROVE_BUTTON + ', ' + SELECTORS.APPROVALS_SECTION);
            });
            if (shouldRefresh) scheduleToolbarActionsRefresh();
        });
        STATE.toolbarActionsObserver.observe(document.body, {
            childList: true,
            subtree: true,
            characterData: true,
            attributeFilter: ['disabled', 'aria-disabled', 'data-username']
        });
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

    function getApprovalAction(button) {
        return /^(revoke approval|unapprove)$/.test(normalizeText(button.textContent))
            ? 'unapprove'
            : 'approve';
    }

    function isApprovalActionDisabled(button) {
        return !button || button.disabled || button.getAttribute('aria-disabled') === 'true';
    }

    function onApprovalProxyClick(event) {
        event.stopPropagation();
        var proxy = event.currentTarget;
        var nativeButton = findElement(SELECTORS.APPROVE_BUTTON);
        if (proxy.disabled || isApprovalActionDisabled(nativeButton) ||
            getApprovalAction(nativeButton) !== proxy.dataset.state) {
            syncApproveButton(proxy.parentElement);
            return;
        }

        nativeButton.click();
    }

    function removeApprovalProxy(proxy) {
        if (!proxy) return;
        proxy.onclick = null;
        proxy.remove();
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
        var nativeButton = findElement(SELECTORS.APPROVE_BUTTON);
        var approvalProxy = findElement(SELECTORS.APPROVAL_PROXY, approvalActions);
        var action = nativeButton ? getApprovalAction(nativeButton) : 'approved';

        if (!nativeButton && !isCurrentUserApproved()) {
            if (approvalGroup) approvalGroup.classList.add('auto-reviewers-hidden');
            removeApprovalProxy(approvalProxy);
            return;
        }

        if (nativeButton) {
            nativeButton.dataset.autoReviewersRole = 'native-' + action;
            nativeButton.dataset.testSkedpal = 'gitlab-' + action + '-merge-request';
            nativeButton.classList.add('auto-reviewers-native-approve');
        }

        if (!approvalProxy) {
            approvalProxy = document.createElement('button');
            approvalProxy.type = 'button';
            approvalProxy.className = 'auto-reviewers-btn';
            approvalProxy.dataset.variant = 'backend';
            approvalProxy.dataset.autoReviewersRole = 'approve';
            approvalProxy.onclick = onApprovalProxyClick;
            approvalActions.appendChild(approvalProxy);
        }

        var label = action.charAt(0).toUpperCase() + action.slice(1);
        var description = action === 'approved' ? 'You approved this merge request' : label + ' this merge request';
        approvalProxy.disabled = isApprovalActionDisabled(nativeButton);
        approvalProxy.dataset.state = action;
        approvalProxy.dataset.testSkedpal = 'gitlab-' + action + '-merge-request-proxy';
        if (approvalProxy.textContent !== label) approvalProxy.textContent = label;
        approvalProxy.title = description;
        approvalProxy.setAttribute('aria-label', description);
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

    function createChoiceControl(key, label, selected, choices) {
        var control = document.createElement('div');
        control.className = 'auto-reviewers-choice';
        control.dataset.testSkedpal = 'gitlab-' + key;

        var title = document.createElement('span');
        title.className = 'auto-reviewers-choice-title';
        title.id = 'auto-reviewers-' + key + '-title';
        title.dataset.testSkedpal = 'gitlab-' + key + '-title';
        title.textContent = label;

        var options = document.createElement('div');
        options.className = 'auto-reviewers-choice-options';
        options.dataset.testSkedpal = 'gitlab-' + key + '-options';
        options.setAttribute('role', 'radiogroup');
        options.setAttribute('aria-labelledby', title.id);

        choices.forEach(function (choice) {
            var testId = 'gitlab-' + key + '-' + choice.value;
            var option = document.createElement('label');
            option.className = 'auto-reviewers-choice-option';
            option.dataset.testSkedpal = testId + '-label';

            var radio = document.createElement('input');
            radio.type = 'radio';
            radio.name = 'auto-reviewers-' + key;
            radio.value = choice.value;
            radio.checked = choice.value === selected;
            radio.dataset.autoReviewersRole = key + '-option';
            radio.dataset.testSkedpal = testId;

            var text = document.createElement('span');
            text.dataset.testSkedpal = testId + '-text';
            text.textContent = choice.label;

            option.appendChild(radio);
            option.appendChild(text);
            options.appendChild(option);
        });

        control.appendChild(title);
        control.appendChild(options);
        return control;
    }

    function syncReviewModeControl(toolbar) {
        var mode = toolbar.querySelector('[data-auto-reviewers-role="review-mode"]');
        if (!isOwnMergeRequest()) {
            if (mode) mode.remove();
            return;
        }
        if (mode) return;

        mode = createChoiceControl('review-mode', 'Review mode', STATE.reviewMode, [
            { value: REVIEW_MODE.MAKE_CHANGES, label: 'Make changes' },
            { value: REVIEW_MODE.REVIEW_ONLY, label: 'Review only' }
        ]);
        mode.dataset.autoReviewersRole = 'review-mode';
        var config = toolbar.querySelector('.auto-reviewers-config');
        config.insertBefore(mode, config.firstChild);
    }

    function onToolbarChoiceChange(event) {
        var radio = event.target;
        if (radio.dataset.autoReviewersRole === 'review-mode-option') {
            STATE.reviewMode = radio.value;
        }
    }

    function createActionGroup(labelText, role, testId) {
        var group = document.createElement('div');
        group.className = 'auto-reviewers-action-group';
        group.dataset.autoReviewersRole = role;
        group.dataset.testSkedpal = testId;

        var label = document.createElement('p');
        label.className = 'auto-reviewers-actions-label';
        label.dataset.testSkedpal = testId + '-label';
        label.textContent = labelText;

        var actions = document.createElement('div');
        actions.className = 'auto-reviewers-actions';
        actions.dataset.autoReviewersRole = role + '-actions';
        actions.dataset.testSkedpal = testId + '-actions';

        group.appendChild(label);
        group.appendChild(actions);
        return group;
    }

    function syncToolbarPlacement(toolbar, reviewerBlock) {
        var parent = reviewerBlock;
        var rightInset = REVIEW_DOCK.RIGHT_INSET;
        if (document.body && document.documentElement) {
            var sidebar = reviewerBlock.closest(SELECTORS.MR_SIDEBAR) || reviewerBlock;
            var bounds = sidebar.getBoundingClientRect();
            var viewportRight = document.documentElement.clientWidth;
            var dockRight = viewportRight;
            var scrollPanel = sidebar.closest(SELECTORS.MR_SCROLL_PANEL);
            if (scrollPanel && scrollPanel.clientWidth > 0) {
                var contentRight = scrollPanel.getBoundingClientRect().left + scrollPanel.clientLeft + scrollPanel.clientWidth;
                dockRight = Math.min(dockRight, Math.floor(contentRight));
            }
            var gutter = dockRight - bounds.right;
            if (bounds.width > 0 && gutter >= REVIEW_DOCK.WIDTH + REVIEW_DOCK.RIGHT_INSET + REVIEW_DOCK.SIDEBAR_GAP) {
                parent = document.body;
                rightInset += viewportRight - dockRight;
            }
        }

        var placement = parent === reviewerBlock ? 'inline' : 'right';
        if (toolbar.dataset.placement !== placement) toolbar.dataset.placement = placement;
        toolbar.style.right = placement === 'right' ? rightInset + 'px' : '';
        if (toolbar.parentElement !== parent) {
            var focused = document.activeElement;
            var restoreFocus = focused && toolbar.contains(focused);
            parent.appendChild(toolbar);
            if (restoreFocus) focused.focus({ preventScroll: true });
        }
    }

    function watchToolbarPlacement(toolbar, reviewerBlock) {
        if (typeof window === 'undefined' || !window.ResizeObserver) return;

        var sidebar = reviewerBlock.closest(SELECTORS.MR_SIDEBAR) || reviewerBlock;
        STATE.toolbarPlacementObserver = new window.ResizeObserver(function () {
            if (STATE.toolbar === toolbar && reviewerBlock.isConnected) {
                syncToolbarPlacement(toolbar, reviewerBlock);
            }
        });
        STATE.toolbarPlacementObserver.observe(document.documentElement);
        STATE.toolbarPlacementObserver.observe(sidebar.parentElement || sidebar);
        var scrollPanel = sidebar.closest(SELECTORS.MR_SCROLL_PANEL);
        if (scrollPanel) STATE.toolbarPlacementObserver.observe(scrollPanel);
    }

    function removeActionToolbar() {
        if (STATE.toolbarPlacementObserver) {
            STATE.toolbarPlacementObserver.disconnect();
            STATE.toolbarPlacementObserver = null;
        }
        removeApprovalProxy(findElement(SELECTORS.APPROVAL_PROXY, STATE.toolbar));
        STATE.toolbar.onchange = null;
        STATE.toolbar.remove();
        STATE.toolbar = null;
        STATE.toolbarHost = null;
    }

    function ensureActionToolbar(reviewerBlock) {
        var toolbar = STATE.toolbar;
        if (toolbar) {
            syncReviewModeControl(toolbar);
            syncToolbarPlacement(toolbar, reviewerBlock);
            return toolbar;
        }

        toolbar = document.createElement('section');
        toolbar.className = 'auto-reviewers-toolbar';
        toolbar.dataset.autoReviewersRole = 'toolbar';
        toolbar.dataset.testSkedpal = 'gitlab-reviewer-toolbar';
        toolbar.setAttribute('aria-labelledby', 'auto-reviewers-toolbar-title');
        toolbar.onchange = onToolbarChoiceChange;
        STATE.toolbar = toolbar;
        STATE.toolbarHost = reviewerBlock;

        var title = document.createElement('h2');
        title.id = 'auto-reviewers-toolbar-title';
        title.className = 'auto-reviewers-toolbar-title';
        title.dataset.testSkedpal = 'gitlab-review-title';
        title.textContent = 'Review workspace';
        toolbar.appendChild(title);

        var config = document.createElement('div');
        config.className = 'auto-reviewers-config';
        config.dataset.testSkedpal = 'gitlab-review-config';
        toolbar.appendChild(config);
        syncReviewModeControl(toolbar);

        var codexActions = document.createElement('div');
        codexActions.className = 'auto-reviewers-actions';
        codexActions.dataset.autoReviewersRole = 'codex-group-actions';
        codexActions.dataset.testSkedpal = 'gitlab-codex-review-actions';
        toolbar.appendChild(codexActions);
        toolbar.appendChild(createActionGroup('Reviewers', 'reviewer-group', 'gitlab-reviewer-management'));

        var environment = createActionGroup('Environment', 'environment-group', 'gitlab-environment');
        var approval = createActionGroup('Approval', 'approval-group', 'gitlab-approval');
        environment.classList.add('auto-reviewers-hidden');
        approval.classList.add('auto-reviewers-hidden');
        toolbar.appendChild(environment);
        toolbar.appendChild(approval);

        var status = document.createElement('div');
        status.className = 'auto-reviewers-status';
        status.dataset.autoReviewersRole = 'status';
        status.dataset.testSkedpal = 'gitlab-reviewer-status';
        status.dataset.tone = 'neutral';
        status.setAttribute('role', 'status');
        toolbar.appendChild(status);

        syncToolbarPlacement(toolbar, reviewerBlock);
        watchToolbarPlacement(toolbar, reviewerBlock);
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
            '- Start every Example MR Comment with one of these first-person openings: "I think", "I feel like", "I believe", "I noticed", "I wonder if", "I\'d suggest", "I\'m curious if", "I\'d lean toward", or "I\'d double-check".\n' +
            '- Pick the opening that fits the feedback. Never use the same opening for consecutive findings.\n' +
            '- In the first sentence, name the relevant variable, config key, function, or dependency explicitly. Use its exact identifier when available. Avoid vague references like "this", "it", or "here" when the subject has not been named. Each comment should make sense on its own.\n' +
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
            '- "I think we can share the Chip styling and keep the date check in ReleaseStatusTag. Then we only have to update the badge styles in one place."\n' +
            '- "I feel like the incident list could get stuck loading if `loadIncidents` fails. Can we clear the loading state in the error path too?"\n' +
            '- "I believe the Save button selector lands on the wrapper. Can we use the SUI suffix so the test clicks the button?"\n' +
            '- "I noticed the web pod requires the notification database secret at startup even when `ORG_CLEANUP_ENABLED` is `false`. Can we verify that the secret mounts in each realm before rollout?"\n' +
            '- "I wonder if `loadEpisode` could show stale data when the user switches episodes before the request finishes."\n' +
            '- "I\'d suggest using `variables.borderColorWeak` for the card border so it works in dark mode too."\n' +
            '- "I\'m curious if we still need the empty-list fallback in `loadIncidents` now that the API always returns a list."\n' +
            '- "I\'d lean toward keeping the priority tie-breaker in `sortIncidents` so we only have one place to update the sorting rules."\n' +
            '- "I\'d double-check what happens if someone clicks Save twice. Can we disable the button while the first request is running?"\n' +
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
            '> I think we need to clear the loading state when `loadIncidents` fails. Otherwise the spinner can stay up indefinitely.\n\n' +
            'Rules:\n' +
            '- Every finding must include an explicit lines line exactly like `Lines: 123-128`.\n' +
            '- Every finding must include an exact clickable file link with a concrete line number.\n' +
            '- If multiple files are involved, still choose one primary file and exact line for the `File:` and `Lines:` fields, then mention the other files in `Issue:`.\n' +
            '- Reproduction is required only for P0 and P1. Omit it for P2 to P4.\n' +
            '- Example MR Comment is required for every finding.\n' +
            '- After the Markdown quote marker, start directly with one of the first-person openings above. Skip emojis and category labels.\n' +
            '- Before finishing, check that neighboring Example MR Comments use different openings and that each comment names its subject in the first sentence.\n' +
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

    function buildCodexLaunchUrl(branchName, mergeRequestTitle, promptText, options) {
        options = options || {};
        var searchParams = new URLSearchParams({
            cwd: CODEX_LAUNCHER.PROJECT_PATH,
            title: buildCodexWindowTitle(branchName, mergeRequestTitle)
        });

        if (promptText && !options.omitPrompt && !options.review) {
            searchParams.set('prompt', promptText);
        }

        if (options.remote) {
            searchParams.set('remote', '1');
        }
        if (options.launcher) {
            searchParams.set('launcher', options.launcher);
        }

        if (options.review) {
            searchParams.set('branch', branchName);
            searchParams.set('base', options.review.targetBranchName || 'develop');
            searchParams.set('author', options.review.author);
            searchParams.set('mode', options.review.mode);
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
        return true;
    }

    function openReviewFlow(options) {
        var launchTarget = options.launcher === REVIEW_LAUNCHER.ZED ? 'Zed' : 'CLI';
        if (options.remote) launchTarget = 'Remote ' + launchTarget;
        var reviewContext = getReviewContext();
        if (!reviewContext) {
            return false;
        }
        if (!reviewContext.gitLabProjectPath) {
            setStatusMessage('GitLab project not found.', 'error');
            return false;
        }

        try {
            openCodexLauncher(
                reviewContext.branchName,
                reviewContext.mergeRequestTitle,
                '',
                Object.assign({}, options, {
                    gitLabProjectPath: reviewContext.gitLabProjectPath,
                    review: {
                        targetBranchName: reviewContext.targetBranchName,
                        author: reviewContext.author,
                        mode: STATE.reviewMode
                    }
                })
            );
            log('Requested Codex launch via protocol handler');
        } catch (err) {
            log('Codex protocol launch failed: ' + err, 'warn');
            setStatusMessage(
                launchTarget + ' launch failed. Check the review launcher registration.',
                'error'
            );
            return false;
        }

        setStatusMessage(launchTarget + ' launch requested.', 'success');
        return true;
    }

    async function openLocalReview() {
        return openReviewFlow({ launcher: REVIEW_LAUNCHER.CLI });
    }

    async function openLocalZedReview() {
        return openReviewFlow({ launcher: REVIEW_LAUNCHER.ZED });
    }

    async function openRemoteFlow() {
        return openReviewFlow({ remote: true, launcher: REVIEW_LAUNCHER.CLI });
    }

    function appendMoreReviewActions(actions, otherLaunchAction) {
        var panel = document.createElement('div');
        panel.id = 'auto-reviewers-more-actions';
        panel.className = 'auto-reviewers-more-panel';
        panel.dataset.testSkedpal = 'gitlab-review-more-panel';
        panel.setAttribute('popover', 'auto');
        panel.setAttribute('role', 'group');
        panel.setAttribute('aria-label', 'More review actions');

        var trigger = document.createElement('button');
        trigger.type = 'button';
        trigger.className = 'auto-reviewers-btn auto-reviewers-more-trigger';
        trigger.textContent = '⋯';
        trigger.title = 'More review actions';
        trigger.dataset.autoReviewersRole = 'review-more';
        trigger.dataset.testSkedpal = 'gitlab-review-more';
        trigger.setAttribute('aria-label', 'More review actions');
        trigger.setAttribute('popovertarget', panel.id);

        [
            otherLaunchAction,
            {
                role: 'launch',
                label: 'Open in CLI',
                busyLabel: 'Opening...',
                testId: 'gitlab-open-local-review',
                callback: openLocalReview
            },
            {
                role: 'copy',
                label: 'Copy prompt',
                busyLabel: 'Copying...',
                testId: 'gitlab-copy-review-prompt',
                callback: copyReviewPrompt
            }
        ].forEach(function (action) {
            var button = createButton(Object.assign({}, action, {
                variant: 'menu',
                callback: function () {
                    panel.hidePopover();
                    return action.callback();
                }
            }));
            button.dataset.autoReviewersRole = action.role;
            panel.appendChild(button);
        });

        actions.appendChild(trigger);
        actions.appendChild(panel);
    }

    function syncReviewLaunchActions(actions) {
        var ownMergeRequest = isOwnMergeRequest();
        var primary = ownMergeRequest ? REVIEW_LAUNCH_ACTIONS.ZED : REVIEW_LAUNCH_ACTIONS.REMOTE;
        if (actions.firstChild?.dataset?.autoReviewersRole === primary.role) return;

        var button = createButton(Object.assign({}, primary, { variant: 'launch' }));
        button.dataset.autoReviewersRole = primary.role;
        actions.replaceChildren(button);
        appendMoreReviewActions(actions, ownMergeRequest ? REVIEW_LAUNCH_ACTIONS.REMOTE : REVIEW_LAUNCH_ACTIONS.ZED);
    }

    function addCustomButtons() {
        var reviewerBlock = findElement(SELECTORS.REVIEWER_BLOCK);
        if (STATE.toolbar && (STATE.toolbarHost !== reviewerBlock || STATE.toolbar.isConnected === false)) {
            removeActionToolbar();
        }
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

        syncReviewLaunchActions(codexActions);

        syncPreviewButton(environmentActions);
        syncApproveButton(approvalActions);
    }

    function init() {
        if (document.getElementById('auto-reviewers-style')) return;
        injectStyles();
        syncDescriptionCollapse();
        addCustomButtons();
        watchToolbarActions();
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
        getPreviewDeploymentUrl: getPreviewDeploymentUrl,
        getLocalReviewRepositoryPath: getLocalReviewRepositoryPath,
        getReviewContext: getReviewContext,
        openRemoteFlow: openRemoteFlow,
        openPreviewDeployment: openPreviewDeployment,
        isCurrentUserApproved: isCurrentUserApproved,
        sanitizeCodexTitleSegment: sanitizeCodexTitleSegment,
        syncApproveButton: syncApproveButton,
        syncDescriptionCollapse: syncDescriptionCollapse
    };
})();

if (typeof module !== 'undefined' && module.exports) {
    module.exports = GitLabAutoReviewers;
}
