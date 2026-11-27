import { stripCalendarVideoLinkLines } from "./calendar-video-link.js";
import { extractTaskNotesPlainText } from "./tasks/task-notes.js";
import { linkifyTaskNotesText } from "./tasks/task-notes-autolink.js";

function getCalendarDescriptionEditorText(editor) {
  if (editor?.innerText !== undefined) {return editor.innerText;}
  return editor?.value ?? editor?.textContent ?? "";
}

export function getCalendarDescriptionValue(domRefs) {
  const editor = domRefs.calendarCreateDescription;
  return getCalendarDescriptionEditorText(editor);
}

function setCalendarDescriptionEditorValue(editor, value) {
  if (!editor) {return;}
  const text = String(value || "");
  editor.value = text;
  editor.innerHTML = linkifyTaskNotesText(text);
}

function syncCalendarDescriptionEditorValue(editor) {
  if (editor) {editor.value = getCalendarDescriptionEditorText(editor);}
}

function handleCalendarDescriptionInput(event) {
  syncCalendarDescriptionEditorValue(event?.currentTarget || event?.target);
}

function handleCalendarDescriptionBlur(event) {
  const editor = event?.currentTarget || event?.target;
  setCalendarDescriptionEditorValue(editor, getCalendarDescriptionEditorText(editor));
}

function handleCalendarDescriptionClick(event) {
  const link = event?.target?.closest?.("a[href]");
  if (!link) {return;}
  event.preventDefault?.();
  window.open?.(link.href, "_blank", "noopener,noreferrer");
}

export function clearCalendarDescriptionInput(domRefs) {
  setCalendarDescriptionEditorValue(domRefs.calendarCreateDescription, "");
}

export function fillCalendarDescriptionInput(domRefs, event) {
  setCalendarDescriptionEditorValue(
    domRefs.calendarCreateDescription,
    stripCalendarVideoLinkLines(extractTaskNotesPlainText(event?.description || ""))
  );
}

export function setupCalendarDescriptionLinks(domRefs) {
  const editor = domRefs.calendarCreateDescription;
  if (!editor) {return () => {};}
  editor.addEventListener("input", handleCalendarDescriptionInput);
  editor.addEventListener("blur", handleCalendarDescriptionBlur);
  editor.addEventListener("click", handleCalendarDescriptionClick);
  return () => {
    editor.removeEventListener("input", handleCalendarDescriptionInput);
    editor.removeEventListener("blur", handleCalendarDescriptionBlur);
    editor.removeEventListener("click", handleCalendarDescriptionClick);
  };
}
