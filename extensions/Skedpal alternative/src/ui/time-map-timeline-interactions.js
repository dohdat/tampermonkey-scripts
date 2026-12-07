import { createTimeMapInlineEditor } from "./time-map-inline-editor.js";
import { TWO } from "../constants.js";
import { TIME_MAP_EDITOR_EDGE_GAP_PX } from "./constants.js";
import { bindTimeMapRangeEditor, showTimeMapOverlapPicker, syncTimeMapRangeState } from "./time-map-range-picker.js";
import { findTimeMapMoveGap } from "./time-map-available-range.js";
import { isTargetInExpandedNotesFor } from "./tasks/task-notes-focus.js";

const closeEditorByContainer = new WeakMap();

export function closeTimeMapInlineEditor(container) {
  return closeEditorByContainer.get(container)?.();
}

export function applyTimeMapDragUpdate(active, clientX, helpers) {
  const {
    clampNumber,
    clientXToTimelineMinutes,
    setTimeBlockMinutes,
    snapMinutes,
    timeMapMinuteStep,
    timeMapMinutesInDay
  } = helpers;
  const rect = active.timeline.getBoundingClientRect();
  if (!rect.width) {return;}
  if (active.mode === "move") {
    const pointerMinutes = clientXToTimelineMinutes(active.timeline, clientX);
    const requestedStart = snapMinutes(pointerMinutes) - active.pointerOffsetMinutes;
    active.moveGap = findTimeMapMoveGap(active, pointerMinutes);
    if (!active.moveGap) {return;}
    const nextStart = clampNumber(
      requestedStart,
      active.moveGap.start,
      active.moveGap.end - active.durationMinutes
    );
    setTimeBlockMinutes(active.block, nextStart, nextStart + active.durationMinutes);
    return;
  }
  const snappedDelta = snapMinutes(((clientX - active.startX) / rect.width) * timeMapMinutesInDay);
  if (active.mode === "start") {
    const gap = active.dragGaps.find(({ start, end }) => start + timeMapMinuteStep <= active.endMinutes && active.endMinutes <= end);
    if (!gap) {return;}
    const nextStart = clampNumber(
      active.startMinutes + snappedDelta,
      gap.start,
      active.endMinutes - timeMapMinuteStep
    );
    setTimeBlockMinutes(active.block, nextStart, active.endMinutes);
    return;
  }
  const gap = active.dragGaps.find(({ start, end }) => start <= active.startMinutes && active.startMinutes + timeMapMinuteStep <= end);
  if (!gap) {return;}
  const nextEnd = clampNumber(
    active.endMinutes + snappedDelta,
    active.startMinutes + timeMapMinuteStep,
    gap.end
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
  const pendingClosures = new Set();

  function closeTimeEditor() {
    if (!activeEditor) {return;}
    const pendingNotes = activeEditor.cleanup();
    if (pendingNotes) {
      pendingClosures.add(pendingNotes);
      void pendingNotes.then(() => pendingClosures.delete(pendingNotes));
    }
    activeEditor.node.remove?.();
    delete activeEditor.block.dataset.timeEditorOpen;
    syncTimeMapRangeState(activeEditor.block.closest?.("[data-timeline-stack]"));
    activeEditor = null;
  }

  function closeAndFlush() {
    closeTimeEditor();
    return pendingClosures.size ? Promise.all(pendingClosures) : undefined;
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
    if (!block || !timeline) {return null;}
    if (activeEditor?.block === block) {return activeEditor.node;}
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
    } else {
      const form = timeline.closest?.(".task-modal__form");
      positionTimeEditor(block, timeline, activeEditor.node, form?.getBoundingClientRect());
      if (form) {
        activeEditor.node.scrollIntoView?.({ block: "nearest", inline: "nearest" });
      }
    }
    return activeEditor.node;
  }

  function isOpenFor(block) {
    return activeEditor?.block === block;
  }

  function containsTarget(target) {
    const node = activeEditor?.node;
    return Boolean(node && (node === target || node.contains?.(target) || isTargetInExpandedNotesFor(target, node)));
  }

  return { closeAndFlush, closeTimeEditor, containsTarget, isOpenFor, openTimeEditor };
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
  closeEditorByContainer.set(container, editor.closeAndFlush);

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
    if (active.hasMoved || active.isTrackDrag) {applyDragUpdate(active, event.clientX);}
  }

  function handlePointerUp(event) {
    if (!active || event.pointerId !== active.pointerId) {return;}
    const completed = active;
    clearActiveDrag();
    if (!completed.hasMoved && !completed.isTrackDrag) {
      if (showTimeMapOverlapPicker(completed)) {return;}
      editor.openTimeEditor(completed.block, completed.timeline, createEditorHelpers);
      return;
    }
    syncTimeMapRangeState(completed.block.closest?.("[data-timeline-stack]"));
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
  const cleanupRangePicker = bindTimeMapRangeEditor(container, (block) => {
    const node = editor.openTimeEditor(block, block.parentElement, createEditorHelpers);
    node?.querySelector("[data-test-skedpal='timemap-block-time-start']")?.focus?.({ preventScroll: true });
  });
  return () => {
    cleanupRangePicker();
    container.removeEventListener("pointerdown", handlePointerDown);
    documentRef?.removeEventListener?.("pointerdown", handleDocumentPointerDown, true);
    clearActiveDrag();
    editor.closeTimeEditor();
    closeEditorByContainer.delete(container);
  };
}
