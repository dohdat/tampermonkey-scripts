const TASK_NOTES_TOOLBAR_ITEMS = Object.freeze([
  {
    type: "buffer"
  },
  {
    type: "button",
    commandId: "heading1",
    title: "Heading",
    labelText: "H1",
    labelVariant: "heading"
  },
  {
    type: "button",
    commandId: "bold",
    title: "Bold",
    labelText: "B",
    labelVariant: "bold"
  },
  {
    type: "button",
    commandId: "italic",
    title: "Italic",
    labelText: "I",
    labelVariant: "italic"
  },
  {
    type: "button",
    commandId: "underline",
    title: "Underline",
    labelText: "U",
    labelVariant: "underline"
  },
  {
    type: "button",
    commandId: "strikethrough",
    title: "Strikeout",
    labelText: "S",
    labelVariant: "strikethrough"
  },
  {
    type: "button",
    commandId: "link",
    title: "Link",
    iconPath: "M10.6 16.6q-1.25 1.25-3.125 1.25T4.35 16.5q-1.225-1.225-1.225-3.1t1.225-3.1L7.4 7.25l1.4 1.4l-3.05 3.05q-.65.65-.65 1.675t.65 1.675q.65.65 1.675.65t1.675-.65l1.45-1.45l1.4 1.4zm2.8-2.8l-1.4-1.4l1.45-1.45q.65-.65.65-1.675t-.65-1.675q-.65-.65-1.675-.65t-1.675.65L8.65 9.05l-1.4-1.4l1.45-1.45Q9.95 4.95 11.825 4.95t3.125 1.35q1.225 1.225 1.225 3.1t-1.225 3.1zM8.95 13.05l-1.4-1.4l6.5-6.5l1.4 1.4z"
  },
  {
    type: "button",
    commandId: "codeblock",
    title: "Code block",
    iconPath: "M8.6 16.6L3.95 12l4.65-4.6l1.4 1.4L6.75 12l3.25 3.2zm6.8 0l-1.4-1.4l3.25-3.2l-3.25-3.2l1.4-1.4l4.65 4.6zm-5.35 3.35l2.75-15.9h2.15l-2.75 15.9z"
  },
  { type: "separator" },
  {
    type: "button",
    commandId: "insertorderedlist",
    title: "Numbered list",
    iconPath: "M3 22v-1.5h2.5v-.75H4v-1.5h1.5v-.75H3V16h3q.425 0 .713.288T7 17v1q0 .425-.288.713T6 19q.425 0 .713.288T7 20v1q0 .425-.288.713T6 22zm0-7v-2.75q0-.425.288-.712T4 11.25h1.5v-.75H3V9h3q.425 0 .713.288T7 10v1.75q0 .425-.288.713T6 12.75H4.5v.75H7V15zm1.5-7V3.5H3V2h3v6zM9 19v-2h12v2zm0-6v-2h12v2zm0-6V5h12v2z"
  },
  {
    type: "button",
    commandId: "insertunorderedlist",
    title: "Bulleted list",
    iconPath: "M9 19v-2h12v2zm0-6v-2h12v2zm0-6V5h12v2zM5 20q-.825 0-1.412-.587T3 18t.588-1.412T5 16t1.413.588T7 18t-.587 1.413T5 20m0-6q-.825 0-1.412-.587T3 12t.588-1.412T5 10t1.413.588T7 12t-.587 1.413T5 14m0-6q-.825 0-1.412-.587T3 6t.588-1.412T5 4t1.413.588T7 6t-.587 1.413T5 8"
  },
  {
    type: "button",
    commandId: "checklist",
    title: "Checklist",
    iconPath: "M9 6h11M9 12h11M9 18h11M4 5l1 1l2-2M4 11l1 1l2-2M4 17l1 1l2-2",
    iconFill: "none",
    iconStroke: "currentColor",
    iconStrokeWidth: "2",
    iconStrokeLinecap: "round",
    iconStrokeLinejoin: "round"
  },
  { type: "separator" },
  {
    type: "button",
    commandId: "outdent",
    title: "Decrease indent",
    iconPath: "M3 21v-2h18v2zm8-4v-2h10v2zm0-4v-2h10v2zm0-4V7h10v2zM3 5V3h18v2zm0 11V8l4 4z",
    transform: "scale(-1 1) translate(-24 0)"
  },
  {
    type: "button",
    commandId: "indent",
    title: "Increase indent",
    iconPath: "M3 21v-2h18v2zm8-4v-2h10v2zm0-4v-2h10v2zm0-4V7h10v2zM3 5V3h18v2zm0 11V8l4 4z"
  },
  { type: "separator" },
  {
    type: "button",
    commandId: "removeFormat",
    title: "Clear formatting",
    iconPath: "m13.2 10.35l-2.325-2.325L7.85 5H20v3h-5.8zm6.6 12.25l-8.3-8.3l-2 4.7H6.225L9.2 12L1.4 4.2l1.4-1.4l18.4 18.4z"
  }
]);

const TASK_NOTES_LINK_EDITOR_OPEN_CLASS = "__toolbar--link-editor-open";

function appendTaskNotesChildren(parent, children) {
  children.forEach((child) => parent.appendChild(child));
  return parent;
}

function createTaskNotesLinkEditorInput() {
  const input = document.createElement("input");
  input.type = "url";
  input.classList.add("__toolbar-link-input");
  input.placeholder = "Paste or type a link";
  input.autocomplete = "off";
  input.setAttribute("aria-label", "Paste or type a link");
  input.setAttribute("data-test-skedpal", "task-notes-link-input");
  return input;
}

function createTaskNotesLinkEditorAction(label, action) {
  const button = document.createElement("button");
  button.type = "button";
  button.classList.add("__toolbar-link-action");
  button.dataset.taskNotesLinkAction = action;
  button.textContent = label;
  button.setAttribute("data-test-skedpal", `task-notes-link-${action}`);
  return button;
}

function createTaskNotesLinkEditor() {
  const editor = document.createElement("div");
  editor.classList.add("__toolbar-link-editor");
  editor.setAttribute("aria-hidden", "true");
  editor.setAttribute("data-test-skedpal", "task-notes-link-editor");
  appendTaskNotesChildren(editor, [
    createTaskNotesLinkEditorInput(),
    createTaskNotesLinkEditorAction("Apply", "apply"),
    createTaskNotesLinkEditorAction("Cancel", "cancel")
  ]);
  return editor;
}

function getTaskNotesToolbarDescendants(toolbar) {
  const descendants = [];
  const stack = Array.from(toolbar?.children || []);
  while (stack.length) {
    const node = stack.shift();
    if (!node) {continue;}
    descendants.push(node);
    stack.unshift(...Array.from(node.children || []));
  }
  return descendants;
}

function findTaskNotesToolbarElement(toolbar, predicate) {
  return getTaskNotesToolbarDescendants(toolbar).find((node) => predicate(node)) || null;
}

function ensureTaskNotesLinkEditor(toolbar) {
  const existingEditor = findTaskNotesToolbarElement(
    toolbar,
    (node) => node?.dataset?.testSkedpal === "task-notes-link-editor"
  );
  if (existingEditor) {return existingEditor;}
  const editor = createTaskNotesLinkEditor();
  toolbar?.appendChild?.(editor);
  return editor;
}

function createTaskNotesToolbarIcon(item) {
  const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  icon.setAttribute("viewBox", "0 0 24 24");
  icon.setAttribute("width", "16");
  icon.setAttribute("height", "16");
  icon.setAttribute("aria-hidden", "true");
  icon.setAttribute("focusable", "false");
  icon.setAttribute("data-test-skedpal", "task-notes-toolbar-icon");
  path.setAttribute("fill", item.iconFill || "currentColor");
  if (item.iconStroke) {
    path.setAttribute("stroke", item.iconStroke);
  }
  if (item.iconStrokeWidth) {
    path.setAttribute("stroke-width", item.iconStrokeWidth);
  }
  if (item.iconStrokeLinecap) {
    path.setAttribute("stroke-linecap", item.iconStrokeLinecap);
  }
  if (item.iconStrokeLinejoin) {
    path.setAttribute("stroke-linejoin", item.iconStrokeLinejoin);
  }
  path.setAttribute("d", item.iconPath || "");
  path.setAttribute("data-test-skedpal", "task-notes-toolbar-icon-path");
  if (item.transform) {
    path.setAttribute("transform", item.transform);
  }
  icon.appendChild(path);
  return icon;
}

function createTaskNotesToolbarButton(item) {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.commandId = item.commandId;
  button.classList.add("__toolbar-item");
  button.title = item.title;
  button.setAttribute("aria-label", item.title);
  button.setAttribute("data-test-skedpal", "task-notes-toolbar-item");
  if (item.labelText) {
    const label = document.createElement("span");
    label.classList.add("__toolbar-label");
    label.textContent = item.labelText;
    if (item.labelVariant) {
      label.setAttribute("data-toolbar-label-variant", item.labelVariant);
    }
    label.setAttribute("data-test-skedpal", "task-notes-toolbar-label");
    button.appendChild(label);
  } else {
    button.appendChild(createTaskNotesToolbarIcon(item));
  }
  return button;
}

function createTaskNotesToolbarSeparator() {
  const separator = document.createElement("span");
  separator.classList.add("__toolbar-separator");
  separator.setAttribute("aria-hidden", "true");
  separator.setAttribute("data-test-skedpal", "task-notes-toolbar-separator");
  return separator;
}

function createTaskNotesToolbarBuffer() {
  const buffer = document.createElement("button");
  buffer.type = "button";
  buffer.disabled = true;
  buffer.classList.add("__toolbar-buffer");
  buffer.setAttribute("aria-hidden", "true");
  buffer.setAttribute("tabindex", "-1");
  buffer.setAttribute("data-test-skedpal", "task-notes-toolbar-buffer");
  return buffer;
}

function decorateTaskNotesToolbar(toolbar) {
  if (!toolbar) {return toolbar;}
  toolbar.classList?.add?.("__toolbar");
  toolbar.setAttribute("role", "toolbar");
  toolbar.setAttribute("aria-label", "Task notes formatting");
  toolbar.setAttribute("data-test-skedpal", "task-notes-toolbar");
  Array.from(toolbar.querySelectorAll?.("button, select, input") || []).forEach((element) => {
    if (!element.getAttribute?.("data-test-skedpal")) {
      element.setAttribute?.("data-test-skedpal", "task-notes-toolbar-item");
    }
  });
  ensureTaskNotesLinkEditor(toolbar);
  return toolbar;
}

export function setTaskNotesToolbarSelectionVisibility(toolbar, isVisible) {
  if (!toolbar) {return;}
  const visible = Boolean(isVisible) || isTaskNotesLinkEditorOpen(toolbar);
  toolbar.classList?.toggle?.("__toolbar--selection-visible", visible);
  toolbar.dataset.selectionVisible = visible ? "true" : "false";
  toolbar.setAttribute("aria-hidden", visible ? "false" : "true");
}

export function isTaskNotesLinkEditorOpen(toolbar) {
  return Boolean(toolbar?.classList?.contains?.(TASK_NOTES_LINK_EDITOR_OPEN_CLASS));
}

export function findTaskNotesLinkEditorActionTarget(target) {
  let current = target || null;
  while (current) {
    if (current?.dataset?.taskNotesLinkAction) {return current;}
    current = current.parentNode || null;
  }
  return null;
}

export function isTaskNotesLinkEditorInputTarget(target) {
  return target?.dataset?.testSkedpal === "task-notes-link-input";
}

export function getTaskNotesLinkEditorValue(toolbar) {
  return findTaskNotesToolbarElement(
    toolbar,
    (node) => node?.dataset?.testSkedpal === "task-notes-link-input"
  )?.value || "";
}

export function focusTaskNotesLinkEditor(toolbar) {
  findTaskNotesToolbarElement(
    toolbar,
    (node) => node?.dataset?.testSkedpal === "task-notes-link-input"
  )?.focus?.();
}

export function openTaskNotesLinkEditor(toolbar, href = "") {
  if (!toolbar) {return false;}
  const editor = ensureTaskNotesLinkEditor(toolbar);
  const input = findTaskNotesToolbarElement(
    toolbar,
    (node) => node?.dataset?.testSkedpal === "task-notes-link-input"
  );
  if (!editor || !input) {return false;}
  toolbar.classList?.add?.(TASK_NOTES_LINK_EDITOR_OPEN_CLASS);
  editor.setAttribute("aria-hidden", "false");
  input.value = href || "";
  setTaskNotesToolbarSelectionVisibility(toolbar, true);
  return true;
}

export function closeTaskNotesLinkEditor(toolbar) {
  if (!toolbar) {return;}
  const editor = ensureTaskNotesLinkEditor(toolbar);
  const input = findTaskNotesToolbarElement(
    toolbar,
    (node) => node?.dataset?.testSkedpal === "task-notes-link-input"
  );
  toolbar.classList?.remove?.(TASK_NOTES_LINK_EDITOR_OPEN_CLASS);
  editor?.setAttribute?.("aria-hidden", "true");
  if (input) {
    input.value = "";
  }
}

function buildTaskNotesToolbar() {
  const toolbar = document.createElement("div");
  TASK_NOTES_TOOLBAR_ITEMS.forEach((item) => {
    let child = null;
    if (item.type === "separator") {
      child = createTaskNotesToolbarSeparator();
    } else if (item.type === "buffer") {
      child = createTaskNotesToolbarBuffer();
    } else {
      child = createTaskNotesToolbarButton(item);
    }
    toolbar.appendChild(child);
  });
  return decorateTaskNotesToolbar(toolbar);
}

export function ensureTaskNotesToolbar(taskNotesEditor) {
  const existingToolbar = taskNotesEditor?.previousElementSibling || null;
  if (existingToolbar?.classList?.contains?.("__toolbar")) {
    decorateTaskNotesToolbar(existingToolbar);
    setTaskNotesToolbarSelectionVisibility(existingToolbar, false);
    return existingToolbar;
  }
  if (!taskNotesEditor || typeof document?.createElement !== "function") {return null;}
  const toolbar = buildTaskNotesToolbar();
  setTaskNotesToolbarSelectionVisibility(toolbar, false);
  if (typeof taskNotesEditor.insertAdjacentElement === "function") {
    taskNotesEditor.insertAdjacentElement("beforebegin", toolbar);
  } else if (taskNotesEditor.parentNode?.insertBefore) {
    taskNotesEditor.parentNode.insertBefore(toolbar, taskNotesEditor);
  }
  return toolbar;
}

export function prepareTaskNotesEditorElement(taskNotesEditor) {
  if (!taskNotesEditor) {return;}
  taskNotesEditor.setAttribute("contenteditable", "true");
  taskNotesEditor.classList?.add?.("__editor");
}
