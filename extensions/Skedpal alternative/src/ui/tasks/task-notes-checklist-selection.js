import {
  TASK_NOTES_CHECKLIST_SELECTION,
  TASK_NOTES_CHECKLIST_TOGGLE_SELECTOR
} from "../constants.js";
import { TASK_NOTES_BULK_CONTROLS_SELECTOR } from "./task-notes-constants.js";

const { rootSelector, contentSelector, dragExcludedSelector, toolbarSelector, checkedClass, selectionTestId, checkboxTestId } = TASK_NOTES_CHECKLIST_SELECTION;

function getCheckboxes(holder) {
  return Array.from(holder.querySelectorAll(`${rootSelector} ${TASK_NOTES_CHECKLIST_TOGGLE_SELECTOR}`));
}

function getCheckboxIndexAtHeight(checkboxes, y) {
  const next = checkboxes.findIndex((checkbox) => checkbox.getBoundingClientRect().top > y);
  return next < 0 ? checkboxes.length - 1 : Math.max(0, next - 1);
}

export function isTaskNotesSelectAllShortcut(event) {
  return (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey
    && event.key.toLowerCase() === "a";
}

function getContentCheckbox(target) {
  return target?.closest?.(contentSelector)?.previousElementSibling;
}

function getCheckboxRange(checkboxes, start, end) {
  return checkboxes.slice(Math.min(start, end), Math.max(start, end) + 1);
}

function getDragStart(holder, event, checkbox) {
  const { target, clientX, clientY } = event;
  if (target.closest?.(dragExcludedSelector)) {return null;}
  const content = target.closest?.(contentSelector);
  const rowCheckbox = content?.previousElementSibling;
  const checkboxes = getCheckboxes(holder);
  if (checkbox || content) {
    const anchor = checkboxes.indexOf(checkbox || rowCheckbox);
    return anchor < 0 ? null : { checkboxes, anchor, allowDefault: Boolean(content) };
  }
  const list = Array.from(holder.querySelectorAll(rootSelector)).find((candidate) => {
    const { left, top, bottom } = candidate.getBoundingClientRect();
    return clientX <= left && clientY >= top && clientY < bottom;
  });
  if (!list || !checkboxes.length) {return null;}
  return { checkboxes, anchor: getCheckboxIndexAtHeight(checkboxes, clientY), allowDefault: Boolean(target.closest?.(toolbarSelector)) };
}

function createChecklistSelection(holder, focusChecklistSelection) {
  const markers = new Map();

  function select(checkboxes) {
    const selected = new Set(checkboxes);
    for (const [checkbox, marker] of markers) {
      if (selected.has(checkbox)) {continue;}
      marker.remove();
      markers.delete(checkbox);
    }
    for (const checkbox of selected) {
      if (markers.has(checkbox)) {continue;}
      const marker = holder.ownerDocument.createElement("span");
      marker.setAttribute("data-test-skedpal", selectionTestId);
      // Editor.js ignores UI-only mutations on this element when tracking Notes changes.
      marker.setAttribute("data-mutation-free", "true");
      checkbox.parentElement.appendChild(marker);
      markers.set(checkbox, marker);
    }
  }

  function handleSelectAll(event) {
    const checkboxes = getCheckboxes(holder);
    const focusedCheckbox = getContentCheckbox(event.target);
    if (!checkboxes.includes(focusedCheckbox) && !checkboxes.some((checkbox) => markers.has(checkbox))) {return;}
    event.preventDefault();
    event.stopPropagation();
    focusChecklistSelection();
    select(checkboxes);
  }

  function handleKeydown(event) {
    if (isTaskNotesSelectAllShortcut(event)) {handleSelectAll(event); return;}
    if (event.key !== "Escape" || ![...markers.keys()].some((checkbox) => holder.contains(checkbox))) {return;}
    event.preventDefault();
    event.stopPropagation();
    select([]);
  }

  function handleCheckboxClick(event) {
    const clicked = event.target.closest?.(TASK_NOTES_CHECKLIST_TOGGLE_SELECTOR);
    if (!markers.has(clicked)) {return;}
    const checked = !clicked.classList.contains(checkedClass);
    // The list tool toggles the clicked box itself and saves the checked classes for all rows.
    for (const checkbox of markers.keys()) {
      if (checkbox === clicked || !holder.contains(checkbox) || checkbox.classList.contains(checkedClass) === checked) {continue;}
      checkbox.setAttribute("data-test-skedpal", checkboxTestId);
      checkbox.classList.toggle(checkedClass, checked);
    }
  }

  return { select, has: (checkbox) => markers.has(checkbox), handleKeydown, handleCheckboxClick };
}

function setupChecklistDrag(holder, selection, focusChecklistSelection) {
  const { ownerDocument } = holder;
  let drag = null;
  let anchorCheckbox = null;
  let suppressClick = false;

  function handlePointerMove(event) {
    if (event.pointerId !== drag?.pointerId) {return;}
    const { checkboxes, anchor } = drag;
    const end = getCheckboxIndexAtHeight(checkboxes, event.clientY);
    if (end === drag.end) {return;}
    if (!drag.moved) {
      anchorCheckbox = checkboxes[anchor];
      focusChecklistSelection();
    }
    drag.end = end;
    drag.moved = true;
    selection.select(getCheckboxRange(checkboxes, anchor, end));
  }

  function handleMouseMove(event) {
    if (!drag?.moved) {return;}
    event.preventDefault();
    event.stopPropagation();
  }

  function endDrag() {
    drag = null;
    ownerDocument.removeEventListener("pointermove", handlePointerMove, true);
    ownerDocument.removeEventListener("mousemove", handleMouseMove, true);
    ownerDocument.removeEventListener("pointerup", handlePointerEnd, true);
    ownerDocument.removeEventListener("pointercancel", handlePointerEnd, true);
  }

  function handlePointerEnd(event) {
    if (event.pointerId !== drag?.pointerId) {return;}
    suppressClick = drag.moved && event.type === "pointerup";
    endDrag();
  }

  function beginDrag(event, start, checkbox) {
    const { checkboxes, anchor: end, allowDefault } = start;
    const extend = Boolean(event.shiftKey);
    const previousAnchor = checkboxes.indexOf(anchorCheckbox ?? getContentCheckbox(ownerDocument.activeElement));
    const anchor = extend && previousAnchor >= 0 ? previousAnchor : end;
    if (extend) {
      anchorCheckbox = checkboxes[anchor];
      focusChecklistSelection();
      selection.select(getCheckboxRange(checkboxes, anchor, end));
    } else if (!selection.has(checkbox)) {
      anchorCheckbox = checkboxes[end];
      selection.select([]);
    }
    if (extend || !allowDefault) {event.preventDefault();}
    drag = { checkboxes, anchor, end, pointerId: event.pointerId, moved: extend };
    ownerDocument.addEventListener("pointermove", handlePointerMove, true);
    ownerDocument.addEventListener("mousemove", handleMouseMove, true);
    ownerDocument.addEventListener("pointerup", handlePointerEnd, true);
    ownerDocument.addEventListener("pointercancel", handlePointerEnd, true);
  }

  function handlePointerDown(event) {
    if (event.button !== 0) {return;}
    suppressClick = false;
    if (event.target.closest?.(TASK_NOTES_BULK_CONTROLS_SELECTOR)) {return;}
    if (drag) {endDrag();}
    const checkbox = event.target.closest?.(TASK_NOTES_CHECKLIST_TOGGLE_SELECTOR);
    const start = event.pointerType !== "touch" && holder.contains(event.target) && getDragStart(holder, event, checkbox);
    if (start) {beginDrag(event, start, checkbox); return;}
    anchorCheckbox = null;
    selection.select([]);
  }

  function handleClick(event) {
    if (!suppressClick || event.detail === 0) {return;}
    suppressClick = false;
    event.preventDefault();
    event.stopPropagation();
  }

  ownerDocument.addEventListener("pointerdown", handlePointerDown, true);
  ownerDocument.addEventListener("click", handleClick, true);
  return () => {
    endDrag();
    ownerDocument.removeEventListener("pointerdown", handlePointerDown, true);
    ownerDocument.removeEventListener("click", handleClick, true);
  };
}

export function setupTaskNotesChecklistSelection(holder, onSelectionStart) {
  if (!holder.ownerDocument) {return () => {};}
  function focusChecklistSelection() {
    onSelectionStart?.();
    holder.ownerDocument.getSelection()?.removeAllRanges();
    holder.focus({ preventScroll: true });
  }
  const selection = createChecklistSelection(holder, focusChecklistSelection);
  const { handleKeydown, handleCheckboxClick } = selection;
  const cleanupDrag = setupChecklistDrag(holder, selection, focusChecklistSelection);
  holder.addEventListener("keydown", handleKeydown, true);
  holder.addEventListener("click", handleCheckboxClick, true);
  return () => {
    cleanupDrag();
    selection.select([]);
    holder.removeEventListener("keydown", handleKeydown, true);
    holder.removeEventListener("click", handleCheckboxClick, true);
  };
}
