import {
  DIALOG_CLOSE_BUTTON_CLASS,
  ICON_BUTTON_BASE_CLASS,
  ICON_BUTTON_PRESET_BY_NAME,
  ICON_BUTTON_VARIANT_CLASS_BY_NAME,
  ICON_BUTTON_VARIANT_DEFAULT
} from "./constants.js";

function resolveIconButtonClassName(className, variant) {
  const baseClassName = className || ICON_BUTTON_BASE_CLASS;
  const variantClassName = ICON_BUTTON_VARIANT_CLASS_BY_NAME[variant] || "";
  const baseClassNames = baseClassName.split(/\s+/);
  if (!variantClassName || baseClassNames.includes(variantClassName)) {
    return baseClassName;
  }
  return `${baseClassName} ${variantClassName}`;
}

function resolveIconButtonPreset({ iconSvg, preset, variant }) {
  const presetConfig = ICON_BUTTON_PRESET_BY_NAME[preset] || {};
  return {
    iconSvg: iconSvg || presetConfig.iconSvg || "",
    className: presetConfig.className || "",
    variant: variant || presetConfig.variant || ICON_BUTTON_VARIANT_DEFAULT
  };
}

function applyIconButtonAttributes(button, { label, testId, color, dataset }) {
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
}

function buildIconSpan(iconSvg, iconTestId) {
  const icon = document.createElement("span");
  icon.className = "pointer-events-none";
  icon.innerHTML = iconSvg;
  if (iconTestId) {
    icon.setAttribute("data-test-skedpal", iconTestId);
  }
  return icon;
}

function buildSrOnlyLabel(label, labelTestId) {
  const srOnlyLabel = document.createElement("span");
  srOnlyLabel.className = "sr-only";
  srOnlyLabel.textContent = label || "";
  if (labelTestId) {
    srOnlyLabel.setAttribute("data-test-skedpal", labelTestId);
  }
  return srOnlyLabel;
}

export function buildIconButton({
  label,
  iconSvg = "",
  className = "",
  dataset = {},
  testId = "",
  iconTestId = "",
  labelTestId = "",
  type = "button",
  color = "",
  preset = "",
  variant = "",
  button = document.createElement("button")
}) {
  const resolved = resolveIconButtonPreset({ iconSvg, preset, variant });
  button.type = type;
  button.className = resolveIconButtonClassName(className || button.className || resolved.className, resolved.variant);
  applyIconButtonAttributes(button, { label, testId, color, dataset });
  button.appendChild(buildIconSpan(resolved.iconSvg, iconTestId));
  button.appendChild(buildSrOnlyLabel(label, labelTestId));
  return button;
}

export function applyDialogCloseButton(button, label = button.getAttribute("aria-label")) {
  const iconTestId = button.firstElementChild?.dataset?.testSkedpal || `${button.dataset.testSkedpal}-icon`;
  button.textContent = "";
  return buildIconButton({
    button,
    label,
    preset: "dialogClose",
    iconTestId,
    labelTestId: `${button.dataset.testSkedpal}-label`
  });
}

export function initDialogCloseButtons(root = document) {
  root.querySelectorAll(`button.${DIALOG_CLOSE_BUTTON_CLASS}`).forEach((button) => applyDialogCloseButton(button));
}

export function buildFieldHelpButton({ button, label, description, testId }) {
  if (button) {
    button.textContent = "";
  }
  const help = buildIconButton({
    button,
    label,
    testId,
    preset: "fieldHelp",
    dataset: { skedpalTooltipOnClick: true },
    iconTestId: `${testId}-icon`,
    labelTestId: `${testId}-accessible-label`
  });
  help.setAttribute("aria-description", description);
  help.setAttribute("data-skedpal-tooltip", description);
  return help;
}

export function initFieldHelpButtons(root = document) {
  root.querySelectorAll("button[data-field-help]").forEach((button) => buildFieldHelpButton({
    button,
    label: button.getAttribute("aria-label"),
    description: button.getAttribute("aria-description"),
    testId: button.dataset.testSkedpal
  }));
}
