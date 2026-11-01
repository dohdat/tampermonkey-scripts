import { HOURS_PER_DAY, MINUTES_PER_HOUR, ZERO } from "../constants.js";
import { TIME_MAP_MINUTE_STEP } from "./constants.js";

function createTimeInput(labelText, testId) {
  const label = document.createElement("label");
  label.className = "timemap-block-time-editor__field";
  label.setAttribute("data-test-skedpal", `${testId}-field`);

  const text = document.createElement("span");
  text.textContent = labelText;
  text.setAttribute("data-test-skedpal", `${testId}-label`);

  const input = document.createElement("input");
  input.type = "time";
  input.step = String(TIME_MAP_MINUTE_STEP * MINUTES_PER_HOUR);
  input.className = "timemap-block-time-editor__input";
  input.setAttribute("data-test-skedpal", testId);

  label.appendChild(text);
  label.appendChild(input);
  return { label, input };
}

function syncTimeEditorInputs(block, startInput, endInput, minutesToTimeString) {
  startInput.value = minutesToTimeString(Number(block.dataset.startMinute));
  endInput.value = minutesToTimeString(Number(block.dataset.endMinute));
}

function createWheelHandlers({ block, endInput, minutesToTimeString, setTimeBlockMinutes, startInput }) {
  function syncInputs() {
    syncTimeEditorInputs(block, startInput, endInput, minutesToTimeString);
  }

  function handleStartWheel(event) {
    if (!event.deltaY) {return;}
    event.preventDefault();
    const delta = event.deltaY > ZERO ? -TIME_MAP_MINUTE_STEP : TIME_MAP_MINUTE_STEP;
    const endMinutes = Number(block.dataset.endMinute);
    const nextStart = Math.min(
      Math.max(Number(block.dataset.startMinute) + delta, ZERO),
      endMinutes - TIME_MAP_MINUTE_STEP
    );
    setTimeBlockMinutes(block, nextStart, endMinutes);
    syncInputs();
  }

  function handleEndWheel(event) {
    if (!event.deltaY) {return;}
    event.preventDefault();
    const delta = event.deltaY > ZERO ? -TIME_MAP_MINUTE_STEP : TIME_MAP_MINUTE_STEP;
    const startMinutes = Number(block.dataset.startMinute);
    const nextEnd = Math.min(
      Math.max(Number(block.dataset.endMinute) + delta, startMinutes + TIME_MAP_MINUTE_STEP),
      MINUTES_PER_HOUR * HOURS_PER_DAY
    );
    setTimeBlockMinutes(block, startMinutes, nextEnd);
    syncInputs();
  }

  return { handleEndWheel, handleStartWheel };
}

function setupTimeEditorWheelControls(options) {
  const { endInput, startInput } = options;
  const { handleEndWheel, handleStartWheel } = createWheelHandlers(options);
  startInput.addEventListener("wheel", handleStartWheel);
  endInput.addEventListener("wheel", handleEndWheel);

  return function cleanupTimeEditorWheelControls() {
    startInput.removeEventListener("wheel", handleStartWheel);
    endInput.removeEventListener("wheel", handleEndWheel);
  };
}

function createFallbackButton() {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "timemap-block-time-editor__fallback";
  button.setAttribute("data-test-skedpal", "timemap-block-time-editor-fallback");
  return button;
}

function setupFallbackControl({ button, isFallback, onToggleFallback }) {
  function syncFallbackButton() {
    const fallback = Boolean(isFallback?.());
    button.textContent = fallback ? "Regular" : "Fallback";
    button.setAttribute("aria-pressed", String(fallback));
    button.setAttribute(
      "aria-label",
      fallback ? "Make this a regular time range" : "Make this a fallback time range"
    );
    button.setAttribute(
      "data-skedpal-tooltip",
      fallback
        ? "Use this range as regular TimeMap time"
        : "Fallback ranges are used only when no regular time is available"
    );
  }

  function handleFallbackClick() {
    onToggleFallback?.();
    syncFallbackButton();
  }

  button.addEventListener("click", handleFallbackClick);
  syncFallbackButton();
  return function cleanupFallbackControl() {
    button.removeEventListener("click", handleFallbackClick);
  };
}

export function createTimeMapInlineEditor({
  block,
  isFallback,
  onClose,
  onToggleFallback,
  setTimeBlockMinutes,
  minutesToTimeString,
  timeStringToMinutes
}) {
  const editor = document.createElement("div");
  editor.className = "timemap-block-time-editor";
  editor.setAttribute("data-block-time-editor", "true");
  editor.setAttribute("data-test-skedpal", "timemap-block-time-editor");
  editor.setAttribute("role", "group");
  editor.setAttribute("aria-label", "Edit time range");

  const start = createTimeInput("Start", "timemap-block-time-start");
  const end = createTimeInput("End", "timemap-block-time-end");
  const cleanupWheelControls = setupTimeEditorWheelControls({ block, endInput: end.input, minutesToTimeString, setTimeBlockMinutes, startInput: start.input });
  const fallbackButton = createFallbackButton();
  const cleanupFallbackControl = setupFallbackControl({ button: fallbackButton, isFallback, onToggleFallback });
  const doneButton = document.createElement("button");
  doneButton.type = "button";
  doneButton.className = "timemap-block-time-editor__done";
  doneButton.textContent = "Done";
  doneButton.setAttribute("data-test-skedpal", "timemap-block-time-editor-done");
  editor.appendChild(start.label);
  editor.appendChild(end.label);
  editor.appendChild(fallbackButton);
  editor.appendChild(doneButton);

  function handleStartInput() {
    setTimeBlockMinutes(
      block,
      timeStringToMinutes(start.input.value, Number(block.dataset.startMinute)),
      Number(block.dataset.endMinute)
    );
    syncTimeEditorInputs(block, start.input, end.input, minutesToTimeString);
  }

  function handleEndInput() {
    setTimeBlockMinutes(
      block,
      Number(block.dataset.startMinute),
      timeStringToMinutes(end.input.value, Number(block.dataset.endMinute))
    );
    syncTimeEditorInputs(block, start.input, end.input, minutesToTimeString);
  }

  function handleDoneClick() {
    onClose();
  }

  start.input.addEventListener("input", handleStartInput);
  end.input.addEventListener("input", handleEndInput);
  doneButton.addEventListener("click", handleDoneClick);
  syncTimeEditorInputs(block, start.input, end.input, minutesToTimeString);
  return {
    node: editor,
    block,
    cleanup() {
      start.input.removeEventListener("input", handleStartInput);
      end.input.removeEventListener("input", handleEndInput);
      cleanupWheelControls();
      cleanupFallbackControl();
      doneButton.removeEventListener("click", handleDoneClick);
    }
  };
}
