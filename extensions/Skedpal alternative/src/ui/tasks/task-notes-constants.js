export const TASK_NOTES_ALLOWED_TAGS = Object.freeze({
  a: "a",
  b: "strong",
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
export const TASK_NOTES_CHECKLIST_STYLE = "checklist";
export const TASK_NOTES_DEFAULT_HEADER_LEVEL = 2;
export const TASK_NOTES_BULK_TOOLBAR_TEST_ID = "task-notes-bulk-toolbar";
export const TASK_NOTES_BULK_HANDLE_TEST_ID = "task-notes-bulk-convert";
export const TASK_NOTES_BLOCK_SETTINGS_SELECTOR = ".ce-settings";
export const TASK_NOTES_OPEN_BLOCK_SETTINGS_SELECTOR = `${TASK_NOTES_BLOCK_SETTINGS_SELECTOR} .ce-popover--opened`;
export const TASK_NOTES_BULK_CONTROLS_SELECTOR = `[data-test-skedpal="${TASK_NOTES_BULK_HANDLE_TEST_ID}"],[data-test-skedpal="${TASK_NOTES_BULK_TOOLBAR_TEST_ID}"] ${TASK_NOTES_BLOCK_SETTINGS_SELECTOR}`;
export const TASK_NOTES_LIST_STYLE_ATTRIBUTE = "data-notes-list-style";
export const TASK_NOTES_NATIVE_BLOCK_ACTIONS = Object.freeze(["move-up", "move-down", "delete"]);
export const TASK_NOTES_BLOCK_HANDLE_SELECTOR = ".ce-toolbar__settings-btn";
export const TASK_NOTES_BLOCK_TOOLBAR_SELECTOR = ".ce-toolbar";
export const TASK_NOTES_BULK_TOOLBAR_TOP = "--task-notes-bulk-toolbar-top";
export const TASK_NOTES_BULK_ALL_ATTRIBUTE = "data-notes-all-selected";
export const TASK_NOTES_ROW_MIDPOINT = 0.5;
export const TASK_NOTES_REDACTOR_SELECTOR = ".codex-editor__redactor";
export const TASK_NOTES_EDITOR_BLOCK_SELECTOR = `:scope > .codex-editor > ${TASK_NOTES_REDACTOR_SELECTOR} > .ce-block`;
export const TASK_NOTES_CONVERTIBLE_CONTENT_SELECTOR = ":scope > .ce-block__content > :is(.ce-paragraph,.ce-header,.cdx-list)";
export const TASK_NOTES_BLOCK_SELECTION_START_SELECTOR = ".ce-paragraph,.ce-header,.cdx-list:not(.cdx-list-checklist)";
export const TASK_NOTES_LIST_ROW_SELECTOR = ".cdx-list__item";
