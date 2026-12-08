// ==UserScript==
// @name         GitLab auto reviewers + review tools
// @namespace    http://tampermonkey.net/
// @version      1.42
// @description  Filter GitLab merge-request lists, navigate between dashboards, and use reviewer and Codex launch tools on internal merge requests.
// @author       Mohammad Sh + Dat Do
// @match        https://gitlab.com/*
// @match        https://cd.splunkdev.com/*
// @exclude      https://cd.splunkdev.com/-/user_settings/ssh_keys
// @run-at       document-start
// @icon         https://www.google.com/s2/favicons?sz=64&domain=gitlab.com
// @updateURL    https://raw.githubusercontent.com/dohdat/tampermonkey-scripts/main/tools/codex-review/code-review.js
// @downloadURL  https://raw.githubusercontent.com/dohdat/tampermonkey-scripts/main/tools/codex-review/code-review.js
// @grant        none
// @license MIT
// ==/UserScript==

(function () {
'use strict';

const internalHost = 'cd.splunkdev.com';
const dashboardPath = '/dashboard/merge_requests';
const dashboardUrl = 'https://' + internalHost + dashboardPath;
const ownUsername = 'ddo';
const routes = {
    ownUsername,
    dashboardUrl,
    myRequestsUrl: dashboardUrl + '/search?assignee_username=' + ownUsername,
    isDashboard(location) {
        return location.hostname === internalHost && location.pathname.replace(/\/$/, '') === dashboardPath;
    },
    isMyRequests(location) {
        return location.hostname === internalHost &&
            location.pathname.replace(/\/$/, '') === dashboardPath + '/search' &&
            new URLSearchParams(location.search).getAll('assignee_username')
                .some((username) => username.trim().toLowerCase() === ownUsername);
    },
    isList(location) {
        return /^\/dashboard\/merge_requests(?:\/search)?\/?$/.test(location.pathname) ||
            /\/-\/merge_requests\/?$/.test(location.pathname);
    }
};

function isMergeRequestDetailPage(location) {
    return /\/-\/merge_requests\/\d+(?:\/|$)/.test(location.pathname);
}

function syncNavigationDock(actions, toolbar) {
    if (!actions) return;
    const right = actions.dataset.placement !== 'inline' && toolbar?.dataset.placement === 'right'
        ? toolbar.style.right
        : '';
    if ((actions.style.right || '') !== right) actions.style.right = right;
}

function markTestAttr(element, testId) {
    element.dataset.testSkedpal = testId;
}

function createTestElement(tag, testId, properties, reviewRole) {
    const element = Object.assign(document.createElement(tag), properties);
    markTestAttr(element, testId);
    if (reviewRole) element.dataset.autoReviewersRole = reviewRole;
    return element;
}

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
        reviewPath: null,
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

    async function waitForReviewerPicker(find) {
        const deadline = Date.now() + TIMING.MAX_WAIT_TIME;
        while (Date.now() < deadline) {
            const match = find();
            if (match) return match;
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
            .auto-reviewers-action-group[data-auto-reviewers-role="reviewer-group"]:not(:has(.auto-reviewers-btn:not([hidden]))),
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
            toggleBtn.hidden = isLoading;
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

    function createButton({ label, busyLabel, variant, testId, title, role, callback }) {
        const button = createTestElement('button', testId, {
            type: 'button', className: 'auto-reviewers-btn', textContent: label
        }, role);
        button.dataset.variant = variant;
        if (title) button.title = title;
        button.onclick = async function (event) {
            event.stopPropagation();
            event.preventDefault();
            if (button.disabled) return;

            button.disabled = true;
            if (busyLabel) button.textContent = busyLabel;
            try {
                await callback();
            } catch (error) {
                setStatusMessage('Action failed. Check console for details.', 'error');
                log('Button callback error: ' + error, 'error');
            } finally {
                button.disabled = false;
                button.textContent = label;
            }
        };
        return button;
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
            if (STATE.reviewPath !== window.location.pathname) return;
            syncDescriptionCollapse();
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
            toggle = createTestElement('button', 'gitlab-description-toggle', {
                type: 'button',
                className: 'btn gl-button btn-default btn-sm btn-default-tertiary auto-reviewers-description-toggle'
            }, 'description-toggle');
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
            approvalProxy = createTestElement('button', 'gitlab-' + action + '-merge-request-proxy', {
                type: 'button', className: 'auto-reviewers-btn'
            }, 'approve');
            approvalProxy.dataset.variant = 'backend';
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

    function createReviewModeControl() {
        const control = createTestElement('div', 'gitlab-review-mode', {
            className: 'auto-reviewers-choice'
        }, 'review-mode');
        const title = createTestElement('span', 'gitlab-review-mode-title', {
            className: 'auto-reviewers-choice-title',
            id: 'auto-reviewers-review-mode-title',
            textContent: 'Review mode'
        });
        const options = createTestElement('div', 'gitlab-review-mode-options', {
            className: 'auto-reviewers-choice-options'
        });
        options.setAttribute('role', 'radiogroup');
        options.setAttribute('aria-labelledby', title.id);
        for (const [value, label] of [[REVIEW_MODE.MAKE_CHANGES, 'Make changes'], [REVIEW_MODE.REVIEW_ONLY, 'Review only']]) {
            const testId = 'gitlab-review-mode-' + value;
            const option = createTestElement('label', testId + '-label', { className: 'auto-reviewers-choice-option' });
            const radio = createTestElement('input', testId, {
                type: 'radio', name: 'auto-reviewers-review-mode', value, checked: value === STATE.reviewMode
            }, 'review-mode-option');
            option.append(radio, createTestElement('span', testId + '-text', { textContent: label }));
            options.appendChild(option);
        }
        control.append(title, options);
        return control;
    }

    function syncReviewModeControl(toolbar) {
        var mode = toolbar.querySelector('[data-auto-reviewers-role="review-mode"]');
        if (!isOwnMergeRequest()) {
            if (mode) mode.remove();
            return;
        }
        if (mode) return;

        mode = createReviewModeControl();
        var config = toolbar.querySelector('.auto-reviewers-config');
        config.insertBefore(mode, config.firstChild);
    }

    function onToolbarChoiceChange(event) {
        var radio = event.target;
        if (radio.dataset.autoReviewersRole === 'review-mode-option') {
            STATE.reviewMode = radio.value;
        }
    }

    function createActionGroup(label, role, testId) {
        const group = createTestElement('div', testId, { className: 'auto-reviewers-action-group' }, role);
        group.append(
            createTestElement('p', testId + '-label', { className: 'auto-reviewers-actions-label', textContent: label }),
            createTestElement('div', testId + '-actions', { className: 'auto-reviewers-actions' }, role + '-actions')
        );
        return group;
    }

    function getDockInset(reviewerBlock) {
        if (!document.body || !document.documentElement) return null;
        const sidebar = reviewerBlock.closest(SELECTORS.MR_SIDEBAR) || reviewerBlock;
        const bounds = sidebar.getBoundingClientRect();
        const viewportRight = document.documentElement.clientWidth;
        const scrollPanel = sidebar.closest(SELECTORS.MR_SCROLL_PANEL);
        const contentRight = scrollPanel?.clientWidth > 0
            ? scrollPanel.getBoundingClientRect().left + scrollPanel.clientLeft + scrollPanel.clientWidth
            : viewportRight;
        const dockRight = Math.min(viewportRight, Math.floor(contentRight));
        const requiredGutter = REVIEW_DOCK.WIDTH + REVIEW_DOCK.RIGHT_INSET + REVIEW_DOCK.SIDEBAR_GAP;
        return bounds.width > 0 && dockRight - bounds.right >= requiredGutter
            ? viewportRight - dockRight + REVIEW_DOCK.RIGHT_INSET
            : null;
    }

    function syncToolbarPlacement(toolbar, reviewerBlock) {
        const rightInset = getDockInset(reviewerBlock);
        const placement = rightInset === null ? 'inline' : 'right';
        const parent = rightInset === null ? reviewerBlock : document.body;
        if (toolbar.dataset.placement !== placement) toolbar.dataset.placement = placement;
        toolbar.style.right = placement === 'right' ? rightInset + 'px' : '';
        syncNavigationDock(findElement('#gitlab-mr-actions'), toolbar);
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
        syncNavigationDock(findElement('#gitlab-mr-actions'), null);
    }

    function createToolbar(reviewerBlock) {
        const toolbar = createTestElement('section', 'gitlab-reviewer-toolbar', {
            className: 'auto-reviewers-toolbar', onchange: onToolbarChoiceChange
        }, 'toolbar');
        const title = createTestElement('h2', 'gitlab-review-title', {
            id: 'auto-reviewers-toolbar-title', className: 'auto-reviewers-toolbar-title', textContent: 'Review workspace'
        });
        const config = createTestElement('div', 'gitlab-review-config', { className: 'auto-reviewers-config' });
        const launchActions = createTestElement('div', 'gitlab-codex-review-actions', {
            className: 'auto-reviewers-actions'
        }, 'codex-group-actions');
        const environment = createActionGroup('Environment', 'environment-group', 'gitlab-environment');
        const approval = createActionGroup('Approval', 'approval-group', 'gitlab-approval');
        const status = createTestElement('div', 'gitlab-reviewer-status', { className: 'auto-reviewers-status' }, 'status');

        toolbar.setAttribute('aria-labelledby', title.id);
        environment.classList.add('auto-reviewers-hidden');
        approval.classList.add('auto-reviewers-hidden');
        status.dataset.tone = 'neutral';
        status.setAttribute('role', 'status');
        toolbar.append(title, config, launchActions,
            createActionGroup('Reviewers', 'reviewer-group', 'gitlab-reviewer-management'), environment, approval, status);
        STATE.toolbar = toolbar;
        STATE.toolbarHost = reviewerBlock;
        watchToolbarPlacement(toolbar, reviewerBlock);
        return toolbar;
    }

    function ensureActionToolbar(reviewerBlock) {
        const toolbar = STATE.toolbar || createToolbar(reviewerBlock);
        syncReviewModeControl(toolbar);
        syncToolbarPlacement(toolbar, reviewerBlock);
        return toolbar;
    }

    function getReviewerElements() {
        const block = findElement(SELECTORS.REVIEWER_BLOCK);
        const valueContainer = block?.querySelector(SELECTORS.REVIEWER_VALUE_CONTAINER);
        const reviewers = Array.from(valueContainer?.querySelectorAll(SELECTORS.REVIEWER_GRID) || []);
        reviewers.forEach((row) => markTestAttr(row, 'gitlab-reviewer-row'));
        return { valueContainer, reviewers };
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

    function compareReviewerRows(a, b) {
        const priority = getReviewerSortPriority(a) - getReviewerSortPriority(b);
        if (priority) return priority;
        const nameA = a.textContent.trim().toLowerCase();
        const nameB = b.textContent.trim().toLowerCase();
        if (nameA === nameB) return 0;
        return nameA < nameB ? -1 : 1;
    }

    function syncReviewerRows(valueContainer, reviewers) {
        const ordered = reviewers.slice().sort(compareReviewerRows);
        const collapsible = ordered.length > COLLAPSE_CONFIG.ENABLE_WHEN_OVER;
        ordered.forEach((row, index) => {
            valueContainer.appendChild(row);
            const hide = collapsible && !STATE.expanded && index >= COLLAPSE_CONFIG.SHOW_FIRST;
            row.classList.toggle('auto-reviewers-hidden', hide);
        });

        const toggle = findElement('[data-auto-reviewers-role="toggle"]');
        if (!toggle) return;
        toggle.hidden = !collapsible;
        if (collapsible) toggle.textContent = STATE.expanded
            ? 'Show fewer reviewers' : 'Show all reviewers (' + ordered.length + ')';
    }

    function refreshReviewerUI() {
        const { valueContainer, reviewers } = getReviewerElements();
        const currentCount = reviewers.length;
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

        syncReviewerRows(valueContainer, reviewers);
    }

    function scheduleRefresh() {
        clearTimeout(STATE.refreshTimer);
        STATE.refreshTimer = setTimeout(function () {
            if (STATE.reviewPath !== window.location.pathname) return;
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
        var input = await waitForReviewerPicker(getOpenReviewerSearchInput);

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
        const username = reviewer.toLowerCase();
        function findReviewer() {
            return Array.from(document.querySelectorAll(SELECTORS.DROPDOWN_ITEM)).find((item) => {
                if (!isElementVisible(item)) return false;
                const name = item.querySelector(SELECTORS.USERNAME_ELEMENT) ||
                    item.querySelector('.gl-avatar-labeled-title');
                return name?.textContent.trim().toLowerCase() === username;
            });
        }

        const item = await waitForReviewerPicker(findReviewer);
        if (!item) {
            log('Reviewer not found: ' + reviewer, 'error');
            return false;
        }
        item.click();
        await sleep(TIMING.SHORT_DELAY);
        return true;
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
            'Write Example MR Comments like you\'re talking to a teammate.\n' +
            '- Use simple grammar and everyday words.\n' +
            '- Match the length to the issue. A small suggestion can be one sentence. There is no sentence limit for Example MR Comments.\n' +
            '- For a complex issue, explain what triggers it, why the code behaves that way, and what breaks or who is affected. Include enough context for the comment to make sense on its own when pasted into GitLab. Use another paragraph if it makes the issue easier to follow.\n' +
            '- After the prefix, open in first person. Try "I think", "I feel like", "I believe", "I noticed", "I wonder if", "I don\'t think", "I\'d use", "I\'d keep", "I\'d double-check", "I\'d probably", "I was expecting", "I\'m curious if", "I ran into", or "I got". Use your own phrasing when it sounds more natural.\n' +
            '- Use the finding title in the first sentence after the prefix. Keep its wording as close as natural grammar allows, without the item number or severity. Explain the implementation or supporting details after that opening.\n' +
            '- Avoid repeating the same opener in adjacent comments. Use a question or a direct suggestion when it fits, and avoid ending every comment with "Can we ...?".\n' +
            '- If the finding points to a function, variable, setting, or test, use its exact identifier in backticks in the opening sentence when it fits the title naturally. Otherwise, name it in the next sentence. Keep the name even if it is long. Use the name from the code you reviewed.\n' +
            '- Say what you saw or what can go wrong. Use phrases like "I ran into" and "I got" for things you actually checked. If you have a change in mind, say it plainly. If a test is missing, describe the specific case it should cover.\n' +
            '- Avoid formal phrases like "Please ensure", "Consider implementing", "To prevent regressions", "This introduces a risk", or "This lacks coverage".\n' +
            '- Avoid corporate language, unnecessary jargon, and overly polished sentences.\n' +
            '- Do not mention P1/P2 severity inside comments.\n' +
            '- Do not exaggerate issues or sound demanding.\n' +
            '- Keep the Issue section technical and detailed. Only Example MR Comment should be casual.\n' +
            'Finding title: Hide bulk selection when the user has no bulk actions\n' +
            'Comment: 💡suggestion: I think we should hide bulk selection when the user has no bulk actions. I\'d tie `enableRowSelection` to whether the user can Disable or Delete.\n' +
            'Examples of good comments:\n' +
            '- "🛑bug: I noticed `threshold_to_cron_schedule` floors signed bands too. Preview lets us use `delta()`, which can go negative even if the original metric stays positive. Say we learned a band of [-6, -4] and the signal stays at -5. That reading used to be normal, but after the band becomes [0, 0] it falls below the lower bound.\n\n' +
            '  The scheduled refresh uses the same code, so an existing detector could start flagging normal readings the next time it learns a schedule. Can we apply the floor only to signals that can\'t go negative and add a test for the signed case?"\n' +
            '- "💡suggestion: I think we can build `slots_by_band` from the final bounds. If every band ends up at [0, 0], one weekly entry is enough."\n' +
            '- "💡suggestion: I\'d add an integration test alongside `test_preview_acquires_and_fits_real_adesca_without_persistence` to cover refreshing a saved schedule. We can start with a saved negative lower bound for a signal that can\'t go negative. After the refresh, the old interval should still give us the negative bound. The new interval should give us zero."\n' +
            '- "❓question: I\'m curious if `threshold_to_cron_schedule` knows which signals can go negative. Where does it get that info?"\n' +
            '- "🔍nit: I\'d probably use `variables.borderColorWeak` for the card border so it works in dark mode too."\n' +
            '- "🛑bug: I feel like the web pod can get stuck on startup even with `ORG_CLEANUP_ENABLED` off. It still needs the notification database secret, so it won\'t start in a realm that doesn\'t have it. Can we mount the secret only when cleanup is on?"\n' +
            '</MR Comment Style>\n\n' +

            '<Output Format>\n' +
            'Return only markdown using exactly the sections below. Do not add any extra intro, work log summary, or additional sections.\n' +
            'Use this exact structure:\n\n' +
            '## Short Overall Summary\n' +
            'Write 2 or 3 sentences describing overall code quality and the main risks.\n\n' +
            '## Findings\n' +
            'List findings as numbered items only, ordered by severity from P0 to P4.\n' +
            'Use this exact template for every finding:\n\n' +
            '1. [P1] Spinner stays on when `loadIncidents` fails\n' +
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
            '> 🛑bug: I noticed the spinner stays on when `loadIncidents` fails. The success handler turns it off, so an error skips that step. The page still looks like it\'s loading even though the request is done.\n' +
            '>\n' +
            '> I\'d turn the spinner off when the request finishes either way. Can we add a test for a rejected request too?\n\n' +
            'Rules:\n' +
            '- Every finding must include an explicit lines line exactly like `Lines: 123-128`.\n' +
            '- Every finding must include an exact clickable file link with a concrete line number.\n' +
            '- If multiple files are involved, still choose one primary file and exact line for the `File:` and `Lines:` fields, then mention the other files in `Issue:`.\n' +
            '- Reproduction is required only for P0 and P1. Omit it for P2 to P4.\n' +
            '- Example MR Comment is required for every finding.\n' +
            '- In the Example MR Comment quote, start with exactly one of: 🛑bug:, 💡suggestion:, 🔍nit:, ❓question:. Pick the one that fits, then add a space and the first-person comment. Keep all comment paragraphs in the same Markdown quote.\n' +
            '- Before finishing, check that each comment opens with the finding title in natural language, uses the exact identifier when available, and makes sense on its own.\n' +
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
            panel.appendChild(createButton({
                ...action,
                variant: 'menu',
                callback: function () {
                    panel.hidePopover();
                    return action.callback();
                }
            }));
        });

        actions.append(trigger, panel);
    }

    function syncReviewLaunchActions(actions) {
        var ownMergeRequest = isOwnMergeRequest();
        var primary = ownMergeRequest ? REVIEW_LAUNCH_ACTIONS.ZED : REVIEW_LAUNCH_ACTIONS.REMOTE;
        if (actions.firstChild?.dataset?.autoReviewersRole === primary.role) return;

        actions.replaceChildren(createButton({ ...primary, variant: 'launch' }));
        appendMoreReviewActions(actions, ownMergeRequest ? REVIEW_LAUNCH_ACTIONS.REMOTE : REVIEW_LAUNCH_ACTIONS.ZED);
    }

    function addCustomButtons() {
        var reviewerBlock = findElement(SELECTORS.REVIEWER_BLOCK);
        if (STATE.toolbar && (STATE.toolbarHost !== reviewerBlock || STATE.toolbar.isConnected === false)) {
            removeActionToolbar();
        }
        if (!reviewerBlock) return;

        var toolbar = ensureActionToolbar(reviewerBlock);
        var reviewerActions = toolbar.querySelector('[data-auto-reviewers-role="reviewer-group-actions"]');
        var codexActions = toolbar.querySelector('[data-auto-reviewers-role="codex-group-actions"]');
        var environmentActions = toolbar.querySelector(
            '[data-auto-reviewers-role="environment-group-actions"]'
        );
        var approvalActions = toolbar.querySelector(
            '[data-auto-reviewers-role="approval-group-actions"]'
        );
        if (!reviewerActions || !codexActions || !environmentActions || !approvalActions) return;
        syncReviewerButtons(reviewerActions);
        syncReviewLaunchActions(codexActions);
        syncPreviewButton(environmentActions);
        syncApproveButton(approvalActions);
    }

    function syncReviewerButtons(reviewerActions) {
        if (!reviewerActions.querySelector('[data-auto-reviewers-role="toggle"]')) {
            var toggleBtn = createButton({
                role: 'toggle',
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
            reviewerActions.appendChild(toggleBtn);
        }

        var addReviewersBtn = reviewerActions.querySelector('[data-auto-reviewers-role="add-reviewers"]');
        if (!isOwnMergeRequest()) {
            if (addReviewersBtn) {
                addReviewersBtn.onclick = null;
                addReviewersBtn.remove();
            }
            return;
        }
        if (addReviewersBtn) return;

        addReviewersBtn = createButton({
            role: 'add-reviewers',
            label: 'Add reviewers',
            busyLabel: 'Adding reviewers...',
            variant: 'frontend',
            testId: 'gitlab-add-reviewers',
            title: 'Add the usual reviewer group',
            callback: function () {
                return addReviewers(defaultReviewers);
            }
        });
        reviewerActions.insertBefore(addReviewersBtn, reviewerActions.firstChild);
    }

    function init(pathname) {
        STATE.reviewPath = pathname;
        injectStyles();
        syncDescriptionCollapse();
        addCustomButtons();
        watchToolbarActions();
        beginReviewerLoading('Loading reviewers...');

        scheduleRefresh();

        log('GitLab Auto Reviewers initialized');
    }

    function teardown() {
        if (!STATE.reviewPath) return;
        STATE.reviewPath = null;
        STATE.expanded = false;
        STATE.previewLookup = null;
        clearTimeout(STATE.refreshTimer);
        clearTimeout(STATE.toolbarActionsRefreshTimer);
        clearTimeout(STATE.statusTimer);
        STATE.toolbarActionsObserver?.disconnect();
        STATE.toolbarActionsObserver = null;
        if (STATE.toolbar) removeActionToolbar();
        removeDescriptionToggle(findElement('[data-auto-reviewers-role="description-toggle"]'));

        var description = findElement('[data-auto-reviewers-role="description-content"]');
        if (description) {
            description.classList.remove('auto-reviewers-description-collapsed');
            delete description.dataset.autoReviewersDescriptionManaged;
            delete description.dataset.autoReviewersRole;
            if (description.id === 'auto-reviewers-description-content') description.removeAttribute('id');
        }
        document.getElementById('auto-reviewers-style')?.remove();
    }

    function syncRoute() {
        var location = window.location;
        if (STATE.reviewPath === location.pathname) return;
        teardown();
        if (location.hostname === internalHost && isMergeRequestDetailPage(location) &&
            !document.getElementById('auto-reviewers-style')) {
            init(location.pathname);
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
        syncDescriptionCollapse: syncDescriptionCollapse,
        syncRoute: syncRoute,
        teardown: teardown
    };
})();

function injectGitLabDashboardStyles() {
    if (document.getElementById('custom-mr-hide-style')) return;
    const parent = document.head || document.documentElement;
    if (!parent) return;
    const style = document.createElement('style');
    style.id = 'custom-mr-hide-style';
    markTestAttr(style, 'gitlab-mr-hide-style');
    style.textContent = `
      #gitlab-mr-actions {
    --mr-action-surface: var(--gl-background-color-default, Canvas);
    --mr-action-hover: var(--gl-background-color-subtle, ButtonFace);
    --mr-action-selected: var(--gl-background-color-strong, ButtonFace);
    --mr-action-border: var(--gl-border-color-subtle, ButtonFace);
    --mr-action-color: var(--gl-text-color-default, CanvasText);
    --mr-action-muted: var(--gl-text-color-subtle, CanvasText);
    position: fixed;
    inset-block-start: 64px;
    right: 52px;
    z-index: 100;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px;
    box-sizing: border-box;
    inline-size: max-content;
    max-inline-size: calc(100% - 64px);
    padding: 3px;
    background: var(--mr-action-surface);
    border: 1px solid var(--mr-action-border);
    border-radius: 9px;
    box-shadow: var(--gl-shadow-sm, none);
    color: var(--mr-action-color);
      }
      #gitlab-mr-actions[data-placement="inline"] {
    position: static;
    max-inline-size: 100%;
    margin-block: 12px 4px;
    margin-inline-start: auto;
    box-shadow: none;
      }
      body:has(#gitlab-mr-actions:not([data-placement="inline"]) .mr-action-link)
    .auto-reviewers-toolbar[data-placement="right"] {
    --review-dock-top: 110px;
      }
      #gitlab-mr-actions .mr-filter-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 2px;
    min-inline-size: 0;
      }
      #gitlab-mr-actions:not(:has(.mr-action)),
      #gitlab-mr-actions .mr-filter-actions:empty,
      #gitlab-mr-actions .mr-action[hidden] {
    display: none;
      }
      #gitlab-mr-actions .mr-action {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    min-block-size: 30px;
    padding: 4px 9px;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: inherit;
    cursor: pointer;
    font: inherit;
    font-size: 13px;
    line-height: 18px;
    text-decoration: none;
      }
      #gitlab-mr-actions .mr-action:hover {
    background: var(--mr-action-hover);
    color: var(--mr-action-color);
      }
      #gitlab-mr-actions .mr-action:active,
      #gitlab-mr-actions .mr-action[data-active="true"] {
    background: var(--mr-action-selected);
      }
      #gitlab-mr-actions .mr-action:focus-visible {
    outline: 2px solid var(--gl-focus-ring-outer-color, Highlight);
    outline-offset: -2px;
      }
      #gitlab-mr-actions .mr-action-count {
    min-inline-size: 2ch;
    padding-inline: 4px;
    border-radius: 4px;
    background: var(--mr-action-hover);
    color: var(--mr-action-muted);
    font-size: 11px;
    line-height: 16px;
    text-align: center;
    font-variant-numeric: tabular-nums;
      }
      #gitlab-mr-actions .mr-action-link {
    position: relative;
    font-weight: 600;
      }
      #gitlab-mr-actions .mr-action-arrow {
    color: var(--mr-action-muted);
      }
      #gitlab-mr-actions .mr-filter-actions:not(:empty) + .mr-action-link {
    margin-inline-start: 6px;
      }
      #gitlab-mr-actions .mr-filter-actions:not(:empty) + .mr-action-link::before {
    position: absolute;
    inset-block: 6px;
    inset-inline-start: -5px;
    inline-size: 1px;
    background: var(--mr-action-border);
    content: "";
      }
      @container panel (max-width: 35rem) {
    #gitlab-mr-actions .mr-filter-actions:not(:empty) + .mr-action-link {
      margin-inline-start: 0;
    }
    #gitlab-mr-actions .mr-action-link::before {
      display: none;
    }
      }
      [data-test-skedpal="gitlab-mr-title-actions"]:has(> .custom-hide-mr-btn) {
    display: grid;
    grid-template-columns: minmax(0, max-content) max-content minmax(0, 1fr);
    align-content: start;
      }
      [data-test-skedpal="gitlab-mr-title-actions"] > a[href*="/-/merge_requests/"] {
    grid-area: 1 / 1;
    overflow-wrap: anywhere;
      }
      [data-test-skedpal="gitlab-mr-title-actions"] > :not(a[href*="/-/merge_requests/"], .custom-hide-mr-btn) {
    grid-column: 1 / -1;
    min-inline-size: 0;
      }
      .custom-hide-mr-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-inline-size: 38px;
    min-block-size: 24px;
    padding: 2px 6px;
    margin-block: -4px;
    margin-inline-start: 6px;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: var(--gl-text-color-subtle, CanvasText);
    font: inherit;
    font-size: 12px;
    line-height: 16px;
    vertical-align: middle;
    cursor: pointer;
    opacity: 0;
    pointer-events: none;
      }
      [data-test-skedpal="gitlab-mr-title-actions"] > .custom-hide-mr-btn {
    grid-area: 1 / 2;
    align-self: start;
    margin-inline-start: 0;
      }
      [data-test-skedpal="gitlab-mr-item"]:is(:hover, :focus-within) .custom-hide-mr-btn,
      .custom-hide-mr-btn:focus-visible {
    opacity: 1;
    pointer-events: auto;
      }
      .custom-hide-mr-btn:hover {
    background: var(--gl-background-color-subtle, ButtonFace);
    color: var(--gl-text-color-default, CanvasText);
      }
      .custom-hide-mr-btn:focus-visible {
    outline: 2px solid var(--gl-focus-ring-outer-color, Highlight);
    outline-offset: -2px;
      }
      html:has(#custom-mr-hide-style[data-dashboard-loading]) #gitlab-mr-actions,
      html:has(#custom-mr-hide-style[data-dashboard-loading]) main [data-testid="base-layout-content"] {
    display: none !important;
      }
      /* Empty state overlay */
      #mr-empty-message {
    position: fixed;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    pointer-events: none;
    z-index: 2147483646; /* just under the buttons */
      }
      #mr-empty-message .msg {
    pointer-events: auto;
    font: 600 20px/1.4 system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, "Apple Color Emoji","Segoe UI Emoji";
    color: #8b949e;
    background: rgba(0,0,0,0.04);
    border: 1px solid rgba(0,0,0,0.08);
    border-radius: 12px;
    padding: 20px 28px;
    text-align: center;
    box-shadow: 0 10px 30px rgba(0,0,0,0.08);
      }
      @media (prefers-color-scheme: dark) {
    #mr-empty-message .msg {
      color: #c9d1d9;
      background: rgba(255,255,255,0.03);
      border-color: rgba(255,255,255,0.08);
    }
      }
      #mr-loading-message {
    position: fixed;
    top: 45vh;
    left: 50%;
    transform: translate(-50%, -50%);
    pointer-events: none;
    z-index: 2147483645;
      }
      #mr-loading-message .msg {
    font: 500 13px/1.4 system-ui, sans-serif;
    color: var(--gl-text-color-subtle, CanvasText);
    white-space: nowrap;
      }
    `;
    parent.appendChild(style);
}

const GITLAB_MR_ROW_SELECTOR = '[data-testid="merge-request"], .merge-request, .gl-list-item, .issuable-row';
const GITLAB_MR_APPROVAL_SELECTOR = '[data-testid="mr-approvals"], [data-testid="mr-appovals"]';

function createGitLabMrFilters({ listenForButtonClick, buttonCleanupMap, onChange }) {
    const OWN_USERNAME = routes.ownUsername;
    const MR_ROW_SELECTOR = GITLAB_MR_ROW_SELECTOR;
    const approvedMRs = new Set();
    let hidden = true;
    const savedHiddenMRs = readHiddenState('hiddenMRs');
    const manualHiddenMRs = new Set(Array.isArray(savedHiddenMRs) ? savedHiddenMRs : []);

    // metadata: { [mrId]: { updatedAt: string } }
    const savedHiddenMeta = readHiddenState('hiddenMRsMeta');
    const manualHiddenMeta = savedHiddenMeta && typeof savedHiddenMeta === 'object' &&
        !Array.isArray(savedHiddenMeta) ? savedHiddenMeta : {};

    function readHiddenState(key) {
        try {
            return JSON.parse(localStorage.getItem(key));
        } catch (error) {
            console.warn('[GitLab MR filters] Could not read ' + key, error);
            return null;
        }
    }


    function hasOwnAssigneeLink(link) {
        try {
            const url = new URL(link.getAttribute('href') || link.href, routes.dashboardUrl);
            return url.searchParams.getAll('assignee_username')
                .some((value) => value.trim().toLowerCase() === OWN_USERNAME);
        } catch {
            return false;
        }
    }

    function shouldHideOwnAssigneeRow(row) {
        if (!routes.isDashboard(window.location)) return false;
        const assigneeCell = Array.from(row.children).filter((child) => child.getAttribute('role') === 'cell')[2];
        const assignees = assigneeCell?.querySelectorAll('[data-testid="assigned-user"], [data-username]') || [];
        return Array.from(assignees).some((user) =>
            (user.getAttribute('data-username') || user.dataset.username || '').trim().toLowerCase() === OWN_USERNAME
        ) || Array.from(row.querySelectorAll('a[href*="assignee_username="]')).some(hasOwnAssigneeLink);
    }

    function getMRTitleElement(mrItem) {
        return (
            mrItem.querySelector('a[href*="/-/merge_requests/"] .issuable-title-text') ||
            mrItem.querySelector(
                'a[href*="/-/merge_requests/"], .issuable-title-text, [data-testid="issuable-title"], .gl-link'
            )
        );
    }

    function getMRTitleText(mrItem) {
        return (getMRTitleElement(mrItem)?.textContent || '').trim();
    }

    function shouldIgnoreDraftTitleHide() {
        const params = new URLSearchParams(window.location.search || '');
        return (
            params.getAll('author_username').includes(OWN_USERNAME) ||
            params.getAll('assignee_username').includes(OWN_USERNAME)
        );
    }

    function getMRId(mrItem) {
        const idAttr =
              mrItem.getAttribute('data-iid') || mrItem.dataset.id || mrItem.id;
        if (idAttr) return idAttr;
        const link = mrItem.querySelector('a[href*="/-/merge_requests/"]');
        if (link && link.href) {
            const match = link.href.match(/\/merge_requests\/(\d+)/);
            if (match) return match[1];
        }
        const titleText = getMRTitleText(mrItem) || mrItem.textContent.trim();
        return `mr:${titleText.slice(0, 100)}`;
    }

    function hasDraftTitle(mrItem) {
        if (shouldIgnoreDraftTitleHide()) return false;
        return /\bdraft\b/i.test(getMRTitleText(mrItem));
    }

    // Get "Updated <time datetime="...">" value
    function getMRUpdatedAt(mrItem) {
        const timeEl = mrItem.querySelector('time[datetime]');
        return timeEl ? timeEl.getAttribute('datetime') : null;
    }

    function saveHiddenMeta(mrId, mrItem) {
        const updatedAt = getMRUpdatedAt(mrItem);
        if (!updatedAt) return;
        manualHiddenMeta[mrId] = { updatedAt };
        localStorage.setItem('hiddenMRsMeta', JSON.stringify(manualHiddenMeta));
    }

    function removeHiddenMeta(mrId) {
        delete manualHiddenMeta[mrId];
        localStorage.setItem('hiddenMRsMeta', JSON.stringify(manualHiddenMeta));
    }

    function updatedSinceHidden(mrItem, mrId) {
        const meta = manualHiddenMeta[mrId];
        if (!meta || !meta.updatedAt) return false;

        const current = getMRUpdatedAt(mrItem);
        if (!current) return false;

        const oldTime = Date.parse(meta.updatedAt);
        const newTime = Date.parse(current);

        if (Number.isNaN(oldTime) || Number.isNaN(newTime)) return false;

        return newTime > oldTime;
    }

    function hasApproval(badge, row) {
        const status = row.querySelector('[data-testid="merge-request-status-badge"] .gl-badge-content');
        return isApprovalSatisfied(badge) || /approved/i.test(status?.textContent || '');
    }

    function shouldDisableManualHideButton() {
        return (
            window.location.hostname === 'cd.splunkdev.com' &&
            window.location.pathname.startsWith(
                '/it-markets/app-itsi/-/merge_requests/'
            )
        );
    }

    function addHideButton(mrItem) {
        if (shouldDisableManualHideButton()) return;
        const existingButton = mrItem.querySelector('.custom-hide-mr-btn');
        if (existingButton && buttonCleanupMap.has(existingButton)) return;
        existingButton?.remove();
        markTestAttr(mrItem, 'gitlab-mr-item');

        const btn = createTestElement('button', 'gitlab-hide-mr-btn', {
            type: 'button', className: 'custom-hide-mr-btn', textContent: 'Hide'
        });
        btn.setAttribute('aria-label', 'Hide merge request');

        function onHideClick(e) {
            e.stopPropagation();
            e.preventDefault();
            const mrId = getMRId(mrItem);
            if (mrId) {
                manualHiddenMRs.add(mrId);
                localStorage.setItem('hiddenMRs', JSON.stringify([...manualHiddenMRs]));
                saveHiddenMeta(mrId, mrItem);
            }
            setRowHidden(mrItem, true);
            onChange();
        }

        listenForButtonClick(btn, onHideClick);

        const titleLink =
              mrItem.querySelector('a[href*="/-/merge_requests/"]') ||
              mrItem.querySelector('.issuable-title-text, .gl-link');
        if (titleLink) {
            const titleCell = titleLink.parentElement;
            if (titleLink.matches('a[href*="/-/merge_requests/"]') && titleCell.matches('[role="cell"]')) {
                markTestAttr(titleCell, 'gitlab-mr-title-actions');
            }
            titleLink.after(btn);
        } else {
            mrItem.appendChild(btn);
        }
    }


    function collectRowsWithApprovals() {
        const rows = new Map(Array.from(document.querySelectorAll(MR_ROW_SELECTOR), (row) => [row, false]));
        for (const badge of document.querySelectorAll(GITLAB_MR_APPROVAL_SELECTOR)) {
            const row = badge.closest('[data-testid="merge-request"]') ||
                badge.closest('.merge-request, .gl-list-item, .issuable-row');
            if (row) rows.set(row, rows.get(row) || hasApproval(badge, row));
        }
        return rows;
    }

    function applyManualHide(row) {
        const id = getMRId(row);
        if (!manualHiddenMRs.has(id)) return false;
        if (updatedSinceHidden(row, id)) {
            manualHiddenMRs.delete(id);
            localStorage.setItem('hiddenMRs', JSON.stringify([...manualHiddenMRs]));
            removeHiddenMeta(id);
            setRowHidden(row, false);
            return false;
        }
        setRowHidden(row, true);
        return true;
    }

    function findApprovedMRs() {
        approvedMRs.clear();
        for (const [row, approved] of collectRowsWithApprovals()) {
            addHideButton(row);
            const manuallyHidden = applyManualHide(row);
            if (hasDraftTitle(row) || shouldHideOwnAssigneeRow(row) ||
                (!manuallyHidden && approved)) {
                approvedMRs.add(row);
            }
        }
        if (hidden) hideApproved();
    }

    function setRowHidden(row, hide) {
        row.style.display = hide ? 'none' : '';
        markTestAttr(row, 'gitlab-mr-item');
    }

    function hideApproved() {
        approvedMRs.forEach((row) => setRowHidden(row, true));
    }

    function showApproved() {
        approvedMRs.forEach((row) => {
            if (!manualHiddenMRs.has(getMRId(row))) setRowHidden(row, false);
        });
    }

    function toggleApproved() {
        hidden = !hidden;
        hidden ? hideApproved() : showApproved();
        onChange();
    }

    function isApprovedMR(row) {
        if (approvedMRs.has(row) || hasDraftTitle(row)) return true;
        const badge = row.querySelector(GITLAB_MR_APPROVAL_SELECTOR);
        return Boolean(badge && (hasApproval(badge, row) || shouldHideOwnAssigneeRow(row)));
    }

    function isVisibleNonApproved(row) {
        const style = window.getComputedStyle(row);
        return style.display !== 'none' && style.visibility !== 'hidden' &&
            row.offsetParent !== null && !isApprovedMR(row);
    }

    function hasVisibleNonApprovedMRs() {
        return Array.from(document.querySelectorAll(MR_ROW_SELECTOR)).some(isVisibleNonApproved);
    }

    function hideAllVisibleMRs() {
        const visibleRows = Array.from(document.querySelectorAll(MR_ROW_SELECTOR)).filter(isVisibleNonApproved);
        visibleRows.forEach((row) => {
            const id = getMRId(row);
            if (id) {
                manualHiddenMRs.add(id);
                saveHiddenMeta(id, row);
            }
            setRowHidden(row, true);
        });
        if (visibleRows.length > 0) {
            localStorage.setItem('hiddenMRs', JSON.stringify([...manualHiddenMRs]));
        }
        onChange();
    }

    function clearHiddenState() {
        manualHiddenMRs.clear();
        localStorage.removeItem('hiddenMRs');

        for (const id in manualHiddenMeta) {
            delete manualHiddenMeta[id];
        }
        localStorage.removeItem('hiddenMRsMeta');
    }

    function unhideAllMRs() {
        clearHiddenState();
        document.querySelectorAll(MR_ROW_SELECTOR).forEach((row) => setRowHidden(row, false));
    }

    return {
        findApprovedMRs, toggleApproved, hideAllVisibleMRs, unhideAllMRs, hasVisibleNonApprovedMRs,
        approvedCount: () => approvedMRs.size,
        hiddenCount: () => manualHiddenMRs.size,
        approvalsHidden: () => hidden
    };
}

function isApprovalSatisfied(badge) {
    const aria = badge.getAttribute('aria-label') || '';
    if (/you'?ve approved/i.test(aria)) return true;
    const content = badge.querySelector('.gl-badge-content')?.textContent ?? badge.textContent ?? '';
    const counts = aria.match(/(\d+)\s+of\s+(\d+)\s+given/i) || content.match(/(\d+)\s*\/\s*(\d+)/);
    return Boolean(counts && Number(counts[1]) === Number(counts[2]));
}

function createGitLabDashboardActions({ filters, setTextIfChanged, listenForButtonClick, removeButton, refresh }) {
    let container;
    let filterGroup;
    let toggleButton;
    let resetButton;
    let hideAllButton;
    let navigationLink;

    function buildFilterButton(id, testId, label, onClick, withCount = false) {
        const button = createTestElement('button', testId, {
            id, type: 'button', className: 'mr-action'
        });
        if (withCount) {
            button.append(
                createTestElement('span', testId + '-label', { textContent: label }),
                createTestElement('span', testId + '-count', { className: 'mr-action-count' })
            );
        } else {
            button.textContent = label;
        }
        listenForButtonClick(button, onClick);
        filterGroup.appendChild(button);
        return button;
    }

    function mount(inDashboard) {
        if (!container) {
            container = createTestElement('div', 'gitlab-mr-actions', { id: 'gitlab-mr-actions' });
            container.setAttribute('role', 'group');
            container.setAttribute('aria-label', 'Merge request actions');
            filterGroup = createTestElement('div', 'gitlab-mr-filter-actions', { className: 'mr-filter-actions' });
            container.appendChild(filterGroup);
        }

        const heading = inDashboard
            ? document.querySelector('main [data-testid="page-heading"]')?.closest('header')
            : null;
        if (heading?.parentElement) {
            container.dataset.placement = 'inline';
            if (heading.nextElementSibling !== container) heading.after(container);
        } else {
            delete container.dataset.placement;
            if (container.parentElement !== document.body) document.body.appendChild(container);
        }
        syncNavigationDock(container, document.querySelector('[data-auto-reviewers-role="toolbar"]'));
    }

    function syncNavigationLink(onMyRequests) {
        const id = onMyRequests ? 'go-review-mr-btn' : 'go-my-mr-btn';
        if (navigationLink?.id === id) return;
        navigationLink?.remove();
        const testId = onMyRequests ? 'gitlab-review-mr-btn' : 'gitlab-go-my-mr-btn';
        navigationLink = createTestElement('a', testId, {
            id, className: 'mr-action mr-action-link',
            href: onMyRequests ? routes.dashboardUrl : routes.myRequestsUrl,
            textContent: onMyRequests ? 'Review requests' : 'My merge requests'
        });
        const arrow = createTestElement('span', testId + '-arrow', { className: 'mr-action-arrow', textContent: '→' });
        arrow.setAttribute('aria-hidden', 'true');
        navigationLink.appendChild(arrow);
        container.appendChild(navigationLink);
    }

    function resetHidden() {
        filters.unhideAllMRs();
        refresh();
    }

    function onHideAllClick() {
        if (hideAllButton.dataset.mode === 'unhide') resetHidden();
        else filters.hideAllVisibleMRs();
    }

    function removeFilterButtons() {
        removeButton(toggleButton);
        removeButton(resetButton);
        removeButton(hideAllButton);
        toggleButton = resetButton = hideAllButton = null;
    }

    function update() {
        if (!toggleButton) return;
        setTextIfChanged(toggleButton.firstElementChild, filters.approvalsHidden() ? 'Show approved' : 'Hide approved');
        setTextIfChanged(toggleButton.lastElementChild, String(filters.approvedCount()));
        setTextIfChanged(resetButton.lastElementChild, String(filters.hiddenCount()));
        const canHide = filters.hasVisibleNonApprovedMRs();
        setTextIfChanged(hideAllButton, canHide ? 'Hide all visible' : 'Unhide all');
        hideAllButton.dataset.mode = canHide ? 'hide' : 'unhide';
    }

    function sync(hasMRContext) {
        const internal = window.location.hostname === internalHost;
        if (!internal && !hasMRContext) {
            teardown();
            return;
        }
        const onMyRequests = routes.isMyRequests(window.location);
        const inDashboard = onMyRequests || routes.isDashboard(window.location);
        mount(inDashboard);
        if (hasMRContext && (!internal || inDashboard)) {
            if (!toggleButton) {
                toggleButton = buildFilterButton(
                    'toggle-approved-btn', 'gitlab-toggle-approved-btn', 'Show approved', filters.toggleApproved, true
                );
                resetButton = buildFilterButton(
                    'reset-hidden-btn', 'gitlab-reset-hidden-btn', 'Reset hidden', resetHidden, true
                );
                hideAllButton = buildFilterButton(
                    'hide-all-btn', 'gitlab-hide-all-btn', 'Hide all visible', onHideAllClick
                );
            }
        } else {
            removeFilterButtons();
        }
        if (internal) syncNavigationLink(onMyRequests);
    }

    function teardown() {
        removeFilterButtons();
        container?.remove();
        container = filterGroup = navigationLink = null;
    }

    return { sync, update, teardown };
}

function startGitLabDashboard() {
    const GLOBAL_STATE_KEY = '__gitlabMrHideState';
    window[GLOBAL_STATE_KEY]?.teardown();

    let runScheduled = false;
    let isTornDown = false;
    let wasOnDashboard = isCdMergeRequestsDashboard();
    let hasCompletedInitialRun = false;
    let clearInitialLoadingTimeout;
    let clearEmptyMessageShowTimeout;
    let hasEmptyMessageDelayElapsed = false;
    const cleanupFns = new Set();
    const buttonCleanupMap = new WeakMap();
    const INITIAL_LOADING_TIMEOUT_MS = 2500;
    const DASHBOARD_MOUNT_TIMEOUT_MS = 15000;
    const EMPTY_MESSAGE_SHOW_DELAY_MS = 500;
    const DASHBOARD_LIST_SELECTOR = '[data-testid="merge-request-dashboard-list"]';
    const DASHBOARD_TAB_SELECTOR = '[data-testid="merge-request-dashboard-tab"]';
    const MR_ROW_SELECTOR = GITLAB_MR_ROW_SELECTOR;
    const filters = createGitLabMrFilters({
        listenForButtonClick, buttonCleanupMap, onChange: updateFilteredView
    });
    const actions = createGitLabDashboardActions({
        filters, setTextIfChanged, listenForButtonClick, removeButton, refresh: runAll
    });

    function updateFilteredView(showEmptyImmediately = false) {
        hideEmptySections();
        updateEmptyMessage(showEmptyImmediately);
        actions.update();
    }

    function setTextIfChanged(el, text) {
        if (!el) return;
        if (el.textContent !== text) el.textContent = text;
    }

    function isOwnedNode(node) {
        if (!node) return false;
        const el = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
        if (!el) return false;
        return Boolean(
            el.closest('#gitlab-mr-actions, #mr-empty-message, #mr-loading-message, .custom-hide-mr-btn')
        );
    }

    function addListener(target, type, handler, options) {
        target.addEventListener(type, handler, options);
        const cleanup = () => target.removeEventListener(type, handler, options);
        cleanupFns.add(cleanup);
        return cleanup;
    }

    function addTimeout(callback, delay) {
        let cleanup;
        const timeoutId = window.setTimeout(() => {
            cleanupFns.delete(cleanup);
            cleanup = null;
            callback();
        }, delay);

        cleanup = () => {
            if (!cleanup) return;
            window.clearTimeout(timeoutId);
            cleanupFns.delete(cleanup);
            cleanup = null;
        };

        cleanupFns.add(cleanup);
        return cleanup;
    }

    function listenForButtonClick(button, onClick) {
        buttonCleanupMap.set(button, addListener(button, 'click', onClick));
    }

    function cleanupButtonListener(btn) {
        const cleanup = buttonCleanupMap.get(btn);
        if (cleanup) {
            cleanup();
            cleanupFns.delete(cleanup);
            buttonCleanupMap.delete(btn);
        }
    }

    function removeButton(btn) {
        if (!btn) return;
        cleanupButtonListener(btn);
        btn.remove();
    }

    function hideEmptySections() {
        const isDashboard = isCdMergeRequestsDashboard();
        document.querySelectorAll('section.crud').forEach((section) => {
            const hasUnfilteredRows = Array.from(section.querySelectorAll(MR_ROW_SELECTOR)).some(
                (item) => item.style.display !== 'none'
            );
            const hasListStatus = isDashboard &&
                section.matches(DASHBOARD_LIST_SELECTOR) &&
                isDashboardListUnsettled(section);
            markTestAttr(section, 'gitlab-mr-section');
            section.style.display = hasUnfilteredRows || hasListStatus ? '' : 'none';
        });
    }

    function updateNavigationCounts() {
        const reviewBadge = document.querySelector('a[href*="reviewer_username"] .gl-badge-content');
        const review = Number.parseInt(reviewBadge?.textContent, 10);
        if (Number.isNaN(review)) return;
        let adjustedReview = review;
        if (reviewBadge.dataset.adjusted !== 'true') {
            const approvals = Array.from(document.querySelectorAll(GITLAB_MR_APPROVAL_SELECTOR));
            adjustedReview = Math.max(0, review - approvals.filter(isApprovalSatisfied).length);
            reviewBadge.textContent = String(adjustedReview);
            reviewBadge.dataset.adjusted = 'true';
            markTestAttr(reviewBadge, 'gitlab-review-count-badge');
        }

        const assignedBadge = document.querySelector('a[href*="assignee_username"] .gl-badge-content');
        const assigned = Number.parseInt(assignedBadge?.textContent, 10);
        const topNav = document.querySelector('[data-testid="merge-requests-shortcut-button"] .gl-ml-1');
        if (topNav && !topNav.dataset.adjusted && !Number.isNaN(assigned)) {
            topNav.textContent = String(assigned + adjustedReview);
            topNav.dataset.adjusted = 'true';
            markTestAttr(topNav, 'gitlab-top-nav-count');
        }
    }

    function getActiveDashboardLists() {
        return Array.from(document.querySelectorAll(DASHBOARD_LIST_SELECTOR)).filter(
            (list) => !list.closest('[role="tabpanel"][aria-hidden="true"], [role="tabpanel"][hidden]')
        );
    }

    function hasDashboardListError(list) {
        return Boolean(list.querySelector('[role="alert"]'));
    }

    function isDashboardListLoading(list) {
        if (hasDashboardListError(list)) return false;
        const count = list.querySelector('[data-testid="merge-request-list-count"]');
        return count?.textContent.trim() === '-' ||
            list.matches('[aria-busy="true"]') ||
            Boolean(list.querySelector('[aria-busy="true"]')) ||
            Array.from(list.querySelectorAll('[role="row"]')).some(
                (row) => /^Loading(?:…|\.\.\.)?$/.test(row.textContent.trim())
            );
    }

    function isDashboardListUnsettled(list) {
        return isDashboardListLoading(list) || hasDashboardListError(list);
    }

    function hasOnlyFilteredDashboardRows(lists) {
        const rows = lists.flatMap((list) => Array.from(list.querySelectorAll(MR_ROW_SELECTOR)));
        return rows.length > 0 && rows.every((row) => row.style.display === 'none');
    }

    function getDashboardMessage(id, testId, text, announce = false) {
        const existing = document.getElementById(id);
        if (existing) return existing;
        const overlay = createTestElement('div', testId, { id });
        overlay.setAttribute('role', 'status');
        if (announce) overlay.setAttribute('aria-live', 'polite');
        overlay.appendChild(createTestElement('div', testId + '-text', { className: 'msg', textContent: text }));
        document.body.appendChild(overlay);
        return overlay;
    }

    function isCdMergeRequestsDashboard() {
        return routes.isDashboard(window.location);
    }

    function hasMergeRequestContext() {
        return routes.isList(window.location) && Boolean(
            document.querySelector(MR_ROW_SELECTOR + ', section.crud')
        );
    }

    function hasMergeRequestRows() {
        return Boolean(document.querySelector(MR_ROW_SELECTOR));
    }

    function hasKnownEmptyState() {
        return Boolean(
            document.querySelector(
                '[data-testid="empty-state"], [data-testid="empty-state-message"], .gl-empty-state, .empty-state, .nothing-here-block'
            )
        );
    }

    function setLoadingState(isLoading) {
        const overlay = document.getElementById('mr-loading-message');
        const dashboardLoading = isLoading && isCdMergeRequestsDashboard();
        if (dashboardLoading) injectGitLabDashboardStyles();
        document.getElementById('custom-mr-hide-style')
            ?.toggleAttribute('data-dashboard-loading', dashboardLoading);
        const showLoading = isLoading && (dashboardLoading || hasMergeRequestContext() || routes.isMyRequests(window.location));

        if (!showLoading) {
            if (overlay) overlay.style.display = 'none';
            return;
        }

        if (!document.body) return;
        const text = dashboardLoading ? 'Loading…' : 'Filtering merge requests…';
        const message = getDashboardMessage('mr-loading-message', 'gitlab-loading-message', text, true);
        setTextIfChanged(message.firstElementChild, text);
        message.style.display = '';
    }

    function isDashboardLoading() {
        return document.getElementById('custom-mr-hide-style')
            ?.hasAttribute('data-dashboard-loading') === true;
    }

    function shouldWaitForInitialContent() {
        if (!routes.isList(window.location)) return false;
        if (isCdMergeRequestsDashboard()) {
            const lists = getActiveDashboardLists();
            return lists.length > 0
                ? lists.some(isDashboardListLoading)
                : !hasCompletedInitialRun;
        }
        return !hasCompletedInitialRun && (hasMergeRequestContext() || routes.isMyRequests(window.location)) &&
            !hasMergeRequestRows() && !hasKnownEmptyState();
    }

    function clearPendingInitialLoadingTimeout() {
        if (!clearInitialLoadingTimeout) return;
        clearInitialLoadingTimeout();
        clearInitialLoadingTimeout = null;
    }

    function clearPendingEmptyMessageShowTimeout() {
        if (!clearEmptyMessageShowTimeout) return;
        clearEmptyMessageShowTimeout();
        clearEmptyMessageShowTimeout = null;
    }

    function scheduleEmptyMessageShow() {
        if (clearEmptyMessageShowTimeout || hasEmptyMessageDelayElapsed) return;
        function onEmptyMessageDelay() {
            clearEmptyMessageShowTimeout = null;
            hasEmptyMessageDelayElapsed = true;
            updateEmptyMessage();
        }
        clearEmptyMessageShowTimeout = addTimeout(
            onEmptyMessageDelay,
            EMPTY_MESSAGE_SHOW_DELAY_MS
        );
    }

    function armInitialLoadingTimeout() {
        clearPendingInitialLoadingTimeout();
        function onInitialLoadingTimeout() {
            clearInitialLoadingTimeout = null;
            if (hasCompletedInitialRun) return;
            if (isCdMergeRequestsDashboard() && getActiveDashboardLists().length > 0) return;
            hasCompletedInitialRun = true;
            runAll();
        }
        clearInitialLoadingTimeout = addTimeout(
            onInitialLoadingTimeout,
            isCdMergeRequestsDashboard() ? DASHBOARD_MOUNT_TIMEOUT_MS : INITIAL_LOADING_TIMEOUT_MS
        );
    }

    function beginInitialLoading() {
        hasCompletedInitialRun = false;
        resetEmptyMessage();
        setLoadingState(true);
        armInitialLoadingTimeout();
    }

    function syncDashboardRoute() {
        const onDashboard = isCdMergeRequestsDashboard();
        if (onDashboard === wasOnDashboard) return;
        wasOnDashboard = onDashboard;
        if (onDashboard) beginInitialLoading();
        else if (isDashboardLoading()) setLoadingState(false);
    }

    function resetEmptyMessage() {
        hasEmptyMessageDelayElapsed = false;
        clearPendingEmptyMessageShowTimeout();
        const overlay = document.getElementById('mr-empty-message');
        if (overlay) overlay.style.display = 'none';
    }

    function updateEmptyMessage(showImmediately = false) {
        const lists = isCdMergeRequestsDashboard() ? getActiveDashboardLists() : [];
        const canShowEmptyMessage = hasCompletedInitialRun &&
            !lists.some(isDashboardListUnsettled) && hasOnlyFilteredDashboardRows(lists);
        if (isDashboardLoading() || !canShowEmptyMessage) {
            resetEmptyMessage();
        } else if (!showImmediately && !hasEmptyMessageDelayElapsed) {
            scheduleEmptyMessageShow();
        } else {
            clearPendingEmptyMessageShowTimeout();
            hasEmptyMessageDelayElapsed = true;
            const message = getDashboardMessage('mr-empty-message', 'gitlab-empty-message',
                'All current merge requests are hidden by filters');
            message.style.display = '';
        }
    }


    function runAll() {
        if (isTornDown) return;
        GitLabAutoReviewers.syncRoute();
        syncDashboardRoute();
        if (isDashboardLoading() && shouldWaitForInitialContent()) {
            setLoadingState(true);
            return;
        }
        try {
            injectGitLabDashboardStyles();
            actions.sync(hasMergeRequestContext());
            if (routes.isList(window.location)) {
                filters.findApprovedMRs();
                updateNavigationCounts();
                document
                    .querySelectorAll('[data-testid="merge-request-count-explanation"]')
                    .forEach((el) => {
                    el.style.display = 'none';
                    markTestAttr(el, 'gitlab-mr-count-explanation');
                });
            }
        } catch (e) {
            // no-op: keep the script resilient on unknown DOMs
        } finally {
            if (shouldWaitForInitialContent()) {
                resetEmptyMessage();
                setLoadingState(true);
                return;
            }
            const revealingDashboard = isDashboardLoading();
            hasCompletedInitialRun = true;
            clearPendingInitialLoadingTimeout();
            setLoadingState(false);
            if (routes.isList(window.location)) updateFilteredView(revealingDashboard);
        }
    }

    function scheduleRunAll(showLoading = false) {
        syncDashboardRoute();
        if (!isDashboardLoading() && isCdMergeRequestsDashboard() && shouldWaitForInitialContent()) {
            resetEmptyMessage();
            setLoadingState(true);
        }
        if (runScheduled) return;
        runScheduled = true;
        if (showLoading || !hasCompletedInitialRun) {
            setLoadingState(true);
        }
        function onScheduledRun() {
            runScheduled = false;
            runAll();
        }
        if (isDashboardLoading()) {
            queueMicrotask(onScheduledRun);
            return;
        }
        const ric = window.requestIdleCallback || ((fn) => setTimeout(fn, 50));
        ric(onScheduledRun, { timeout: 500 });
    }

    function cleanupRemovedHideButtons(nodes) {
        for (const node of nodes) {
            if (!(node instanceof HTMLElement)) continue;
            if (node.matches('.custom-hide-mr-btn')) cleanupButtonListener(node);
            else node.querySelectorAll('.custom-hide-mr-btn').forEach(cleanupButtonListener);
        }
    }

    function onDashboardMutations(mutations) {
        let shouldRun = false;
        for (const mutation of mutations) {
            if (isOwnedNode(mutation.target)) continue;
            if (mutation.type === 'childList') {
                cleanupRemovedHideButtons(mutation.removedNodes);
                shouldRun ||= [...mutation.addedNodes, ...mutation.removedNodes].some((node) => !isOwnedNode(node));
            } else {
                const target = mutation.target;
                const element = target.nodeType === Node.ELEMENT_NODE ? target : target.parentElement;
                shouldRun ||= Boolean(element?.closest(DASHBOARD_TAB_SELECTOR + ', ' + DASHBOARD_LIST_SELECTOR));
            }
        }
        if (shouldRun) scheduleRunAll();
    }

    function safeInit() {
        beginInitialLoading();
        runAll();
        const observer = new MutationObserver(onDashboardMutations);
        observer.observe(document.body, {
            childList: true,
            subtree: true,
            characterData: true,
            attributes: true,
            attributeFilter: ['aria-busy', 'aria-hidden', 'hidden'],
        });
        cleanupFns.add(() => observer.disconnect());

        function onNavigation() {
            beginInitialLoading();
            scheduleRunAll(true);
        }
        function onVisibilityChange() {
            if (!document.hidden) scheduleRunAll();
        }

        addListener(window, 'popstate', onNavigation);
        addListener(window, 'hashchange', onNavigation);
        addListener(document, 'visibilitychange', onVisibilityChange);
    }

    if (document.readyState === 'loading') {
        if (isCdMergeRequestsDashboard()) {
            setLoadingState(true);
            if (!document.body) {
                const loadingObserver = new MutationObserver(() => {
                    setLoadingState(true);
                    if (document.body) loadingObserver.disconnect();
                });
                loadingObserver.observe(document, { childList: true, subtree: true });
                cleanupFns.add(() => loadingObserver.disconnect());
            }
        }
        function onDomContentLoaded() {
            safeInit();
            cleanupDomReady();
        }
        const cleanupDomReady = addListener(
            document,
            'DOMContentLoaded',
            onDomContentLoaded
        );
    } else {
        safeInit();
    }

    function teardown() {
        isTornDown = true;
        GitLabAutoReviewers.teardown();
        actions.teardown();
        cleanupFns.forEach((cleanup) => cleanup());
        cleanupFns.clear();
        document.querySelectorAll('.custom-hide-mr-btn').forEach((button) => {
            if (buttonCleanupMap.has(button)) button.remove();
        });
        document.getElementById('mr-loading-message')?.remove();
        document.getElementById('mr-empty-message')?.remove();
        document.getElementById('custom-mr-hide-style')?.remove();
    }

    window[GLOBAL_STATE_KEY] = { teardown, runAll };
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = GitLabAutoReviewers;
} else if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    startGitLabDashboard();
}
})();
