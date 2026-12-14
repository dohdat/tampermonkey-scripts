const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const { runInNewContext } = require('node:vm');

const source = readFileSync(join(__dirname, 'ai-assistant.user.js'), 'utf8');

function mountAssistant(host, editorSelector, { hasSlackFooter = false, gitlabToolbar = '' } = {}) {
    function createElement() {
        const attributes = new Map();
        return {
            children: [],
            style: {},
            textContent: '',
            classList: { add() {} },
            setAttribute(name, value) { attributes.set(name, value); },
            getAttribute(name) { return attributes.get(name); },
            appendChild(child) { this.children.push(child); },
            append(...children) { this.children.push(...children); },
            addEventListener() {},
            removeEventListener() {}
        };
    }

    const composer = createElement();
    const footer = createElement();
    const header = createElement();
    const footerSelector = '.c-wysiwyg_container__footer [data-qa="wysiwyg-container_toolbar-buttons"] .c-texty_buttons';
    composer.closest = () => hasSlackFooter
        ? { querySelector: (selector) => selector === footerSelector ? footer : null }
        : null;
    footer.querySelector = () => null;
    composer.isConnected = true;
    composer.querySelector = (selector) => {
        if (selector !== gitlabToolbar) return null;
        return selector === '.comment-toolbar' ? footer : header;
    };
    const editor = { closest: () => composer };
    composer.appendChild(editor);
    const document = {
        ...createElement(),
        head: createElement(),
        body: createElement(),
        createElement,
        querySelector: selector => selector === editorSelector ? editor : null
    };

    runInNewContext(source, {
        document,
        window: createElement(),
        location: { host },
        getComputedStyle: () => ({ position: 'static' }),
        MutationObserver: class {
            observe() {}
            disconnect() {}
        }
    });

    return { composer, editor, footer, header };
}

const slackEditorSelector = '[data-message-input="true"] .ql-editor[contenteditable="true"]';

test('Slack places one collapsed Writing tools button in the native footer', () => {
    const { composer, editor, footer } = mountAssistant(
        'app.slack.com',
        slackEditorSelector,
        { hasSlackFooter: true }
    );
    const [toolbar] = footer.children;
    const [launcher, actions] = toolbar.children;
    assert.equal(toolbar.getAttribute('data-test-skedpal'), 'skedpal-toolbar');
    assert.deepEqual(composer.children, [editor]);
    assert.equal(composer.style.position, undefined);
    assert.equal(launcher.getAttribute('aria-label'), 'Writing tools');
    assert.equal(launcher.textContent, '');
    assert.equal(launcher.getAttribute('aria-expanded'), 'false');
    assert.equal(actions.hidden, true);
    assert.equal(actions.children[0].textContent, 'Fix Grammar');
    assert.equal(actions.children.length, 5);
});

test('Slack appends the launcher after the draft when the footer is missing', () => {
    const { composer, editor } = mountAssistant('app.slack.com', slackEditorSelector);
    assert.equal(composer.children[0], editor);
    assert.equal(composer.children[1].id, 'slackAssistant');
});

test('GitLab mounts the collapsed Writing tools menu in the Markdown header', () => {
    const { composer, editor, header } = mountAssistant(
        'cd.splunkdev.com',
        '.js-editor.md-area-wrapper textarea.note-textarea.js-gfm-input',
        { gitlabToolbar: '[data-testid="md-header-toolbar"]' }
    );
    const [toolbar] = header.children;
    const [launcher, actions] = toolbar.children;
    assert.deepEqual(composer.children, [editor]);
    assert.equal(launcher.title, 'Writing tools');
    assert.equal(actions.hidden, true);
    assert.equal(actions.children[0].textContent, 'Fix Grammar');
    assert.equal(composer.style.position, undefined);
});

test('GitLab falls back to the comment footer when the Markdown header is missing', () => {
    const { composer, editor, footer } = mountAssistant(
        'cd.splunkdev.com',
        '.js-editor.md-area-wrapper textarea.note-textarea.js-gfm-input',
        { gitlabToolbar: '.comment-toolbar' }
    );
    assert.deepEqual(composer.children, [editor]);
    assert.equal(footer.children[0].id, 'slackAssistant');
});
