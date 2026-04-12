import {
  handleRepeatOccurrenceComplete,
  handleRepeatOccurrenceRemove
} from "./tasks-actions.js";

function toggleRepeatCompleteSection(separator) {
  const targetId = separator.getAttribute("aria-controls");
  if (!targetId) {return;}
  const target = document.getElementById(targetId);
  if (!target) {return;}
  const isHidden = target.classList.contains("hidden");
  if (isHidden) {
    target.classList.remove("hidden");
    separator.classList.add("repeat-complete-separator--open");
    separator.setAttribute("aria-expanded", "true");
    return;
  }
  target.classList.add("hidden");
  separator.classList.remove("repeat-complete-separator--open");
  separator.setAttribute("aria-expanded", "false");
}

export async function handleRepeatCompleteListClick(event) {
  const target = event.target instanceof Element ? event.target : event.target.parentElement;
  if (!target) {return;}
  const removeBtn = target.closest("[data-repeat-complete-remove-date]");
  if (removeBtn) {
    await handleRepeatOccurrenceRemove(
      removeBtn.dataset.repeatCompleteRemoveTask || "",
      removeBtn.dataset.repeatCompleteRemoveDate || ""
    );
    return;
  }
  const separator = target.closest("[data-repeat-complete-separator]");
  if (separator) {
    toggleRepeatCompleteSection(separator);
    return;
  }
  const completeBtn = target.closest("[data-repeat-complete-date]");
  if (!completeBtn) {return;}
  await handleRepeatOccurrenceComplete(
    completeBtn.dataset.repeatCompleteTask || "",
    completeBtn.dataset.repeatCompleteDate || ""
  );
}
