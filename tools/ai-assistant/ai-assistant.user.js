// ==UserScript==
// @name         Slack & GitLab AI Assistant - Minimal Dark Theme (Composer-anchored) v9.3 (Groq)
// @version      9.5
// @description  Groq powered assistant for Slack and GitLab with dark theme, Roboto font, animations, scoped composer targeting, and last-focus insertion
// @author       Shawon (extended for GitLab by ChatGPT, updated to Groq by ChatGPT)
// @icon         https://www.slack.com/favicon.ico
// @match        https://app.slack.com/client/*
// @match        https://cd.splunkdev.com/it-markets/app-itsi/-/merge_requests/*
// @match        https://cd.splunkdev.com/*
// @grant        none
// @namespace    https://greasyfork.org/users/1392874
// @updateURL    https://raw.githubusercontent.com/dohdat/tampermonkey-scripts/refs/heads/main/tools/ai-assistant/ai-assistant.user.js
// @downloadURL  https://raw.githubusercontent.com/dohdat/tampermonkey-scripts/refs/heads/main/tools/ai-assistant/ai-assistant.user.js
// ==/UserScript==

(function () {
    'use strict';

    const DATA_TEST_ATTR = 'data-test-skedpal';

    // Edit assistant copy and prompts here.
    const MESSAGE_STRINGS = {
        buttons: [
            { id: 'fixGrammar', icon: '✍️', tooltip: 'Fix Grammar', ariaLabel: 'Fix grammar of current draft' },
            { id: 'improveWriting', icon: '📝', tooltip: 'Improve Writing', ariaLabel: 'Improve tone and clarity of draft' },
            { id: 'quickMessage', icon: '🎯', tooltip: 'Quick Messages', dropdown: true, ariaLabel: 'Toggle quick messages' },
            { id: 'smartReply', icon: '✨', tooltip: 'Smart Reply (AI)', ariaLabel: 'Generate smart reply' },
            { id: 'polish', icon: '✏️', tooltip: 'Polish Message', ariaLabel: 'Open message polish modal' }
        ],
        quickMessages: [
            { text: '/assign_reviewer @itsi-event-analytics-eng', action: 'insert' },
            { text: 'Hi team, can I get a fast track for this MR? Test failures are unrelated. Thank you. :thankyou:', action: 'insert' },
            { text: 'Hi team, can I get some 👀 for this MR? Thank you. :thankyou:', action: 'insert' },
            { text: 'Hi team, I need to run an errand. Will be away for ~1h', action: 'insert' },
            { text: 'ITSI dev here :wave:!', action: 'insert' },
            { text: 'Looks good!', action: 'insert' },
            { text: 'I’ll follow up.', action: 'send' },
            { text: 'Can we discuss?', action: 'insert' },
            { text: 'Great work!', action: 'send' }
        ],
        api: {
            keyPrompt: 'Enter your Groq API key:',
            keyRequired: 'API key required',
            emptyResponse: 'Empty response from Groq',
            httpError: (status, detail) => `HTTP ${status} ${detail}`
        },
        console: {
            cleanupFailed: 'Cleanup failed:',
            teardownFailed: 'Teardown failed:',
            editorContainerMissing: 'AI Assistant: editor container not found',
            emptyGroqResponse: 'Empty Groq response:',
            linkPlaceholdersMissing: 'Link placeholders missing in response:'
        },
        status: {
            messageInputMissing: 'Message input not found',
            inserting: 'Inserting',
            sent: 'Sent',
            commentSubmitted: 'Comment submitted',
            textInsertedSubmitManually: 'Text inserted (submit manually)',
            textInserted: 'Text inserted',
            noDraftText: 'No draft text found',
            improvingWriting: 'Improving writing',
            linkPlaceholdersChanged: 'Link placeholders changed; draft unchanged',
            writingImproved: 'Writing improved',
            couldNotUpdateDraft: 'Could not update draft',
            failedToImprove: 'Failed to improve',
            fixingGrammar: 'Fixing grammar',
            grammarFixed: 'Grammar fixed',
            failedToFix: 'Failed to fix',
            noSlackMessages: 'No messages found',
            generatingReply: 'Generating reply',
            replyInserted: 'Reply inserted',
            failedToGenerate: 'Failed to generate',
            noGitLabComments: 'No recent GitLab comments found',
            working: 'Working',
            done: 'Done'
        },
        prompts: {
            preservePlaceholders: '\n\nPreserve any placeholders like {{LINK_1}} exactly as-is; they represent links and must not be changed or removed.',
            improveDraft: (placeholderNote, original) => `Improve this message to make it clearer, more professional, and natural. Keep tone and intent unchanged. You must never use em dashes (—) under any circumstance. Use commas, periods, or parentheses instead. Return only the improved version.${placeholderNote}\n\n"${original}"`,
            fixGrammar: (placeholderNote, original) => `Fix grammar and clarity of this message. Keep tone and intent unchanged. You must never use em dashes (—) under any circumstance. Use commas, periods, or parentheses instead. Return only the corrected message.${placeholderNote}\n\n"${original}"`,
            slackSystem: 'You are replying as Shawon in a Slack conversation. Use a friendly and professional tone. Do not mention that you are an AI. Do not mention the name Shawon.',
            slackUser: (conversation) => `Conversation:\n${conversation}\n\nWrite a short natural reply.`,
            gitlabSystem: 'You are replying in a GitLab merge request discussion. Be concise, professional, and friendly. Keep references to code and issues if needed.',
            gitlabUser: (conversation) => `Conversation:\n${conversation}\n\nWrite a single reply comment.`
        },
        fallbackAuthor: 'Reviewer'
    };

    function markElement(el, label) {
        if (!el || !el.setAttribute) return;
        if (!el.getAttribute(DATA_TEST_ATTR)) {
            el.setAttribute(DATA_TEST_ATTR, label || 'skedpal');
        }
    }

    const teardownFns = [];
    const elementCleanupMap = new WeakMap();

    function registerCleanup(fn) {
        if (typeof fn === 'function') teardownFns.push(fn);
    }

    function addElementCleanup(el, fn) {
        if (!el || typeof fn !== 'function') return;
        const list = elementCleanupMap.get(el) || [];
        list.push(fn);
        elementCleanupMap.set(el, list);
    }

    function cleanupElement(el) {
        const list = elementCleanupMap.get(el);
        if (!list) return;
        list.forEach((fn) => {
            try {
                fn();
            } catch (err) {
                console.warn(MESSAGE_STRINGS.console.cleanupFailed, err);
            }
        });
        elementCleanupMap.delete(el);
    }

    function removeElement(el) {
        if (!el) return;
        cleanupElement(el);
        if (el.remove) el.remove();
    }

    function addListener(target, type, handler, options, cleanupOwner) {
        if (!target || !target.addEventListener) return () => {};
        target.addEventListener(type, handler, options);
        const remove = () => target.removeEventListener(type, handler, options);
        if (cleanupOwner) addElementCleanup(cleanupOwner, remove);
        else registerCleanup(remove);
        return remove;
    }

    function runTeardown() {
        while (teardownFns.length) {
            const fn = teardownFns.pop();
            try {
                fn();
            } catch (err) {
                console.warn(MESSAGE_STRINGS.console.teardownFailed, err);
            }
        }
        const toolbars = document.querySelectorAll('#slackAssistant');
        toolbars.forEach((el) => removeElement(el));
        const dropdown = document.querySelector('#quickMessages');
        if (dropdown) removeElement(dropdown);
    }

    if (typeof window.__slackAssistantTeardown === 'function') {
        window.__slackAssistantTeardown();
    }
    window.__slackAssistantTeardown = runTeardown;

    // === Color Palette ===
    const colors = {
        background: 'linear-gradient(135deg, #0e1111, #1a1f1f)',
        surface: 'linear-gradient(135deg, #1c2525, #2e3a3a)',
        primary: 'linear-gradient(90deg, #7F00FF, #E100FF)',
        secondary: 'linear-gradient(135deg, #00bfa5, #1de9b6)',
        error: '#ff5252',
        text: '#f5f5f5',
        muted: '#a0a0a0',
        border: '#3a4a4a',
        glow: 'rgba(127, 0, 255, 0.3)'
    };

    // === Animation Vars ===
    const animations = {
        buttonHoverDuration: '0.2s',
        transitionEasing: 'cubic-bezier(0.4, 0, 0.2, 1)',
        tooltipFadeDuration: '0.25s',
        modalScaleDuration: '0.4s',
        popupMoveDuration: '0.6s',
        popupFadeDuration: '4s'
    };

    const buttons = MESSAGE_STRINGS.buttons;
    const quickMessages = MESSAGE_STRINGS.quickMessages;

    // === Environment detection ===
    const isSlack = /app\.slack\.com/.test(location.host);
    const isGitLab = /cd\.splunkdev\.com/.test(location.host);

    // === Groq API Client (chat.completions) ===
    class GroqClient {
        constructor() {
            this.baseUrl = 'https://api.groq.com/openai/v1/chat/completions';
            this.model = 'openai/gpt-oss-20b';
            this.apiKey = null;
            this.maxRetries = 2;
        }

        async init() {
            let apiKey = localStorage.getItem('groq_api_key');
            if (!apiKey) {
                apiKey = prompt(MESSAGE_STRINGS.api.keyPrompt);
                if (!apiKey) throw new Error(MESSAGE_STRINGS.api.keyRequired);
                localStorage.setItem('groq_api_key', apiKey);
            }
            this.apiKey = apiKey;
        }

        extractContent(data) {
            const choice = data?.choices?.[0];
            if (!choice) return null;

            // Preferred OpenAI style
            if (typeof choice.message?.content === 'string' && choice.message.content.trim()) {
                return choice.message.content;
            }

            if (Array.isArray(choice.message?.content)) {
                const joined = choice.message.content
                    .map((part) => part?.text)
                    .filter(Boolean)
                    .join('');
                if (joined.trim()) return joined;
            }

            // Sometimes content is an empty string but text exists
            if (typeof choice.text === 'string' && choice.text.trim()) return choice.text;

            return null;
        }

        async post(body, attempt = 0) {
            const response = await fetch(this.baseUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${this.apiKey}`
            },
            body: JSON.stringify(body)
        });

        if (!response.ok) {
            let detail = '';
            try {
                const errJson = await response.json();
                detail = errJson?.error?.message || JSON.stringify(errJson);
            } catch {
                detail = response.statusText;
            }
            if (response.status === 401 || response.status === 403) {
                localStorage.removeItem('groq_api_key');
            }
            throw new Error(MESSAGE_STRINGS.api.httpError(response.status, detail));
        }

        const data = await response.json();
        const content = this.extractContent(data);

        if (!content && attempt < this.maxRetries) {
            await new Promise(r => setTimeout(r, 200 * (attempt + 1)));
            return this.post(body, attempt + 1);
        }

        if (!content) {
            console.warn(MESSAGE_STRINGS.console.emptyGroqResponse, data);
            throw new Error(MESSAGE_STRINGS.api.emptyResponse);
        }

        return content;
    }

        async generateText(promptText) {
            if (!this.apiKey) await this.init();

            return this.post({
                model: this.model,
                messages: [{ role: 'user', content: promptText }],
                temperature: 0.7,
                max_completion_tokens: 512,
                top_p: 1,
                stream: false
            });
        }

        async generateFromMessages(messages, options = {}) {
            if (!this.apiKey) await this.init();

            return this.post({
                model: this.model,
                messages,
                temperature: options.temperature ?? 0.7,
                max_completion_tokens: options.maxTokens ?? 512,
                top_p: options.topP ?? 1,
                stream: false
            });
        }
    }


    // === Focus tracking (Slack + GitLab) ===
    let lastFocusedEditor = null;
    let lastFocusedComposer = null;

    function isContentEditableEditor(el) {
        return el && el.getAttribute && el.getAttribute('contenteditable') === 'true';
    }

    function isTextareaEditor(el) {
        return el && el.tagName === 'TEXTAREA';
    }

    function getEditorContainerForElement(editorEl) {
        if (!editorEl) return null;

        if (isSlack) {
            return editorEl.closest('.c-texty_input_unstyled__container');
        }

        if (isGitLab) {
            const wrapper = editorEl.closest('.js-editor.md-area-wrapper') ||
                  editorEl.closest('.md-area-wrapper') ||
                  editorEl.closest('.md-write-holder') ||
                  editorEl.closest('.div-dropzone-wrapper');
            return wrapper || editorEl.parentElement;
        }

        return editorEl.parentElement;
    }

    function rememberEditor(editorEl) {
        if (!editorEl) return;
        const composer = getEditorContainerForElement(editorEl);
        if (!composer) return;

        lastFocusedEditor = editorEl;
        lastFocusedComposer = composer;

        if (isSlack) {
            const qlContainer = editorEl.closest('.ql-container');
            if (qlContainer && !qlContainer.classList.contains('focus')) {
                markElement(qlContainer, 'skedpal-modified-ql');
                qlContainer.classList.add('focus');
                setTimeout(() => qlContainer.classList.remove('focus'), 0);
            }
        }
    }

    function getLastFocusedEditor() {
        if (lastFocusedEditor && lastFocusedEditor.isConnected) return lastFocusedEditor;

        if (isSlack) {
            const focusEd = document.querySelector('.c-texty_input_unstyled .ql-container.focus .ql-editor[contenteditable="true"]');
            if (focusEd) {
                rememberEditor(focusEd);
                return focusEd;
            }
            if (document.activeElement?.classList?.contains('ql-editor')) {
                rememberEditor(document.activeElement);
                return document.activeElement;
            }
            const anyEd =
                  document.querySelector('[data-message-input="true"] .ql-editor[contenteditable="true"]') ||
                  document.querySelector('.p-workspace__input .ql-editor[contenteditable="true"]') ||
                  document.querySelector('[data-qa="message_input"] .ql-editor[contenteditable="true"]');
            if (anyEd) rememberEditor(anyEd);
            return anyEd || null;
        }

        if (isGitLab) {
            if (document.activeElement && isTextareaEditor(document.activeElement)) {
                rememberEditor(document.activeElement);
                return document.activeElement;
            }
            const anyTa =
                  document.querySelector('.js-editor.md-area-wrapper textarea.note-textarea.js-gfm-input') ||
                  document.querySelector('textarea.note-textarea.js-gfm-input') ||
                  document.querySelector('textarea.note-textarea');
            if (anyTa) rememberEditor(anyTa);
            return anyTa || null;
        }

        return null;
    }

    // Attach focus and click tracking
    let focusListenersAttached = false;
    function onFocusIn(e) {
        if (isSlack) {
            const editor = e.target?.closest?.('.ql-editor[contenteditable="true"]');
            if (editor) {
                rememberEditor(editor);
                ensureToolbarMountedForComposer(lastFocusedComposer);
            }
        }
        if (isGitLab) {
            const ta = e.target?.closest?.('textarea.note-textarea.js-gfm-input, textarea.note-textarea');
            if (ta) {
                rememberEditor(ta);
                ensureToolbarMountedForComposer(lastFocusedComposer);
            }
        }
    }

    function onPointerDown(e) {
        if (isSlack) {
            const composer = e.target?.closest?.('.c-texty_input_unstyled__container');
            if (!composer) return;
            const editor = composer.querySelector('.ql-editor[contenteditable="true"]');
            if (editor) {
                rememberEditor(editor);
                ensureToolbarMountedForComposer(composer);
            }
        }

        if (isGitLab) {
            const wrapper = e.target?.closest?.('.js-editor.md-area-wrapper, .md-area-wrapper, .md-write-holder, .div-dropzone-wrapper');
            if (!wrapper) return;
            const ta = wrapper.querySelector('textarea.note-textarea.js-gfm-input, textarea.note-textarea');
            if (ta) {
                rememberEditor(ta);
                ensureToolbarMountedForComposer(wrapper);
            }
        }
    }

    function attachLastFocusListeners() {
        if (focusListenersAttached) return;
        focusListenersAttached = true;
        addListener(document, 'focusin', onFocusIn, true);
        addListener(document, 'pointerdown', onPointerDown, true);
    }

    // === Scoped composer reference for UI bits ===
    let currentComposer = null;
    function setCurrentComposer(container) {
        currentComposer = (container && container.isConnected) ? container : null;
    }

    function getSlackActiveInputContainer() {
        const focusedContainer = document.querySelector('.c-texty_input_unstyled .ql-container.focus');
        if (focusedContainer) {
            const container = focusedContainer.closest('.c-texty_input_unstyled__container');
            if (container) return container;
        }
        if (lastFocusedComposer && lastFocusedComposer.isConnected && lastFocusedComposer.matches('.c-texty_input_unstyled__container')) {
            return lastFocusedComposer;
        }
        const editor =
              document.querySelector('[data-message-input="true"] .ql-editor[contenteditable="true"]') ||
              document.querySelector('.p-workspace__input .ql-editor[contenteditable="true"]') ||
              document.querySelector('[data-qa="message_input"] .ql-editor[contenteditable="true"]');
        return editor ? editor.closest('.c-texty_input_unstyled__container') : null;
    }

    function getGitLabActiveInputContainer() {
        if (lastFocusedComposer && lastFocusedComposer.isConnected) return lastFocusedComposer;

        const active = document.activeElement;
        if (active && isTextareaEditor(active)) {
            return getEditorContainerForElement(active);
        }

        const ta =
              document.querySelector('.js-editor.md-area-wrapper textarea.note-textarea.js-gfm-input') ||
              document.querySelector('textarea.note-textarea.js-gfm-input') ||
              document.querySelector('textarea.note-textarea');
        return ta ? getEditorContainerForElement(ta) : null;
    }

    function getActiveInputContainer() {
        if (isSlack) return getSlackActiveInputContainer();
        if (isGitLab) return getGitLabActiveInputContainer();
        return null;
    }

    // === Bootstrapping ===
    function waitForInterface(maxRetries = 60) {
        let retries = 0;
        const attempt = () => {
            const container = getActiveInputContainer();
            if (container) {
                mountInContainer(container);
                observeComposerChanges();
                attachLastFocusListeners();
                return;
            }
            if (retries++ >= maxRetries) {
                console.warn(MESSAGE_STRINGS.console.editorContainerMissing);
                return;
            }
            setTimeout(attempt, 600);
        };
        attempt();
    }

    let composerObserver;
    function observeComposerChanges() {
        if (composerObserver) composerObserver.disconnect();
        composerObserver = new MutationObserver(() => {
            const container = getActiveInputContainer();
            if (!container) return;
            if (!container.querySelector('#slackAssistant')) mountInContainer(container);
            setCurrentComposer(container);
        });
        composerObserver.observe(document.body, { childList: true, subtree: true });
        registerCleanup(() => composerObserver.disconnect());
    }

    // === UI Construction ===
    function createButton({ id, icon, tooltip, message, dropdown, ariaLabel }) {
        const btn = document.createElement('button');
        btn.id = `btn-${id}`;
        btn.textContent = icon;
        btn.title = tooltip;
        btn.type = 'button';
        btn.setAttribute('data-toggled', 'false');
        btn.setAttribute('aria-label', ariaLabel);
        btn.setAttribute('data-action-id', id);
        if (message) btn.setAttribute('data-message', message);
        if (dropdown) btn.setAttribute('data-dropdown', 'true');
        btn.className = 'skedpal-btn';
        markElement(btn, `skedpal-btn-${id}`);
        Object.assign(btn.style, {
            fontSize: '16px',
            background: 'transparent',
            border: `1px solid ${colors.border}`,
            borderRadius: '50%',
            cursor: 'pointer',
            padding: '8px',
            transition: `transform ${animations.buttonHoverDuration} ${animations.transitionEasing}, background ${animations.buttonHoverDuration} ${animations.transitionEasing}, box-shadow ${animations.buttonHoverDuration} ${animations.transitionEasing}`,
            position: 'relative',
            color: colors.text,
            width: '36px',
            height: '36px',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center'
        });

        return btn;
    }

    function onToolbarClick(e) {
        const button = e.target?.closest?.('button[data-action-id]');
        if (!button) return;
        e.preventDefault();
        e.stopPropagation();

        const actionId = button.getAttribute('data-action-id');
        const message = button.getAttribute('data-message');
        const isDropdown = button.getAttribute('data-dropdown') === 'true';

        if (isDropdown) return toggleQuickMessages(button);
        if (actionId === 'smartReply') return generateSmartReply();
        if (actionId === 'polish') return showPolishModal();
        if (actionId === 'fixGrammar') return fixCurrentDraftGrammar();
        if (actionId === 'improveWriting') return improveCurrentDraftWriting();
        if (message) return sendMessage(message);
    }

    function mountInContainer(container) {
        if (!container) return;
        markElement(container, 'skedpal-composer');

        const stray = document.querySelector('#slackAssistant');
        if (stray && stray.parentElement !== container) removeElement(stray);
        if (container.querySelector('#slackAssistant')) {
            setCurrentComposer(container);
            return;
        }

        const prevPos = getComputedStyle(container).position;
        if (prevPos === 'static' || !prevPos) container.style.position = 'relative';

        const controlBox = document.createElement('div');
        controlBox.id = 'slackAssistant';
        markElement(controlBox, 'skedpal-toolbar');
        Object.assign(controlBox.style, {
            position: 'absolute',
            top: isSlack ? '-38px' : '-45px',
            right: isGitLab ? '-20px' : 'auto',
            left: isSlack ? '400px' : 'auto',
            background: colors.surface,
            borderRadius: '12px',
            boxShadow: `0 6px 16px rgba(0,0,0,0.3), 0 0 8px ${colors.glow}`,
            padding: '8px 10px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            zIndex: '10',
            border: `1px solid ${colors.border}`,
            pointerEvents: 'auto'
        });

        if (!document.querySelector('link[data-slack-assistant-roboto]')) {
            const fontLink = document.createElement('link');
            fontLink.href = 'https://fonts.googleapis.com/css2?family=Roboto:wght@300;400;500;700&display=swap';
            fontLink.rel = 'stylesheet';
            fontLink.setAttribute('data-slack-assistant-roboto', '1');
            markElement(fontLink, 'skedpal-font-link');
            document.head.appendChild(fontLink);
        }

        buttons.forEach(btn => controlBox.appendChild(createButton(btn)));
        addListener(controlBox, 'click', onToolbarClick, false, controlBox);

        controlBox.setAttribute('data-anchor', 'assistant-toolbar');

        if (isGitLab) {
            const header = container.querySelector('.md-header') ||
                  container.querySelector('.comment-toolbar') ||
                  container.querySelector('.gl-border-b');
            if (header && header.parentElement === container) {
                container.appendChild(controlBox);
            } else {
                container.appendChild(controlBox);
            }
        } else {
            container.appendChild(controlBox);
        }

        setCurrentComposer(container);
    }

    // === Editor helpers (Slack + GitLab) ===
    function getEditor() {
        return getLastFocusedEditor();
    }

    function serializeContentEditable(el) {
        if (!el) return { text: '', links: null };
        const parts = [];
        const links = {};
        let linkIndex = 0;

        const appendText = (value) => {
            if (!value) return;
            parts.push(value);
        };

        const appendNewline = () => {
            if (!parts.length) {
                parts.push('\n');
                return;
            }
            const last = parts[parts.length - 1];
            if (!last.endsWith('\n')) parts.push('\n');
        };

        const walk = (node) => {
            if (!node) return;
            if (node.nodeType === Node.TEXT_NODE) {
                appendText(node.nodeValue || '');
                return;
            }
            if (node.nodeType !== Node.ELEMENT_NODE) return;

            const tag = node.tagName;
            if (tag === 'BR') {
                appendNewline();
                return;
            }

            if (tag === 'A') {
                const href = node.getAttribute('href') || '';
                const text = node.textContent || href;
                linkIndex += 1;
                const token = `{{LINK_${linkIndex}}}`;
                links[token] = { href, text };
                appendText(token);
                return;
            }

            const isBlock = tag === 'P' || tag === 'DIV' || tag === 'LI';
            Array.from(node.childNodes).forEach(walk);
            if (isBlock) appendNewline();
        };

        walk(el);

        return {
            text: parts.join(''),
            links: Object.keys(links).length ? links : null
        };
    }

    function escapeHtml(value) {
        return String(value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function formatLinkForEditor(link, mode) {
        if (!link) return '';
        const href = link.href || '';
        const text = link.text || '';
        if (!href) return text;
        if (isGitLab) {
            if (!text || text === href) return href;
            return `[${text}](${href})`;
        }
        if (isSlack) {
            if (mode === 'html') {
                const safeHref = escapeHtml(href);
                const safeText = escapeHtml(text || href);
                return `<a href="${safeHref}">${safeText}</a>`;
            }
            if (!text || text === href) return `<${href}>`;
            return `<${href}|${text}>`;
        }
        return text || href;
    }

    function applyLinkPlaceholders(text, linkMap, mode) {
        if (!linkMap) return { text, ok: true };
        const tokens = Object.keys(linkMap);
        const missing = tokens.filter((token) => !text.includes(token));
        if (missing.length) {
            console.warn(MESSAGE_STRINGS.console.linkPlaceholdersMissing, missing);
            return { text: null, ok: false, missing };
        }
        let output = text;
        tokens.forEach((token) => {
            const formatted = formatLinkForEditor(linkMap[token], mode);
            output = output.split(token).join(formatted);
        });
        return { text: output, ok: true };
    }

    function getCurrentDraftText() {
        const el = getEditor();
        if (!el) return '';
        if (isContentEditableEditor(el)) return serializeContentEditable(el).text;
        if (isTextareaEditor(el)) return el.value;
        return '';
    }

    function getCurrentDraftData() {
        const el = getEditor();
        if (!el) return { text: '', links: null };
        if (isContentEditableEditor(el)) return serializeContentEditable(el);
        if (isTextareaEditor(el)) return { text: el.value, links: null };
        return { text: '', links: null };
    }

    function replaceEditorContent(text, options = {}) {
        const el = getEditor();
        if (!el) return false;
        const useHtml = options.useHtml && isContentEditableEditor(el);

        if (isContentEditableEditor(el)) {
            el.focus();
            const range = document.createRange();
            range.selectNodeContents(el);
            const sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(range);
            if (useHtml) document.execCommand('insertHTML', false, text);
            else document.execCommand('insertText', false, text);
            return true;
        }

        if (isTextareaEditor(el)) {
            el.focus();
            el.value = text;
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
            return true;
        }

        return false;
    }

    function insertMessage(message) {
        const el = getEditor();
        if (!el) {
            showPopup(MESSAGE_STRINGS.status.messageInputMissing);
            return false;
        }

        if (isContentEditableEditor(el)) {
            el.focus();
            document.execCommand('insertText', false, message);
            return true;
        }

        if (isTextareaEditor(el)) {
            el.focus();
            const start = el.selectionStart ?? el.value.length;
            const end = el.selectionEnd ?? el.value.length;
            const before = el.value.slice(0, start);
            const after = el.value.slice(end);
            const newText = before + message + after;
            el.value = newText;

            const pos = start + message.length;
            el.selectionStart = el.selectionEnd = pos;

            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
            return true;
        }

        return false;
    }

    async function sendMessage(message) {
        const el = getEditor();
        if (!el) return showPopup(MESSAGE_STRINGS.status.messageInputMissing);

        const done = showLoader(MESSAGE_STRINGS.status.inserting);
        insertMessage(message);

        const composer = getEditorContainerForElement(el);
        setCurrentComposer(composer);

        if (isSlack) {
            const sendBtn = composer?.querySelector('[data-qa="texty_send_button"], button[aria-label*="Send message"]');

            const tryClick = () => {
                if (!sendBtn) return false;
                const disabled = sendBtn.disabled || sendBtn.getAttribute('aria-disabled') === 'true';
                if (!disabled) {
                    sendBtn.click();
                    return true;
                }
                return false;
            };

            const start = Date.now();
            let clicked = tryClick();
            while (!clicked && Date.now() - start < 1200) {
                // eslint-disable-next-line no-await-in-loop
                await new Promise(r => setTimeout(r, 60));
                clicked = tryClick();
            }

            if (!clicked) {
                const evt = new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', which: 13, keyCode: 13, bubbles: true });
                el.dispatchEvent(evt);
            }

            done(MESSAGE_STRINGS.status.sent);
            return;
        }

        if (isGitLab) {
            const form = el.closest('form') || composer?.closest('form') || composer;
            let submitBtn = null;
            if (form) {
                submitBtn =
                    form.querySelector('button[type="submit"][data-testid], button[type="submit"].btn-confirm, button[type="submit"].js-comment-submit-button') ||
                    form.querySelector('button[type="submit"]');
            }

            if (submitBtn) {
                submitBtn.click();
                done(MESSAGE_STRINGS.status.commentSubmitted);
            } else {
                done(MESSAGE_STRINGS.status.textInsertedSubmitManually);
            }
        } else {
            done(MESSAGE_STRINGS.status.textInserted);
        }
    }

    // === Features (now using GroqClient) ===
    async function improveCurrentDraftWriting() {
        const draft = getCurrentDraftData();
        const original = draft.text.trim();
        if (!original) {
            showPopup(MESSAGE_STRINGS.status.noDraftText);
            return;
        }
        const done = showLoader(MESSAGE_STRINGS.status.improvingWriting);
        try {
            const client = new GroqClient();
            const placeholderNote = draft.links ? MESSAGE_STRINGS.prompts.preservePlaceholders : '';
            const prompt = MESSAGE_STRINGS.prompts.improveDraft(placeholderNote, original);
            const improved = await client.generateText(prompt);
            if (!improved || !improved.trim()) throw new Error(MESSAGE_STRINGS.api.emptyResponse);
            const useHtml = isSlack && isContentEditableEditor(getEditor());
            const normalized = applyLinkPlaceholders(improved, draft.links, useHtml ? 'html' : 'text');
            if (!normalized.ok) {
                done(MESSAGE_STRINGS.status.linkPlaceholdersChanged);
                return;
            }
            const ok = replaceEditorContent(normalized.text || original, { useHtml });
            done(ok ? MESSAGE_STRINGS.status.writingImproved : MESSAGE_STRINGS.status.couldNotUpdateDraft);
        } catch (err) {
            done(err.message || MESSAGE_STRINGS.status.failedToImprove);
        }
    }

    async function fixCurrentDraftGrammar() {
        const draft = getCurrentDraftData();
        const original = draft.text.trim();
        if (!original) {
            showPopup(MESSAGE_STRINGS.status.noDraftText);
            return;
        }
        const done = showLoader(MESSAGE_STRINGS.status.fixingGrammar);
        try {
            const client = new GroqClient();
            const placeholderNote = draft.links ? MESSAGE_STRINGS.prompts.preservePlaceholders : '';
            const prompt = MESSAGE_STRINGS.prompts.fixGrammar(placeholderNote, original);
            const corrected = await client.generateText(prompt);
            if (!corrected || !corrected.trim()) throw new Error(MESSAGE_STRINGS.api.emptyResponse);
            const useHtml = isSlack && isContentEditableEditor(getEditor());
            const normalized = applyLinkPlaceholders(corrected, draft.links, useHtml ? 'html' : 'text');
            if (!normalized.ok) {
                done(MESSAGE_STRINGS.status.linkPlaceholdersChanged);
                return;
            }
            const ok = replaceEditorContent(normalized.text || original, { useHtml });
            done(ok ? MESSAGE_STRINGS.status.grammarFixed : MESSAGE_STRINGS.status.couldNotUpdateDraft);
        } catch (err) {
            done(err.message || MESSAGE_STRINGS.status.failedToFix);
        }
    }

    async function generateSmartReply() {
        const client = new GroqClient();

        if (isSlack) {
            const messages = Array.from(document.querySelectorAll('.c-message_kit__background')).slice(-2);
            let convo = '', lastSender = null;
            messages.forEach(msg => {
                const sender = msg.querySelector('.c-message__sender_button')?.textContent.trim() || lastSender;
                if (sender) lastSender = sender;
                const text = Array.from(msg.querySelectorAll('.p-rich_text_section')).map(el => el.textContent.trim()).join(' ');
                if (text) convo += `${lastSender}: ${text}\n\n`;
            });

            if (!convo) return showPopup(MESSAGE_STRINGS.status.noSlackMessages);
            const done = showLoader(MESSAGE_STRINGS.status.generatingReply);

            try {
                const reply = await client.generateFromMessages(
                    [
                        {
                            role: 'system',
                            content: MESSAGE_STRINGS.prompts.slackSystem
                        },
                        {
                            role: 'user',
                            content: MESSAGE_STRINGS.prompts.slackUser(convo)
                        }
                    ],
                    { temperature: 0.7, maxTokens: 256 }
                );
                if (!reply || !reply.trim()) throw new Error(MESSAGE_STRINGS.api.emptyResponse);
                insertMessage(reply);
                done(MESSAGE_STRINGS.status.replyInserted);
            } catch (err) {
                done(err.message || MESSAGE_STRINGS.status.failedToGenerate);
            }
            return;
        }

        if (isGitLab) {
            const comments = Array.from(document.querySelectorAll('.note-text, .note-body, .discussion-body, .md')).slice(-3);
            let convo = '';
            comments.forEach(c => {
                const author = c.closest('[data-qa-selector="noteable_note"]')?.querySelector('.author-link')?.textContent?.trim() ||
                      c.closest('.note')?.querySelector('.note-header .author')?.textContent?.trim() ||
                      MESSAGE_STRINGS.fallbackAuthor;
                const text = c.textContent.trim();
                if (text) convo += `${author}: ${text}\n\n`;
            });

            if (!convo) {
                showPopup(MESSAGE_STRINGS.status.noGitLabComments);
                return;
            }

            const done = showLoader(MESSAGE_STRINGS.status.generatingReply);
            try {
                const reply = await client.generateFromMessages(
                    [
                        {
                            role: 'system',
                            content: MESSAGE_STRINGS.prompts.gitlabSystem
                        },
                        {
                            role: 'user',
                            content: MESSAGE_STRINGS.prompts.gitlabUser(convo)
                        }
                    ],
                    { temperature: 0.7, maxTokens: 256 }
                );
                if (!reply || !reply.trim()) throw new Error(MESSAGE_STRINGS.api.emptyResponse);
                insertMessage(reply);
                done(MESSAGE_STRINGS.status.replyInserted);
            } catch (err) {
                done(err.message || MESSAGE_STRINGS.status.failedToGenerate);
            }
        }
    }

    function showPolishModal() {
        improveCurrentDraftWriting();
    }

    // === Quick Messages Dropdown ===
    function toggleQuickMessages(button) {
        const toolbar = button.closest('#slackAssistant');
        const isToggled = button.getAttribute('data-toggled') === 'true';
        const existing = toolbar?.querySelector('#quickMessages');

        if (isToggled && existing) {
            removeElement(existing);
            button.setAttribute('data-toggled', 'false');
            return;
        }
        if (existing) removeElement(existing);

        const dropdown = document.createElement('div');
        dropdown.id = 'quickMessages';
        markElement(dropdown, 'skedpal-quick-messages');
        Object.assign(dropdown.style, {
            position: 'absolute',
            bottom: 'calc(100% + 8px)',
            right: '0',
            background: colors.surface,
            borderRadius: '12px',
            boxShadow: `0 6px 16px rgba(0,0,0,0.3), 0 0 8px ${colors.glow}`,
            padding: '12px',
            zIndex: '20',
            minWidth: '220px',
            maxWidth: '320px',
            maxHeight: '260px',
            overflowY: 'auto',
            border: `1px solid ${colors.border}`
        });

        quickMessages.forEach((msg) => {
            const item = document.createElement('button');
            item.textContent = msg.text;
            item.type = 'button';
            item.setAttribute('data-message', msg.text);
            item.setAttribute('data-action', msg.action);
            item.className = 'skedpal-quick-item';
            markElement(item, 'skedpal-quick-item');
            Object.assign(item.style, {
                padding: '10px 12px',
                cursor: 'pointer',
                borderRadius: '10px',
                transition: `background ${animations.buttonHoverDuration} ${animations.transitionEasing}, transform ${animations.buttonHoverDuration} ${animations.transitionEasing}`,
                fontSize: '14px',
                color: colors.text,
                background: 'transparent',
                fontWeight: '500',
                whiteSpace: 'normal',
                lineHeight: '1.5',
                border: 'none',
                textAlign: 'left',
                width: '100%'
            });

            dropdown.appendChild(item);
        });

        toolbar.appendChild(dropdown);
        button.setAttribute('data-toggled', 'true');

        function onDropdownClick(e) {
            const target = e.target?.closest?.('button[data-message]');
            if (!target) return;
            const text = target.getAttribute('data-message') || '';
            const action = target.getAttribute('data-action');
            if (action === 'insert') insertMessage(text);
            else sendMessage(text);
            removeElement(dropdown);
            button.setAttribute('data-toggled', 'false');
        }

        function onDocClick(e) {
            if (!dropdown.contains(e.target) && e.target !== button) {
                removeElement(dropdown);
                button.setAttribute('data-toggled', 'false');
            }
        }

        addListener(dropdown, 'click', onDropdownClick, false, dropdown);
        setTimeout(() => addListener(document, 'click', onDocClick, false, dropdown), 0);
    }

    // === Loader and Toast ===
    function showLoader(message) {
        const toolbar =
              lastFocusedComposer?.querySelector('#slackAssistant') ||
              currentComposer?.querySelector('#slackAssistant') ||
              document.querySelector('#slackAssistant') ||
              document.body;

        const chip = document.createElement('div');
        chip.className = 'slackAssistantLoader';
        chip.setAttribute('role', 'status');
        chip.setAttribute('aria-live', 'polite');
        chip.innerHTML = `<span class="slackAssistantLoader__text"></span><span class="slackAssistantLoader__dots"><i></i><i></i><i></i></span>`;
        markElement(chip, 'skedpal-loader');

        Object.assign(chip.style, {
            position: 'fixed',
            background: colors.surface,
            color: colors.text,
            padding: '8px 12px',
            borderRadius: '14px',
            border: `1px solid ${colors.border}`,
            boxShadow: `0 6px 16px rgba(0,0,0,0.3), 0 0 8px ${colors.glow}`,
            fontSize: '13px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            zIndex: 100000003,
            opacity: 0,
            transform: 'translateY(8px)',
            transition: 'opacity .2s ease, transform .2s ease'
        });

        let top = '60px', left = '50%';
        if (toolbar && toolbar.getBoundingClientRect) {
            const rect = toolbar.getBoundingClientRect();
            top = `${Math.max(10, rect.top - 50)}px`;
            left = `${rect.left + rect.width / 2}px`;
            chip.style.transform = 'translate(-50%, 0)';
        } else {
            chip.style.transform = 'translate(-50%, 0)';
        }
        chip.style.top = top;
        chip.style.left = left;

        document.body.appendChild(chip);

        const textSpan = chip.querySelector('.slackAssistantLoader__text');
        const dots = chip.querySelector('.slackAssistantLoader__dots');
        if (textSpan) markElement(textSpan, 'skedpal-loader-text');
        if (dots) markElement(dots, 'skedpal-loader-dots');
        if (dots) {
            const dotEls = dots.querySelectorAll('i');
            dotEls.forEach((dot, idx) => markElement(dot, `skedpal-loader-dot-${idx + 1}`));
        }
        if (textSpan) textSpan.textContent = message || MESSAGE_STRINGS.status.working;

        requestAnimationFrame(() => {
            chip.style.opacity = 1;
            chip.style.transform = 'translate(-50%, 0)';
        });

        const done = (finalMsg) => {
            if (textSpan) textSpan.textContent = finalMsg || MESSAGE_STRINGS.status.done;
            setTimeout(() => {
                chip.style.opacity = 0;
                chip.style.transform = 'translate(-50%, 6px)';
                setTimeout(() => chip.remove(), 300);
            }, 600);
        };

        return done;
    }

    function showPopup(message) {
        const toolbar =
              lastFocusedComposer?.querySelector('#slackAssistant') ||
              currentComposer?.querySelector('#slackAssistant') ||
              document.querySelector('#slackAssistant');

        const popup = document.createElement('div');
        markElement(popup, 'skedpal-popup');

        let top = '60px', left = '50%', transform = 'translateX(-50%)';
        if (toolbar) {
            const rect = toolbar.getBoundingClientRect();
            top = `${rect.top - 50}px`;
            left = `${rect.left + rect.width / 2}px`;
            transform = 'translateX(-50%)';
        }

        Object.assign(popup.style, {
            position: 'fixed',
            top,
            left,
            transform,
            background: colors.primary,
            color: colors.text,
            padding: '12px 18px',
            borderRadius: '16px',
            fontSize: '14px',
            boxShadow: `0 6px 16px rgba(0,0,0,0.3), 0 0 8px ${colors.glow}`,
            fontWeight: '500',
            zIndex: '100000002',
            textAlign: 'center',
            animation: `fadeInOut ${animations.popupFadeDuration} ${animations.transitionEasing}, moveUp ${animations.popupMoveDuration} ${animations.transitionEasing} forwards`
        });
        popup.textContent = message;

        document.body.appendChild(popup);
        setTimeout(() => popup.remove(), 4000);
    }

    // === Styles ===
    const style = document.createElement('style');
    markElement(style, 'skedpal-style');
    style.textContent = `
    @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
    @keyframes fadeInOut { 0% { opacity: 0; transform: translateY(10px); } 15% { opacity: 1; transform: translateY(0); } 85% { opacity: 1; transform: translateY(0); } 100% { opacity: 0; transform: translateY(10px); } }
    @keyframes moveUp { 0% { transform: translateY(10px); } 80% { transform: translateY(-5px); } 100% { transform: translateY(0); } }
    @keyframes scaleIn { from { transform: scale(0.9); opacity: 0; } to { transform: scale(1); opacity: 1; } }

    #slackAssistant, #quickMessages, [role="button"], textarea {
      font-family: 'Roboto', sans-serif;
      transition: all ${animations.buttonHoverDuration} ${animations.transitionEasing};
    }

    .c-texty_input_unstyled__container { position: relative; }
    .js-editor.md-area-wrapper { position: relative; }

    #quickMessages::-webkit-scrollbar { width: 8px; }
    #quickMessages::-webkit-scrollbar-track { background: transparent; border-radius: 4px; }
    #quickMessages::-webkit-scrollbar-thumb { background: ${colors.border}; border-radius: 4px; }
    #quickMessages::-webkit-scrollbar-thumb:hover { background: ${colors.muted}; }

    textarea::placeholder { color: ${colors.muted}; opacity: 1; }

    [title]:hover:after {
      content: attr(title);
      position: absolute;
      bottom: calc(100% + 12px);
      left: 50%;
      transform: translateX(-50%);
      background: ${colors.surface};
      color: ${colors.text};
      padding: 4px 8px;
      width: 8rem;
      border-radius: 12px !important;
      font-size: 11px !important;
      font-weight: 500;
      white-space: nowrap;
      z-index: 100000002;
      border: 1px solid ${colors.border};
      box-shadow: 0 4px 12px rgba(0,0,0,0.3);
      animation: fadeIn ${animations.tooltipFadeDuration} ${animations.transitionEasing} forwards;
    }

    #slackAssistant {
      opacity: 0;
      transition: opacity 1s ease-in-out;
      pointer-events: none;
    }

    .c-texty_input_unstyled__container:hover #slackAssistant,
    .js-editor.md-area-wrapper:hover #slackAssistant,
    .md-area-wrapper:hover #slackAssistant {
      opacity: 1;
      pointer-events: auto;
      transition: opacity 0s ease-in-out;
    }

    .slackAssistantLoader__dots { display: inline-flex; gap: 4px; align-items: center; }
    .slackAssistantLoader__dots i { width: 6px; height: 6px; background: #cccccc; border-radius: 50%; display: inline-block; opacity: 0.5; animation: loaderBlink 1s infinite ease-in-out; }
    .slackAssistantLoader__dots i:nth-child(2) { animation-delay: .15s; }
    .slackAssistantLoader__dots i:nth-child(3) { animation-delay: .3s; }

    #slackAssistant .skedpal-btn:hover {
      background: ${colors.border};
      transform: scale(1.05);
      box-shadow: 0 0 6px ${colors.glow};
    }

    #slackAssistant .skedpal-quick-item:hover {
      background: ${colors.border};
      transform: scale(1.02);
      box-shadow: 0 0 8px ${colors.glow};
    }

    @keyframes loaderBlink {
      0%, 80%, 100% { opacity: .3; transform: translateY(0); }
      40% { opacity: 1; transform: translateY(-3px); }
    }
    #slackAssistant {
      transform: scale(0.8);
      transform-origin: top left;
    }
  `;
    document.head.appendChild(style);
    registerCleanup(() => removeElement(style));

    function ensureToolbarMountedForComposer(container) {
        if (!container) return;
        if (!container.querySelector('#slackAssistant')) {
            mountInContainer(container);
        } else {
            setCurrentComposer(container);
        }
    }

    function onPageHide() {
        runTeardown();
    }

    // === Start ===
    waitForInterface();
    addListener(window, 'pagehide', onPageHide);
})();
