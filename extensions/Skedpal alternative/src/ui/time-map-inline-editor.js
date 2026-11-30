import { ESC_KEY, HOURS_PER_DAY, MINUTES_PER_HOUR, ZERO } from "../constants.js";
import { buildIconButton } from "./icon-button.js";
import { setupAnchoredDropdown } from "./dropdown-menu.js";
import { buildSwitchControl } from "./switch-control.js";
import { TIME_MAP_MINUTE_STEP, closeIconSvg, dayOptions } from "./constants.js";
import { syncTimeBlockTitleOverrideIndicator } from "./time-map-timeline.js";
import { createTimeMapRangeLinkEditor } from "./time-map-range-link-editor.js";
import { createTimeMapRangeNotesEditor } from "./time-map-range-notes-editor.js";
import { formatTimePickerValue, parseTimePickerValue, setupTimePicker } from "./time-picker.js";

function createTimeInput(labelText, testId, allowEndOfDay = false) {
  const field = document.createElement("div");
  field.className = "timemap-block-time-editor__field";
  field.setAttribute("data-test-skedpal", `${testId}-field`);

  const label = document.createElement("label");
  label.textContent = labelText;
  label.id = `${testId}-label`;
  label.htmlFor = testId;
  label.setAttribute("data-test-skedpal", `${testId}-label`);

  const wrap = document.createElement("div");
  wrap.className = "field-input-wrap priority-dropdown time-picker";
  wrap.setAttribute("data-test-skedpal", `${testId}-picker`);

  const input = document.createElement("input");
  input.type = "text";
  input.id = testId;
  input.autocomplete = "off";
  input.className = "timemap-block-time-editor__input";
  input.setAttribute("data-test-skedpal", testId);

  const menu = document.createElement("div");
  menu.id = `${testId}-menu`;
  menu.className = "priority-dropdown__menu hidden";
  menu.setAttribute("role", "listbox");
  menu.setAttribute("aria-labelledby", label.id);
  menu.setAttribute("data-test-skedpal", `${testId}-menu`);

  wrap.appendChild(input);
  wrap.appendChild(menu);
  field.appendChild(label);
  field.appendChild(wrap);
  const picker = setupTimePicker(input, menu, { label: `Choose ${labelText.toLowerCase()} time`, testId, allowEndOfDay });
  return { field, input, picker };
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

function syncTimeEditorInputs(block, startInput, endInput) {
  startInput.value = formatTimePickerValue(Number(block.dataset.startMinute));
  endInput.value = formatTimePickerValue(Number(block.dataset.endMinute));
}

function createWheelHandlers({ block, endInput, setTimeBlockMinutes, startInput }) {
  function syncInputs() {
    syncTimeEditorInputs(block, startInput, endInput);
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

  const { control, input } = buildSwitchControl("timemap-block-time-editor-fallback");

  const text = document.createElement("span");
  text.textContent = "Use as fallback";
  text.setAttribute("data-test-skedpal", "timemap-block-time-editor-fallback-label");

  field.appendChild(text);
  field.appendChild(control);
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
  baseTaskLinks,
  baseTaskNotes,
  block,
  baseTaskTitle,
  end,
  isFallback,
  onToggleFallback,
  setTimeBlockMinutes,
  start
}) {
  const fields = document.createElement("div");
  fields.className = "timemap-block-time-editor__fields";
  fields.setAttribute("data-test-skedpal", "timemap-block-time-editor-fields");
  fields.appendChild(start.field);
  fields.appendChild(end.field);
  const cleanupWheelControls = setupTimeEditorWheelControls({
    block,
    endInput: end.input,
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
  let rangeLinkEditor = null;
  let rangeNotesEditor = null;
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
    rangeLinkEditor = createTimeMapRangeLinkEditor(block, baseTaskLinks);
    rangeNotesEditor = createTimeMapRangeNotesEditor(block, baseTaskNotes);
  }
  return {
    actions,
    cleanup: () => {
      cleanupWheelControls();
      cleanupFallbackControl();
      cleanupTitleOverrideControl();
      rangeLinkEditor?.cleanup();
      rangeNotesEditor?.cleanup();
    },
    fields,
    rangeLinkEditor,
    rangeNotesEditor,
    titleOverrideField
  };
}

function setupTimeEditorRangeCommits({ block, startInput, endInput, setTimeBlockMinutes }) {
  function handleStartChange() {
    const minutes = parseTimePickerValue(startInput.value);
    if (minutes !== null) {setTimeBlockMinutes(block, minutes, Number(block.dataset.endMinute));}
    syncTimeEditorInputs(block, startInput, endInput);
  }

  function handleEndChange() {
    const minutes = parseTimePickerValue(endInput.value, true);
    if (minutes !== null) {setTimeBlockMinutes(block, Number(block.dataset.startMinute), minutes);}
    syncTimeEditorInputs(block, startInput, endInput);
  }

  function handleTimeFieldEnter(event) {
    if (event.key !== "Enter") {return;}
    if (!event.ctrlKey && !event.metaKey) {event.preventDefault();}
    event.currentTarget.blur();
  }

  startInput.addEventListener("change", handleStartChange);
  endInput.addEventListener("change", handleEndChange);
  startInput.addEventListener("keydown", handleTimeFieldEnter);
  endInput.addEventListener("keydown", handleTimeFieldEnter);
  return function cleanupTimeEditorRangeCommits() {
    // Outside pointerdown removes the editor before the browser would blur the edited field.
    startInput.blur?.();
    endInput.blur?.();
    startInput.removeEventListener("change", handleStartChange);
    endInput.removeEventListener("change", handleEndChange);
    startInput.removeEventListener("keydown", handleTimeFieldEnter);
    endInput.removeEventListener("keydown", handleTimeFieldEnter);
  };
}

export function createTimeMapInlineEditor({
  baseTaskLinks = "",
  baseTaskNotes = "",
  baseTaskTitle = "",
  block,
  isFallback,
  onClose,
  onToggleFallback,
  setTimeBlockMinutes
}) {
  const editor = document.createElement("div");
  editor.className = "timemap-block-time-editor";
  editor.setAttribute("data-block-time-editor", "true");
  editor.setAttribute("data-test-skedpal", "timemap-block-time-editor");
  editor.setAttribute("role", "group");
  const heading = document.createElement("h3");
  heading.id = "timemap-block-time-editor-heading";
  heading.className = "timemap-block-time-editor__heading";
  const dayLabel = dayOptions[Number(block.dataset.block)]?.label;
  heading.textContent = dayLabel ? `${dayLabel} time range` : "Time range";
  heading.setAttribute("data-test-skedpal", heading.id);
  editor.setAttribute("aria-labelledby", heading.id);
  const cleanupPopover = setupAnchoredDropdown(editor);

  const start = createTimeInput("Start", "timemap-block-time-start");
  const end = createTimeInput("End", "timemap-block-time-end", true);
  const layout = createTimeEditorLayout({
    baseTaskLinks,
    baseTaskNotes,
    block,
    baseTaskTitle,
    end,
    isFallback,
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
  editor.appendChild(heading);
  editor.appendChild(layout.fields);
  if (layout.titleOverrideField) {
    editor.appendChild(layout.titleOverrideField);
    editor.appendChild(layout.rangeLinkEditor.node);
    editor.appendChild(layout.rangeNotesEditor.node);
  }
  editor.appendChild(layout.actions);

  function handleDoneClick() {
    onClose();
  }

  function handleEditorKeydown(event) {
    if (event.key !== ESC_KEY || event.defaultPrevented) {return;}
    event.preventDefault();
    event.stopPropagation();
    onClose();
  }

  const cleanupRangeCommits = setupTimeEditorRangeCommits({ block, startInput: start.input, endInput: end.input, setTimeBlockMinutes });
  doneButton.addEventListener("click", handleDoneClick);
  editor.addEventListener("keydown", handleEditorKeydown);
  syncTimeEditorInputs(block, start.input, end.input);
  return {
    node: editor,
    block,
    cleanup() {
      cleanupRangeCommits();
      start.picker.cleanup();
      end.picker.cleanup();
      layout.cleanup();
      cleanupPopover();
      doneButton.removeEventListener("click", handleDoneClick);
      editor.removeEventListener("keydown", handleEditorKeydown);
    }
  };
}
