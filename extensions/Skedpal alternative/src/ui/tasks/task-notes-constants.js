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
