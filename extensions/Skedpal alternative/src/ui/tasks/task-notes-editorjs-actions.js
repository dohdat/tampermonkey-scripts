import {
  extractTaskNotesEditorJsText,
  normalizeTaskNotesEditorJsData,
  serializeTaskNotesEditorJsData
} from "./task-notes-editorjs-data.js";
import { TASK_NOTES_CHECKLIST_STYLE } from "./task-notes-constants.js";
import { removeNotesDeletionSelection } from "./task-notes-bulk-deletion.js";
import { TASK_NOTES_ATTACHMENT_BLOCK_TYPE } from "../../core/constants.js";

export function buildEmptyChecklistBlock() {
  return {
    type: "list",
    data: {
      style: TASK_NOTES_CHECKLIST_STYLE,
      meta: {},
      items: [{ content: "", meta: { checked: false }, items: [] }]
    }
  };
}

export function withDefaultNotesBlock(data) {
  const { blocks } = data;
  if (!blocks.length) {return { ...data, blocks: [buildEmptyChecklistBlock()] };}
  if (blocks[blocks.length - 1]?.type === TASK_NOTES_ATTACHMENT_BLOCK_TYPE) {
    return { ...data, blocks: [...blocks, { type: "paragraph", data: { text: "" } }] };
  }
  return data;
}

export function ensureNotesAttachmentContinuation(blocks) {
  const count = blocks.getBlocksCount();
  if (count && blocks.getBlockByIndex(count - 1)?.name === TASK_NOTES_ATTACHMENT_BLOCK_TYPE) {
    blocks.insert("paragraph", {}, undefined, count, false);
  }
}

export function setHolderState(holder, state) {
  if (!holder) {return;}
  holder.dataset.editorState = state;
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

export async function flushEditorNotesSave({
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
      setRenderingNormalized(true); await editor.render(withDefaultNotesBlock(normalizedData)); setRenderingNormalized(false);
    }
    holder.dataset.notesEmpty = serialized ? "false" : "true";
    setHolderState(holder, "saved");
  } catch (error) {
    setRenderingNormalized(false);
    setHolderState(holder, "error");
    console.warn("Failed to save task notes.", error);
  }
}

export function createNotesSaveQueue(flushSave) {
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

async function readMountedNotesValue({ getEditor, isDestroyed, task }, pending) {
  await pending;
  const editor = getEditor();
  if (!editor || isDestroyed()) {return task?.notes || "";}
  await editor.isReady;
  return serializeTaskNotesEditorJsData(await editor.save());
}

export function buildMountedTaskNotesEditorActions({
  holder,
  keyboardScope,
  task,
  onSave,
  history,
  getEditor,
  isDestroyed,
  clearPendingSaveTimer,
  getQueuedSave,
  setClearing,
  clearSelection
}) {
  let pending = null;

  const getNotesValue = () => readMountedNotesValue({ getEditor, isDestroyed, task }, pending);
  const getNotesText = async () => extractTaskNotesEditorJsText(await getNotesValue());

  function runMutation(mutate, errorMessage) {
    const editor = getEditor();
    setClearing(true);
    const operation = (pending || Promise.resolve()).then(async () => {
      await mutate(editor);
    }).catch((error) => {
      setHolderState(holder, "error");
      console.warn(errorMessage, error);
    }).finally(() => {
      if (pending !== operation) {return;}
      pending = null;
      setClearing(false);
    });
    pending = operation;
    return operation;
  }

  async function renderAndSave(editor, data, focus) {
    clearPendingSaveTimer();
    await getQueuedSave();
    const rendered = withDefaultNotesBlock(data);
    const document = holder.ownerDocument;
    const restoreFocus = focus && keyboardScope.contains(document?.activeElement);
    if (editor && !isDestroyed()) {
      clearSelection();
      editor.inlineToolbar?.close();
      if (restoreFocus) {holder.focus({ preventScroll: true });}
      await editor.render(rendered);
    }
    if (restoreFocus && !isDestroyed() && holder === document.activeElement) {
      editor?.caret.setToBlock(Math.min(focus.index, rendered.blocks.length - 1), focus.position);
    }
    const serialized = serializeTaskNotesEditorJsData(data);
    await onSave(serialized);
    task.notes = serialized;
    holder.dataset.notesEmpty = serialized ? "false" : "true";
    setHolderState(holder, "saved");
  }

  function deleteNotes(selection, { focus = false } = {}) {
    return runMutation(async (editor) => {
      const current = await editor?.save?.();
      if (selection && !current?.blocks) {return;}
      const index = selection ? current.blocks.findIndex((block) => selection.has(block.id)) : 0;
      if (index < 0) {return;}
      await history.record(current);
      const remaining = selection ? removeNotesDeletionSelection(current, selection) : { blocks: [] };
      const data = withDefaultNotesBlock(remaining);
      await renderAndSave(editor, data, focus ? { index, position: "start" } : null);
      await history.record(data);
    }, "Failed to delete task notes.");
  }

  const clearNotes = (options) => deleteNotes(null, options);

  function stepHistory(redo) {
    return runMutation(async (editor) => {
      if (!editor?.save) {return;}
      const index = Math.max(0, editor.blocks?.getCurrentBlockIndex() ?? 0);
      await history.step(editor.save(), redo, (data) => renderAndSave(editor, data, { index, position: "end" }));
    }, "Failed to restore task notes.");
  }

  return { clearNotes, deleteNotes, getNotesText, getNotesValue, stepHistory, getPendingMutation: () => pending };
}

export function queueNotesPreview(snapshot, onNotesChange, isCurrentPreview) {
  if (typeof onNotesChange !== "function") {return;}
  void snapshot.then((data) => {
    if (!isCurrentPreview()) {return;}
    onNotesChange(serializeTaskNotesEditorJsData(normalizeTaskNotesEditorJsData(data)));
  }).catch((error) => {
    console.warn("Failed to preview task notes.", error);
  });
}
