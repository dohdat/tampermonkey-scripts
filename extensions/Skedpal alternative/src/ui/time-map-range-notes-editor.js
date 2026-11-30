import { renderTaskNotesHtml } from "./tasks/task-notes.js";

export function createTimeMapRangeNotesEditor(block, baseTaskNotes) {
  const baseNotes = renderTaskNotesHtml(baseTaskNotes);
  const field = document.createElement("div");
  field.className = "timemap-block-time-editor__link-field";
  field.setAttribute("data-test-skedpal", "timemap-block-time-editor-notes-field");

  const header = document.createElement("div");
  header.className = "timemap-block-time-editor__link-header";
  header.setAttribute("data-test-skedpal", "timemap-block-time-editor-notes-header");
  const label = document.createElement("span");
  label.id = "timemap-block-time-editor-notes-label";
  label.textContent = "Notes when scheduled here";
  label.setAttribute("data-test-skedpal", label.id);

  const reset = document.createElement("button");
  reset.type = "button";
  reset.className = "btn ghost";
  reset.textContent = "Use task notes";
  reset.setAttribute("data-test-skedpal", "timemap-block-time-editor-notes-reset");

  const input = document.createElement("div");
  input.className = "task-notes-rich timemap-block-time-editor__notes-input";
  input.contentEditable = "true";
  input.setAttribute("role", "textbox");
  input.setAttribute("aria-multiline", "true");
  input.setAttribute("aria-labelledby", label.id);
  input.setAttribute("aria-placeholder", "Add notes...");
  input.setAttribute("data-test-skedpal", "timemap-block-time-editor-notes-input");
  input.innerHTML = block.dataset.notesOverride === undefined
    ? baseNotes
    : renderTaskNotesHtml(block.dataset.notesOverride);

  function syncResetButton() {
    reset.classList.toggle("hidden", block.dataset.notesOverride === undefined);
  }

  function handleInput() {
    const html = input.childElementCount ? input.innerHTML : `<p>${input.innerHTML}</p>`;
    const notes = input.textContent.trim() ? renderTaskNotesHtml(html) : "";
    if (notes === baseNotes) {
      delete block.dataset.notesOverride;
    } else {
      block.dataset.notesOverride = notes;
    }
    syncResetButton();
  }

  function handleReset() {
    delete block.dataset.notesOverride;
    input.innerHTML = baseNotes;
    syncResetButton();
    input.focus();
  }

  header.appendChild(label);
  header.appendChild(reset);
  field.appendChild(header);
  field.appendChild(input);
  syncResetButton();
  input.addEventListener("input", handleInput);
  reset.addEventListener("click", handleReset);
  return {
    node: field,
    cleanup() {
      input.removeEventListener("input", handleInput);
      reset.removeEventListener("click", handleReset);
    }
  };
}
