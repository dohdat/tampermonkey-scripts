import { buildTaskNotesEditorJsDataFromHtml } from "./task-notes-editorjs-data.js";
import {
  buildEmptyChecklistBlock,
  buildMountedTaskNotesEditorActions,
  createNotesSaveQueue,
  ensureNotesAttachmentContinuation,
  flushEditorNotesSave,
  queueNotesPreview,
  setHolderState,
  withDefaultNotesBlock
} from "./task-notes-editorjs-actions.js";
import { setupTaskNotesChecklistSelection } from "./task-notes-checklist-selection.js";
import { setupTaskNotesChecklistNavigation, setupTaskNotesChecklistReorder } from "./task-notes-checklist-keyboard.js";
import { extendTaskNotesChecklistRenderer } from "./task-notes-checklist-status.js";
import { setupTaskNotesBulkConversion } from "./task-notes-bulk-conversion.js";
import { setupTaskNotesContextMenu } from "./task-notes-context-menu.js";
import { TaskNotesDuplicateTune } from "./task-notes-duplicate.js";
import { createTaskNotesHistory, setupTaskNotesHistoryShortcuts } from "./task-notes-history.js";
import { ClearFormattingInlineTool, setupTaskNotesInlineControls, StrikethroughInlineTool, UnderlineInlineTool } from "./task-notes-inline-controls.js";
import { TaskNotesCalloutTool, TaskNotesQuoteTool } from "./task-notes-text-block.js";
import {
  createTaskNotesAttachmentSession, setupTaskNotesAttachmentInput, TaskNotesAttachmentTool
} from "./task-notes-attachments.js";
import { TASK_NOTES_ATTACHMENT_BLOCK_TYPE } from "../../core/constants.js";
import {
  TASK_NOTES_BLOCK_SELECTION_START_SELECTOR,
  TASK_NOTES_CHECKLIST_STYLE,
  TASK_NOTES_DEFAULT_HEADER_LEVEL,
  TASK_NOTES_DUPLICATE_ACTION,
  TASK_NOTES_HEADER_LEVELS,
  TASK_NOTES_HEADER_LEVEL_ATTRIBUTE,
  TASK_NOTES_LIST_STYLE_ATTRIBUTE,
  TASK_NOTES_PLACEHOLDER
} from "./task-notes-constants.js";
import { fixTaskNotesGrammar } from "./task-notes-grammar.js";
import { isTaskChecklistTitleEnabled } from "./task-checklist-title.js";
import { isGrammarFixEnabled } from "./task-grammar-feature.js";
import {
  closeIconSvg,
  grammarSuccessIconSvg,
  TASK_CHECKLIST_TITLE_CONTROL_LABEL,
  TASK_NOTES_CHECKLIST_SELECTION,
  TASK_NOTES_CHECKLIST_TOGGLE_SELECTOR
} from "../constants.js";

const TASK_NOTES_EDITOR_SAVE_DELAY_MS = 650;
const TASK_NOTES_MAX_LIST_LEVEL = 3;
const TASK_NOTES_LIST_COUNTER_TYPES = Object.freeze(["numeric"]);
const TASK_NOTES_INLINE_TOOLBAR = Object.freeze(["link", "bold", "italic", "underline", "strikethrough", "clear-formatting"]);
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
function getElementFromNode(node) {
  if (!node) {return null;}
  if (node.nodeType === 1) {return node;}
  return node.parentElement ?? null;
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

function createTaskNotesHeaderTool(Header) {
  return class TaskNotesHeaderTool extends Header {
    static get toolbox() {
      const { icon } = super.toolbox;
      return TASK_NOTES_HEADER_LEVELS.map((level) => ({
        title: `Heading ${level}`,
        data: { level },
        icon: icon.replace("<svg", `<svg data-test-skedpal="task-notes-heading-icon" ${TASK_NOTES_HEADER_LEVEL_ATTRIBUTE}="${level}"`)
      }));
    }

    setLevel(level) {
      super.setLevel(level);
      // Let Editor.js close the settings menu and refresh its editable element before measuring.
      queueMicrotask(() => {
        if (this.render().isConnected) {this.api.toolbar.open();}
      });
    }
  };
}

function buildEditorJsTools(Header, EditorjsList, Code, task, { onChecklistTitleChange, onBlockMutation, onBeforeInlineFormat, attachments }) {
  function buildChecklistTitleSetting() {
    return {
      label: isTaskChecklistTitleEnabled(task) ? "Shown in title" : TASK_CHECKLIST_TITLE_CONTROL_LABEL,
      icon: grammarSuccessIconSvg.replace("<svg ", '<svg data-test-skedpal="task-notes-checklist-title-icon" '),
      name: "task-notes-checklist-title",
      isActive: () => isTaskChecklistTitleEnabled(task),
      toggle: true,
      closeOnActivate: false,
      onActivate: async () => {
        const enabled = !isTaskChecklistTitleEnabled(task);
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

    changeTabulatorByStyle() {
      super.changeTabulatorByStyle();
      if (this.listStyle === TASK_NOTES_CHECKLIST_STYLE) {
        extendTaskNotesChecklistRenderer(this.list.renderer);
      }
    }

    render() {
      const list = super.render();
      if (this.listStyle === TASK_NOTES_CHECKLIST_STYLE) {decorateNotesListPlaceholder(list);}
      return list;
    }

    renderSettings() {
      // The list tool adds a divider for its numbering controls, which Notes hides.
      const settings = super.renderSettings().filter((setting) =>
        setting?.type !== "separator" && !TASK_NOTES_HIDDEN_LIST_SETTING_LABELS.has(setting?.label)
      );
      if (this.listStyle !== "checklist" || typeof onChecklistTitleChange !== "function") {return settings;}
      const moveUpIndex = settings.findIndex((setting) => setting?.label === "Move up");
      settings.splice(moveUpIndex < 0 ? settings.length : moveUpIndex, 0, buildChecklistTitleSetting());
      return settings;
    }
  }

  class TaskNotesCodeTool extends Code {
    static get conversionConfig() {return undefined;}
  }

  return {
    delete: { class: TaskNotesDeleteTune, config: { onBlockDelete: onBlockMutation } },
    [TASK_NOTES_DUPLICATE_ACTION]: { class: TaskNotesDuplicateTune, config: { onBlockDuplicate: onBlockMutation } },
    paragraph: { config: { preserveBlank: true } },
    header: {
      class: createTaskNotesHeaderTool(Header),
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
    code: { class: TaskNotesCodeTool },
    quote: { class: TaskNotesQuoteTool, inlineToolbar: TASK_NOTES_INLINE_TOOLBAR },
    callout: { class: TaskNotesCalloutTool, inlineToolbar: TASK_NOTES_INLINE_TOOLBAR },
    ...(attachments && { [TASK_NOTES_ATTACHMENT_BLOCK_TYPE]: {
      class: TaskNotesAttachmentTool, config: { ...attachments, onBeforeResize: onBeforeInlineFormat, onBlockMutation }
    } }),
    underline: { class: UnderlineInlineTool, config: { onBeforeInlineFormat, onBlockMutation } },
    strikethrough: { class: StrikethroughInlineTool, config: { onBeforeInlineFormat, onBlockMutation } },
    "clear-formatting": { class: ClearFormattingInlineTool, config: { onBeforeInlineFormat, onBlockMutation } }
  };
}

function stopNotesEditorEventPropagation(event) {
  event?.stopPropagation?.();
}

function isTaskNotesChecklistToggle(event) {
  const target = getElementFromNode(event?.target);
  return Boolean(target?.closest?.(TASK_NOTES_CHECKLIST_TOGGLE_SELECTOR));
}

function setupHolderEventContainment(holder, onChecklistToggle, bubbleEditorKeydown) {
  if (typeof holder.addEventListener !== "function" || typeof holder.removeEventListener !== "function") {
    return () => {};
  }
  function handleTaskNotesEvent(event) {
    // Editor.js starts cross-block selection with a document mousedown listener.
    if (event?.type === "mousedown" && event.target?.closest?.(TASK_NOTES_BLOCK_SELECTION_START_SELECTOR)) {return;}
    if (event?.type === "keydown" && bubbleEditorKeydown?.(event)) {return;}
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

function buildTaskNotesEditorConfig({
  holder,
  data,
  Header,
  EditorjsList,
  Code,
  task,
  attachments,
  onChecklistTitleChange,
  onBlockMutation,
  onBeforeInlineFormat,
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
    inlineToolbar: ["convertTo", ...TASK_NOTES_INLINE_TOOLBAR],
    tools: buildEditorJsTools(Header, EditorjsList, Code, task, { onChecklistTitleChange, onBlockMutation, onBeforeInlineFormat, attachments }),
    tunes: [TASK_NOTES_DUPLICATE_ACTION, "moveUp", "moveDown", "delete"],
    onReady,
    onChange
  };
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

function setupTaskNotesInteractions(holder, getEditor, { onChecklistToggle, onBlockMutation, onBeforeInlineFormat, onDelete, bubbleEditorKeydown }) {
  const cleanupHolderEvents = setupHolderEventContainment(holder, onChecklistToggle, bubbleEditorKeydown);
  const cleanupInlineControls = setupTaskNotesInlineControls(holder, getEditor);
  function startChecklistRange() {
    cleanupBulkConversion.clearSelection?.();
    getEditor()?.toolbar?.close();
  }
  const checklistMutation = { before: onBeforeInlineFormat, after: onBlockMutation };
  const cleanupChecklistSelection = setupTaskNotesChecklistSelection(holder, startChecklistRange, checklistMutation);
  const cleanupChecklistReorder = setupTaskNotesChecklistReorder(holder, checklistMutation);
  const cleanupChecklistNavigation = setupTaskNotesChecklistNavigation(holder);
  const cleanupBulkConversion = setupTaskNotesBulkConversion(holder, getEditor, {
    onBlockMutation,
    onDelete: (selection) => {
      cleanupChecklistSelection.clearSelection?.();
      return onDelete(selection);
    }
  });
  const cleanupContextMenu = setupTaskNotesContextMenu(holder, getEditor, {
    bulk: cleanupBulkConversion.contextActions,
    before: onBeforeInlineFormat,
    after: onBlockMutation
  });
  function clearSelection() {
    cleanupBulkConversion.clearSelection?.();
    cleanupChecklistSelection.clearSelection?.();
  }
  function cleanup() {
    cleanupContextMenu();
    cleanupBulkConversion();
    cleanupChecklistNavigation();
    cleanupChecklistReorder();
    cleanupChecklistSelection();
    cleanupInlineControls();
    cleanupHolderEvents();
  }
  return Object.assign(cleanup, { clearSelection });
}

export function mountTaskNotesEditorJs(options) {
  return mountTaskNotesEditorJsWithLoader(options, loadEditorJsModules);
}

async function initTaskNotesEditor(loadModules, { initialHtml, history, isDestroyed, setEditor, ...config }) {
  try {
    const tools = await loadModules();
    if (isDestroyed()) {return;}
    const data = buildTaskNotesEditorJsDataFromHtml(initialHtml, { editableMarkup: true });
    config.attachments?.prepareInitialPreviews(data.blocks);
    void history.record(withDefaultNotesBlock(data));
    setEditor(new tools.EditorJS(buildTaskNotesEditorConfig({
      ...config, data, ...tools,
      onReady: () => !isDestroyed() && setHolderState(config.holder, "ready")
    })));
  } catch (error) {
    setHolderState(config.holder, "error");
    console.warn("Failed to load task notes editor.", error);
  }
}

async function waitForNotesEditor(initialization, getEditor) {
  await initialization;
  await getEditor()?.isReady;
}

async function waitForNotesLayout(initialization, getEditor, attachments) {
  await initialization;
  const editorReady = getEditor()?.isReady;
  const previewsReady = attachments?.getInitialPreviewsReady();
  // Editor.js renders its blocks before finishing its idle initialization.
  await (previewsReady ? Promise.race([previewsReady, editorReady]) : editorReady);
  await attachments?.waitForPreviews();
}

function buildNotesReadiness(initialization, getEditor, attachments) {
  return {
    whenEditorReady: () => waitForNotesEditor(initialization, getEditor),
    whenLayoutReady: () => waitForNotesLayout(initialization, getEditor, attachments)
  };
}

export function mountTaskNotesEditorJsWithLoader({ holder, keyboardScope = holder, task, initialHtml, onNotesChange, onSave, onChecklistTitleChange, bubbleEditorKeydown, enableAttachments = false }, loadModules = loadEditorJsModules) {
  if (typeof Element === "undefined" || !(holder instanceof Element)) {setHolderState(holder, "ready"); return () => {};}
  let editor = null, saveTimer = null, destroyed = false, clearing = false, renderingNormalizedNotes = false, shouldFlushNextChange = false, notesPreviewVersion = 0;
  const history = createTaskNotesHistory();
  const attachments = enableAttachments ? createTaskNotesAttachmentSession() : null;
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
    if (attachments) {ensureNotesAttachmentContinuation(editor.blocks);}
    const saveImmediately = immediate || shouldFlushNextChange;
    shouldFlushNextChange = false;
    setHolderState(holder, "dirty");
    const previewVersion = ++notesPreviewVersion;
    const snapshot = editor.save();
    void history.record(snapshot);
    queueNotesPreview(snapshot, onNotesChange, () => !destroyed && previewVersion === notesPreviewVersion);
    clearPendingSaveTimer();
    if (saveImmediately) {void enqueueSave(editor, previewVersion);} else {
      saveTimer = setTimeout(() => {
        saveTimer = null;
        void enqueueSave(editor, previewVersion);
      }, TASK_NOTES_EDITOR_SAVE_DELAY_MS);
    }
  }
  function recordBeforeFormatting() {void history.record(editor?.save());}
  function onBlockMutation() {queueSave(true);}

  const initialization = initTaskNotesEditor(loadModules, {
    holder, task, initialHtml, history, onChecklistTitleChange, attachments,
    isDestroyed: () => destroyed, setEditor: (instance) => { editor = instance; },
    // Editor.js batches change callbacks, so save menu edits before the editor can close.
    onBlockMutation, onBeforeInlineFormat: recordBeforeFormatting, onChange: () => queueSave()
  });
  const actions = buildMountedTaskNotesEditorActions({
    holder, keyboardScope, task, onSave, history, clearPendingSaveTimer, getQueuedSave,
    getEditor: () => editor, isDestroyed: () => destroyed,
    setClearing: (value) => { clearing = value; },
    clearSelection: () => cleanupInteractions.clearSelection()
  });
  const cleanupHistory = setupTaskNotesHistoryShortcuts(keyboardScope, actions.stepHistory);
  const cleanupInteractions = setupTaskNotesInteractions(holder, () => editor, {
    bubbleEditorKeydown,
    onChecklistToggle: () => { shouldFlushNextChange = true; void history.record(editor?.save()); },
    onBlockMutation, onBeforeInlineFormat: recordBeforeFormatting,
    onDelete: (selection) => actions.deleteNotes(selection, { focus: true })
  });
  const cleanupAttachmentInput = attachments && setupTaskNotesAttachmentInput(holder, {
    getEditor: () => editor, session: attachments,
    initialization, getPendingMutation: actions.getPendingMutation, getQueuedSave, isDestroyed: () => destroyed,
    canInsert: () => Boolean(editor?.blocks) && !destroyed && !clearing && !renderingNormalizedNotes,
    beforeInsert: recordBeforeFormatting, onInsert: onBlockMutation
  });

  function cleanup() {
    if (saveTimer) {void enqueueSave(editor, notesPreviewVersion);}
    clearPendingSaveTimer();
    destroyed = true;
    cleanupHistory();
    cleanupInteractions();
    cleanupAttachmentInput?.();
    const editorToDestroy = editor;
    editor = null;
    return destroyTaskNotesEditor(editorToDestroy, actions.getPendingMutation() ?? getQueuedSave());
  }
  cleanup.flushPendingChanges = async function flushPendingChanges() { clearPendingSaveTimer(); await enqueueSave(editor, notesPreviewVersion); };
  return Object.assign(cleanup, actions, buildNotesReadiness(initialization, () => editor, attachments), {
    appendAttachmentBlocks: cleanupAttachmentInput?.appendAttachmentBlocks,
    fixGrammar: (onTitleSuggestion) => fixTaskNotesGrammar({
      holder, getTitle: () => task.title, onTitleSuggestion,
      canApply: () => Boolean(editor?.save) && !destroyed && !clearing && !renderingNormalizedNotes && isGrammarFixEnabled(),
      onApply: () => queueSave(true)
    })
  });
}
