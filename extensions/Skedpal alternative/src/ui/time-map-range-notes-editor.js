import { ENTER_KEY, ESC_KEY } from "./constants.js";
import { buildTaskNotesEditorHolder, mountTaskNotesControls } from "./tasks/task-card-details.js";
import { renderTaskNotesHtml } from "./tasks/task-notes-content.js";
import { mountTaskNotesEditorJs } from "./tasks/task-notes-editorjs.js";
import { buildTaskNotesEditorJsDataFromHtml, serializeTaskNotesEditorJsData } from "./tasks/task-notes-editorjs-data.js";
import { isTaskNotesEditorHandlingEscape } from "./tasks/task-notes-focus.js";

const pendingNotesByBlock = new WeakMap();

function normalizeEditorHtml(html) {
  const data = buildTaskNotesEditorJsDataFromHtml(html, { editableMarkup: true });
  return renderTaskNotesHtml(serializeTaskNotesEditorJsData(data));
}

function mountBrowserEditor(options) {
  if (!options.holder.ownerDocument?.defaultView) {return null;}
  return mountTaskNotesEditorJs(options);
}

function closeRangeNotes(block, closing) {
  if (!closing?.editor) {return undefined;}
  if (closing.holder.dataset.editorState === "loading") {
    closing.editor();
    return undefined;
  }
  // Editor.js batches change events. Read the latest snapshot before destroying it.
  const snapshot = closing.editor.getNotesValue().then(closing.commit).finally(closing.editor).catch((error) => {
    console.warn("Failed to save TimeMap range notes.", error);
  });
  pendingNotesByBlock.set(block, snapshot);
  void snapshot.then(() => pendingNotesByBlock.delete(block));
  return snapshot;
}

function buildRangeNotesField() {
  const field = document.createElement("div");
  field.className = "timemap-block-time-editor__link-field timemap-block-time-editor__notes-field";
  field.setAttribute("data-test-skedpal", "timemap-block-time-editor-notes-field");

  const header = document.createElement("div");
  header.className = "timemap-block-time-editor__link-header";
  header.setAttribute("data-test-skedpal", "timemap-block-time-editor-notes-header");
  const label = document.createElement("span");
  label.id = "timemap-block-time-editor-notes-label";
  label.textContent = "Notes when scheduled here";
  label.setAttribute("data-test-skedpal", label.id);

  const body = document.createElement("div");
  body.className = "calendar-event-modal__detail-value--notes-editor";
  body.setAttribute("role", "group");
  body.setAttribute("aria-labelledby", label.id);
  body.setAttribute("data-test-skedpal", "timemap-block-time-editor-notes-body");
  header.appendChild(label);
  field.appendChild(header);
  field.appendChild(body);
  return { body, field };
}

export function createTimeMapRangeNotesEditor(block, { baseTaskNotes, baseTaskTitle, titleTarget } = {}, mountEditor = mountBrowserEditor) {
  const baseHtml = renderTaskNotesHtml(baseTaskNotes);
  const normalizedBase = normalizeEditorHtml(baseHtml);
  const { body, field } = buildRangeNotesField();
  let active = null;
  let closed = false;

  function updateOverride(html, originalOverride, originalHtml) {
    if (html === originalHtml && originalOverride !== undefined) {
      block.dataset.notesOverride = originalOverride;
    } else if (html === normalizedBase || html === originalHtml) {
      delete block.dataset.notesOverride;
    } else {
      block.dataset.notesOverride = html;
    }
  }

  function bubbleEditorKeydown(event) {
    if (event.key === ESC_KEY) {return !isTaskNotesEditorHandlingEscape(body, event.target);}
    return event.key === ENTER_KEY && (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey;
  }

  function mountNotes() {
    if (closed) {return;}
    const originalOverride = block.dataset.notesOverride;
    const initialHtml = originalOverride === undefined ? baseHtml : renderTaskNotesHtml(originalOverride);
    const originalHtml = normalizeEditorHtml(initialHtml);
    const holder = buildTaskNotesEditorHolder({ notesEmpty: !originalHtml });
    holder.classList.add("calendar-event-modal__notes-editor");
    body.appendChild(holder);
    const task = { notes: originalOverride ?? baseTaskNotes, title: block.dataset.titleOverride || baseTaskTitle };
    function commit(notes) {
      const html = renderTaskNotesHtml(notes);
      holder.dataset.notesEmpty = String(!html);
      updateOverride(html, originalOverride, originalHtml);
    }
    function preview(notes) {
      if (!closed && active?.holder === holder) {commit(notes);}
    }
    const editor = mountEditor({
      holder, keyboardScope: body, task,
      initialHtml, onNotesChange: preview, onSave: preview, bubbleEditorKeydown
    });
    const cleanupControls = editor && mountTaskNotesControls(body, {
      task, editorActions: editor, titleTarget, expandButtonTestId: "timemap-block-time-editor-notes-expand"
    });
    active = { holder, editor, commit, cleanupControls };
  }

  const pending = pendingNotesByBlock.get(block);
  if (pending) {
    void pending.then(mountNotes);
  } else {
    mountNotes();
  }
  return {
    node: field,
    cleanup() {
      closed = true;
      const closing = active;
      active = null;
      closing?.cleanupControls?.();
      return closeRangeNotes(block, closing);
    }
  };
}
