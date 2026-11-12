import { HOURS_PER_DAY, MINUTES_PER_HOUR, ZERO } from "../constants.js";
import { buildIconButton } from "./icon-button.js";
import { TIME_MAP_MINUTE_STEP, closeIconSvg } from "./constants.js";
import { syncTimeBlockTitleOverrideIndicator } from "./time-map-timeline.js";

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

function createTitleOverrideField() {
  const field = document.createElement("label");
  field.className = "timemap-block-time-editor__title-field";
  field.setAttribute("data-test-skedpal", "timemap-block-time-editor-title-field");

  const text = document.createElement("span");
  text.textContent = "Task title when scheduled here";
  text.setAttribute("data-test-skedpal", "timemap-block-time-editor-title-label");

  const input = document.createElement("input");
  input.type = "text";
  input.className = "timemap-block-time-editor__title-input";
  input.placeholder = "Override task title";
  input.setAttribute("data-test-skedpal", "timemap-block-time-editor-title-input");

  const inputWrap = document.createElement("div");
  inputWrap.className = "timemap-block-time-editor__title-input-wrap";
  inputWrap.setAttribute("data-test-skedpal", "timemap-block-time-editor-title-input-wrap");
  const clearButton = buildIconButton({
    label: "Clear title override",
    iconSvg: closeIconSvg,
    className: "timemap-block-time-editor__title-clear hidden",
    testId: "timemap-block-time-editor-title-clear",
    iconTestId: "timemap-block-time-editor-title-clear-icon",
    labelTestId: "timemap-block-time-editor-title-clear-label"
  });

  field.appendChild(text);
  inputWrap.appendChild(input);
  inputWrap.appendChild(clearButton);
  field.appendChild(inputWrap);
  return { clearButton, field, input };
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

function createFallbackControl() {
  const field = document.createElement("label");
  field.className = "timemap-block-time-editor__fallback-field";
  field.setAttribute("data-test-skedpal", "timemap-block-time-editor-fallback-field");

  const input = document.createElement("input");
  input.type = "checkbox";
  input.className = "timemap-block-time-editor__fallback-input";
  input.setAttribute("data-test-skedpal", "timemap-block-time-editor-fallback");

  const text = document.createElement("span");
  text.textContent = "Use as fallback";
  text.setAttribute("data-test-skedpal", "timemap-block-time-editor-fallback-label");

  field.appendChild(input);
  field.appendChild(text);
  return { field, input };
}

function setupFallbackControl({ field, input, isFallback, onToggleFallback }) {
  function syncFallbackControl() {
    const fallback = Boolean(isFallback?.());
    input.checked = fallback;
    field.setAttribute(
      "data-skedpal-tooltip",
      fallback
        ? "This range is used only when no regular TimeMap time is available"
        : "Fallback ranges are used only when no regular time is available"
    );
  }

  function handleFallbackChange() {
    onToggleFallback?.();
    syncFallbackControl();
  }

  input.addEventListener("change", handleFallbackChange);
  syncFallbackControl();
  return function cleanupFallbackControl() {
    input.removeEventListener("change", handleFallbackChange);
  };
}

function setupTitleOverrideInput({ block, baseTaskTitle = "", clearButton, input }) {
  const originalTaskTitle = String(baseTaskTitle || "").trim();

  function syncTitleOverrideControls() {
    clearButton.classList.toggle("hidden", input.value.trim() === originalTaskTitle);
  }

  function handleTitleOverrideInput() {
    const title = input.value.trim();
    block.dataset.titleOverride = title === originalTaskTitle ? "" : title;
    syncTimeBlockTitleOverrideIndicator(block);
    syncTitleOverrideControls();
  }

  function handleTitleOverrideClear(event) {
    event.preventDefault();
    input.value = originalTaskTitle;
    handleTitleOverrideInput();
    input.focus?.();
  }

  input.addEventListener("input", handleTitleOverrideInput);
  clearButton.addEventListener("click", handleTitleOverrideClear);
  input.value = typeof block.dataset.titleOverride === "string" && block.dataset.titleOverride.trim()
    ? block.dataset.titleOverride
    : originalTaskTitle;
  syncTitleOverrideControls();
  return function cleanupTitleOverrideInput() {
    input.removeEventListener("input", handleTitleOverrideInput);
    clearButton.removeEventListener("click", handleTitleOverrideClear);
  };
}

function createTimeEditorLayout({
  block,
  baseTaskTitle,
  end,
  isFallback,
  minutesToTimeString,
  onToggleFallback,
  setTimeBlockMinutes,
  start
}) {
  const fields = document.createElement("div");
  fields.className = "timemap-block-time-editor__fields";
  fields.setAttribute("data-test-skedpal", "timemap-block-time-editor-fields");
  fields.appendChild(start.label);
  fields.appendChild(end.label);
  const cleanupWheelControls = setupTimeEditorWheelControls({
    block,
    endInput: end.input,
    minutesToTimeString,
    setTimeBlockMinutes,
    startInput: start.input
  });
  const fallback = createFallbackControl();
  const cleanupFallbackControl = setupFallbackControl({
    field: fallback.field,
    input: fallback.input,
    isFallback,
    onToggleFallback
  });
  const actions = document.createElement("div");
  actions.className = "timemap-block-time-editor__actions";
  actions.setAttribute("data-test-skedpal", "timemap-block-time-editor-actions");
  actions.appendChild(fallback.field);
  let titleOverrideField = null;
  let cleanupTitleOverrideControl = () => {};
  if (block.dataset.titleOverrideEnabled === "true") {
    const titleOverride = createTitleOverrideField();
    titleOverrideField = titleOverride.field;
    cleanupTitleOverrideControl = setupTitleOverrideInput({
      baseTaskTitle,
      block,
      clearButton: titleOverride.clearButton,
      input: titleOverride.input
    });
  }
  return {
    actions,
    cleanup: () => {
      cleanupWheelControls();
      cleanupFallbackControl();
      cleanupTitleOverrideControl();
    },
    fields,
    titleOverrideField
  };
}

export function createTimeMapInlineEditor({
  baseTaskTitle = "",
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
  const layout = createTimeEditorLayout({
    block,
    baseTaskTitle,
    end,
    isFallback,
    minutesToTimeString,
    onToggleFallback,
    setTimeBlockMinutes,
    start
  });
  const doneButton = document.createElement("button");
  doneButton.type = "button";
  doneButton.className = "timemap-block-time-editor__done";
  doneButton.textContent = "Done";
  doneButton.setAttribute("data-test-skedpal", "timemap-block-time-editor-done");
  layout.actions.appendChild(doneButton);
  editor.appendChild(layout.fields);
  if (layout.titleOverrideField) {
    editor.appendChild(layout.titleOverrideField);
  }
  editor.appendChild(layout.actions);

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
      layout.cleanup();
      doneButton.removeEventListener("click", handleDoneClick);
    }
  };
}
