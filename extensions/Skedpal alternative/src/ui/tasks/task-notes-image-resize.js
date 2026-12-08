import { ONE, TWO } from "../constants.js";
import {
  TASK_NOTES_IMAGE_ASPECT_RATIO_PROPERTY,
  TASK_NOTES_IMAGE_MIN_WIDTH,
  TASK_NOTES_IMAGE_RESIZE_STEP,
  TASK_NOTES_IMAGE_WIDTH_PROPERTY
} from "./task-notes-constants.js";

function buildResizeHandle(frame, side, onResize, setWidth) {
  const direction = side === "left" ? -ONE : ONE;
  const handle = frame.ownerDocument.createElement("button");
  handle.type = "button";
  handle.className = "task-notes-image-resize-handle";
  handle.dataset.resizeSide = side;
  handle.setAttribute("data-test-skedpal", `task-notes-image-resize-${side}`);
  handle.setAttribute("aria-label", `Resize image from the ${side}`);
  let drag = null;

  const renderedWidth = () => Math.round(frame.getBoundingClientRect().width);
  const applyDelta = (width, delta) => setWidth(Math.max(TASK_NOTES_IMAGE_MIN_WIDTH, width + direction * delta));
  function commit(startWidth, previousWidth) {
    const width = renderedWidth();
    if (width > 0 && width !== startWidth) {onResize(width); setWidth(width);}
    else {setWidth(previousWidth);}
  }

  function start(event) {
    if (event.button !== 0 || drag) {return;}
    event.preventDefault();
    event.stopPropagation();
    drag = { id: event.pointerId, x: event.clientX, width: renderedWidth(), previous: frame.style.getPropertyValue(TASK_NOTES_IMAGE_WIDTH_PROPERTY) };
    handle.setPointerCapture(event.pointerId);
  }

  function move(event) {
    if (event.pointerId !== drag?.id) {return;}
    applyDelta(drag.width, TWO * (event.clientX - drag.x));
  }

  function finish(event) {
    if (event.pointerId !== drag?.id) {return;}
    const { width, previous } = drag;
    drag = null;
    commit(width, previous);
  }

  function cancel(event) {
    if (event.pointerId !== drag?.id) {return;}
    setWidth(drag.previous);
    drag = null;
  }

  function handleKey(event) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") {return;}
    event.preventDefault();
    event.stopPropagation();
    const width = renderedWidth();
    const previous = frame.style.getPropertyValue(TASK_NOTES_IMAGE_WIDTH_PROPERTY);
    applyDelta(width, event.key === "ArrowRight" ? TASK_NOTES_IMAGE_RESIZE_STEP : -TASK_NOTES_IMAGE_RESIZE_STEP);
    commit(width, previous);
  }

  const listeners = { pointerdown: start, pointermove: move, pointerup: finish, pointercancel: cancel, lostpointercapture: cancel, keydown: handleKey };
  Object.entries(listeners).forEach(([type, callback]) => handle.addEventListener(type, callback));
  frame.appendChild(handle);
  return () => {
    Object.entries(listeners).forEach(([type, callback]) => handle.removeEventListener(type, callback));
    handle.remove();
  };
}

export function setupTaskNotesImageResize(image, width, onResize, record) {
  const frame = image.parentElement;
  const naturalWidth = record?.originalWidth || image.naturalWidth;
  const naturalHeight = record?.originalHeight || image.naturalHeight;
  if (!frame || !naturalWidth || !naturalHeight) {return null;}
  frame.setAttribute("data-mutation-free", "true");
  const setWidth = (value) => frame.style.setProperty(TASK_NOTES_IMAGE_WIDTH_PROPERTY, typeof value === "number" ? `${value}px` : value);
  setWidth(width ?? naturalWidth);
  frame.style.setProperty(TASK_NOTES_IMAGE_ASPECT_RATIO_PROPERTY, String(naturalWidth / naturalHeight));
  if (!onResize) {return null;}
  const cleanups = ["left", "right"].map((side) => buildResizeHandle(frame, side, onResize, setWidth));
  return () => cleanups.forEach((cleanup) => cleanup());
}
