import {
  buildTaskNotesEditorJsDataFromHtml,
  serializeTaskNotesEditorJsData
} from "./task-notes-editorjs-data.js";

const TASK_NOTES_EDITOR_SAVE_DELAY_MS = 650;
const TASK_NOTES_DEFAULT_HEADER_LEVEL = 2;
const TASK_NOTES_MIN_HEADER_LEVEL = 1;
const TASK_NOTES_MAX_HEADER_LEVEL = 3;
const TASK_NOTES_MAX_LIST_LEVEL = 3;
const TASK_NOTES_LIST_COUNTER_TYPES = Object.freeze(["numeric"]);
const TASK_NOTES_INLINE_TOOLBAR = Object.freeze(["link", "bold", "italic", "strikethrough"]);
const TASK_NOTES_HIDDEN_LIST_SETTING_LABELS = new Set(["Start with", "Counter type"]);
const TASK_NOTES_STRIKETHROUGH_SELECTOR = "s,strike,del";
const TASK_NOTES_STRIKETHROUGH_ICON = `
  <svg data-test-skedpal="task-notes-strikethrough-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false">
    <path fill="currentColor" d="M6.15 5.12c0-1.55 1.42-2.62 3.55-2.62 1.18 0 2.28.27 3.18.76l-.55 1.28a5.82 5.82 0 0 0-2.63-.66c-1.18 0-1.87.43-1.87 1.14 0 .62.46.96 1.82 1.34l.92.25c.83.23 1.51.51 2.03.84H5v-1.1h2.1a2.1 2.1 0 0 1-.95-1.23Zm7.7 7.19c0 1.72-1.5 2.82-3.85 2.82a7.54 7.54 0 0 1-3.78-.94l.55-1.31c.98.56 2.1.87 3.23.87 1.36 0 2.13-.48 2.13-1.28 0-.7-.52-1.07-1.93-1.46l-1-.27a7.67 7.67 0 0 1-1.47-.56H3.75V8.98h12.5v1.1h-5.92l.32.09c2.16.6 3.2 1.28 3.2 2.14Z"/>
  </svg>
`;
const TASK_NOTES_CONTAINED_EVENT_TYPES = Object.freeze([
  "pointerdown",
  "mousedown",
  "mouseup",
  "click",
  "dblclick",
  "keydown"
]);
const TASK_NOTES_HEADER_LEVELS = Object.freeze(
  Array.from(
    { length: TASK_NOTES_MAX_HEADER_LEVEL },
    (_, index) => index + TASK_NOTES_MIN_HEADER_LEVEL
  )
);

function getElementFromNode(node) {
  if (!node) {return null;}
  if (node.nodeType === 1) {return node;}
  return node.parentElement ?? null;
}

function findStrikethroughElement(node) {
  const element = getElementFromNode(node);
  if (!element || typeof element.closest !== "function") {return null;}
  return element.closest(TASK_NOTES_STRIKETHROUGH_SELECTOR);
}

function selectNodes(firstNode, lastNode) {
  if (!firstNode || !lastNode || typeof document === "undefined") {return;}
  const selection = window.getSelection?.();
  if (!selection) {return;}
  const range = document.createRange();
  range.setStartBefore(firstNode);
  range.setEndAfter(lastNode);
  selection.removeAllRanges();
  selection.addRange(range);
}

function selectElementContents(element) {
  if (!element || typeof document === "undefined") {return;}
  const selection = window.getSelection?.();
  if (!selection) {return;}
  const range = document.createRange();
  range.selectNodeContents(element);
  selection.removeAllRanges();
  selection.addRange(range);
}

class StrikethroughInlineTool {
  constructor({ api } = {}) {
    this.api = api;
    this.button = null;
    this.strikethroughElement = null;
  }

  static get isInline() {
    return true;
  }

  static get title() {
    return "Strikethrough";
  }

  static get sanitize() {
    return {
      s: {},
      strike: {},
      del: {}
    };
  }

  render() {
    const button = document.createElement("button");
    button.type = "button";
    button.classList.add(this.api?.styles?.inlineToolButton ?? "ce-inline-tool");
    button.setAttribute("aria-label", StrikethroughInlineTool.title);
    button.setAttribute("title", StrikethroughInlineTool.title);
    button.setAttribute("data-test-skedpal", "task-notes-strikethrough-tool");
    button.innerHTML = TASK_NOTES_STRIKETHROUGH_ICON;
    this.button = button;
    return button;
  }

  surround(range) {
    if (!range || range.collapsed) {return;}
    const strikethroughElement = this.strikethroughElement
      ?? findStrikethroughElement(range.commonAncestorContainer);
    if (strikethroughElement) {
      this.unwrap(strikethroughElement);
      return;
    }
    this.wrap(range);
  }

  checkState(selection) {
    this.strikethroughElement = findStrikethroughElement(selection?.anchorNode);
    const isActive = Boolean(this.strikethroughElement);
    this.button?.classList.toggle(
      this.api?.styles?.inlineToolButtonActive ?? "ce-inline-tool--active",
      isActive
    );
    return isActive;
  }

  wrap(range) {
    if (typeof document === "undefined") {return;}
    const selectedContent = range.extractContents();
    const strikethroughElement = document.createElement("s");
    strikethroughElement.appendChild(selectedContent);
    range.insertNode(strikethroughElement);
    selectElementContents(strikethroughElement);
  }

  unwrap(strikethroughElement) {
    const parent = strikethroughElement?.parentNode;
    if (!parent) {return;}
    const movedNodes = [];
    while (strikethroughElement.firstChild) {
      const child = strikethroughElement.firstChild;
      movedNodes.push(child);
      parent.insertBefore(child, strikethroughElement);
    }
    parent.removeChild(strikethroughElement);
    selectNodes(movedNodes[0], movedNodes[movedNodes.length - 1]);
    this.strikethroughElement = null;
  }
}

async function loadEditorJsModules() {
  const [{ default: EditorJS }, { default: Header }, { default: EditorjsList }, { default: Code }] = await Promise.all([
    import("@editorjs/editorjs"),
    import("@editorjs/header"),
    import("@editorjs/list"),
    import("@editorjs/code")
  ]);
  return { EditorJS, Header, EditorjsList, Code };
}

function buildEditorJsTools(Header, EditorjsList, Code) {
  class TaskNotesListTool extends EditorjsList {
    renderSettings() {
      return super.renderSettings().filter((setting) => {
        const label = setting?.label;
        return !label || !TASK_NOTES_HIDDEN_LIST_SETTING_LABELS.has(label);
      });
    }
  }

  return {
    header: {
      class: Header,
      inlineToolbar: TASK_NOTES_INLINE_TOOLBAR,
      config: {
        levels: TASK_NOTES_HEADER_LEVELS,
        defaultLevel: TASK_NOTES_DEFAULT_HEADER_LEVEL
      }
    },
    list: {
      class: TaskNotesListTool,
      inlineToolbar: TASK_NOTES_INLINE_TOOLBAR,
      config: {
        defaultStyle: "unordered",
        maxLevel: TASK_NOTES_MAX_LIST_LEVEL,
        counterTypes: TASK_NOTES_LIST_COUNTER_TYPES
      }
    },
    code: {
      class: Code
    },
    strikethrough: {
      class: StrikethroughInlineTool
    }
  };
}

function setHolderState(holder, state) {
  if (!holder) {return;}
  holder.dataset.editorState = state;
}

function stopNotesEditorEventPropagation(event) {
  event?.stopPropagation?.();
}

function setupHolderEventContainment(holder) {
  if (typeof holder.addEventListener !== "function" || typeof holder.removeEventListener !== "function") {
    return () => {};
  }
  TASK_NOTES_CONTAINED_EVENT_TYPES.forEach((eventType) => {
    holder.addEventListener(eventType, stopNotesEditorEventPropagation);
  });
  return () => {
    TASK_NOTES_CONTAINED_EVENT_TYPES.forEach((eventType) => {
      holder.removeEventListener(eventType, stopNotesEditorEventPropagation);
    });
  };
}

async function saveEditorNotes(editor, task, onSave) {
  const data = await editor.save();
  const serialized = serializeTaskNotesEditorJsData(data);
  await onSave(serialized);
  task.notes = serialized;
}

export function mountTaskNotesEditorJs(options) {
  return mountTaskNotesEditorJsWithLoader(options, loadEditorJsModules);
}

export function mountTaskNotesEditorJsWithLoader({
  holder,
  task,
  initialHtml,
  onSave
}, loadModules = loadEditorJsModules) {
  if (typeof Element === "undefined" || !(holder instanceof Element)) {
    setHolderState(holder, "ready");
    return () => {};
  }
  let editor = null;
  let saveTimer = null;
  let destroyed = false;
  const cleanupHolderEvents = setupHolderEventContainment(holder);

  async function flushSave() {
    if (!editor || destroyed) {return;}
    try {
      await saveEditorNotes(editor, task, onSave);
      setHolderState(holder, "saved");
    } catch (error) {
      setHolderState(holder, "error");
      console.warn("Failed to save task notes.", error);
    }
  }

  function queueSave() {
    setHolderState(holder, "dirty");
    if (saveTimer) {
      clearTimeout(saveTimer);
    }
    saveTimer = setTimeout(() => {
      saveTimer = null;
      void flushSave();
    }, TASK_NOTES_EDITOR_SAVE_DELAY_MS);
  }

  async function initEditor() {
    try {
      const { EditorJS, Header, EditorjsList, Code } = await loadModules();
      if (destroyed) {return;}
      const data = buildTaskNotesEditorJsDataFromHtml(initialHtml);
      editor = new EditorJS({
        holder,
        autofocus: false,
        placeholder: data.blocks.length ? "" : "Add notes...",
        data,
        inlineToolbar: TASK_NOTES_INLINE_TOOLBAR,
        tools: buildEditorJsTools(Header, EditorjsList, Code),
        onReady: () => setHolderState(holder, "ready"),
        onChange: queueSave
      });
    } catch (error) {
      setHolderState(holder, "error");
      console.warn("Failed to load task notes editor.", error);
    }
  }

  void initEditor();

  return () => {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
      void flushSave();
    }
    destroyed = true;
    cleanupHolderEvents();
    editor?.destroy?.();
    editor = null;
  };
}
