export const TASK_NOTES_ALLOWED_TAGS = Object.freeze({
  b: "strong",
  br: "br",
  del: "s",
  div: "p",
  em: "em",
  h1: "p",
  h2: "p",
  h3: "p",
  h4: "p",
  h5: "p",
  h6: "p",
  i: "em",
  li: "li",
  ol: "ol",
  p: "p",
  s: "s",
  strike: "s",
  strong: "strong",
  u: "u",
  ul: "ul"
});

export const TASK_NOTES_INLINE_COMMANDS = Object.freeze([
  "bold",
  "italic",
  "underline",
  "strikethrough"
]);

export const TASK_NOTES_TOGGLE_COMMANDS = Object.freeze([
  "bold",
  "italic",
  "underline",
  "strikethrough",
  "insertorderedlist",
  "insertunorderedlist"
]);

export const TASK_NOTES_INLINE_COMMAND_TAGS = Object.freeze({
  bold: Object.freeze(["b", "strong"]),
  italic: Object.freeze(["em", "i"]),
  underline: Object.freeze(["u"]),
  strikethrough: Object.freeze(["del", "s", "strike"])
});
