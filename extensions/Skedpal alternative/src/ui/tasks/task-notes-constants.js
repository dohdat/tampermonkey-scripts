export const TASK_NOTES_ALLOWED_TAGS = Object.freeze({
  a: "a",
  aside: "aside",
  b: "strong",
  blockquote: "blockquote",
  br: "br",
  code: "code",
  del: "s",
  div: "p",
  em: "em",
  h1: "h1",
  h2: "h2",
  h3: "h3",
  h4: "p",
  h5: "p",
  h6: "p",
  i: "em",
  li: "li",
  ol: "ol",
  p: "p",
  pre: "pre",
  s: "s",
  strike: "s",
  strong: "strong",
  u: "u",
  ul: "ul"
});

export const TASK_NOTES_INLINE_COMMANDS = Object.freeze([
  "bold",
  "heading1",
  "italic",
  "link",
  "underline",
  "strikethrough",
  "codeblock"
]);

export const TASK_NOTES_TOGGLE_COMMANDS = Object.freeze([
  "bold",
  "heading1",
  "italic",
  "link",
  "underline",
  "strikethrough",
  "codeblock",
  "insertorderedlist",
  "insertunorderedlist"
]);

export const TASK_NOTES_INLINE_COMMAND_TAGS = Object.freeze({
  heading1: Object.freeze(["h1"]),
  bold: Object.freeze(["b", "strong"]),
  italic: Object.freeze(["em", "i"]),
  link: Object.freeze(["a"]),
  underline: Object.freeze(["u"]),
  strikethrough: Object.freeze(["del", "s", "strike"]),
  codeblock: Object.freeze(["pre", "code"])
});

export const TASK_NOTES_AUTOLINK_PATTERN =
  /\b((?:https?:\/\/|mailto:|tel:)[^\s<>"']+|(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}(?:\/[^\s<>"']*)?)/giu;
export const TASK_NOTES_AUTOLINK_TRAILING_PUNCTUATION = /[.,!?;:]+$/u;
export const TASK_NOTES_AUTOLINK_WRAPPED_TRAILING_PUNCTUATION = /[)\]}]+$/u;

export const TASK_NOTES_PLACEHOLDER = "Add notes...";
export const TASK_NOTES_STYLED_TEXT_TAGS = Object.freeze({ quote: "blockquote", callout: "aside" });
export const TASK_NOTES_TEXT_BLOCK_TYPES = Object.freeze(["paragraph", "header", ...Object.keys(TASK_NOTES_STYLED_TEXT_TAGS)]);
export const TASK_NOTES_TEXT_BLOCK_SELECTOR = ".ce-paragraph,.ce-header,.task-notes-text-block";
export const TASK_NOTES_QUOTE_ICON = '<svg aria-hidden="true" data-test-skedpal="task-notes-quote-tool-icon" viewBox="0 0 20 20" fill="currentColor"><path d="M8.5 5.5H7a4 4 0 0 0-4 4V14h6V9.5H5a2 2 0 0 1 2-2h1.5zm8 0H15a4 4 0 0 0-4 4V14h6V9.5h-4a2 2 0 0 1 2-2h1.5z"/></svg>';
export const TASK_NOTES_CALLOUT_ICON = '<svg aria-hidden="true" data-test-skedpal="task-notes-callout-tool-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="10" cy="10" r="6.5"/><path d="M10 9.5v4m0-7v.25"/></svg>';
export const TASK_NOTES_EXPANDED_ATTRIBUTE = "data-notes-expanded";
export const TASK_NOTES_DIALOG_TEST_ID = "notes-focus-dialog";
export const TASK_NOTES_OPEN_DIALOG_SELECTOR = `[data-test-skedpal="${TASK_NOTES_DIALOG_TEST_ID}"]:not([hidden])`;
export const TASK_NOTES_IMAGE_VIEWER_ATTR = "data-notes-image-viewer";
export const TASK_NOTES_IMAGE_VIEWER_UNDERLAY_ATTR = "data-notes-image-viewer-underlay";
export const TASK_NOTES_IMAGE_PREVIEW_MAX_EDGE = 800;
export const TASK_NOTES_IMAGE_PREVIEW_TYPE = "image/webp";
export const TASK_NOTES_IMAGE_PREVIEW_QUALITY = 0.75;
export const TASK_NOTES_MEDIA_LOADING_ATTR = "data-notes-media-loading";
export const TASK_NOTES_DIALOG_CONTAINED_EVENTS = Object.freeze([
  "pointerdown", "pointerup", "mousedown", "mouseup", "click", "dblclick", "auxclick", "contextmenu", "keydown"
]);
export const TASK_NOTES_CHECKLIST_STYLE = "checklist";
export const TASK_NOTES_DEFAULT_HEADER_LEVEL = 2;
const TASK_NOTES_MAX_HEADER_LEVEL = 3;
export const TASK_NOTES_HEADER_LEVELS = Object.freeze([1, TASK_NOTES_DEFAULT_HEADER_LEVEL, TASK_NOTES_MAX_HEADER_LEVEL]);
export const TASK_NOTES_HEADER_LEVEL_ATTRIBUTE = "data-notes-heading-level";
export const TASK_NOTES_CONTEXT_MENU_SELECTOR = '[data-test-skedpal="task-notes-context-menu"]';
export const TASK_NOTES_CONTEXT_MENU_OPEN_ATTRIBUTE = "data-notes-context-open";
export const TASK_NOTES_CONTEXT_MOUSE_BUTTON = 2;
export const TASK_NOTES_TEXT_CONTEXT_ACTIONS = Object.freeze([
  [{ id: "cut", label: "Cut", shortcut: "X" }, { id: "copy", label: "Copy", shortcut: "C" }, { id: "paste", label: "Paste", shortcut: "V" }],
  [
    { id: "bold", label: "Bold", shortcut: "B" },
    { id: "italic", label: "Italic", shortcut: "I" },
    { id: "underline", label: "Underline", shortcut: "U" },
    { id: "strikeThrough", label: "Strikethrough" },
    { id: "link", label: "Link…" },
    { id: "removeFormat", label: "Clear formatting" }
  ],
  [{ id: "convert-to", label: "Convert block to…" }]
]);
export const TASK_NOTES_BLOCK_CONTEXT_ACTIONS = Object.freeze([
  [{ id: "block-convert", label: "Block settings…" }, { id: "block-duplicate", label: "Duplicate selected blocks" }],
  [{ id: "block-delete", label: "Delete selected blocks" }]
]);
export const TASK_NOTES_BULK_TOOLBAR_TEST_ID = "task-notes-bulk-toolbar";
export const TASK_NOTES_BULK_HANDLE_TEST_ID = "task-notes-bulk-convert";
export const TASK_NOTES_BLOCK_SETTINGS_SELECTOR = ".ce-settings";
export const TASK_NOTES_OPEN_BLOCK_SETTINGS_SELECTOR = `${TASK_NOTES_BLOCK_SETTINGS_SELECTOR} .ce-popover--opened`;
export const TASK_NOTES_INLINE_TOOLBAR_SELECTOR = ".ce-inline-toolbar";
export const TASK_NOTES_INLINE_TOOLBAR_BUTTON_SELECTOR = `${TASK_NOTES_INLINE_TOOLBAR_SELECTOR} button`;
export const TASK_NOTES_OPEN_INLINE_TOOLBAR_SELECTOR = `${TASK_NOTES_INLINE_TOOLBAR_SELECTOR} .ce-popover--inline.ce-popover--opened`;
export const TASK_NOTES_INLINE_TOOLBAR_TEST_ID = "task-notes-inline-toolbar";
export const TASK_NOTES_INLINE_TOOLBAR_SURFACE_SELECTOR = ":scope > .ce-popover__container";
export const TASK_NOTES_INLINE_TOOLBAR_LEFT = "--task-notes-inline-toolbar-left";
export const TASK_NOTES_INLINE_TOOLBAR_TOP = "--task-notes-inline-toolbar-top";
export const TASK_NOTES_INLINE_TOOLBAR_VERTICAL_GAP = 16;
export const TASK_NOTES_TOOLBAR_GAP = 10;
export const TASK_NOTES_TOOLBAR_PADDING = 8;
export const TASK_NOTES_OPEN_INLINE_CONVERSION_SELECTOR = `${TASK_NOTES_INLINE_TOOLBAR_SELECTOR} .ce-popover--nested.ce-popover--opened:has([data-item-name])`;
export const TASK_NOTES_BULK_CONTROLS_SELECTOR = `[data-test-skedpal="${TASK_NOTES_BULK_HANDLE_TEST_ID}"],[data-test-skedpal="${TASK_NOTES_BULK_TOOLBAR_TEST_ID}"] ${TASK_NOTES_BLOCK_SETTINGS_SELECTOR}`;
export const TASK_NOTES_LIST_STYLE_ATTRIBUTE = "data-notes-list-style";
export const TASK_NOTES_NATIVE_BLOCK_ACTIONS = Object.freeze(["move-up", "move-down", "delete"]);
export const TASK_NOTES_DUPLICATE_ACTION = "duplicate";
export const TASK_NOTES_BLOCK_HANDLE_SELECTOR = ".ce-toolbar__settings-btn";
export const TASK_NOTES_BLOCK_TOOLBAR_SELECTOR = ".ce-toolbar";
export const TASK_NOTES_MOBILE_TOOLBAR_BREAKPOINT = 650;
export const CALENDAR_EVENT_NOTES_TOOLBAR_OFFSET = "--calendar-event-notes-toolbar-offset";
export const TASK_NOTES_AUTO_EXPAND_CONTROL_SELECTOR = [
  "a,button,[role='button'],input,select,audio,video,iframe,.ce-popover",
  TASK_NOTES_BLOCK_TOOLBAR_SELECTOR,
  TASK_NOTES_INLINE_TOOLBAR_SELECTOR,
  TASK_NOTES_BULK_CONTROLS_SELECTOR
].join(",");
export const TASK_NOTES_BULK_TOOLBAR_TOP = "--task-notes-bulk-toolbar-top";
export const TASK_NOTES_BULK_ALL_ATTRIBUTE = "data-notes-all-selected";
export const TASK_NOTES_ROW_MIDPOINT = 0.5;
export const TASK_NOTES_REDACTOR_SELECTOR = ".codex-editor__redactor";
export const TASK_NOTES_TEXT_INPUT_SELECTOR = '[contenteditable="true"],.ce-code__textarea';
export const TASK_NOTES_HISTORY_LIMIT = 50;
export const TASK_NOTES_EDITOR_BLOCK_SELECTOR = `:scope > .codex-editor > ${TASK_NOTES_REDACTOR_SELECTOR} > .ce-block`;
export const TASK_NOTES_ATTACHMENT_FALLBACK_NAME = "Attachment";
export const TASK_NOTES_IMAGE_MIN_WIDTH = 80;
export const TASK_NOTES_IMAGE_RESIZE_STEP = 16;
export const TASK_NOTES_IMAGE_WIDTH_PROPERTY = "--task-notes-image-width";
export const TASK_NOTES_IMAGE_ASPECT_RATIO_PROPERTY = "--task-notes-image-aspect-ratio";
export const TASK_NOTES_PASTE_PENDING_LABEL = "Adding to Notes...";
export const TASK_NOTES_PASTE_SUCCESS_LABEL = "Added to Notes.";
export const TASK_NOTES_PASTE_ERROR_LABEL = "Couldn't add files to Notes.";
export const TASK_NOTES_ATTACHMENT_BLOCK_CLASS = "task-notes-attachment";
export const TASK_NOTES_BLOCK_WITH_ID_SELECTOR = ".ce-block[data-id]";
export const TASK_NOTES_ATTACHMENT_IMAGE_SELECTOR = `[data-test-skedpal="${TASK_NOTES_ATTACHMENT_BLOCK_CLASS}-image"]`;
export const TASK_NOTES_BLOCK_CONTEXT_TARGET_SELECTOR = `${TASK_NOTES_TEXT_INPUT_SELECTOR},${TASK_NOTES_ATTACHMENT_IMAGE_SELECTOR}`;
export const TASK_NOTES_BLOCK_CONTENT_SELECTOR = `:scope > .ce-block__content > :is(${TASK_NOTES_TEXT_BLOCK_SELECTOR},.cdx-list,.ce-code,.${TASK_NOTES_ATTACHMENT_BLOCK_CLASS})`;
export const TASK_NOTES_CODE_CONTENT_SELECTOR = ".ce-code";
export const TASK_NOTES_BLOCK_SELECTION_START_SELECTOR = `${TASK_NOTES_TEXT_BLOCK_SELECTOR},.cdx-list:not(.cdx-list-checklist)`;
export const TASK_NOTES_LIST_ROW_SELECTOR = ".cdx-list__item";
export const TASK_NOTES_LIST_CHILDREN_SELECTOR = ".cdx-list__item-children";
