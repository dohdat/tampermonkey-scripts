import { TASK_NOTES_ATTACHMENT_BLOCK_TYPE, TASK_NOTES_ATTACHMENT_ID_PREFIX } from "../../core/constants.js";
import { normalizeTaskNotesAttachment, parseTaskNotesEditorJsData } from "./task-notes-editorjs-data.js";

export function isTaskNotesAttachmentId(id) {
  return typeof id === "string" && id.startsWith(TASK_NOTES_ATTACHMENT_ID_PREFIX);
}

export function getTaskNotesAttachmentRefs(notes) {
  const refs = new Map();
  for (const block of parseTaskNotesEditorJsData(notes)?.blocks ?? []) {
    if (block?.type !== TASK_NOTES_ATTACHMENT_BLOCK_TYPE) {continue;}
    const ref = normalizeTaskNotesAttachment(block.data);
    if (ref && !refs.has(ref.id)) {refs.set(ref.id, ref);}
  }
  return [...refs.values()];
}
