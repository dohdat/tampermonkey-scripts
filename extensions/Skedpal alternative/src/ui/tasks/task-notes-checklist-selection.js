import {
  TASK_NOTES_CHECKLIST_SELECTION,
  TASK_NOTES_CHECKLIST_TOGGLE_SELECTOR
} from "../constants.js";
import { TASK_NOTES_BULK_ALL_ATTRIBUTE, TASK_NOTES_BULK_CONTROLS_SELECTOR } from "./task-notes-constants.js";
import { setTaskNotesChecklistStatus } from "./task-notes-checklist-status.js";

const { rootSelector, contentSelector, dragExcludedSelector, toolbarSelector, checkedClass, failedClass, selectionTestId } = TASK_NOTES_CHECKLIST_SELECTION;

function getCheckboxes(holder) {
  return Array.from(holder.querySelectorAll(`${rootSelector} ${TASK_NOTES_CHECKLIST_TOGGLE_SELECTOR}`));
}

function getCheckboxIndexAtHeight(checkboxes, y) {
  const next = checkboxes.findIndex((checkbox) => checkbox.getBoundingClientRect().top > y);
  return next < 0 ? checkboxes.length - 1 : Math.max(0, next - 1);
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

function createChecklistSelection(holder, mutation) {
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

  function getSelectedCheckboxes(clicked) {
    if (holder.hasAttribute(TASK_NOTES_BULK_ALL_ATTRIBUTE)) {return getCheckboxes(holder);}
    return markers.has(clicked) ? markers.keys() : [clicked];
  }

  function getInteractiveCheckbox(target) {
    const checkbox = target?.closest?.(TASK_NOTES_CHECKLIST_TOGGLE_SELECTOR);
    return checkbox?.getAttribute?.("aria-disabled") === "true" ? null : checkbox;
  }

  function toggleFailure(event, clicked) {
    event.preventDefault();
    event.stopImmediatePropagation();
    const failed = !clicked.classList.contains(failedClass);
    mutation.before?.();
    for (const checkbox of getSelectedCheckboxes(clicked)) {
      if (holder.contains(checkbox)) {setTaskNotesChecklistStatus(checkbox, { failed });}
    }
    mutation.after?.();
  }

  function handleContextMenu(event) {
    const clicked = getInteractiveCheckbox(event.target);
    if (clicked) {toggleFailure(event, clicked);}
  }

  function clearSelectionOnEscape(event) {
    if (![...markers.keys()].some((checkbox) => holder.contains(checkbox))) {return;}
    event.preventDefault();
    event.stopPropagation();
    select([]);
  }

  function handleKeydown(event) {
    if (event.key === "Escape") {clearSelectionOnEscape(event); return;}
    const checkbox = getInteractiveCheckbox(event.target);
    if (checkbox) {handleCheckboxKeydown(event, checkbox);}
  }

  function handleCheckboxKeydown(event, checkbox) {
    if ([event.ctrlKey, event.metaKey, event.altKey].some(Boolean)) {return;}
    switch (event.key.toLowerCase()) {
      case "tab":
      case "backspace":
        // The list tool handles these keys as editing commands. Keep the checkbox's default focus navigation.
        event.stopPropagation();
        break;
      case "x":
        if (!event.repeat) {toggleFailure(event, checkbox);}
        break;
      case " ":
      case "enter":
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!event.repeat) {checkbox.click();}
        break;
    }
  }

  function handleCheckboxClick(event) {
    const clicked = getInteractiveCheckbox(event.target);
    if (!clicked) {return;}
    const checked = !clicked.classList.contains(checkedClass);
    // The list tool toggles the clicked box. Apply its next state to the rest of the selection.
    for (const checkbox of getSelectedCheckboxes(clicked)) {
      if (checkbox !== clicked && holder.contains(checkbox)) {setTaskNotesChecklistStatus(checkbox, { checked });}
    }
  }

  return { select, has: (checkbox) => markers.has(checkbox), handleKeydown, handleCheckboxClick, handleContextMenu };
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

export function setupTaskNotesChecklistSelection(holder, onSelectionStart, mutation = {}) {
  if (!holder.ownerDocument) {return () => {};}
  function focusChecklistSelection() {
    onSelectionStart?.();
    holder.ownerDocument.getSelection()?.removeAllRanges();
    holder.focus({ preventScroll: true });
  }
  const selection = createChecklistSelection(holder, mutation);
  const { handleKeydown, handleCheckboxClick, handleContextMenu } = selection;
  const cleanupDrag = setupChecklistDrag(holder, selection, focusChecklistSelection);
  holder.addEventListener("keydown", handleKeydown, true);
  holder.addEventListener("click", handleCheckboxClick, true);
  holder.addEventListener("contextmenu", handleContextMenu, true);
  function cleanup() {
    cleanupDrag();
    selection.select([]);
    holder.removeEventListener("keydown", handleKeydown, true);
    holder.removeEventListener("click", handleCheckboxClick, true);
    holder.removeEventListener("contextmenu", handleContextMenu, true);
  }
  return Object.assign(cleanup, { clearSelection: () => selection.select([]) });
}
