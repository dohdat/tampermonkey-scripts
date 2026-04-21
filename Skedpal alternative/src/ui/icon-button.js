export function buildIconButton({
  label,
  iconSvg,
  className = "title-icon-btn",
  dataset = {},
  testId = "",
  iconTestId = "",
  labelTestId = "",
  type = "button",
  color = ""
}) {
  const button = document.createElement("button");
  button.type = type;
  button.className = className;
  if (label) {
    button.setAttribute("data-skedpal-tooltip", label);
  }
  button.setAttribute("aria-label", label || "");
  if (testId) {
    button.setAttribute("data-test-skedpal", testId);
  }
  if (color && button.style) {
    button.style.borderColor = color;
    button.style.color = color;
  }
  Object.entries(dataset).forEach(([key, value]) => {
    if (value === undefined || value === null) {return;}
    button.dataset[key] = String(value);
  });

  const icon = document.createElement("span");
  icon.className = "pointer-events-none";
  icon.innerHTML = iconSvg || "";
  if (iconTestId) {
    icon.setAttribute("data-test-skedpal", iconTestId);
  }

  const srOnlyLabel = document.createElement("span");
  srOnlyLabel.className = "sr-only";
  srOnlyLabel.textContent = label || "";
  if (labelTestId) {
    srOnlyLabel.setAttribute("data-test-skedpal", labelTestId);
  }

  button.appendChild(icon);
  button.appendChild(srOnlyLabel);
  return button;
}
