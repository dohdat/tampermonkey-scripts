import { isModalSuspended } from "./modal-stack.js";

function isModalOpen(modal) {
  return Boolean(modal && !modal.classList?.contains("hidden") && !isModalSuspended(modal));
}

function isEditableTarget(target) {
  if (!target) {return false;}
  const tagName = String(target.tagName || "").toLowerCase();
  if (tagName === "input" || tagName === "textarea" || tagName === "select") {
    return true;
  }
  return Boolean(target.isContentEditable);
}

function normalizeShortcutKey(key) {
  return String(key || "").toLowerCase();
}

function hasExactModifierState(event, shortcut) {
  const commandPressed = Boolean(event.metaKey || event.ctrlKey);
  if (Boolean(shortcut.commandKey) !== commandPressed) {return false;}
  if (Boolean(shortcut.altKey) !== Boolean(event.altKey)) {return false;}
  if (Boolean(shortcut.shiftKey) !== Boolean(event.shiftKey)) {return false;}
  return true;
}

function matchesShortcut(event, shortcut) {
  return normalizeShortcutKey(event.key) === normalizeShortcutKey(shortcut.key)
    && hasExactModifierState(event, shortcut);
}

function runShortcut(event, shortcut) {
  event.preventDefault?.();
  event.stopPropagation?.();
  void shortcut.run?.(event);
}

export function triggerModalFormSubmit(form, fallbackButton = null) {
  if (form && typeof form.requestSubmit === "function") {
    form.requestSubmit();
    return;
  }
  if (fallbackButton && !fallbackButton.disabled && typeof fallbackButton.click === "function") {
    fallbackButton.click();
    return;
  }
  if (form && typeof form.dispatchEvent === "function") {
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  }
}

function findActiveModalConfig(configs) {
  return [...configs].reverse().find((config) => isModalOpen(config?.getModal?.()));
}

export function initModalKeyboardShortcuts(configs = [], target = document) {
  if (typeof target?.addEventListener !== "function") {
    return () => {};
  }

  function handleDocumentKeydown(event) {
    if (event?.defaultPrevented) {return;}
    const activeConfig = findActiveModalConfig(configs);
    if (!activeConfig) {return;}
    if (event.key === "Escape") {
      event.preventDefault?.();
      event.stopPropagation?.();
      activeConfig.onClose?.(event);
      return;
    }
    const targetIsEditable = isEditableTarget(event.target);
    const shortcuts = activeConfig.shortcuts || [];
    const matchedShortcut = shortcuts.find((shortcut) => {
      if (!matchesShortcut(event, shortcut)) {return false;}
      if (targetIsEditable && !shortcut.allowInInput) {return false;}
      return shortcut.canRun?.(event) ?? true;
    });
    if (!matchedShortcut) {return;}
    runShortcut(event, matchedShortcut);
  }

  target.addEventListener("keydown", handleDocumentKeydown);
  return () => {
    target.removeEventListener("keydown", handleDocumentKeydown);
  };
}
