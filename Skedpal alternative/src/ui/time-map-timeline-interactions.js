import { createTimeMapInlineEditor } from "./time-map-inline-editor.js";
import { TWO } from "../constants.js";
import { TIME_MAP_EDITOR_EDGE_GAP_PX } from "./constants.js";

const closeEditorByContainer = new WeakMap();

export function closeTimeMapInlineEditor(container) {
  closeEditorByContainer.get(container)?.();
}

export function applyTimeMapDragUpdate(active, clientX, helpers) {
  const {
    clampNumber,
    clientXToTimelineMinutes,
    setTimeBlockMinutes,
    snapMinutes,
    timeMapMinuteStep,
    timeMapMinutesInDay,
    zero
  } = helpers;
  const rect = active.timeline.getBoundingClientRect();
  if (!rect.width) {return;}
  if (active.mode === "move") {
    const pointerMinutes = clientXToTimelineMinutes(active.timeline, clientX);
    const nextStart = clampNumber(
      pointerMinutes - active.pointerOffsetMinutes,
      zero,
      timeMapMinutesInDay - active.durationMinutes
    );
    setTimeBlockMinutes(active.block, nextStart, nextStart + active.durationMinutes);
    return;
  }
  const snappedDelta = snapMinutes(((clientX - active.startX) / rect.width) * timeMapMinutesInDay);
  if (active.mode === "start") {
    const nextStart = clampNumber(
      active.startMinutes + snappedDelta,
      zero,
      active.endMinutes - timeMapMinuteStep
    );
    setTimeBlockMinutes(active.block, nextStart, active.endMinutes);
    return;
  }
  const nextEnd = clampNumber(
    active.endMinutes + snappedDelta,
    active.startMinutes + timeMapMinuteStep,
    timeMapMinutesInDay
  );
  setTimeBlockMinutes(active.block, active.startMinutes, nextEnd);
}

function canPlaceEditorAbove(blockRect, editorRect, viewport) {
  const top = viewport?.top ?? 0;
  const bottom = viewport?.bottom ?? globalThis.window?.innerHeight;
  const requiredHeight = editorRect.height + TIME_MAP_EDITOR_EDGE_GAP_PX;
  return bottom - blockRect.bottom < requiredHeight && blockRect.top - top >= requiredHeight;
}

function createTimeEditorController() {
  let activeEditor = null;

  function closeTimeEditor() {
    if (!activeEditor) {return;}
    activeEditor.cleanup();
    activeEditor.node.remove?.();
    delete activeEditor.block.dataset.timeEditorOpen;
    activeEditor = null;
  }

  function positionTimeEditor(block, timeline, editor, viewport) {
    const blockRect = block.getBoundingClientRect?.();
    const timelineRect = timeline.getBoundingClientRect?.();
    if (!Number.isFinite(blockRect?.left) || !Number.isFinite(timelineRect?.left)) {return;}
    const editorRect = editor.getBoundingClientRect?.() || {};
    const editorWidth = Number(editorRect.width) || 0;
    const desiredLeft = blockRect.left - timelineRect.left + (blockRect.width / TWO) - (editorWidth / TWO);
    const maxLeft = Math.max(0, timelineRect.width - editorWidth);
    const editorLeft = Math.max(0, Math.min(desiredLeft, maxLeft));
    editor.style.left = `${editorLeft}px`;
    if (canPlaceEditorAbove(blockRect, editorRect, viewport)) {
      editor.style.top = "auto";
      editor.style.bottom = `${timelineRect.bottom - blockRect.top + TIME_MAP_EDITOR_EDGE_GAP_PX}px`;
      return;
    }
    editor.style.top = `${blockRect.bottom - timelineRect.top + TIME_MAP_EDITOR_EDGE_GAP_PX}px`;
    editor.style.bottom = "auto";
  }

  function openTimeEditor(block, timeline, createEditorHelpers) {
    if (!block || !timeline || activeEditor?.block === block) {return;}
    closeTimeEditor();
    activeEditor = createTimeMapInlineEditor({
      block,
      onClose: closeTimeEditor,
      ...createEditorHelpers(block, timeline)
    });
    timeline.appendChild(activeEditor.node);
    block.dataset.timeEditorOpen = "true";
    if (activeEditor.node.getAttribute("popover") === "manual") {
      activeEditor.node.showPopover();
      return;
    }
    const form = timeline.closest?.(".task-modal__form");
    positionTimeEditor(block, timeline, activeEditor.node, form?.getBoundingClientRect());
    if (form) {
      activeEditor.node.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    }
  }

  function isOpenFor(block) {
    return activeEditor?.block === block;
  }

  function containsTarget(target) {
    return Boolean(
      activeEditor?.node
      && (activeEditor.node === target || activeEditor.node.contains?.(target))
    );
  }

  return { closeTimeEditor, containsTarget, isOpenFor, openTimeEditor };
}

export function setupTimeMapTimelineInteractionController({
  applyDragUpdate,
  container,
  createEditorHelpers,
  dragThresholdPx,
  resolveDragTarget,
  buildDragState
}) {
  let active = null;
  const editor = createTimeEditorController();
  closeEditorByContainer.set(container, editor.closeTimeEditor);

  function clearActiveDrag() {
    if (active?.block) {
      active.block.classList.remove("timemap-block--dragging");
      active.block.releasePointerCapture?.(active.pointerId);
    }
    active = null;
    if (typeof window !== "undefined") {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
    }
  }

  function handlePointerMove(event) {
    if (!active || event.pointerId !== active.pointerId) {return;}
    event.preventDefault?.();
    const hasMoved = Math.abs(event.clientX - active.startX) >= dragThresholdPx;
    if (!active.hasMoved && hasMoved) {
      active.hasMoved = true;
      editor.closeTimeEditor();
    }
    applyDragUpdate(active, event.clientX);
  }

  function handlePointerUp(event) {
    if (!active || event.pointerId !== active.pointerId) {return;}
    const completed = active;
    clearActiveDrag();
    if (!completed.hasMoved && !completed.isTrackDrag) {
      editor.openTimeEditor(completed.block, completed.timeline, createEditorHelpers);
    }
  }

  function handlePointerDown(event) {
    const resolved = resolveDragTarget(event);
    if (!resolved) {return;}
    const nextState = buildDragState(resolved.target, resolved.block, resolved.timeline, event);
    if (!nextState) {return;}
    event.preventDefault?.();
    if (active) {clearActiveDrag();}
    if (!editor.isOpenFor(nextState.block)) {editor.closeTimeEditor();}
    active = nextState;
    active.block.classList.add("timemap-block--dragging");
    active.block.setPointerCapture?.(event.pointerId);
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
  }

  function handleDocumentPointerDown(event) {
    if (!editor.containsTarget(event?.target)) {
      editor.closeTimeEditor();
    }
  }

  const documentRef = typeof document === "undefined" ? null : document;
  container.addEventListener("pointerdown", handlePointerDown);
  documentRef?.addEventListener?.("pointerdown", handleDocumentPointerDown, true);
  return () => {
    container.removeEventListener("pointerdown", handlePointerDown);
    documentRef?.removeEventListener?.("pointerdown", handleDocumentPointerDown, true);
    clearActiveDrag();
    editor.closeTimeEditor();
    closeEditorByContainer.delete(container);
  };
}
