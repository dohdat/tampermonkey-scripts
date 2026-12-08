import { isVideoMeetingUrl } from "./calendar-external-title.js";
import { stripCalendarVideoLinkLines } from "./calendar-video-link.js";
import { CALENDAR_VIDEO_LINK_DESCRIPTION_PREFIX } from "./constants.js";
import { buildTaskNotesActions, buildTaskNotesEditorHolder } from "./tasks/task-card-details.js";
import { extractTaskNotesPlainText, renderTaskNotesHtml } from "./tasks/task-notes-content.js";
import { buildTaskNotesEditorJsDataFromHtml, serializeTaskNotesEditorJsData } from "./tasks/task-notes-editorjs-data.js";
import { mountTaskNotesEditorJs } from "./tasks/task-notes-editorjs.js";
import { isTaskNotesEditorHandlingEscape, setupTaskNotesFocus } from "./tasks/task-notes-focus.js";
import { TASK_NOTES_BLOCK_CONTENT_SELECTOR, TASK_NOTES_EDITOR_BLOCK_SELECTOR } from "./tasks/task-notes-constants.js";
import { stopWatchingEditorDraft, watchEditorDraft } from "./unsaved-changes.js";

const editors = new WeakMap();
const BLOCK_SELECTOR = "p,h1,h2,h3,ul,ol,pre,blockquote,aside";

function readDescriptionDraft(holder) {
  return Array.from(holder.querySelectorAll(TASK_NOTES_EDITOR_BLOCK_SELECTOR), (block) => {
    const content = block.querySelector(TASK_NOTES_BLOCK_CONTENT_SELECTOR);
    return [content?.tagName, content?.innerHTML, block.querySelector("textarea")?.value];
  });
}

function stripTrailingPlainVideoLink(text) {
  const prefixIndex = text.lastIndexOf(CALENDAR_VIDEO_LINK_DESCRIPTION_PREFIX);
  if (prefixIndex < 0) {return text;}
  const url = text.slice(prefixIndex + CALENDAR_VIDEO_LINK_DESCRIPTION_PREFIX.length).trim();
  if (!/^[^\s<>]+$/.test(url) || !isVideoMeetingUrl(url)) {return text;}
  return text.slice(0, prefixIndex).replace(/(?:<br\s*\/?>|\s)+$/i, "");
}

function isVideoLinkParagraph(node) {
  if (!node.matches?.("p")) {return false;}
  const text = node.textContent.trim();
  const label = text.startsWith(CALENDAR_VIDEO_LINK_DESCRIPTION_PREFIX)
    ? text.slice(CALENDAR_VIDEO_LINK_DESCRIPTION_PREFIX.length).trim()
    : text;
  if (!/\s/.test(label) && isVideoMeetingUrl(label)) {return true;}
  const link = node.querySelector("a[href]");
  return link?.textContent.trim() === label && isVideoMeetingUrl(link.getAttribute("href"));
}

function normalizeCalendarDescriptionBlocks(html) {
  const { body } = new DOMParser().parseFromString(html, "text/html");
  const normalized = body.ownerDocument.createElement("div");
  let paragraph = null;
  for (const node of [...body.childNodes]) {
    if (node.matches?.(BLOCK_SELECTOR)) {
      if (!isVideoLinkParagraph(node)) {normalized.appendChild(node);}
      paragraph = null;
      continue;
    }
    if (!paragraph) {
      paragraph = body.ownerDocument.createElement("p");
      normalized.appendChild(paragraph);
    }
    paragraph.appendChild(node);
  }
  return normalized.innerHTML;
}

export function getCalendarDescriptionDraft(value) {
  const description = stripTrailingPlainVideoLink(String(value || "").trim());
  if (typeof DOMParser !== "function" || !/<\/?[a-z][^>]*>/i.test(description)) {
    return { text: stripCalendarVideoLinkLines(extractTaskNotesPlainText(description)), richText: false };
  }
  return { text: normalizeCalendarDescriptionBlocks(renderTaskNotesHtml(description)), richText: true };
}

export function clearCalendarDescriptionField({ calendarCreateDescription: body }) {
  if (!body) {return;}
  stopWatchingEditorDraft(body);
  editors.get(body)?.cleanup();
  editors.delete(body);
  body.replaceChildren();
  body.value = "";
}

export function mountCalendarDescriptionField(domRefs, event) {
  const body = domRefs.calendarCreateDescription;
  clearCalendarDescriptionField(domRefs);
  const original = getCalendarDescriptionDraft(event?.description);
  if (domRefs.calendarCreateVideoLink) {
    domRefs.calendarCreateVideoLink.dataset.originalDescription = original.text;
  }
  if (!body) {return;}
  body.value = original.text;
  if (typeof Element === "undefined" || !(body instanceof Element)) {return;}
  const initialHtml = renderTaskNotesHtml(original.text);
  const task = { notes: serializeTaskNotesEditorJsData(buildTaskNotesEditorJsDataFromHtml(initialHtml)) };
  const holder = buildTaskNotesEditorHolder({ notesEmpty: !task.notes });
  body.appendChild(holder);
  const editor = mountTaskNotesEditorJs({ holder, keyboardScope: body, task, initialHtml, onSave: () => {} });
  const { actions, cleanup: cleanupActions } = buildTaskNotesActions({ task, editorActions: editor });
  body.appendChild(actions);
  const cleanupFocus = setupTaskNotesFocus(body, actions, { buttonTestId: "calendar-create-description-expand", label: "Description" });
  const initialSnapshot = renderTaskNotesHtml(task.notes);
  editors.set(body, {
    async getValue() {
      const html = renderTaskNotesHtml(await editor.getNotesValue());
      return html === initialSnapshot ? original : { text: html, richText: true };
    },
    cleanup() {
      cleanupFocus();
      cleanupActions();
      editor();
    }
  });
  const mounted = editors.get(body);
  void editor.whenEditorReady().then(() => {
    if (editors.get(body) === mounted && !domRefs.calendarCreateModal?.classList.contains("hidden")) {
      watchEditorDraft(body, () => readDescriptionDraft(holder));
    }
  }).catch((error) => console.warn("Failed to track calendar description edits.", error));
}

export function readCalendarDescriptionField({ calendarCreateDescription: body }) {
  return editors.get(body)?.getValue();
}

export function setupCalendarDescriptionShortcuts(body, { onSubmit, onClose }) {
  if (!body) {return () => {};}
  function handleDescriptionKeydown(event) {
    if (event.defaultPrevented) {return;}
    if (event.key === "Escape" && !isTaskNotesEditorHandlingEscape(body, event.target)) {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    } else if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey) {
      event.preventDefault();
      event.stopPropagation();
      onSubmit();
    }
  }
  body.addEventListener("keydown", handleDescriptionKeydown, true);
  return () => body.removeEventListener("keydown", handleDescriptionKeydown, true);
}
