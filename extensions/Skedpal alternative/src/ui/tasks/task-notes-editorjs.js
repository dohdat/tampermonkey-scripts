import {
  buildTaskNotesEditorJsDataFromHtml,
  extractTaskNotesEditorJsText,
  normalizeTaskNotesEditorJsData,
  serializeTaskNotesEditorJsData
} from "./task-notes-editorjs-data.js";
import { setupTaskNotesChecklistSelection } from "./task-notes-checklist-selection.js";
import { setupTaskNotesBulkConversion } from "./task-notes-bulk-conversion.js";
import {
  TASK_NOTES_BLOCK_SELECTION_START_SELECTOR,
  TASK_NOTES_CHECKLIST_STYLE,
  TASK_NOTES_DEFAULT_HEADER_LEVEL,
  TASK_NOTES_LIST_STYLE_ATTRIBUTE,
  TASK_NOTES_PLACEHOLDER
} from "./task-notes-constants.js";
import { fixTaskNotesGrammar } from "./task-notes-grammar.js";
import { isGrammarFixEnabled } from "./task-grammar-feature.js";
import {
  closeIconSvg,
  grammarSuccessIconSvg,
  TASK_CHECKLIST_TITLE_CONTROL_LABEL,
  TASK_NOTES_CHECKLIST_SELECTION,
  TASK_NOTES_CHECKLIST_TOGGLE_SELECTOR
} from "../constants.js";

const TASK_NOTES_EDITOR_SAVE_DELAY_MS = 650;
const TASK_NOTES_MIN_HEADER_LEVEL = 1;
const TASK_NOTES_MAX_HEADER_LEVEL = 3;
const TASK_NOTES_MAX_LIST_LEVEL = 3;
const TASK_NOTES_LIST_COUNTER_TYPES = Object.freeze(["numeric"]);
const TASK_NOTES_INLINE_TOOLBAR = Object.freeze(["link", "bold", "italic", "underline", "strikethrough"]);
const TASK_NOTES_HIDDEN_LIST_SETTING_LABELS = new Set([
  "Start with",
  "Counter type",
  "Unordered",
  "Ordered",
  "Checklist"
]);
// Editor.js ends rectangle selection with a mouseup listener on document.body.
const TASK_NOTES_CONTAINED_EVENT_TYPES = Object.freeze([
  "pointerdown",
  "mousedown",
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

function findInlineDecoration(node, selector) {
  const element = getElementFromNode(node);
  if (!element || typeof element.closest !== "function") {return null;}
  return element.closest(selector);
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

class InlineDecorationTool {
  constructor({ api } = {}) {
    this.api = api;
    this.button = null;
    this.decorationElement = null;
  }

  static get isInline() {
    return true;
  }

  static get title() {
    return this.format.title;
  }

  static get sanitize() {
    return this.format.sanitize;
  }

  render() {
    const button = document.createElement("button");
    button.type = "button";
    button.classList.add(this.api?.styles?.inlineToolButton ?? "ce-inline-tool");
    const { id, title, symbol } = this.constructor.format;
    button.setAttribute("aria-label", title);
    button.setAttribute("title", title);
    button.setAttribute("data-test-skedpal", `task-notes-${id}-tool`);
    button.innerHTML = `<span data-test-skedpal="task-notes-${id}-icon" aria-hidden="true">${symbol}</span>`;
    this.button = button;
    return button;
  }

  surround(range) {
    if (!range || range.collapsed) {return;}
    const element = this.decorationElement
      ?? findInlineDecoration(range.commonAncestorContainer, this.constructor.format.selector);
    if (element) {
      this.unwrap(element);
      return;
    }
    this.wrap(range);
  }

  checkState(selection) {
    this.decorationElement = findInlineDecoration(selection?.anchorNode, this.constructor.format.selector);
    const isActive = Boolean(this.decorationElement);
    this.button?.classList.toggle(
      this.api?.styles?.inlineToolButtonActive ?? "ce-inline-tool--active",
      isActive
    );
    return isActive;
  }

  wrap(range) {
    if (typeof document === "undefined") {return;}
    const selectedContent = range.extractContents();
    const element = document.createElement(this.constructor.format.tag);
    element.appendChild(selectedContent);
    range.insertNode(element);
    selectElementContents(element);
  }

  unwrap(element) {
    const parent = element?.parentNode;
    if (!parent) {return;}
    const movedNodes = [];
    while (element.firstChild) {
      const child = element.firstChild;
      movedNodes.push(child);
      parent.insertBefore(child, element);
    }
    parent.removeChild(element);
    selectNodes(movedNodes[0], movedNodes[movedNodes.length - 1]);
    this.decorationElement = null;
  }
}

class UnderlineInlineTool extends InlineDecorationTool {
  static format = { id: "underline", title: "Underline", symbol: "U", tag: "u", selector: "u", sanitize: { u: {} } };
}

class StrikethroughInlineTool extends InlineDecorationTool {
  static format = { id: "strikethrough", title: "Strikethrough", symbol: "S", tag: "s", selector: "s,strike,del", sanitize: { s: {}, strike: {}, del: {} } };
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

class TaskNotesDeleteTune {
  static isTune = true;

  constructor({ api, config }) {
    this.api = api;
    this.onBlockDelete = config.onBlockDelete;
  }

  render() {
    return {
      name: "delete",
      title: this.api.i18n.t("Delete"),
      icon: closeIconSvg.replace("<svg ", '<svg data-test-skedpal="task-notes-delete-block-icon" '),
      closeOnActivate: true,
      onActivate: () => {
        const { blocks } = this.api;
        if (blocks.getBlocksCount() === 1) {
          const { type, data } = buildEmptyChecklistBlock();
          blocks.insert(type, data, undefined, 0, true, true);
        } else {
          blocks.delete();
        }
        this.onBlockDelete();
      }
    };
  }
}

function buildEmptyChecklistBlock() {
  return {
    type: "list",
    data: {
      style: TASK_NOTES_CHECKLIST_STYLE,
      meta: {},
      items: [{ content: "", meta: { checked: false }, items: [] }]
    }
  };
}

function withDefaultNotesBlock(data) {
  return data.blocks.length ? data : { ...data, blocks: [buildEmptyChecklistBlock()] };
}

function decorateNotesListPlaceholder(list) {
  const input = list.querySelector(TASK_NOTES_CHECKLIST_SELECTION.contentSelector);
  input?.setAttribute("data-test-skedpal", "task-notes-checklist-input");
  input?.setAttribute("data-notes-placeholder", TASK_NOTES_PLACEHOLDER);
}

function decorateNotesListToolbox(entries) {
  return entries.map((entry) => ({
    ...entry,
    icon: entry.icon.replace("<svg", `<svg data-test-skedpal="task-notes-list-toolbox-icon" ${TASK_NOTES_LIST_STYLE_ATTRIBUTE}="${entry.data.style}"`)
  }));
}

function buildEditorJsTools(Header, EditorjsList, Code, task, onChecklistTitleChange, onBlockDelete) {
  class TaskNotesHeaderTool extends Header {
    setLevel(level) {
      super.setLevel(level);
      // Let Editor.js close the settings menu and refresh its editable element before measuring.
      queueMicrotask(() => {
        if (this.render().isConnected) {this.api.toolbar.open();}
      });
    }
  }

  function buildChecklistTitleSetting() {
    return {
      label: task?.checklistTitleEnabled ? "Shown in title" : TASK_CHECKLIST_TITLE_CONTROL_LABEL,
      icon: grammarSuccessIconSvg.replace("<svg ", '<svg data-test-skedpal="task-notes-checklist-title-icon" '),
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
    static get toolbox() {return decorateNotesListToolbox(super.toolbox);}

    render() {
      const list = super.render();
      if (this.listStyle === TASK_NOTES_CHECKLIST_STYLE) {decorateNotesListPlaceholder(list);}
      return list;
    }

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
    delete: { class: TaskNotesDeleteTune, config: { onBlockDelete } },
    header: {
      class: TaskNotesHeaderTool,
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
    underline: {
      class: UnderlineInlineTool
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

function isTaskNotesChecklistToggle(event) {
  const target = getElementFromNode(event?.target);
  return Boolean(target?.closest?.(TASK_NOTES_CHECKLIST_TOGGLE_SELECTOR));
}

function setupHolderEventContainment(holder, onChecklistToggle) {
  if (typeof holder.addEventListener !== "function" || typeof holder.removeEventListener !== "function") {
    return () => {};
  }
  function handleTaskNotesEvent(event) {
    // Editor.js starts cross-block selection with a document mousedown listener.
    if (event?.type === "mousedown" && event.target?.closest?.(TASK_NOTES_BLOCK_SELECTION_START_SELECTOR)) {return;}
    if (event?.type === "click" && isTaskNotesChecklistToggle(event)) {
      onChecklistToggle?.();
    }
    stopNotesEditorEventPropagation(event);
  }
  TASK_NOTES_CONTAINED_EVENT_TYPES.forEach((eventType) => {
    holder.addEventListener(eventType, handleTaskNotesEvent);
  });
  return () => {
    TASK_NOTES_CONTAINED_EVENT_TYPES.forEach((eventType) => {
      holder.removeEventListener(eventType, handleTaskNotesEvent);
    });
  };
}

async function saveEditorNotes(editor, task, onSave, isCurrent) {
  const data = await editor.save();
  if (!isCurrent()) {return null;}
  const normalizedData = normalizeTaskNotesEditorJsData(data);
  const rawNormalizedData = normalizeTaskNotesEditorJsData(data, { linkifyInline: false });
  const shouldRenderNormalized = JSON.stringify(rawNormalizedData.blocks) !== JSON.stringify(normalizedData.blocks);
  const serialized = serializeTaskNotesEditorJsData(normalizedData);
  await onSave(serialized);
  if (!isCurrent()) {return null;}
  task.notes = serialized;
  return { normalizedData, serialized, shouldRenderNormalized };
}

async function flushEditorNotesSave({
  editor,
  task,
  onSave,
  isCurrent,
  holder,
  isDestroyed,
  setRenderingNormalized
}) {
  if (!editor) {return;}
  try {
    const result = await saveEditorNotes(editor, task, onSave, isCurrent);
    if (!result) {return;}
    const { normalizedData, serialized, shouldRenderNormalized } = result;
    if (shouldRenderNormalized && typeof editor.render === "function" && !isDestroyed()) {
      setRenderingNormalized(true); await editor.render(normalizedData); setRenderingNormalized(false);
    }
    holder.dataset.notesEmpty = serialized ? "false" : "true";
    setHolderState(holder, "saved");
  } catch (error) {
    setRenderingNormalized(false);
    setHolderState(holder, "error");
    console.warn("Failed to save task notes.", error);
  }
}

function createNotesSaveQueue(flushSave) {
  let saveQueue = null;
  function enqueueSave(editor, saveVersion) {
    const queuedSave = (saveQueue || Promise.resolve()).then(async () => {
      try {
        await flushSave(editor, saveVersion);
      } finally {
        if (saveQueue === queuedSave) {saveQueue = null;}
      }
    });
    saveQueue = queuedSave;
    return queuedSave;
  }
  return { enqueueSave, getQueuedSave: () => saveQueue };
}

function buildMountedTaskNotesEditorActions({
  holder,
  task,
  onSave,
  getEditor,
  isDestroyed,
  clearPendingSaveTimer,
  getQueuedSave,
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
      await getQueuedSave();
      if (editor && !isDestroyed()) {
        await editor.render(withDefaultNotesBlock({ time: Date.now(), blocks: [] }));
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
  onBlockDelete,
  onReady,
  onChange
}) {
  return {
    holder,
    autofocus: false,
    placeholder: data.blocks.length ? "" : TASK_NOTES_PLACEHOLDER,
    data: withDefaultNotesBlock(data),
    i18n: {
      messages: {
        ui: { popover: { Filter: "Find an action" } },
        blockTunes: { delete: { Delete: "Delete block" } }
      }
    },
    inlineToolbar: TASK_NOTES_INLINE_TOOLBAR,
    tools: buildEditorJsTools(Header, EditorjsList, Code, task, onChecklistTitleChange, onBlockDelete),
    tunes: ["moveUp", "moveDown", "delete"],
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

function destroyTaskNotesEditor(editor, queuedSave = null) {
  if (editor && queuedSave) {return queuedSave.then(() => destroyTaskNotesEditor(editor));}
  if (typeof editor?.destroy === "function") {
    editor.destroy();
  } else if (editor?.isReady) {
    // Editor.js exposes destroy only once its public API is ready.
    void editor.isReady
      .then(() => editor.destroy?.())
      .catch((error) => console.warn("Failed to tear down task notes editor.", error));
  }
  return undefined;
}

function setupTaskNotesInteractions(holder, getEditor, onChecklistToggle) {
  const cleanupHolderEvents = setupHolderEventContainment(holder, onChecklistToggle);
  const cleanupChecklistSelection = setupTaskNotesChecklistSelection(holder, () => getEditor()?.toolbar?.close());
  const cleanupBulkConversion = setupTaskNotesBulkConversion(holder, getEditor);
  return () => {
    cleanupBulkConversion();
    cleanupChecklistSelection();
    cleanupHolderEvents();
  };
}

export function mountTaskNotesEditorJs(options) {
  return mountTaskNotesEditorJsWithLoader(options, loadEditorJsModules);
}

export function mountTaskNotesEditorJsWithLoader({ holder, task, initialHtml, onNotesChange, onSave, onChecklistTitleChange }, loadModules = loadEditorJsModules) {
  if (typeof Element === "undefined" || !(holder instanceof Element)) {setHolderState(holder, "ready"); return () => {};}
  let editor = null, saveTimer = null, destroyed = false, clearing = false, renderingNormalizedNotes = false, shouldFlushNextChange = false, notesPreviewVersion = 0;
  const cleanupInteractions = setupTaskNotesInteractions(holder, () => editor, () => { shouldFlushNextChange = true; });
  function clearPendingSaveTimer() {
    if (!saveTimer) {return;}
    clearTimeout(saveTimer); saveTimer = null;
  }
  const { enqueueSave, getQueuedSave } = createNotesSaveQueue((editorToSave, saveVersion) => flushEditorNotesSave({
    editor: editorToSave, task, onSave, isCurrent: () => saveVersion === notesPreviewVersion,
    holder, isDestroyed: () => destroyed,
    setRenderingNormalized: (value) => { renderingNormalizedNotes = value; }
  }));
  function queueSave(immediate = false) {
    if (destroyed || clearing || renderingNormalizedNotes) {return;}
    const saveImmediately = immediate || shouldFlushNextChange;
    shouldFlushNextChange = false;
    setHolderState(holder, "dirty");
    const previewVersion = ++notesPreviewVersion;
    queueNotesPreview(editor, onNotesChange, () => !destroyed && previewVersion === notesPreviewVersion);
    clearPendingSaveTimer();
    if (saveImmediately) {
      void enqueueSave(editor, previewVersion);
      return;
    }
    saveTimer = setTimeout(() => {
      saveTimer = null;
      void enqueueSave(editor, previewVersion);
    }, TASK_NOTES_EDITOR_SAVE_DELAY_MS);
  }
  void (async function initEditor() {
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
        // Editor.js batches change callbacks, so start saving here while the deletion is fresh.
        onBlockDelete: () => queueSave(true),
        onReady: () => !destroyed && setHolderState(holder, "ready"),
        onChange: () => queueSave()
      }));
    } catch (error) {
      setHolderState(holder, "error");
      console.warn("Failed to load task notes editor.", error);
    }
  })();
  const actions = buildMountedTaskNotesEditorActions({
    holder,
    task,
    onSave,
    getEditor: () => editor,
    isDestroyed: () => destroyed,
    clearPendingSaveTimer,
    getQueuedSave,
    setClearing: (value) => { clearing = value; }
  });
  function cleanup() {
    if (saveTimer) {void enqueueSave(editor, notesPreviewVersion);}
    clearPendingSaveTimer();
    destroyed = true;
    cleanupInteractions();
    const editorToDestroy = editor;
    editor = null;
    return destroyTaskNotesEditor(editorToDestroy, getQueuedSave());
  }
  cleanup.flushPendingChanges = async function flushPendingChanges() { clearPendingSaveTimer(); await enqueueSave(editor, notesPreviewVersion); };
  return Object.assign(cleanup, actions, {
    fixGrammar: () => fixTaskNotesGrammar({
      holder,
      canApply: () => Boolean(editor?.save) && !destroyed && !clearing && !renderingNormalizedNotes && isGrammarFixEnabled(),
      onApply: () => queueSave(true)
    })
  });
}
