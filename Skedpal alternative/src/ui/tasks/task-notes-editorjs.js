import {
  buildTaskNotesEditorJsDataFromHtml,
  extractTaskNotesEditorJsText,
  normalizeTaskNotesEditorJsData,
  serializeTaskNotesEditorJsData
} from "./task-notes-editorjs-data.js";
import { checkboxIconSvg, TASK_CHECKLIST_TITLE_CONTROL_LABEL } from "../constants.js";

const TASK_NOTES_EDITOR_SAVE_DELAY_MS = 650;
const TASK_NOTES_DEFAULT_HEADER_LEVEL = 2;
const TASK_NOTES_MIN_HEADER_LEVEL = 1;
const TASK_NOTES_MAX_HEADER_LEVEL = 3;
const TASK_NOTES_MAX_LIST_LEVEL = 3;
const TASK_NOTES_LIST_COUNTER_TYPES = Object.freeze(["numeric"]);
const TASK_NOTES_INLINE_TOOLBAR = Object.freeze(["link", "bold", "italic", "strikethrough"]);
const TASK_NOTES_HIDDEN_LIST_SETTING_LABELS = new Set([
  "Start with",
  "Counter type",
  "Unordered",
  "Ordered",
  "Checklist"
]);
const TASK_NOTES_STRIKETHROUGH_SELECTOR = "s,strike,del";
const TASK_NOTES_STRIKETHROUGH_ICON = `
  <span data-test-skedpal="task-notes-strikethrough-icon" aria-hidden="true">S</span>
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
  const [
    { default: EditorJS },
    { default: Header },
    { default: EditorjsList },
    { default: Code }
  ] = await Promise.all([
    import("@editorjs/editorjs"),
    import("@editorjs/header"),
    import("@editorjs/list"),
    import("@editorjs/code")
  ]);
  return { EditorJS, Header, EditorjsList, Code };
}

function buildEditorJsTools(Header, EditorjsList, Code, task, onChecklistTitleChange) {
  function buildChecklistTitleSetting() {
    return {
      label: task?.checklistTitleEnabled ? "Shown in title" : TASK_CHECKLIST_TITLE_CONTROL_LABEL,
      icon: checkboxIconSvg,
      name: "task-notes-checklist-title",
      isActive: () => Boolean(task?.checklistTitleEnabled),
      toggle: true,
      closeOnActivate: false,
      onActivate: async () => {
        const enabled = !task?.checklistTitleEnabled;
        try {
          await onChecklistTitleChange?.(enabled);
        } catch (error) {
          console.warn("Failed to update checklist title setting.", error);
        }
      }
    };
  }

  class TaskNotesListTool extends EditorjsList {
    renderSettings() {
      const settings = super.renderSettings().filter((setting) => {
        const label = setting?.label;
        return !label || !TASK_NOTES_HIDDEN_LIST_SETTING_LABELS.has(label);
      });
      if (this.listStyle !== "checklist" || typeof onChecklistTitleChange !== "function") {return settings;}
      const moveUpIndex = settings.findIndex((setting) => setting?.label === "Move up");
      settings.splice(moveUpIndex < 0 ? settings.length : moveUpIndex, 0, buildChecklistTitleSetting());
      return settings;
    }
  }

  class TaskNotesCodeTool extends Code {
    static get conversionConfig() {
      return undefined;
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
      class: TaskNotesCodeTool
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
  const normalizedData = normalizeTaskNotesEditorJsData(data);
  const rawNormalizedData = normalizeTaskNotesEditorJsData(data, { linkifyInline: false });
  const shouldRenderNormalized = JSON.stringify(rawNormalizedData.blocks) !== JSON.stringify(normalizedData.blocks);
  const serialized = serializeTaskNotesEditorJsData(normalizedData);
  await onSave(serialized);
  task.notes = serialized;
  return { normalizedData, serialized, shouldRenderNormalized };
}

function buildMountedTaskNotesEditorActions({
  holder,
  task,
  onSave,
  getEditor,
  isDestroyed,
  clearPendingSaveTimer,
  setClearing
}) {
  async function getCurrentSerializedNotes() {
    const editor = getEditor();
    if (!editor || isDestroyed()) {return task?.notes || "";}
    const data = await editor.save();
    return serializeTaskNotesEditorJsData(data);
  }

  async function getNotesText() {
    return extractTaskNotesEditorJsText(await getCurrentSerializedNotes());
  }

  async function clearNotes() {
    const editor = getEditor();
    setClearing(true);
    clearPendingSaveTimer();
    try {
      if (editor && !isDestroyed()) {
        if (typeof editor.clear === "function") {
          await editor.clear();
        } else if (typeof editor.render === "function") {
          await editor.render({ time: Date.now(), blocks: [] });
        }
      }
      await onSave("");
      task.notes = "";
      holder.dataset.notesEmpty = "true";
      setHolderState(holder, "saved");
    } catch (error) {
      setHolderState(holder, "error");
      console.warn("Failed to clear task notes.", error);
    } finally {
      setClearing(false);
    }
  }

  return {
    clearNotes,
    getNotesText
  };
}

function buildTaskNotesEditorConfig({
  holder,
  data,
  Header,
  EditorjsList,
  Code,
  task,
  onChecklistTitleChange,
  onReady,
  onChange
}) {
  return {
    holder,
    autofocus: false,
    placeholder: data.blocks.length ? "" : "Add notes...",
    data,
    inlineToolbar: TASK_NOTES_INLINE_TOOLBAR,
    tools: buildEditorJsTools(Header, EditorjsList, Code, task, onChecklistTitleChange),
    onReady,
    onChange
  };
}

function queueNotesPreview(editor, onNotesChange, isCurrentPreview) {
  if (typeof onNotesChange !== "function") {return;}
  void editor.save().then((data) => {
    if (!isCurrentPreview()) {return;}
    onNotesChange(serializeTaskNotesEditorJsData(normalizeTaskNotesEditorJsData(data)));
  }).catch((error) => {
    console.warn("Failed to preview task notes.", error);
  });
}

export function mountTaskNotesEditorJs(options) {
  return mountTaskNotesEditorJsWithLoader(options, loadEditorJsModules);
}

export function mountTaskNotesEditorJsWithLoader({ holder, task, initialHtml, onNotesChange, onSave, onChecklistTitleChange }, loadModules = loadEditorJsModules) {
  if (typeof Element === "undefined" || !(holder instanceof Element)) {setHolderState(holder, "ready"); return () => {};}
  let editor = null, saveTimer = null, destroyed = false, clearing = false, renderingNormalizedNotes = false, notesPreviewVersion = 0;
  const cleanupHolderEvents = setupHolderEventContainment(holder);

  function clearPendingSaveTimer() {
    if (!saveTimer) {return;}
    clearTimeout(saveTimer);
    saveTimer = null;
  }

  async function flushSave() {
    if (!editor || destroyed) {return;}
    try {
      const { normalizedData, serialized, shouldRenderNormalized } = await saveEditorNotes(editor, task, onSave);
      if (shouldRenderNormalized && typeof editor.render === "function" && !destroyed) {
        renderingNormalizedNotes = true; await editor.render(normalizedData); renderingNormalizedNotes = false;
      }
      holder.dataset.notesEmpty = serialized ? "false" : "true";
      setHolderState(holder, "saved");
    } catch (error) {
      renderingNormalizedNotes = false;
      setHolderState(holder, "error");
      console.warn("Failed to save task notes.", error);
    }
  }

  function queueSave() {
    if (clearing || renderingNormalizedNotes) {return;}
    setHolderState(holder, "dirty");
    notesPreviewVersion += 1;
    const previewVersion = notesPreviewVersion;
    queueNotesPreview(editor, onNotesChange, () => !destroyed && previewVersion === notesPreviewVersion);
    if (saveTimer) {clearTimeout(saveTimer);}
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
      editor = new EditorJS(buildTaskNotesEditorConfig({
        holder,
        data,
        Header,
        EditorjsList,
        Code,
        task,
        onChecklistTitleChange,
        onReady: () => setHolderState(holder, "ready"),
        onChange: queueSave
      }));
    } catch (error) {
      setHolderState(holder, "error");
      console.warn("Failed to load task notes editor.", error);
    }
  }

  void initEditor();
  const actions = buildMountedTaskNotesEditorActions({
    holder,
    task,
    onSave,
    getEditor: () => editor,
    isDestroyed: () => destroyed,
    clearPendingSaveTimer,
    setClearing: (value) => { clearing = value; }
  });

  function cleanup() {
    const hadPendingSave = Boolean(saveTimer);
    clearPendingSaveTimer();
    if (hadPendingSave) {void flushSave();}
    destroyed = true;
    cleanupHolderEvents();
    editor?.destroy?.();
    editor = null;
  }

  cleanup.getNotesText = actions.getNotesText;
  cleanup.clearNotes = actions.clearNotes;
  return cleanup;
}
