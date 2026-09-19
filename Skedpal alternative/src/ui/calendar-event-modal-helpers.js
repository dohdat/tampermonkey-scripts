export function setActionButtonTooltip(button, text) {
  if (!button) {return;}
  button.removeAttribute?.("title");
  button.setAttribute("aria-label", text);
  button.setAttribute("data-skedpal-tooltip", text);
}

export function triggerTaskButton(selector) {
  const btn = typeof document?.querySelector === "function"
    ? document.querySelector(selector)
    : null;
  if (!btn || typeof btn.click !== "function") {return false;}
  btn.click();
  return true;
}
