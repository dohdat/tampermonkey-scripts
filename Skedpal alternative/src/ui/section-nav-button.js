function addSectionNavButtonContents(button, { iconSvg, iconTestId, labelTestId }) {
  const doc = button?.ownerDocument || globalThis.document;
  if (
    !iconSvg ||
    !iconTestId ||
    !labelTestId ||
    !doc?.createElement ||
    typeof button?.replaceChildren !== "function"
  ) {
    return;
  }
  if (button.querySelector?.(`[data-test-skedpal="${iconTestId}"]`)) {return;}

  const label = doc.createElement("span");
  label.setAttribute("data-test-skedpal", labelTestId);
  label.textContent = button.textContent.trim();

  const icon = doc.createElement("span");
  icon.className = "inline-flex shrink-0";
  icon.setAttribute("aria-hidden", "true");
  icon.setAttribute("data-test-skedpal", iconTestId);
  icon.innerHTML = iconSvg;
  button.replaceChildren(icon, label);
}

export function syncSectionNavButton(button, options = {}) {
  if (!button) {return;}
  button.setAttribute("aria-pressed", options.isActive ? "true" : "false");
  button.className = "workspace-section-button";
  addSectionNavButtonContents(button, options);
}
