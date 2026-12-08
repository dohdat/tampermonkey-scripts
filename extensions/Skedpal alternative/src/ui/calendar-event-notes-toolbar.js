import {
  CALENDAR_EVENT_NOTES_TOOLBAR_OFFSET,
  TASK_NOTES_BLOCK_TOOLBAR_SELECTOR,
  TASK_NOTES_EDITOR_BLOCK_SELECTOR,
  TASK_NOTES_MOBILE_TOOLBAR_BREAKPOINT,
  TASK_NOTES_ROW_MIDPOINT,
  TASK_NOTES_TEXT_INPUT_SELECTOR
} from "./tasks/task-notes-constants.js";

function measureToolbarOffset(holder, toolbar, view) {
  const nativeTop = Number.parseFloat(toolbar.style.top);
  if (!Number.isFinite(nativeTop)) {return "";}
  // In a narrow viewport Editor.js puts the toolbar at the active block's bottom edge.
  const block = Array.from(holder.querySelectorAll(TASK_NOTES_EDITOR_BLOCK_SELECTOR))
    .find((node) => node.offsetTop + node.offsetHeight === nativeTop);
  if (!block) {return "";}

  const toolbarOrigin = toolbar.parentElement.getBoundingClientRect().top + nativeTop;
  const input = block.querySelector(TASK_NOTES_TEXT_INPUT_SELECTOR);
  if (!input) {return `${block.getBoundingClientRect().top - toolbarOrigin}px`;}

  const { lineHeight, fontSize, borderTopWidth, paddingTop } = view.getComputedStyle(input);
  const firstLineHeight = Number.parseFloat(lineHeight) || Number.parseFloat(fontSize);
  const firstLineCenter = input.getBoundingClientRect().top + Number.parseFloat(borderTopWidth)
    + Number.parseFloat(paddingTop) + firstLineHeight * TASK_NOTES_ROW_MIDPOINT;
  return `calc(${firstLineCenter - toolbarOrigin}px - var(--size-24px) / 2)`;
}

export function setupCalendarEventNotesToolbar(holder, whenEditorReady) {
  const view = holder.ownerDocument?.defaultView;
  if (!view?.MutationObserver || !whenEditorReady) {return () => {};}
  let disposed = false;
  let observer;

  function observeToolbar() {
    if (disposed) {return;}
    const toolbar = holder.querySelector(TASK_NOTES_BLOCK_TOOLBAR_SELECTOR);
    if (!toolbar) {return;}
    function alignToolbar() {
      const offset = view.innerWidth < TASK_NOTES_MOBILE_TOOLBAR_BREAKPOINT
        ? measureToolbarOffset(holder, toolbar, view)
        : "";
      if (offset) {holder.style.setProperty(CALENDAR_EVENT_NOTES_TOOLBAR_OFFSET, offset);}
      else {holder.style.removeProperty(CALENDAR_EVENT_NOTES_TOOLBAR_OFFSET);}
    }
    observer = new view.MutationObserver(alignToolbar);
    observer.observe(toolbar, { attributeFilter: ["style"] });
    alignToolbar();
  }

  void whenEditorReady().then(observeToolbar, () => {});
  return () => {
    disposed = true;
    observer?.disconnect();
    holder.style.removeProperty(CALENDAR_EVENT_NOTES_TOOLBAR_OFFSET);
  };
}
