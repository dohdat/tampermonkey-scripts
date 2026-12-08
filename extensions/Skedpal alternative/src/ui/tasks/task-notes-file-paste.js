import { TASK_NOTES_ATTACHMENT_BLOCK_TYPE } from "../../core/constants.js";
import { state } from "../state/page-state.js";
import { updateTaskNotesDraft } from "./task-detail-updates.js";
import { saveTaskNotesAttachmentFiles } from "./task-notes-attachments.js";
import { getTaskNotesEditorInitialValue } from "./task-notes-content.js";
import { buildTaskNotesEditorJsDataFromHtml, serializeTaskNotesEditorJsData } from "./task-notes-editorjs-data.js";

const pendingPastes = new Map();

async function pasteFilesIntoTaskNotes(taskId, files) {
  const attachments = await saveTaskNotesAttachmentFiles(files);
  const openNotes = state.taskDetailCleanup.get(taskId);
  if (openNotes && await openNotes.appendNotesAttachmentBlocks?.(attachments)) {return;}

  const task = state.tasksCache.find((record) => record.id === taskId);
  if (!task) {throw new Error("Selected task is unavailable");}
  const notes = buildTaskNotesEditorJsDataFromHtml(getTaskNotesEditorInitialValue(task.notes), { editableMarkup: true });
  notes.blocks.push(...attachments.map((data) => ({ type: TASK_NOTES_ATTACHMENT_BLOCK_TYPE, data })));
  await updateTaskNotesDraft(task, serializeTaskNotesEditorJsData(notes));
}

export function appendPastedTaskNotesFiles(taskId, files) {
  const previous = pendingPastes.get(taskId);
  const paste = (previous ? previous.catch(() => {}) : Promise.resolve())
    .then(() => pasteFilesIntoTaskNotes(taskId, files));
  pendingPastes.set(taskId, paste);
  return paste.finally(() => {
    if (pendingPastes.get(taskId) === paste) {pendingPastes.delete(taskId);}
  });
}
